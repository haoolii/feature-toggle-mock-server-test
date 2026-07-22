import { fakeAsync, tick } from '@angular/core/testing';
import { map, Observable, of, timer } from 'rxjs';

import { nonBlockingProviderInitializerFactory } from './app.config';
import { FakeKeycloakService } from './auth/fake-keycloak.service';
import { FabConfigManagementService } from './fab-config-management/fab-config-management.service';

describe('nonBlockingProviderInitializerFactory', () => {
  it('waits for async config and authentication without blocking bootstrap', fakeAsync(() => {
    const fakeKeycloak = {
      initialize: vi.fn((): Observable<void> => timer(1_000).pipe(map(() => undefined))),
    } as unknown as FakeKeycloakService;
    const providerInit = vi.fn(() => of(undefined));
    const fabConfig = {
      providerInit,
    } as unknown as FabConfigManagementService;
    const initializer = nonBlockingProviderInitializerFactory(fakeKeycloak, fabConfig);

    expect(initializer()).toBeUndefined();
    expect(fakeKeycloak.initialize).not.toHaveBeenCalled();

    tick(999);
    expect(fakeKeycloak.initialize).not.toHaveBeenCalled();
    expect(providerInit).not.toHaveBeenCalled();

    tick(1);
    expect(fakeKeycloak.initialize).toHaveBeenCalledOnce();
    expect(providerInit).not.toHaveBeenCalled();

    tick(999);
    expect(providerInit).not.toHaveBeenCalled();

    tick(1);
    expect(providerInit).toHaveBeenCalledOnce();
    expect(providerInit).toHaveBeenCalledWith({
      url: 'https://localhost:3443/api/config-center/FOD/fab-config-management',
      enabled: true,
      timeoutMs: 5_000,
      mode: 'success',
    });
  }));
});
