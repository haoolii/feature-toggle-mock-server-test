# Feature Toggle Playground

這是一個用來測試 Angular、OpenFeature 與 GO Feature Flag Web Provider 行為的練習專案。

專案包含：

- `feature-toggle-frontend`：Angular 前端，透過 OpenFeature 查詢 feature flag。
- `mock-server`：Node.js HTTPS mock server，模擬 GO Feature Flag Relay Proxy 回應。

## 專案架構

```text
Angular Component
    ↓
FeatureFlagService
    ↓
OpenFeature Client
    ↓
GoFeatureFlagWebProvider
    ↓
POST https://localhost:3443/v1/allflags
    ↓
Node.js Mock Server
```

## 啟動 Mock Server

需要 Node.js 18+ 與 OpenSSL。

```powershell
cd mock-server
npm start
```

預設服務位址：

```text
https://localhost:3443
```

第一次啟動時會自動在 `mock-server/certs` 產生 localhost 自簽憑證。

### Chrome 接受自簽憑證

先在 Chrome 開啟：

```text
https://localhost:3443/health
```

在安全性警告畫面點擊「進階」，再選擇繼續前往 localhost。若沒有繼續按鈕，可在警告頁直接輸入 `thisisunsafe`。

自簽憑證只適合本機開發，正式環境應使用受信任 CA 簽發的憑證。

### Mock API

健康檢查：

```http
GET /health
```

取得所有 flags：

```http
POST /v1/allflags
Content-Type: application/json
```

Request：

```json
{
  "evaluationContext": {
    "key": "anonymous-user"
  }
}
```

Response：

```json
{
  "valid": true,
  "flags": {
    "demo-feature": {
      "value": true,
      "variationType": "enabled",
      "reason": "STATIC",
      "failed": false,
      "trackEvents": false,
      "version": "1",
      "metadata": {},
      "cacheable": true
    }
  }
}
```

### 模擬延遲與 Pending

延遲只作用在 `POST /v1/allflags`，`GET /health` 仍會立即回應。

```powershell
npm start -- --delay=0.1s
npm start -- --delay=1s
npm start -- --delay=5s
npm start -- --delay=30s
npm start -- --delay=pending
```

未指定 `--delay` 時會立即回應。`pending` 代表 server 接受 request，但永遠不送出 response。

切換模式前需要先按 `Ctrl+C` 停止目前的 server，再重新啟動。

## 啟動 Angular 前端

```powershell
cd feature-toggle-frontend
npm install
npm start
```

Feature Flag 設定位於：

```text
feature-toggle-frontend/src/app/feature-flags/feature-flag.config.ts
```

範例：

```ts
export const featureFlagConfig: FeatureFlagConfig = {
  endpoint: 'https://localhost:3443',
  targetingKey: 'anonymous-user',
  apiTimeout: 1_000,
  enabled: true,
};
```

`endpoint` 只需填 server base URL。GO Feature Flag Provider 會自動附加 `/v1/allflags`，因此不要設定成 `https://localhost:3443/health`。

首頁會顯示 `demo-feature` 的 boolean 值。按下按鈕後，會再次呼叫 `isEnabled()` 並透過 alert 顯示結果。

## 常見問題

### `OpenFeature.getClient()` 是什麼？

`OpenFeature.getClient()` 會取得 OpenFeature 的 flag 查詢介面：

```ts
const client = OpenFeature.getClient();
```

Client 不會直接發送 `/v1/allflags` request。下載及快取 flags 是 `GoFeatureFlagWebProvider` 的工作，client 只負責透過目前註冊的 provider 查詢值。

Client 可以在 provider 註冊前建立；之後註冊 provider，同一個 client 便會使用該 provider。

### 為什麼 `getBooleanValue()` 不會等待或卡住？

`getBooleanValue()` 是同步 API：

```ts
client.getBooleanValue('demo-feature', false);
```

它不會等待網路，也不會等待 provider 初始化：

- Provider ready 且 flag 存在：回傳 provider 快取中的值。
- Provider 未設定或尚未 ready：立即回傳 `defaultValue`。
- Flag 不存在、型別錯誤或 evaluation 失敗：立即回傳 `defaultValue`。

因此回傳型別是 `boolean`，而不是 `Promise<boolean>`。

### 為什麼 `enabled: false` 不會卡住 Angular？

若要讓設定停用 provider，可在 initializer 中使用提前結束判斷：

```ts
if (!featureFlagConfig.enabled) return;
```

Async function 執行 `return` 時，會回傳一個立即完成的 Promise，因此不會註冊 GO Feature Flag Provider。

此時 OpenFeature 使用預設的 No-op provider，flag evaluation 會立即回傳呼叫端提供的 default value。

因為 `enabled` 是 optional，現在的寫法也會把 `undefined` 視為停用。若希望未設定時預設啟用，可改成：

```ts
if (featureFlagConfig.enabled === false) return;
```

目前 `feature-flag.provider.ts` 中的 enabled 判斷仍被註解；若要讓 `enabled: false` 生效，需要移除該行前面的註解。

### `apiTimeout` 為什麼沒有讓 `/v1/allflags` timeout？

目前專案使用的 `@openfeature/go-feature-flag-web-provider@0.2.9` 沒有將 `apiTimeout` 套用到 `/v1/allflags` 的 `fetch()`。

這個版本主要將它用於：

- 等待 WebSocket 初始化。
- Data Collector 的 HTTP request。

專案設定了 `disableDataCollection: true`，所以 Data Collector timeout 不會發生。若 mock server 使用 `pending`，`/v1/allflags` 的 fetch 會一直等待。

### `maxRetries` 為什麼沒有生效？

Retry 必須先收到失敗，例如 network error、被取消或錯誤 response。永久 pending 的 request 沒有成功也沒有失敗，因此不會進入 retry。

目前採用以下策略：

- `pending` 不會 retry，因為 request 尚未成功或失敗，SDK 不會進入 retry 流程。外層 timeout 到期後會停止等待、進入 `catch` 並使用 default value；底層 `/v1/allflags` request 仍會保持 pending，不會被取消。
- HTTP 400、500 等錯誤 response，交由 GO Feature Flag Provider SDK 內建的 retry 機制處理。

若設定 `maxRetries: 3`，一般語意是首次 request 加上三次 retry，最多共四次 request。

### 為什麼目前的 initializer 不會阻塞 Angular？

Angular 只會等待 `provideAppInitializer()` 回傳的 Promise。現在的 initializer 以 `void` 啟動 async IIFE，但沒有把該 Promise 回傳給 Angular：

```ts
provideAppInitializer(() => {
  void (async () => {
    // 背景初始化 provider
  })();
});
```

Initializer callback 本身立即回傳 `undefined`，因此 Angular 會直接繼續 bootstrap。背景的 provider 初始化即使仍在等待，也不會阻塞 app。

這也表示 component 第一次呼叫 `getBooleanValue()` 時，provider 可能還沒 ready，此時會先取得 default value。若 provider 後續 ready，畫面必須監聽 `ProviderEvents.Ready` 或 `ProviderEvents.ConfigurationChanged` 並重新 evaluation，才會自動更新。

### RxJS `race()` timeout 是怎麼運作的？

目前將 provider Promise 與 timeout timer 建立成兩條 Observable：

```ts
const providerInitialization$ = from(providerInitialization);

const initializationTimeout$ = timer(timeout).pipe(
  switchMap(() =>
    throwError(
      () => new Error(
        `Feature flag initialization exceeded ${timeout}ms.`,
      ),
    ),
  ),
);

await firstValueFrom(
  race(providerInitialization$, initializationTimeout$),
);
```

流程如下：

```text
providerInitialization$ ── Provider ready ──┐
                                            ├─ 先發生者決定結果
initializationTimeout$ ── 時間到並報錯 ─────┘
```

- `from(providerInitialization)`：把 Promise 包裝成 Observable。
- `timer(timeout)`：指定時間後 emit。
- `switchMap()` 與 `throwError()`：時間到後丟出一般的 `Error`。
- `race()`：同時訂閱兩條 Observable，採用先 emit 或先報錯的一方。
- `firstValueFrom()`：將競速結果轉回 Promise，讓程式能使用 `await` 和 `try/catch`。

Timeout error 會由統一的 catch 處理：

```ts
catch (error) {
  console.warn(
    'Feature flag provider initialization failed; using default values.',
    error,
  );
}
```

### RxJS `race()` 會取消 `/v1/allflags` request 嗎？

不會。RxJS 會停止等待由 Promise 包裝出的 Observable，但無法取消原本已經執行的 Promise，也無法取得 provider 內部 fetch 的 `AbortController`。因此：

```text
Angular initializer：已經結束
Angular app：繼續啟動
providerInitialization：仍可能 pending
/v1/allflags：Chrome Network 中仍可能 pending
```

### OpenFeature 能取消 provider request 嗎？

OpenFeature Web SDK 沒有提供取消 provider 初始化 request 的標準 API。

目前的 GO Feature Flag Provider 雖然內部建立了 `AbortController`，但沒有公開 cancel 方法；它的 `onClose()` 也沒有中止正在執行的 `/v1/allflags` request。

因此單靠目前 provider 的公開設定，無法完整做到：

```text
/v1/allflags timeout
→ 取消 request
→ retry
→ 全部失敗後使用 default value
```

### 如果需要真正的 timeout 與 retry，該怎麼做？

Timeout 必須放在實際執行 `fetch()` 的位置，使用 `AbortController`：

```ts
const controller = new AbortController();
const timeoutId = setTimeout(() => controller.abort(), 1_000);

try {
  const response = await fetch(url, {
    method: 'POST',
    signal: controller.signal,
  });
} finally {
  clearTimeout(timeoutId);
}
```

捕捉 timeout 後再執行下一次 request，並在 retry 之間加入 backoff。全部嘗試失敗後，讓 provider 進入錯誤狀態，OpenFeature client 就會使用 evaluation 時傳入的 default value。

目前可考慮的實作方式：

1. 更新至已修正此行為的 GO Feature Flag Provider 版本。
2. Fork 或 patch provider，在 `fetchAll()` 中加入 timeout 與 retry。
3. 自行建立 OpenFeature Provider，掌控 HTTP、timeout、retry 與 cancellation。

只在 provider 初始化外層使用 RxJS `race()`，可以限制背景流程等待結果的時間，但不能真正取消底層 request。Angular 不被阻塞的直接原因，仍是 initializer 沒有回傳背景 Promise。

## 常見錯誤

### `ECONNREFUSED 127.0.0.1:3443`

代表 3443 沒有程式監聽。請確認 mock server 已啟動：

```powershell
cd mock-server
npm start
```

### `ERR_CERT_AUTHORITY_INVALID`

代表 mock server 已啟動，但瀏覽器不信任本機自簽憑證。先透過 Chrome 開啟 `https://localhost:3443/health` 並接受憑證，再重新整理 Angular app。

### Request 變成 `/health/v1/allflags`

Provider 會自動在 endpoint 後附加 `/v1/allflags`。請使用：

```ts
endpoint: 'https://localhost:3443'
```

不要使用：

```ts
endpoint: 'https://localhost:3443/health'
```
