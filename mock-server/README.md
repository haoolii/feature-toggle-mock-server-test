# Mock Server

零相依套件的 Node.js HTTPS mock server。

## 啟動

需要 Node.js 18+ 與 OpenSSL：

```powershell
cd mock-server
npm start
```

第一次啟動時會在 `certs/` 自動產生 localhost 自簽憑證。

## 模擬回應延遲

使用 `--delay` 設定 `POST /v1/allflags` 的回應狀態：

```powershell
# 0.1 秒
npm start -- --delay=0.1s

# 1 秒
npm start -- --delay=1s

# 5 秒
npm start -- --delay=5s

# 30 秒
npm start -- --delay=30s

# 永遠 pending，不送出 response
npm start -- --delay=pending
```

未指定參數時使用 `0s`，立即回應。每次切換狀態前，請先停止目前的 server，再重新啟動。

`pending` 只會讓 `/v1/allflags` 保持等待，`GET /health` 仍會正常回應。

## 模擬 HTTP 狀態

使用 `--status` 控制 `POST /v1/allflags` 的 HTTP 狀態碼：

```powershell
# 正常回應（預設）
npm start -- --status=200

# 模擬 Bad Request
npm start -- --status=400

# 模擬 Internal Server Error
npm start -- --status=500
```

`--status` 可以和 `--delay` 同時使用，例如延遲 1 秒後回傳 500：

```powershell
npm start -- --delay=1s --status=500
```

支援的狀態碼為 `200`、`400`、`500`。`GET /health` 不受此參數影響，仍會回傳 200。

## API

- `GET /health`：健康檢查
- `POST /v1/allflags`：回傳 `demo-feature: true` 的 GO Feature Flag 模擬資料

Request 範例：

```json
{
  "evaluationContext": {
    "key": "anonymous-user"
  }
}
```

## 環境變數

- `PORT`：服務埠，預設 `3443`
- `HOST`：監聽位址，預設 `0.0.0.0`
- `SSL_KEY_PATH`：自訂私鑰路徑
- `SSL_CERT_PATH`：自訂憑證路徑

自簽憑證僅建議用於本機開發。
