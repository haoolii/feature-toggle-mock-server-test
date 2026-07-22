# Feature Toggle Playground

Angular Fab Config Management POC，用來驗證 consumer 在初始化期間呼叫：

```ts
getBooleanValue('api-gateway-enabled', false)
  .pipe(take(1))
```

不會提前取得 `false`。

## 專案組成

- `feature-toggle-frontend`：Angular standalone application、Fake Keycloak、authorization interceptor、Fab Config service 與測試。
- `mock-server`：HTTPS Config Center mock，提供 success、delay、pending、error、invalid modes。
- `docs`：Fab Config 的架構、狀態、錯誤與 race/deadlock 規格。
- Migration prompt：將功能安全移植到複雜 Angular 17 Nx monorepo 的完整中文 prompt。

## 核心語意

| State | Evaluation |
|---|---|
| `idle` | 不 emit |
| `loading` | 不 emit |
| `ready` | 回遠端值；key/type 不符回 consumer default |
| `disabled` | 回 consumer default |
| `fallback` | 回 consumer default |

Application config、authentication 與 Config HTTP 都有獨立 timeout/fallback。Angular initializer 回傳 `void`，因此 pending 流程不會阻塞 App bootstrap。

## 啟動

先啟動 mock server：

```powershell
cd mock-server
npm.cmd start
```

再啟動 Angular：

```powershell
cd feature-toggle-frontend
npm.cmd start
```

Mock server 使用本機自簽憑證。瀏覽器若拒絕憑證，先開啟 `https://localhost:3443/health` 並允許本機憑證。

## 文件

- [完整架構與行為規格](docs/fab-config-management.md)
- [安全移植 Prompt](FAB_CONFIG_MANAGEMENT_MIGRATION_PROMPT.md)
- [Frontend 操作說明](feature-toggle-frontend/README.md)
- [Mock Server 操作說明](mock-server/README.md)

## 驗證

```powershell
cd feature-toggle-frontend
npm.cmd test -- --watch=false
npm.cmd run build

cd ..\mock-server
npm.cmd test
```

本 POC 的修改保留在 working tree，不會自動 commit。
