# Config Center Mock Server

Dependency-free Node.js HTTPS mock server，用來驗證 Fab Config Management。

## 啟動

需要 Node.js 18+ 與 OpenSSL：

```powershell
npm.cmd start
```

`prestart` 會產生 localhost 自簽憑證，server 預設啟動於：

```text
https://localhost:3443
```

Health check：

```http
GET /health
```

## Config Center API

```http
GET /api/config-center/FOD/fab-config-management?mode=success
Authorization: Bearer fake-keycloak-access-token
```

未帶正確 Bearer token 時回 HTTP 401。

### Modes

```http
GET /api/config-center/FOD/fab-config-management?mode=success
GET /api/config-center/FOD/fab-config-management?mode=delay&delayMs=3000
GET /api/config-center/FOD/fab-config-management?mode=pending
GET /api/config-center/FOD/fab-config-management?mode=error
GET /api/config-center/FOD/fab-config-management?mode=invalid
```

| Mode | Response |
|---|---|
| `success` | 約 500ms 後 HTTP 200 與五種合法資料型別 |
| `delay` | `delayMs` 後 HTTP 200 |
| `pending` | 保持 HTTP pending，永不呼叫 response end |
| `error` | HTTP 500 |
| `invalid` | HTTP 200，但 `data` 不是 Array |

`delayMs` 必須是非負整數，否則回 HTTP 400。

## Success Response

```json
{
  "service": "FOD",
  "configKey": "fab-config-management",
  "data": [
    {
      "fieldId": "api-gateway-enabled",
      "dataType": "boolean",
      "value": true
    },
    {
      "fieldId": "retry-count",
      "dataType": "number",
      "value": 3
    },
    {
      "fieldId": "gateway-name",
      "dataType": "string",
      "value": "FAB"
    },
    {
      "fieldId": "regions",
      "dataType": "array",
      "value": ["TW", "JP"]
    },
    {
      "fieldId": "options",
      "dataType": "object",
      "value": {
        "strategy": "round-robin"
      }
    }
  ]
}
```

## 測試

```powershell
npm.cmd test
```

Node test runner 會驗證 success、delay、pending、error、invalid 與 invalid delay。

## Environment Variables

- `PORT`：預設 `3443`。
- `HOST`：預設 `0.0.0.0`。
- `SSL_KEY_PATH`：自訂 private key。
- `SSL_CERT_PATH`：自訂 certificate。
