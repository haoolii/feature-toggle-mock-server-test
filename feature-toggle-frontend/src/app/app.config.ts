import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  APP_INITIALIZER,
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { delay, of, switchMap } from 'rxjs';

import { authorizationInterceptor } from './auth/authorization.interceptor';
import { FakeKeycloakService } from './auth/fake-keycloak.service';
import { FabConfigManagementConfig } from './fab-config-management/fab-config-management.config';
import { FabConfigManagementService } from './fab-config-management/fab-config-management.service';
import { routes } from './app.routes';

export const fabConfigManagementConfig$ = of<FabConfigManagementConfig>({
  url: 'https://localhost:3443/api/config-center/FOD/fab-config-management',
  enabled: true,
  timeoutMs: 5_000,
  mode: 'invalid',
}).pipe(delay(1_000));

export function nonBlockingProviderInitializerFactory(
  fakeKeycloakService: FakeKeycloakService,
  fabConfigManagementService: FabConfigManagementService,
): () => void {
  return () => {
    fabConfigManagementConfig$
      .pipe(
        switchMap((config) => {
          const authenticationReady$ = config.enabled
            ? fakeKeycloakService.initialize()
            : of(undefined);

          return authenticationReady$.pipe(
            switchMap(() => fabConfigManagementService.providerInit(config)),
          );
        }),
      )
      .subscribe();
  };
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withInterceptors([authorizationInterceptor])),
    {
      provide: APP_INITIALIZER,
      useFactory: nonBlockingProviderInitializerFactory,
      deps: [FakeKeycloakService, FabConfigManagementService],
      multi: true,
    },
  ],
};
