import assert from 'node:assert/strict';
import test from 'node:test';

import {
  resolveConfigCenterRequest,
  SUCCESS_DELAY_MS,
} from '../src/config-center.js';

const requestUrl = (query = '') =>
  new URL(
    `/api/config-center/FOD/fab-config-management${query}`,
    'https://localhost:3443',
  );

test('success returns the valid config after the demo delay', () => {
  const result = resolveConfigCenterRequest(requestUrl('?mode=success'));

  assert.equal(result.type, 'response');
  assert.equal(result.statusCode, 200);
  assert.equal(result.delayMs, SUCCESS_DELAY_MS);
  assert.deepEqual(result.body, {
    service: 'FOD',
    configKey: 'fab-config-management',
    data: [
      {
        fieldId: 'api-gateway-enabled',
        dataType: 'boolean',
        value: true,
      },
      {
        fieldId: 'retry-count',
        dataType: 'number',
        value: 3,
      },
      {
        fieldId: 'gateway-name',
        dataType: 'string',
        value: 'FAB',
      },
      {
        fieldId: 'regions',
        dataType: 'array',
        value: ['TW', 'JP'],
      },
      {
        fieldId: 'options',
        dataType: 'object',
        value: { strategy: 'round-robin' },
      },
    ],
  });
});

test('delay uses delayMs', () => {
  const result = resolveConfigCenterRequest(
    requestUrl('?mode=delay&delayMs=3000'),
  );

  assert.equal(result.type, 'response');
  assert.equal(result.statusCode, 200);
  assert.equal(result.delayMs, 3_000);
});

test('pending never produces a response description', () => {
  assert.deepEqual(
    resolveConfigCenterRequest(requestUrl('?mode=pending')),
    { type: 'pending' },
  );
});

test('error returns HTTP 500', () => {
  const result = resolveConfigCenterRequest(requestUrl('?mode=error'));

  assert.equal(result.type, 'response');
  assert.equal(result.statusCode, 500);
});

test('invalid returns a malformed envelope', () => {
  const result = resolveConfigCenterRequest(requestUrl('?mode=invalid'));

  assert.equal(result.type, 'response');
  assert.equal(result.statusCode, 200);
  assert.equal(Array.isArray(result.body.data), false);
});

test('delay rejects a missing or invalid delayMs', () => {
  const missing = resolveConfigCenterRequest(requestUrl('?mode=delay'));
  const invalid = resolveConfigCenterRequest(
    requestUrl('?mode=delay&delayMs=-1'),
  );

  assert.equal(missing.statusCode, 400);
  assert.equal(invalid.statusCode, 400);
});
