# Fab Config Management 架構與行為規格

## 目標

Fab Config Management 提供 OpenFeature-style Observable API，讓 consumer 取得遠端設定，同時保證初始化期間不會提前收到 default value。

核心驗證：

```ts
fabConfigManagementService
  .getBooleanValue('api-gateway-enabled', false)
  .pipe(take(1))
  .subscribe((value) => {
    // idle/loading 期間不會執行。
  });
```

只有 `ready`、`disabled`、`fallback` 可以讓 evaluation emit。

## 啟動順序

```text
Angular APP_INITIALIZER（立即回傳 void，不阻塞 bootstrap）
  → 等待 application config$（最多 5 秒）
  → enabled 時等待 authentication$（最多 3 秒）
  → providerInit(config)
  → Config Center HTTP（使用 config.timeoutMs）
  → ready / fallback
```

`APP_INITIALIZER` 使用 `multi: true`，但 Config、authentication、Fab initialization 在同一條 RxJS pipeline 內明確排序，不能依賴不同 initializer 的完成順序。

Config resolve 後必須先處理 disabled，不可讓它停在 `idle`，也不需要等待 authentication：

```ts
switchMap((config) => {
  if (!config.enabled) {
    return fabConfigManagementService.providerInit(config);
  }

  return authenticationService.initialize().pipe(
    switchMap(() =>
      fabConfigManagementService.providerInit(config),
    ),
  );
});
```

`providerInit()` 收到 disabled config 後會立即切換成 `disabled` terminal state、不送 HTTP，等待中的 `getXxxValue()` 隨即回傳各自的 consumer default。

Initializer callback 刻意不回傳內部 Observable：

```ts
return () => {
  initializationPipeline.subscribe();
};
```

因此 Config、authentication 或 HTTP pending 都不會阻塞 Angular bootstrap。

## 上游 Watchdog

Config Center HTTP timeout 無法處理 `providerInit()` 之前發生的問題，因此 application initializer 對上游另外設定 watchdog：

| 階段 | 保護 |
|---|---|
| Application config$ | 5 秒 first-value timeout、`take(1)`、empty completion 檢查 |
| Authentication$ | 3 秒 first-value timeout、`take(1)`、empty completion 檢查 |
| Config Center HTTP | `config.timeoutMs` |

以下情況都會進入 `providerFallback(error)`：

- Observable error。
- 一直不 emit。
- Complete 但沒有 value。

`providerFallback()` 可以在 `providerInit()` 尚未執行時，把 state 從 `idle` 切換到 `fallback`，讓已經等待中的 consumer 取得自己的 default value。

## 狀態模型

```ts
type FabConfigState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; configs: ReadonlyMap<string, FabConfig> }
  | { status: 'disabled' }
  | {
      status: 'fallback';
      reason: 'timeout' | 'http-error' | 'invalid-response' | 'unknown';
      error: unknown;
    };
```

| State | 語意 | Evaluation |
|---|---|---|
| `idle` | 初始化尚未開始 | 不 emit |
| `loading` | Config HTTP 進行中 | 不 emit |
| `ready` | 遠端資料解析完成 | Key/type 正確回遠端值，否則回 default |
| `disabled` | 明確停用 | 回 consumer default |
| `fallback` | Config/auth/HTTP/parse 失敗或 timeout | 回 consumer default |

`idle` 不可直接回 default。非阻塞 bootstrap 下，component 可能早於 config/auth 完成就訂閱；若 `idle` 立即 emit，`take(1)` 會提前取得 default 並永遠錯過遠端值。

完整生命週期由 `state$` 提供；`providerInit()` 只回傳 terminal result：

```ts
state$: Observable<FabConfigState>;

providerInit(
  config: FabConfigManagementConfig,
): Observable<FabConfigTerminalState>;
```

## Library 邊界

`FabConfigManagementService`：

- 使用 `@Injectable({ providedIn: 'root' })`。
- Constructor 只依賴 Angular `HttpClient`。
- 不 inject Keycloak/authentication service。
- 不理解 application environment。
- 不組合 Config Center path；application 傳入完整 URL。

```ts
export interface FabConfigManagementConfig {
  url: string;
  enabled: boolean;
  timeoutMs: number;
  mode?: 'success' | 'delay' | 'pending' | 'error' | 'invalid';
  delayMs?: number;
}
```

`mode`、`delayMs` 僅用於 POC/mock；production integration 可移除。

## Evaluation API

```ts
getBooleanValue(key: string, defaultValue: boolean): Observable<boolean>;
getNumberValue(key: string, defaultValue: number): Observable<number>;
getStringValue(key: string, defaultValue: string): Observable<string>;
getArrayValue<T>(key: string, defaultValue: T[]): Observable<T[]>;
getObjectValue<T extends object>(key: string, defaultValue: T): Observable<T>;
```

所有 API 共用 `getValue()`：

1. 先 filter `idle/loading`。
2. 非 `ready` terminal state 回 consumer default。
3. Key 不存在回 consumer default。
4. `dataType` 不符回 consumer default。
5. 非預期 evaluation error 由最後一道 `catchError(() => of(defaultValue))` 降級。

Default 屬於每個 consumer，不儲存在 provider。

Array/Object 泛型是 compile-time contract。Runtime 只驗證外層是 Array，或是非 null、非 Array object；沒有 schema validator 時不宣稱已驗證內部 shape。

## Parser

Response 必須是 object 且 `data` 是 Array。Parser 不驗證 `service`、`configKey`，因為 resource 已由完整 request URL 決定。

```json
{
  "service": "FOD",
  "configKey": "fab-config-management",
  "data": [
    {
      "fieldId": "api-gateway-enabled",
      "dataType": "boolean",
      "value": true
    }
  ]
}
```

支援型別：

| dataType | Runtime validation |
|---|---|
| `boolean` | `typeof value === 'boolean'` |
| `number` | 有限 number |
| `string` | `typeof value === 'string'` |
| `array` | `Array.isArray(value)` |
| `object` | 非 null object 且不是 Array |

Envelope 不合法會進入 `fallback`。單筆 entry 不合法只會被忽略，provider 仍可進入 `ready`，該 key evaluation 回 consumer default。

## 錯誤隔離

### `defer()`

Config request 使用 `defer()` 包裝：

```ts
defer(() =>
  http.get(config.url).pipe(...),
)
```

用途：

- 第一次 subscribe 時才建立 request。
- Request construction 同步 throw 時，轉成 Observable error。
- 讓下游 `catchError` 能切換到 `fallback`。
- 避免 state 永久停在 `loading`。

### Single-flight

`providerInit()` cache initialization Observable，搭配：

```ts
shareReplay({ bufferSize: 1, refCount: false })
```

多次呼叫只送一支 HTTP。Late subscriber 可取得 terminal result，不會重送 request。

### Timeout 與 late response

Timeout 會 unsubscribe Config HTTP 並進入 `fallback`。Timeout 後的 late response 不得把 state 改回 `ready`；response 先完成時，timeout 也不得覆寫 `ready`。

## Authentication

Authentication sequencing 屬於 application layer：

- Token ready 後才呼叫 `providerInit(config)`。
- Authorization interceptor 在 request 送出時加入 Bearer token。
- Fab service 不依賴 authentication service。
- Token 不可出現在 log 或 error message。
- 必須檢查 `Fab → HttpClient → interceptor → auth` 是否形成 circular DI。

## UI

POC 使用 Angular signals 更新畫面，以支援 zoneless change detection。

畫面顯示：

- Provider status。
- Boolean、number、string、generic array、generic object。
- Terminal state 前顯示 waiting。
- Boolean 保留 `take(1)` 與 alert 驗證。

Component 欄位不可預先填 consumer default，否則畫面會看起來像初始化期間已完成 evaluation。

## Mock Server

Endpoint：

```http
GET /api/config-center/FOD/fab-config-management
Authorization: Bearer fake-keycloak-access-token
```

Modes：

| Mode | 行為 |
|---|---|
| `success` | 約 500ms 後回合法資料 |
| `delay&delayMs=3000` | 指定延遲後回合法資料 |
| `pending` | HTTP 永遠 pending |
| `error` | HTTP 500 |
| `invalid` | HTTP 200，但 `data` 不是 Array |

## Race/Deadlock 檢查清單

- Consumer 早於 initializer 訂閱時，idle/loading 零 emission。
- 不依賴多個 `APP_INITIALIZER` 的註冊順序。
- Config、auth、Fab 在同一條 pipeline 排序。
- Initializer 回傳 void，不阻塞 Angular bootstrap。
- Config/auth/pending HTTP 都有 timeout 或 terminal fallback。
- 多個 providerInit 是 single-flight。
- Cold Observable 不因多個 subscriber 重複執行。
- Token ready 前沒有 Config HTTP。
- Timeout 與 response 競態只會留下單一 terminal state。
- Config/auth upstream error 不會永久停在 idle。
- 不存在 Fab/auth/interceptor circular DI。

## 測試範圍

- Config delay 與 authentication delay。
- Authorization header。
- Success、delay、pending、timeout、HTTP error、invalid response。
- 每種 dataType 的合法及不合法值。
- idle/loading 不 emit。
- `take(1)` 不提前取得 default。
- Disabled/default、ready/remote、fallback/default。
- 多次 providerInit 只有一支 request。
- HttpClient request setup 同步 throw 仍進入 fallback。
- Config/auth never emit 時 watchdog 進入 fallback。
- Fallback default 能更新 zoneless UI。

## 移植

Nx monorepo 的安全移植規格與完整參考程式碼請見 repository root 的 migration prompt。該文件不假定固定 project name、source root 或 import alias；移植前必須先探索目標 workspace 與 infrastructure library 邊界。
