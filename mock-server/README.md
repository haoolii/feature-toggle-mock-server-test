# Mock Server

零相依套件的 Node.js HTTPS mock server。

## 啟動

需要 Node.js 18+ 與 OpenSSL：

```powershell
cd mock-server
npm start
```

第一次啟動時會在 `certs/` 自動產生 localhost 自簽憑證。測試健康檢查：

```powershell
curl.exe -k https://localhost:3443/health
```

由於是自簽憑證，瀏覽器第一次連線時會顯示安全性警告；僅建議用於本機開發。

## 設定

可透過環境變數調整：

- `PORT`：服務埠，預設 `3443`
- `HOST`：監聽位址，預設 `0.0.0.0`
- `SSL_KEY_PATH`：自訂私鑰路徑
- `SSL_CERT_PATH`：自訂憑證路徑

若設定自訂正式憑證，請同時指定 `SSL_KEY_PATH` 和 `SSL_CERT_PATH`。

目前提供 `GET /health`，其他路徑會回傳 JSON 格式的 `404`，並已開放 CORS。
