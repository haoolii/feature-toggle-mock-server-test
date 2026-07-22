import { fakeAsync, tick } from '@angular/core/testing';
import { map, NEVER, Observable, of, timer } from 'rxjs';

import {
  FAB_AUTHENTICATION_TIMEOUT_MS,
  FAB_CONFIG_SIMULATED_DELAY_MS,
  nonBlockingProviderInitializerFactory,
} from './app.config';
import { FakeKeycloakService } from './auth/fake-keycloak.service';
import { FabConfigManagementService } from './fab-config-management/fab-config-management.service';

describe('nonBlockingProviderInitializerFactory', () => {
  it('waits for async config and authentication without blocking bootstrap', fakeAsync(() => {
    const fakeKeycloak = {
      initialize: vi.fn((): Observable<void> => timer(1_000).pipe(map(() => undefined))),
    } as unknown as FakeKeycloakService;
    const providerInit = vi.fn(() => of(undefined));
    const providerFallback = vi.fn(() => of(undefined));
    const fabConfig = {
      providerInit,
      providerFallback,
    } as unknown as FabConfigManagementService;
    const initializer = nonBlockingProviderInitializerFactory(fakeKeycloak, fabConfig);

    expect(initializer()).toBeUndefined();
    expect(fakeKeycloak.initialize).not.toHaveBeenCalled();

    tick(FAB_CONFIG_SIMULATED_DELAY_MS - 1);
    expect(fakeKeycloak.initialize).not.toHaveBeenCalled();
    expect(providerInit).not.toHaveBeenCalled();

    tick(1);
    expect(fakeKeycloak.initialize).toHaveBeenCalledOnce();
    expect(providerInit).not.toHaveBeenCalled();

    tick(999);
    expect(providerInit).not.toHaveBeenCalled();

    tick(1);
    expect(providerInit).toHaveBeenCalledOnce();
    expect(providerInit).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://localhost:3443/api/config-center/FOD/fab-config-management',
        enabled: true,
        timeoutMs: 5_000,
      }),
    );
    expect(providerFallback).not.toHaveBeenCalled();
  }));

  it('falls back when authentication never emits without blocking bootstrap', fakeAsync(() => {
    const fakeKeycloak = {
      initialize: vi.fn(() => NEVER),
    } as unknown as FakeKeycloakService;
    const providerInit = vi.fn(() => of(undefined));
    const providerFallback = vi.fn(() => of(undefined));
    const fabConfig = {
      providerInit,
      providerFallback,
    } as unknown as FabConfigManagementService;
    const initializer = nonBlockingProviderInitializerFactory(fakeKeycloak, fabConfig);

    expect(initializer()).toBeUndefined();

    tick(FAB_CONFIG_SIMULATED_DELAY_MS);
    expect(fakeKeycloak.initialize).toHaveBeenCalledOnce();

    tick(FAB_AUTHENTICATION_TIMEOUT_MS - 1);
    expect(providerInit).not.toHaveBeenCalled();
    expect(providerFallback).not.toHaveBeenCalled();

    tick(1);
    expect(providerInit).not.toHaveBeenCalled();
    expect(providerFallback).toHaveBeenCalledOnce();
  }));
});
