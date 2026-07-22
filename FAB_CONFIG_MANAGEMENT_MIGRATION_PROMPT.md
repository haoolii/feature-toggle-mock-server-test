# Angular 17 Fab Config Management 安全移植 Prompt

你要把一個已驗證過的 Fab Config Management POC，安全移植到既有且複雜的 Angular 17 專案。

這個 Config Center request 會是應用程式啟動後的第一發關鍵 API，因此必須特別防止 race condition、重複請求、循環依賴、永久 pending、deadlock，以及初始化順序錯誤。

請保守修改、保留既有行為，不要 commit。

## 使用方式

把這份文件完整提供給公司專案中的 AI。這份文件本身就是完整的需求規格、風險清單、參考實作、實作計畫與驗收條件，不需要搭配本 POC 的其他 README、docs 或固定檔案路徑。

AI 必須先探索目標 Nx workspace，再依實際 project graph、library boundary、import alias、authentication contract 與 test tooling 適配；不得假設本 POC 的目錄結構存在。

## 核心目標

Consumer 可以用 Observable API 取得遠端設定，但 provider 還在初始化時，絕對不能提前收到 default value。

最重要的驗證情境：

```ts
fabConfigManagementService
  .getBooleanValue('api-gateway-enabled', false)
  .pipe(take(1))
  .subscribe((value) => {
    // idle/loading 期間絕對不能執行到這裡。
  });
```

`take(1)` 的第一個值只能在 provider 進入以下任一 terminal state 後出現：

- `ready`
- `disabled`
- `fallback`

## Nx Monorepo 與放置邊界

目標專案是 Nx monorepo，功能預計放在既有的 infrastructure library 邊界。

不要在 prompt 或實作前先假定實際 project name、import alias、source root 或檔案路徑。先使用 Nx workspace 設定、project graph、既有 library 結構與 tags 找出正確位置，再提出預計新增/修改的位置。

必須遵守既有 module boundary 與 dependency constraint。不要讓 infrastructure library 反向依賴 application、feature 或 authentication UI layer。

不要直接複製所有 POC application code。必須依照目標專案現有的 configuration、authentication、logging、HTTP、error handling、bootstrap 與測試架構進行調整。

## 強制安全流程

開始修改前必須完成：

1. 閱讀 `AGENTS.md`、contributing guide、lint rule、架構文件及其他 repo 指引。
2. 檢查 `package.json`、Angular/RxJS/TypeScript 版本、bootstrap 方式與 build/test tooling。
3. 執行 `git status --short`，保留所有既有未提交修改。
4. 搜尋既有的 config management、feature flag、OpenFeature、Keycloak、`APP_INITIALIZER`、`provideHttpClient`、interceptor、timeout 與 retry 實作。
5. 確認目標是單一 app、monorepo、Nx workspace 或 publishable Angular library。
6. 畫出目前實際的啟動依賴順序，至少包含：

```text
Angular bootstrap
  -> APP_INITIALIZER providers
  -> application config
  -> authentication/token
  -> HttpClient/interceptors
  -> Fab providerInit
  -> AppComponent/consumer subscription
```

7. 修改前先提出精簡計畫，指出任何 initializer、authentication、interceptor 或 DI 衝突。

禁止事項：

- 不要 commit、push、建立 PR 或修改 remote state。
- 未經授權不要刪除或取代既有 feature flag/config 系統。
- 不要註冊第二套互相衝突的 HttpClient provider。
- 不要在未說明影響的情況下改變 interceptor 順序。
- 不要使用 Angular 17 之後才提供的 API。
- 不要只為模仿 API 命名而新增 OpenFeature 或其他 SDK。
- Fab library 不得依賴 Keycloak 或其他 authentication SDK。
- 不要把 POC URL、token、mode、delay 寫死到 production config。
- 不要進行無關的 formatting 或大範圍 refactor。

## 第一發關鍵 API：Race Condition 與 Deadlock 防護

這個 Config Center request 是啟動後第一發關鍵 API。開始實作前，必須逐項分析以下風險，並在完成報告中說明如何避免。

### 1. Consumer 早於初始化訂閱

AppComponent 或其他 service 可能在 config/auth 尚未完成前就呼叫 `getXxxValue(...).pipe(take(1))`。

要求：

- `state$` 初始為 `idle`。
- `idle/loading` 必須先被 filter，不能 map 成 default。
- 不可用 `BehaviorSubject(defaultValue)` 儲存 evaluation 結果。
- Consumer 可以先訂閱，但在 terminal state 前必須保持零 emission。

### 2. 多個 APP_INITIALIZER 是並行，不是依序

`multi: true` 的多個 `APP_INITIALIZER` 會由 Angular 一起啟動，不能假設註冊順序等於完成順序。

要求：

- 如果 Fab 必須等待 application config 與 authentication，應在同一條明確的 RxJS pipeline 中串接。
- 不要建立一個 auth initializer 和另一個 Fab initializer，再假設 auth 一定先完成。
- 若必須沿用既有 initializer，先確認它實際回傳什麼，以及 Angular 是否會等待它。

### 3. 非阻塞 bootstrap 與 deadlock

這個 POC 的 initializer 必須啟動流程但對 Angular 回傳 `void`，不能阻塞 bootstrap。

原因：

- Component 必須能在 `idle/loading` 期間建立並訂閱，才能驗證不會提前 emission。
- 如果 initializer 等待一個永遠 pending 的 Config API，而 Angular 又等待 initializer，整個 app 會無法 bootstrap。

要求：

- 使用 Angular 17 的 `APP_INITIALIZER` injection token，並設定 `multi: true`。
- Initializer function 啟動並 subscribe 初始化 pipeline，但回傳 `void`。
- Pending HTTP 必須受到 timeout 約束，不能永久占用初始化流程。
- 不要在 initializer 中 `await` 一個可能依賴 app bootstrap 後才會完成的流程。

### 4. DI 循環依賴

特別檢查以下可能循環：

```text
FabConfigManagementService
  -> HttpClient
  -> AuthorizationInterceptor
  -> AuthenticationService
  -> HttpClient 或 FabConfigManagementService
```

要求：

- Fab service constructor 只能直接依賴 HttpClient。
- Fab service 不得 inject AuthenticationService。
- AuthenticationService 若初始化時也需要 HttpClient，確認它不會經過一個反過來等待 authentication ready 的 interceptor。
- 必要時讓 interceptor 對 auth bootstrap endpoint 或 token 尚未存在的情況有明確策略，但不得洩漏未授權 request。
- 發現 circular DI 時停止盲目修改，先說明依賴環並提出最小解法。

### 5. Token 與第一支 HTTP request 的競態

要求：

- Config Center request 只能在 authentication/token ready 後建立與訂閱。
- 驗證 interceptor 在 request 實際送出當下讀得到 token。
- 不要在 token 尚未產生時先建立一個會立即送出的 HTTP Observable。
- 測試 token ready 前沒有 Config Center request。
- 測試 request 的 Authorization header 正確。

### 6. 多個 providerInit 與重複 request

可能有多個 component/service 同時要求初始化，或 initializer 被意外呼叫多次。

要求：

- `providerInit()` 必須是 single-flight。
- 第一次呼叫建立並 cache initialization Observable。
- 後續呼叫回傳完全相同的 shared Observable。
- 使用 `shareReplay({ bufferSize: 1, refCount: false })` 或目標專案認可的等價方式。
- 不可因所有短期 subscriber unsubscribe 而重新送 request。
- 測試同時呼叫多次仍只有一支 HTTP request。

### 7. 冷 Observable 重複執行

Application config$、authentication$ 與 HttpClient Observable 通常都是 cold Observable。

要求：

- 盤點每條 cold Observable 被 subscribe 的次數。
- 不要因 UI、initializer、logging 各自 subscribe 而重複執行 config/auth HTTP。
- 需要共用時明確 share/replay，並說明 cache 的生命週期。
- 不要用巢狀 subscribe 製造無法追蹤的重複流程；優先使用 `switchMap`、`concatMap` 或其他符合語意的 flattening operator。

### 8. Timeout 與 late response 競態

Timeout 和 HTTP response 可能在邊界時間幾乎同時發生。

要求：

- Timeout 應套用在真正的 Config Center HTTP 階段，除非需求明確指定包含 config/auth 時間。
- Timeout 先發生時，必須 unsubscribe/cancel HTTP，進入 `fallback`。
- Timeout 後到達的 late response 不得再把狀態從 `fallback` 改成 `ready`。
- Response 先完成時，timeout 不得再把 `ready` 改成 `fallback`。
- Terminal state 應保持單向且穩定，不可因競態來回切換。
- 使用 fake timers 測試 timeout 前一毫秒、timeout 當下與 late response。

### 9. Upstream config/auth error

Fab service 可能還沒被呼叫，config$ 或 authentication$ 就先 error。

要求：

- Application orchestration 必須 catch upstream error。
- Upstream error 也必須讓 consumer 進入 terminal default path。
- 不可讓 Fab 永遠留在 `idle`。
- 不可只在 `.subscribe()` 沒有 error handler，讓錯誤成為 unhandled RxJS error。

### 10. 永久 pending 與資源釋放

要求：

- Mock `pending` 必須真的不 response。
- Client timeout 後應取消 subscription。
- 確認 HttpClient request 被取消或不再能改變 state。
- 不可使用無 timeout 的 `firstValueFrom()` 等待 pending request。
- 若 service/component 有有限生命週期，檢查 subscription cleanup；root singleton 與 app root 也要明確說明其生命週期假設。

### 11. Re-entrancy 與同步 emission

Disabled、cached terminal state、`BehaviorSubject` 都可能同步 emit。

要求：

- 確認同步 emission 不會在欄位尚未初始化完成時觸發 callback。
- 不要在 state observer 裡再次呼叫 `providerInit()` 形成 re-entrant loop。
- Late subscriber 可以立即取得 terminal state，但不能因此重送 HTTP。

## Library 邊界

`FabConfigManagementService` 屬於可重用 library。

允許依賴：

- Angular `HttpClient`
- Angular core DI 的 `@Injectable({ providedIn: 'root' })`
- RxJS
- Fab 自己的 config、parser、types

禁止 import 或 inject：

- Keycloak service
- Application environment file
- Application component
- Application-specific initializer
- Application-specific interceptor

Constructor 應維持：

```ts
constructor(private readonly http: HttpClient) {}
```

不要在 `app.config.ts` 手動 `new FabConfigManagementService()`；除非目標架構確實無法使用 `providedIn: 'root'`。

## Application 初始化順序

Application layer 負責：

```text
取得 Fab application config
  -> enabled 時等待 authentication/token ready
  -> 呼叫 fabConfigManagementService.providerInit(config)
```

參考結構：

```ts
export function nonBlockingProviderInitializerFactory(
  authenticationService: AuthenticationService,
  fabConfigManagementService: FabConfigManagementService,
): () => void {
  return () => {
    applicationFabConfig$
      .pipe(
        switchMap((config) => {
          const authReady$ = config.enabled
            ? authenticationService.initialize()
            : of(true);

          return authReady$.pipe(
            switchMap(() =>
              fabConfigManagementService.providerInit(config),
            ),
          );
        }),
        // 必須依目標架構把 config/auth error 轉成 terminal fallback/default path。
      )
      .subscribe({
        // 不可留下 unhandled error。
      });
  };
}
```

不要直接照抄範例中的 AuthenticationService 或 error handling；先適配目標專案。

## Config Contract

Library 接收完整 Config Center URL，不得自行組合或理解 service/config key path。

```ts
export interface FabConfigManagementConfig {
  url: string;
  enabled: boolean;
  timeoutMs: number;

  // 僅限 POC/dev；production 不需要時移除。
  mode?: 'success' | 'delay' | 'pending' | 'error' | 'invalid';
  delayMs?: number;
}
```

如果 application config 是非同步取得，應在取得後傳入：

```ts
fabConfigManagementService.providerInit(config)
```

不要把非同步 application config 注入 Fab service constructor。

## Authentication 與 Authorization

- 使用目標專案真正的 authentication/token lifecycle。
- Fab service 不得知道 authentication 如何運作。
- 優先沿用既有 authorization interceptor。
- 驗證 Config Center request 的 Authorization header。
- 不得 log token。
- Error message 不得包含 token。
- 若 authentication/config 在 `providerInit()` 前失敗，也必須落入 terminal default path。

## State Model

保留以下狀態：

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

狀態語意：

| State | Evaluation 行為 |
|---|---|
| `idle` | 不 emit |
| `loading` | 不 emit，也不回 consumer default |
| `ready` | Key/type 正確時回遠端值，否則回 consumer default |
| `disabled` | 回 consumer default |
| `fallback` | 回 consumer default |

完整生命週期和初始化結果應分開：

```ts
state$: Observable<FabConfigState>;

providerInit(
  config: FabConfigManagementConfig,
): Observable<FabConfigTerminalState>;
```

- `state$` 可觀察 `idle/loading/ready/disabled/fallback`。
- `providerInit()` 只 emit 有意義的 terminal result：`ready/disabled/fallback`。
- 不要用 `undefined` 當作初始化成功結果。
- 不要讓 `providerInit().pipe(take(1))` 第一個拿到 `loading`。

## Evaluation API

實作：

```ts
getBooleanValue(key: string, defaultValue: boolean): Observable<boolean>;

getNumberValue(key: string, defaultValue: number): Observable<number>;

getStringValue(key: string, defaultValue: string): Observable<string>;

getArrayValue<T>(key: string, defaultValue: T[]): Observable<T[]>;

getObjectValue<T extends object>(
  key: string,
  defaultValue: T,
): Observable<T>;
```

所有 API 必須先 filter `idle/loading`，再 map 成 value。

Default value 屬於每個 consumer，不可在 provider 儲存單一全域 default。

Array/Object 泛型只提供 compile-time contract：

- Runtime 對 array 只能確認 `Array.isArray(value)`。
- Runtime 對 object 只能確認非 null、非 Array、且為 object。
- 除非目標專案有 schema validator，否則不能宣稱已驗證泛型內部 shape。

## Parser 規則

Response 必須是 object，且包含 `data` Array。

Parser 不驗證 `service` 或 `configKey`；resource 已由完整 URL 決定。

Entry：

```ts
{
  fieldId: string;
  dataType: 'boolean' | 'number' | 'string' | 'array' | 'object';
  value: unknown;
}
```

Runtime validation：

| `dataType` | 合法 runtime value |
|---|---|
| `boolean` | `typeof value === 'boolean'` |
| `number` | 有限的 JavaScript number |
| `string` | `typeof value === 'string'` |
| `array` | `Array.isArray(value)` |
| `object` | 非 null object 且不是 Array |

- Response envelope 不合法：進入 `fallback`。
- 單筆 entry 不合法：忽略該 entry，但 provider 可進入 `ready`。
- 被忽略或不存在的 key：evaluation 回 consumer default。

## Error Containment

任何 provider failure 都不能讓 consumer evaluation Observable error，也不能永久停在 `loading`。

必要防護：

1. 使用 RxJS `defer()` 包住 request 建立。
2. `defer()` 必須附中英註解，說明它會把 request-construction 的同步例外轉成 Observable error，交給 `catchError`。
3. HTTP 必須有 timeout。
4. HTTP、timeout、parser error 都要轉成 `fallback` terminal state。
5. Evaluation pipeline 最後加上 `catchError(() => of(defaultValue))` 作為 defense in depth。
6. Initialization 必須 share/replay，避免 duplicate request。
7. Application orchestration 必須處理 config/auth upstream error。
8. 不要用 `EMPTY` 表示初始化結果，避免 `firstValueFrom(EMPTY)` 產生 `EmptyError`。
9. Terminal state 設定後，不得被 late response 覆寫。

## 核心參考實作

以下程式碼是 behavioral spec 與 implementation baseline，不代表目標 Nx workspace 的固定檔案路徑。

AI 必須先適配目標專案的 import alias、library public API、testing convention、logging、config source 與 authentication contract，再進行實作。除非有明確理由，不要弱化這裡的狀態與錯誤保護。

### Types

```ts
export type FabConfigStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'disabled'
  | 'fallback';

export type FabConfigFallbackReason =
  | 'timeout'
  | 'http-error'
  | 'invalid-response'
  | 'unknown';

export type FabConfigDataType =
  | 'boolean'
  | 'number'
  | 'string'
  | 'array'
  | 'object';

export type FabConfig =
  | { dataType: 'boolean'; value: boolean }
  | { dataType: 'number'; value: number }
  | { dataType: 'string'; value: string }
  | { dataType: 'array'; value: unknown[] }
  | { dataType: 'object'; value: Record<string, unknown> };

export type FabConfigState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; configs: ReadonlyMap<string, FabConfig> }
  | { status: 'disabled' }
  | {
      status: 'fallback';
      reason: FabConfigFallbackReason;
      error: unknown;
    };

export type FabConfigTerminalState = Extract<
  FabConfigState,
  { status: 'ready' | 'disabled' | 'fallback' }
>;
```

### Config contract

```ts
export interface FabConfigManagementConfig {
  /** Config Center 完整 URL。 */
  url: string;

  /** false 時不送 HTTP，evaluation 全部使用 consumer default。 */
  enabled: boolean;

  /** Config Center HTTP timeout，單位毫秒。 */
  timeoutMs: number;

  /** 僅供 POC/dev mock 使用；production 可移除。 */
  mode?: 'success' | 'delay' | 'pending' | 'error' | 'invalid';
  delayMs?: number;
}
```

### Parser

```ts
import { FabConfig } from './fab-config-management.types';

export class FabConfigParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FabConfigParseError';
  }
}

export function parseFabConfigResponse(
  response: unknown,
): ReadonlyMap<string, FabConfig> {
  if (!isRecord(response)) {
    throw new FabConfigParseError(
      'Config Center response must be an object.',
    );
  }

  if (!Array.isArray(response['data'])) {
    throw new FabConfigParseError(
      'Config Center data must be an array.',
    );
  }

  const configs = new Map<string, FabConfig>();

  for (const item of response['data']) {
    if (!isRecord(item) || !isNonEmptyString(item['fieldId'])) {
      continue;
    }

    const config = parseConfig(item['dataType'], item['value']);

    if (config) {
      configs.set(item['fieldId'], config);
    }
  }

  return configs;
}

function parseConfig(
  dataType: unknown,
  value: unknown,
): FabConfig | null {
  switch (dataType) {
    case 'boolean':
      return typeof value === 'boolean'
        ? { dataType, value }
        : null;

    case 'number':
      return typeof value === 'number' && Number.isFinite(value)
        ? { dataType, value }
        : null;

    case 'string':
      return typeof value === 'string'
        ? { dataType, value }
        : null;

    case 'array':
      return Array.isArray(value)
        ? { dataType, value }
        : null;

    case 'object':
      return isRecord(value)
        ? { dataType, value }
        : null;

    default:
      return null;
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  );
}
```

### FabConfigManagementService

這份 service reference 包含：

- `providedIn: 'root'`
- Constructor 只依賴 HttpClient
- Single-flight initialization
- 完整 `idle/loading/terminal` state
- `defer()` 同步例外保護
- HTTP timeout
- Parser error → fallback
- Upstream config/auth error 可呼叫 `providerFallback()`
- Evaluation 最後一道 default safeguard
- `getValue()` 在 idle/loading 零 emission

```ts
import {
  HttpClient,
  HttpErrorResponse,
  HttpParams,
} from '@angular/common/http';
import { Injectable } from '@angular/core';
import {
  BehaviorSubject,
  catchError,
  defer,
  filter,
  map,
  Observable,
  of,
  shareReplay,
  tap,
  timeout,
  TimeoutError,
} from 'rxjs';

import { FabConfigManagementConfig } from './fab-config-management.config';
import {
  FabConfigParseError,
  parseFabConfigResponse,
} from './fab-config-management.parser';
import {
  FabConfigDataType,
  FabConfigFallbackReason,
  FabConfigState,
  FabConfigTerminalState,
} from './fab-config-management.types';

@Injectable({ providedIn: 'root' })
export class FabConfigManagementService {
  private readonly stateSubject =
    new BehaviorSubject<FabConfigState>({ status: 'idle' });

  private initialization$?: Observable<FabConfigTerminalState>;

  readonly state$ = this.stateSubject.asObservable();

  constructor(private readonly http: HttpClient) {}

  providerInit(
    config: FabConfigManagementConfig,
  ): Observable<FabConfigTerminalState> {
    if (this.initialization$) {
      return this.initialization$;
    }

    /*
     * defer 讓整個初始化流程在第一次訂閱時才執行。
     * request 建立、config 存取或 operator 建立時同步 throw，
     * 都會被轉成 Observable error 並交給下方 catchError。
     * 否則 state 可能停在 loading，consumer 永遠拿不到 default。
     */
    this.initialization$ = defer(() => {
      if (!config.enabled) {
        const disabledState: FabConfigTerminalState = {
          status: 'disabled',
        };

        this.stateSubject.next(disabledState);
        return of(disabledState);
      }

      this.stateSubject.next({ status: 'loading' });

      return this.http
        .get<unknown>(config.url, {
          params: this.getRequestParams(config),
        })
        .pipe(
          timeout({ first: config.timeoutMs }),
          map((response) => parseFabConfigResponse(response)),
          map(
            (configs): FabConfigTerminalState => ({
              status: 'ready',
              configs,
            }),
          ),
          tap((state) => this.stateSubject.next(state)),
        );
    }).pipe(
      catchError((error: unknown) => {
        const fallbackState = this.createFallbackState(error);
        this.stateSubject.next(fallbackState);
        return of(fallbackState);
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );

    return this.initialization$;
  }

  /**
   * Application config/auth 在 providerInit() 前失敗時使用。
   * 確保 consumer 不會永久停在 idle。
   */
  providerFallback(
    error: unknown,
  ): Observable<FabConfigTerminalState> {
    if (this.initialization$) {
      return this.initialization$;
    }

    const fallbackState = this.createFallbackState(error);
    this.stateSubject.next(fallbackState);

    this.initialization$ = of(fallbackState).pipe(
      shareReplay({ bufferSize: 1, refCount: false }),
    );

    return this.initialization$;
  }

  getBooleanValue(
    key: string,
    defaultValue: boolean,
  ): Observable<boolean> {
    return this.getValue(key, defaultValue, 'boolean');
  }

  getNumberValue(
    key: string,
    defaultValue: number,
  ): Observable<number> {
    return this.getValue(key, defaultValue, 'number');
  }

  getStringValue(
    key: string,
    defaultValue: string,
  ): Observable<string> {
    return this.getValue(key, defaultValue, 'string');
  }

  getArrayValue<T>(
    key: string,
    defaultValue: T[],
  ): Observable<T[]> {
    return this.getValue(key, defaultValue, 'array');
  }

  getObjectValue<T extends object>(
    key: string,
    defaultValue: T,
  ): Observable<T> {
    return this.getValue(key, defaultValue, 'object');
  }

  private getValue<T>(
    key: string,
    defaultValue: T,
    expectedDataType: FabConfigDataType,
  ): Observable<T> {
    return this.state$.pipe(
      // 必須先排除 idle/loading，不能先轉成 default。
      // 否則 take(1) 會在初始化期間提前結束。
      filter(
        (state): state is Exclude<
          FabConfigState,
          { status: 'idle' } | { status: 'loading' }
        > => state.status !== 'idle' && state.status !== 'loading',
      ),
      map((state) => {
        if (state.status !== 'ready') {
          return defaultValue;
        }

        const config = state.configs.get(key);

        if (!config || config.dataType !== expectedDataType) {
          return defaultValue;
        }

        return config.value as T;
      }),
      // Defense in depth：evaluation 不可把 error 傳給 consumer。
      catchError(() => of(defaultValue)),
    );
  }

  private getRequestParams(
    config: FabConfigManagementConfig,
  ): HttpParams {
    let params = new HttpParams();

    if (config.mode) {
      params = params.set('mode', config.mode);
    }

    if (
      config.mode === 'delay' &&
      config.delayMs !== undefined
    ) {
      params = params.set('delayMs', config.delayMs);
    }

    return params;
  }

  private createFallbackState(
    error: unknown,
  ): Extract<FabConfigTerminalState, { status: 'fallback' }> {
    return {
      status: 'fallback',
      reason: this.getFallbackReason(error),
      error,
    };
  }

  private getFallbackReason(
    error: unknown,
  ): FabConfigFallbackReason {
    if (error instanceof TimeoutError) {
      return 'timeout';
    }

    if (error instanceof HttpErrorResponse) {
      return 'http-error';
    }

    if (error instanceof FabConfigParseError) {
      return 'invalid-response';
    }

    return 'unknown';
  }
}
```

### Angular 17 Application Orchestration

這只是 integration skeleton。AI 必須先確認目標專案 authentication initialize 的實際 contract：它可能回傳 Observable、Promise，或只在 complete 時代表 ready。

不要假設多個 initializer 會依註冊順序執行。Config、auth、Fab 應在同一條 pipeline 明確排序。

```ts
import { APP_INITIALIZER, Provider } from '@angular/core';
import {
  catchError,
  Observable,
  of,
  switchMap,
  take,
  throwIfEmpty,
  timeout,
} from 'rxjs';

const CONFIG_RESOLUTION_TIMEOUT_MS = 10_000;
const AUTHENTICATION_READY_TIMEOUT_MS = 10_000;

export function nonBlockingFabInitializerFactory(
  authenticationService: AuthenticationService,
  fabConfigManagementService: FabConfigManagementService,
  applicationFabConfig$: Observable<FabConfigManagementConfig>,
): () => void {
  return () => {
    // 只在 callback 內 subscribe，不把 Observable/Promise return 給 Angular。
    // 原因：若 APP_INITIALIZER 等待 pending config/auth/API，整個 App bootstrap 會被卡住。
    applicationFabConfig$
      .pipe(
        // Config$ 可能 error 或永遠不 emit；first-value timeout 限制最長等待時間。
        timeout({ first: CONFIG_RESOLUTION_TIMEOUT_MS }),

        // 啟動只採用第一份 config，避免後續 emission 重跑 auth/providerInit。
        take(1),

        // 正常 complete 但沒有 value 不會觸發 timeout，所以另外轉成 error。
        throwIfEmpty(
          () => new Error('Fab config completed without a value.'),
        ),

        // Config ready 後才開始判斷 authentication，避免多 initializer 的完成順序競態。
        switchMap((config) => {
          if (!config.enabled) {
            // Disabled 不需要 token 或 HTTP，直接產生 disabled terminal state。
            return fabConfigManagementService.providerInit(config);
          }

          return authenticationService
            .initialize()
            .pipe(
              // Authentication 可能永久 pending，因此需要獨立 watchdog。
              timeout({ first: AUTHENTICATION_READY_TIMEOUT_MS }),

              // 只接受第一個 ready signal，避免 auth 後續 emission 重複初始化。
              take(1),

              // Complete 但沒有 ready signal 不是成功，必須轉入 fallback。
              throwIfEmpty(
                () =>
                  new Error(
                    'Authentication completed without a value.',
                  ),
              ),

              // Auth ready 後才建立 Config Center request，確保 interceptor 已取得 token。
              switchMap(() =>
                fabConfigManagementService.providerInit(config),
              ),
            );
        }),

        // Config/auth 任一 upstream error 都主動切換到 fallback，避免 consumer 永久等待。
        catchError((error: unknown) =>
          fabConfigManagementService.providerFallback(error),
        ),
      )
      // Pipeline 是 cold，必須 subscribe 才會啟動；但 Subscription 不可 return 給 Angular。
      .subscribe({
        // Pipeline 已將預期錯誤轉成 terminal fallback。
        // 若此處仍收到 error，必須交由既有 global logger/error handler，
        // 且不得包含 token 或敏感 config。
        error: (error: unknown) => {
          reportUnexpectedBootstrapError(error);
        },
      });
  };
}

export const FAB_INITIALIZER_PROVIDER: Provider = {
  provide: APP_INITIALIZER,
  useFactory: nonBlockingFabInitializerFactory,
  deps: [
    AuthenticationService,
    FabConfigManagementService,
    APPLICATION_FAB_CONFIG,
  ],
  multi: true,
};
```

注意：

- `APPLICATION_FAB_CONFIG` 只是示意 token 名稱，不代表目標專案必須新增同名 token。
- `reportUnexpectedBootstrapError` 只是示意；應沿用目標專案既有 logger/error handler。
- Config 與 authentication timeout 數值只是示意，必須依目標系統 SLA 設定，並與 Config Center HTTP timeout 分開。
- 若 `authenticationService.initialize()` 只 complete、不 emit，上述 `switchMap` 不會執行；必須依真實 contract 改成在 complete 後接續的寫法。
- 若 authentication 已由既有 initializer 管理，優先整合既有流程，不要建立競爭的第二條初始化鏈。
- Initializer function 必須回傳 `void`，不可把內部 Observable return 給 Angular。

### Consumer 範例

```ts
fabConfigManagementService
  .getBooleanValue('api-gateway-enabled', false)
  .pipe(take(1))
  .subscribe((value) => {
    // 只會在 ready、disabled 或 fallback 後執行。
    apiGatewayEnabled.set(value);
  });
```

## UI Integration

- Angular zoneless 專案使用 signals 或 `AsyncPipe`，不要只在 RxJS subscribe 裡修改普通欄位。
- 顯示目前 provider status。
- Terminal value 尚未 emit 前顯示 waiting。
- Component field 不可預先放 consumer default，否則 UI 會看起來像提前 evaluation。
- 至少保留一個 `take(1)` consumer，驗證核心需求。

```ts
fabConfigManagementService
  .getBooleanValue('api-gateway-enabled', false)
  .pipe(take(1))
  .subscribe((value) => booleanValue.set(value));
```

## 必要測試

使用目標專案既有測試框架。

### 初始化與狀態

- 初始是 `idle`。
- `idle` evaluation 零 emission。
- `loading` evaluation 零 emission。
- `take(1)` 初始化期間拿不到 default。
- `ready` 回遠端值。
- Missing key 回 consumer default。
- Type mismatch 回 consumer default。
- `disabled` 不送 HTTP 並回 default。
- `fallback` 回 default。
- 多次同步或近乎同時呼叫 `providerInit()` 只有一支 request。
- Late subscriber 立即取得 terminal state，但不重送 request。

### 第一發 API 時序與競態

- Config 尚未 ready：不初始化 authentication、不送 Config HTTP。
- Authentication 尚未 ready：不送 Config HTTP。
- Token ready 後才送 Config HTTP。
- 多個 APP_INITIALIZER 不會造成 auth/config race。
- Config$ 被多處訂閱時不重複執行昂貴初始化。
- Timeout 前一毫秒仍不 emit default。
- Timeout 當下只進入一次 fallback。
- Timeout 後的 late response 不得改成 ready。
- Response 先完成後，timeout 不得改成 fallback。
- Pending request timeout 後不再影響 state。
- Upstream config error 不會永久 idle。
- Upstream authentication error 不會永久 idle。
- 不存在 DI circular dependency。

### Failure paths

- HTTP error → fallback。
- Pending 在 timeout 前零 emission。
- Timeout → fallback/default。
- Invalid envelope → fallback。
- Invalid entry → ready，但該 key 回 default。
- HttpClient request setup 同步 throw → fallback/default，`providerInit()` 不拋例外。
- 非預期 evaluation error → consumer default，不 error stream。

### Data types

- Valid boolean。
- Valid finite number。
- Valid string。
- Valid generic array。
- Valid generic object。
- 每一種 dataType 的 invalid runtime value。

### Authentication

- Authentication 完成前沒有 Config request。
- Authorization header 正確。
- Log/error 不包含 token。

### UI

- Terminal state 前顯示 waiting。
- Ready 顯示 remote values。
- Fallback 顯示 defaults。
- Zoneless change detection 可以更新畫面。

## 驗證流程

完成後：

1. 只 format 本次修改檔案。
2. 執行 application TypeScript typecheck。
3. 執行 spec TypeScript typecheck。
4. 執行 Fab focused tests。
5. 執行完整 unit tests（可行時）。
6. 執行 production build。
7. 執行 lint（若有）。
8. 執行 `git diff --check`。
9. 檢查 `git status --short` 與 `git diff`，排除無關修改。
10. 不要 commit。

若 test/build 需要額外權限、網路、憑證或 backend，必須明確回報，並完成其他所有安全驗證。

## 完成報告

最後使用繁體中文回報：

- 目標專案原有架構。
- 新增與修改的檔案。
- Config、authentication、provider initialization 的實際順序。
- 如何避免第一發 API 的 race condition、duplicate request 與 deadlock。
- 如何保證 `idle/loading` 不 emit evaluation value。
- Timeout 與 late response 如何保持 terminal state 穩定。
- Error/fallback 行為。
- 執行過的測試與結果。
- 未驗證項目及原因。
- 目前未提交的 `git status` 摘要。

若仍存在以下任一情況，不可宣稱完成：

- Consumer 可能在 `idle/loading` 提前取得 default。
- Config/auth upstream error 會讓 consumer 永久等待。
- Pending request 沒有 timeout。
- Timeout 後 late response 能覆寫 fallback。
- 多次初始化可能送 duplicate request。
- 存在 authentication/interceptor/Fab circular dependency。
- APP_INITIALIZER 可能造成 bootstrap deadlock。
- 目標專案無法 build。
