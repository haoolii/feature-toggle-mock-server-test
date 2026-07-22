export const CONFIG_CENTER_PATH =
  '/api/config-center/FOD/fab-config-management';
export const SUCCESS_DELAY_MS = 500;

const validResponse = {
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
};

export function resolveConfigCenterRequest(url) {
  const mode = url.searchParams.get('mode') ?? 'success';

  switch (mode) {
    case 'success':
      return response(200, validResponse, SUCCESS_DELAY_MS);

    case 'delay': {
      const delayMs = parseDelay(url.searchParams.get('delayMs'));

      if (delayMs === null) {
        return response(400, {
          error: 'Bad Request',
          message: 'delayMs must be a non-negative integer.',
        });
      }

      return response(200, validResponse, delayMs);
    }

    case 'pending':
      return { type: 'pending' };

    case 'error':
      return response(500, {
        error: 'Internal Server Error',
        message: 'Mock Config Center error.',
      });

    case 'invalid':
      return response(200, {
        service: 'FOD',
        configKey: 'fab-config-management',
        data: { invalid: true },
      });

    default:
      return response(400, {
        error: 'Bad Request',
        message: `Unsupported mode "${mode}".`,
      });
  }
}

function response(statusCode, body, delayMs = 0) {
  return { type: 'response', statusCode, body, delayMs };
}

function parseDelay(value) {
  if (value === null || !/^\d+$/.test(value)) {
    return null;
  }

  const delayMs = Number(value);
  return Number.isSafeInteger(delayMs) ? delayMs : null;
}
