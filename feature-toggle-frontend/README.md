# Fab Config Management Frontend

Angular standalone POC，驗證 Fab Config evaluation 在 `idle/loading` 期間保持沉默，只在 terminal state 回遠端值或 consumer default。

## 啟動

先確認 HTTPS mock server 已在 `https://localhost:3443` 啟動：

```powershell
npm.cmd start
```

## 初始化流程

```text
APP_INITIALIZER（回傳 void）
  → application config$：3 秒模擬延遲，5 秒 watchdog
  → Fake Keycloak：1 秒延遲，3 秒 watchdog
  → providerInit(config)
  → Config HTTP：config.timeoutMs
```

任一 config/auth error、never emit 或 empty completion，都會呼叫 `providerFallback()`，不會讓 consumer 永久等待，也不會阻塞 Angular bootstrap。

若 config resolve 為 `enabled: false`，流程會直接呼叫 `providerInit(config)`，將 state 從 `idle` 切換成 `disabled`；不初始化 Fake Keycloak、不送 Config HTTP，evaluation 立即回 consumer default。

## 切換 Mock Mode

在 application config 中選擇：

```ts
mode: 'success';
mode: 'delay';
mode: 'pending';
mode: 'error';
mode: 'invalid';
```

Delay mode 可加入：

```ts
delayMs: 3_000;
```

## 畫面

畫面會顯示：

- Provider status。
- `api-gateway-enabled` boolean。
- `retry-count` number。
- `gateway-name` string。
- `regions` generic string array。
- `options` generic object。

值尚未 emit 時顯示 `Waiting for terminal state…`。畫面使用 Angular signals，因此 zoneless change detection 也能更新。

## 測試

```powershell
npm.cmd test -- --watch=false
npm.cmd run build
```

測試涵蓋 parser、五種資料型別、Fake Keycloak、authorization interceptor、狀態 gating、timeout/fallback、同步 request 例外、上游 authentication never emit、single-flight 與 UI。

完整語意請見 root `docs` 中的架構規格。
