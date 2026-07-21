import https from 'node:https';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const rootDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number.parseInt(process.env.PORT ?? '3443', 10);
const host = process.env.HOST ?? '0.0.0.0';
const keyPath = process.env.SSL_KEY_PATH ?? path.join(rootDirectory, 'certs', 'localhost-key.pem');
const certPath = process.env.SSL_CERT_PATH ?? path.join(rootDirectory, 'certs', 'localhost.pem');
const delayModes = new Map([
  ['0s', 0],
  ['0.1s', 100],
  ['1s', 1_000],
  ['5s', 5_000],
  ['30s', 30_000],
  ['pending', null],
  ['always-pending', null],
]);

const delayArgument = process.argv
  .slice(2)
  .find((argument) => argument.startsWith('--delay='));
const delayMode = delayArgument?.slice('--delay='.length) ?? '0s';
const statusArgument = process.argv
  .slice(2)
  .find((argument) => argument.startsWith('--status='));
const statusCode = Number.parseInt(statusArgument?.slice('--status='.length) ?? '200', 10);
const supportedStatusCodes = new Set([200, 400, 500]);

if (!delayModes.has(delayMode)) {
  console.error(
    `Invalid delay "${delayMode}". Supported values: 0s, 0.1s, 1s, 5s, 30s, pending.`,
  );
  process.exit(1);
}

if (!supportedStatusCodes.has(statusCode)) {
  console.error(
    `Invalid status "${statusArgument?.slice('--status='.length)}". Supported values: 200, 400, 500.`,
  );
  process.exit(1);
}

const responseDelay = delayModes.get(delayMode);

const sendJson = (response, statusCode, body) => {
  response.writeHead(statusCode, {
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Origin': '*',
    'Content-Type': 'application/json; charset=utf-8',
  });
  response.end(JSON.stringify(body));
};

const readJsonBody = async (request) => {
  const chunks = [];

  for await (const chunk of request) {
    chunks.push(chunk);
  }

  const body = Buffer.concat(chunks).toString('utf8');
  return body ? JSON.parse(body) : {};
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
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Origin': '*',
      });
      response.end();
      return;
    }

    const url = new URL(request.url ?? '/', `https://${request.headers.host ?? 'localhost'}`);

    if (request.method === 'GET' && url.pathname === '/health') {
      sendJson(response, 200, { status: 'ok' });
      return;
    }

    if (request.method === 'POST' && url.pathname === '/v1/allflags') {
      try {
        await readJsonBody(request);
      } catch {
        sendJson(response, 400, { error: 'Invalid JSON body' });
        return;
      }

      if (responseDelay === null) {
        console.log('POST /v1/allflags is pending indefinitely.');
        return;
      }

      if (responseDelay > 0) {
        await new Promise((resolve) => setTimeout(resolve, responseDelay));
      }

      if (statusCode === 400) {
        sendJson(response, 400, {
          error: 'Bad Request',
          message: 'Mock 400 response',
        });
        return;
      }

      if (statusCode === 500) {
        sendJson(response, 500, {
          error: 'Internal Server Error',
          message: 'Mock 500 response',
        });
        return;
      }

      sendJson(response, 200, {
        valid: true,
        flags: {
          'demo-feature': {
            value: true,
            variationType: 'enabled',
            reason: 'STATIC',
            failed: false,
            trackEvents: false,
            version: '1',
            metadata: {},
            cacheable: true,
          },
        },
      });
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
  console.log(`POST /v1/allflags delay mode: ${delayMode}`);
  console.log(`POST /v1/allflags status: ${statusCode}`);
});

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
