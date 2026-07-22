import { FabConfig } from './fab-config-management.types';

/** Response envelope 無法解析時拋出的錯誤。 / Error thrown when the response envelope cannot be parsed. */
export class FabConfigParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FabConfigParseError';
  }
}

/**
 * 驗證 data Array 並將合法 entry 轉成內部 Map；不合法的單筆 entry 會被忽略。
 * Validates the data array and maps valid entries; invalid individual entries are ignored.
 *
 * service/configKey 由完整 request URL 決定，因此此 parser 不綁定或驗證它們。
 * service/configKey are selected by the full request URL, so this parser does not bind to them.
 */
export function parseFabConfigResponse(response: unknown): ReadonlyMap<string, FabConfig> {
  if (!isRecord(response)) {
    throw new FabConfigParseError('Config Center response must be an object.');
  }

  if (!Array.isArray(response['data'])) {
    throw new FabConfigParseError('Config Center data must be an array.');
  }

  const configs = new Map<string, FabConfig>();

  for (const item of response['data']) {
    if (!isRecord(item) || !isNonEmptyString(item['fieldId'])) {
      continue;
    }

    const config = parseConfig(item['dataType'], item['value']);

    if (config) {
      configs.set(item['fieldId'], config);
    }
  }

  return configs;
}

/**
 * 只接受 dataType 與 runtime value 相符的資料。
 * Accepts a value only when its runtime shape matches dataType.
 */
function parseConfig(dataType: unknown, value: unknown): FabConfig | null {
  switch (dataType) {
    case 'boolean':
      return typeof value === 'boolean' ? { dataType, value } : null;

    case 'number':
      return typeof value === 'number' && Number.isFinite(value) ? { dataType, value } : null;

    case 'string':
      return typeof value === 'string' ? { dataType, value } : null;

    case 'array':
      return Array.isArray(value) ? { dataType, value } : null;

    case 'object':
      return isRecord(value) ? { dataType, value } : null;

    default:
      return null;
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
