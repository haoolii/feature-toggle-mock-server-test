import { HttpClient, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { take } from 'rxjs';

import { FabConfigManagementConfig } from './fab-config-management.config';
import { FabConfigManagementService } from './fab-config-management.service';

describe('FabConfigManagementService', () => {
  const baseConfig: FabConfigManagementConfig = {
    url: 'https://localhost:3443/api/config-center/FOD/fab-config-management',
    enabled: true,
    timeoutMs: 2_000,
    mode: 'success',
  };

  let httpTesting: HttpTestingController;
  let activeConfig: FabConfigManagementConfig;

  afterEach(() => httpTesting?.verify());

  it('does not emit in idle or loading, so take(1) cannot get false early', () => {
    const service = setup();
    const values: boolean[] = [];

    service
      .getBooleanValue('api-gateway-enabled', false)
      .pipe(take(1))
      .subscribe((value) => values.push(value));

    expect(values).toEqual([]);

    service.providerInit(activeConfig).subscribe();
    const request = expectConfigRequest('success');
    expect(values).toEqual([]);

    request.flush(validResponse(true));
    expect(values).toEqual([true]);
  });

  it('returns the remote value when ready', () => {
    const service = setup();
    const values: boolean[] = [];

    service.getBooleanValue('api-gateway-enabled', true).subscribe((value) => values.push(value));
    service.providerInit(activeConfig).subscribe();
    expectConfigRequest('success').flush(validResponse(false));

    expect(values).toEqual([false]);
  });

  it('returns number, string, generic array, and generic object values', () => {
    interface GatewayOptions {
      strategy: string;
    }

    const service = setup();
    const numbers: number[] = [];
    const strings: string[] = [];
    const arrays: string[][] = [];
    const objects: GatewayOptions[] = [];

    service.getNumberValue('retry-count', 0).subscribe((value) => numbers.push(value));
    service.getStringValue('gateway-name', '').subscribe((value) => strings.push(value));
    service.getArrayValue<string>('regions', []).subscribe((value) => arrays.push(value));
    service
      .getObjectValue<GatewayOptions>('options', { strategy: 'fallback' })
      .subscribe((value) => objects.push(value));

    service.providerInit(activeConfig).subscribe();
    expectConfigRequest('success').flush({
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

    expect(numbers).toEqual([3]);
    expect(strings).toEqual(['FAB']);
    expect(arrays).toEqual([['TW', 'JP']]);
    expect(objects).toEqual([{ strategy: 'round-robin' }]);
  });

  it('keeps a delayed request silent until it succeeds', fakeAsync(() => {
    const service = setup({
      mode: 'delay',
      delayMs: 3_000,
      timeoutMs: 5_000,
    });
    const values: boolean[] = [];

    service.getBooleanValue('api-gateway-enabled', false).subscribe((value) => values.push(value));
    service.providerInit(activeConfig).subscribe();

    const request = expectConfigRequest('delay', 3_000);
    tick(3_000);
    expect(values).toEqual([]);

    request.flush(validResponse(true));
    expect(values).toEqual([true]);
  }));

  it('keeps pending silent until timeout and then emits the default', fakeAsync(() => {
    const service = setup({ mode: 'pending' });
    const values: boolean[] = [];

    service
      .getBooleanValue('api-gateway-enabled', false)
      .pipe(take(1))
      .subscribe((value) => values.push(value));
    service.providerInit(activeConfig).subscribe();

    const request = expectConfigRequest('pending');
    tick(1_999);
    expect(values).toEqual([]);

    tick(1);
    expect(values).toEqual([false]);
    expect(request.cancelled).toBe(true);
  }));

  it('uses fallback after an HTTP error', () => {
    const service = setup({ mode: 'error' });
    const values: boolean[] = [];

    service.getBooleanValue('missing', true).subscribe((value) => values.push(value));
    service.providerInit(activeConfig).subscribe();
    expectConfigRequest('error').flush(
      { error: 'failure' },
      { status: 500, statusText: 'Internal Server Error' },
    );

    expect(values).toEqual([true]);
  });

  it('uses fallback when config or authentication fails before providerInit', () => {
    const service = setup();
    const values: boolean[] = [];
    const terminalStates: string[] = [];

    service.getBooleanValue('api-gateway-enabled', false).subscribe((value) => values.push(value));

    service
      .providerFallback(new Error('Upstream initialization failed'))
      .subscribe((state) => terminalStates.push(state.status));

    expect(values).toEqual([false]);
    expect(terminalStates).toEqual(['fallback']);
    httpTesting.expectNone(() => true);
  });

  it('uses fallback when HttpClient throws synchronously', () => {
    const synchronousError = new Error('Synchronous request setup failure');
    const throwingHttp = {
      get: vi.fn(() => {
        throw synchronousError;
      }),
    } as unknown as HttpClient;
    const service = new FabConfigManagementService(throwingHttp);
    const values: boolean[] = [];
    const statuses: string[] = [];

    service.state$.subscribe((state) => statuses.push(state.status));
    service.getBooleanValue('missing', false).subscribe((value) => values.push(value));

    expect(() => service.providerInit(baseConfig).subscribe()).not.toThrow();
    expect(statuses).toEqual(['idle', 'loading', 'fallback']);
    expect(values).toEqual([false]);
  });

  it('uses fallback for an invalid response envelope', () => {
    const service = setup({ mode: 'invalid' });
    const values: boolean[] = [];

    service.getBooleanValue('api-gateway-enabled', false).subscribe((value) => values.push(value));
    service.providerInit(activeConfig).subscribe();
    expectConfigRequest('invalid').flush({
      service: 'FOD',
      configKey: 'fab-config-management',
      data: {},
    });

    expect(values).toEqual([false]);
  });

  it('becomes ready but uses the default for an invalid dataType', () => {
    const service = setup();
    const values: boolean[] = [];
    const statuses: string[] = [];

    service.state$.subscribe((state) => statuses.push(state.status));
    service.getBooleanValue('api-gateway-enabled', true).subscribe((value) => values.push(value));
    service.providerInit(activeConfig).subscribe();
    expectConfigRequest('success').flush({
      service: 'FOD',
      configKey: 'fab-config-management',
      data: [
        {
          fieldId: 'api-gateway-enabled',
          dataType: 'string',
          value: true,
        },
      ],
    });

    expect(statuses).toEqual(['idle', 'loading', 'ready']);
    expect(values).toEqual([true]);
  });

  it('emits the consumer default immediately when disabled', () => {
    const service = setup({ enabled: false });
    const values: boolean[] = [];
    const statuses: string[] = [];
    const terminalStatuses: string[] = [];

    service.state$.subscribe((state) => statuses.push(state.status));
    service.providerInit(activeConfig).subscribe((state) => terminalStatuses.push(state.status));
    service
      .getBooleanValue('api-gateway-enabled', false)
      .pipe(take(1))
      .subscribe((value) => values.push(value));

    expect(values).toEqual([false]);
    expect(statuses).toEqual(['idle', 'disabled']);
    expect(terminalStatuses).toEqual(['disabled']);
    httpTesting.expectNone(() => true);
  });

  it('sends only one request when providerInit is called multiple times', () => {
    const service = setup();
    const first = service.providerInit(activeConfig);
    const second = service.providerInit(activeConfig);
    let completions = 0;

    expect(first).toBe(second);
    first.subscribe(() => completions++);
    second.subscribe(() => completions++);

    const request = expectConfigRequest('success');
    request.flush(validResponse(true));

    expect(completions).toBe(2);
  });

  function setup(overrides: Partial<FabConfigManagementConfig> = {}): FabConfigManagementService {
    activeConfig = { ...baseConfig, ...overrides };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    httpTesting = TestBed.inject(HttpTestingController);
    return TestBed.inject(FabConfigManagementService);
  }

  function expectConfigRequest(mode: string, delayMs?: number) {
    return httpTesting.expectOne(
      (candidate) =>
        candidate.url === 'https://localhost:3443/api/config-center/FOD/fab-config-management' &&
        candidate.params.get('mode') === mode &&
        (delayMs === undefined || candidate.params.get('delayMs') === String(delayMs)),
    );
  }

  function validResponse(value: boolean) {
    return {
      service: 'FOD',
      configKey: 'fab-config-management',
      data: [
        {
          fieldId: 'api-gateway-enabled',
          dataType: 'boolean',
          value,
        },
      ],
    };
  }
});
