import { existsSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const rootDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const certDirectory = path.join(rootDirectory, 'certs');
const keyPath = path.join(certDirectory, 'localhost-key.pem');
const certPath = path.join(certDirectory, 'localhost.pem');

if (existsSync(keyPath) && existsSync(certPath)) {
  process.exit(0);
}

mkdirSync(certDirectory, { recursive: true });

const result = spawnSync(
  'openssl',
  [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
    '-keyout', keyPath,
    '-out', certPath,
    '-days', '3650',
    '-subj', '/CN=localhost',
    '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1',
  ],
  { stdio: 'inherit' },
);

if (result.error?.code === 'ENOENT') {
  console.error('OpenSSL was not found. Install OpenSSL or provide SSL_KEY_PATH and SSL_CERT_PATH.');
  process.exit(1);
}

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

console.log(`Generated a self-signed development certificate in ${certDirectory}`);
