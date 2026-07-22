import https from 'node:https';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  CONFIG_CENTER_PATH,
  resolveConfigCenterRequest,
} from './config-center.js';

const rootDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const port = Number.parseInt(process.env.PORT ?? '3443', 10);
const host = process.env.HOST ?? '0.0.0.0';
const keyPath =
  process.env.SSL_KEY_PATH ??
  path.join(rootDirectory, 'certs', 'localhost-key.pem');
const certPath =
  process.env.SSL_CERT_PATH ??
  path.join(rootDirectory, 'certs', 'localhost.pem');

const sendJson = (response, statusCode, body) => {
  response.writeHead(statusCode, {
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Origin': '*',
    'Content-Type': 'application/json; charset=utf-8',
  });
  response.end(JSON.stringify(body));
};

const server = https.createServer(
  {
    key: readFileSync(keyPath),
    cert: readFileSync(certPath),
  },
  async (request, response) => {
    if (request.method === 'OPTIONS') {
      response.writeHead(204, {
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Origin': '*',
      });
      response.end();
      return;
    }

    const url = new URL(
      request.url ?? '/',
      `https://${request.headers.host ?? 'localhost'}`,
    );

    if (request.method === 'GET' && url.pathname === '/health') {
      sendJson(response, 200, { status: 'ok' });
      return;
    }

    if (request.method === 'GET' && url.pathname === CONFIG_CENTER_PATH) {
      if (
        request.headers.authorization !==
        'Bearer fake-keycloak-access-token'
      ) {
        sendJson(response, 401, {
          error: 'Unauthorized',
          message: 'Expected the Fake Keycloak bearer token.',
        });
        return;
      }

      const result = resolveConfigCenterRequest(url);

      if (result.type === 'pending') {
        console.log(`${request.method} ${url.pathname} is pending indefinitely.`);
        return;
      }

      if (result.delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, result.delayMs));
      }

      sendJson(response, result.statusCode, result.body);
      return;
    }

    sendJson(response, 404, {
      error: 'Not Found',
      method: request.method,
      path: url.pathname,
    });
  },
);

server.listen(port, host, () => {
  console.log(`Mock server listening on https://localhost:${port}`);
  console.log(`GET ${CONFIG_CENTER_PATH}`);
});

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
