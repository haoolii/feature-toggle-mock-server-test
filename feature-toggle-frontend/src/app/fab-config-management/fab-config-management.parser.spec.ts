import { FabConfigParseError, parseFabConfigResponse } from './fab-config-management.parser';

describe('parseFabConfigResponse', () => {
  const parse = (response: unknown) => parseFabConfigResponse(response);

  it('parses valid boolean flags', () => {
    const configs = parse({
      service: 'FOD',
      configKey: 'fab-config-management',
      data: [
        {
          fieldId: 'api-gateway-enabled',
          dataType: 'boolean',
          value: true,
        },
      ],
    });

    expect(configs.get('api-gateway-enabled')).toEqual({
      dataType: 'boolean',
      value: true,
    });
  });

  it('parses number, string, array, and object configs', () => {
    const configs = parse({
      service: 'FOD',
      configKey: 'fab-config-management',
      data: [
        { fieldId: 'retry-count', dataType: 'number', value: 3 },
        { fieldId: 'gateway-name', dataType: 'string', value: 'FAB' },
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

    expect(configs.get('retry-count')).toEqual({
      dataType: 'number',
      value: 3,
    });
    expect(configs.get('gateway-name')).toEqual({
      dataType: 'string',
      value: 'FAB',
    });
    expect(configs.get('regions')).toEqual({
      dataType: 'array',
      value: ['TW', 'JP'],
    });
    expect(configs.get('options')).toEqual({
      dataType: 'object',
      value: { strategy: 'round-robin' },
    });
  });

  it.each([
    ['response', null],
    ['data', { service: 'FOD', configKey: 'fab-config-management', data: {} }],
  ])('rejects an invalid %s envelope field', (_field, response) => {
    expect(() => parse(response)).toThrow(FabConfigParseError);
  });

  it('does not bind parsing to service or configKey', () => {
    const configs = parse({
      service: 'OTHER',
      configKey: 'other-config',
      data: [
        {
          fieldId: 'api-gateway-enabled',
          dataType: 'boolean',
          value: true,
        },
      ],
    });

    expect(configs.get('api-gateway-enabled')).toEqual({
      dataType: 'boolean',
      value: true,
    });
  });

  it('ignores entries with an invalid dataType or value type', () => {
    const configs = parse({
      service: 'FOD',
      configKey: 'fab-config-management',
      data: [
        {
          fieldId: 'wrong-data-type',
          dataType: 'string',
          value: true,
        },
        {
          fieldId: 'wrong-value-type',
          dataType: 'boolean',
          value: 'true',
        },
      ],
    });

    expect(configs.size).toBe(0);
  });

  it('rejects invalid runtime values for each supported dataType', () => {
    const configs = parse({
      service: 'FOD',
      configKey: 'fab-config-management',
      data: [
        { fieldId: 'number', dataType: 'number', value: '3' },
        { fieldId: 'string', dataType: 'string', value: 3 },
        { fieldId: 'array', dataType: 'array', value: {} },
        { fieldId: 'object', dataType: 'object', value: [] },
      ],
    });

    expect(configs.size).toBe(0);
  });
});
