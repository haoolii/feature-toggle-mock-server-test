import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  APP_INITIALIZER,
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { catchError, delay, of, switchMap, take, throwIfEmpty, timeout } from 'rxjs';

import { authorizationInterceptor } from './auth/authorization.interceptor';
import { FakeKeycloakService } from './auth/fake-keycloak.service';
import { FabConfigManagementConfig } from './fab-config-management/fab-config-management.config';
import { FabConfigManagementService } from './fab-config-management/fab-config-management.service';
import { routes } from './app.routes';

export const FAB_CONFIG_SIMULATED_DELAY_MS = 3_000;
export const FAB_CONFIG_RESOLUTION_TIMEOUT_MS = 5_000;
export const FAB_AUTHENTICATION_TIMEOUT_MS = 3_000;

export const fabConfigManagementConfig$ = of<FabConfigManagementConfig>({
  url: 'https://localhost:3443/api/config-center/FOD/fab-config-management',
  enabled: true,
  timeoutMs: 5_000,
  mode: 'success',
}).pipe(delay(FAB_CONFIG_SIMULATED_DELAY_MS));

export function nonBlockingProviderInitializerFactory(
  fakeKeycloakService: FakeKeycloakService,
  fabConfigManagementService: FabConfigManagementService,
): () => void {
  return () => {
    // 只在 callback 內 subscribe，不把 Observable/Promise return 給 Angular。
    // Subscribe inside the callback without returning the Observable/Promise to Angular.
    // 原因：APP_INITIALIZER 若等待 pending config/auth/API，整個 App bootstrap 也會被卡住。
    // Why: returning a pending task would make APP_INITIALIZER block the entire application bootstrap.
    fabConfigManagementConfig$
      .pipe(
        // Config$ 可能 error 或永遠不 emit；first-value timeout 確保它有結束等待的上限。
        // Config$ may error or never emit; a first-value timeout puts an upper bound on the wait.
        timeout({ first: FAB_CONFIG_RESOLUTION_TIMEOUT_MS }),

        // 啟動只採用第一份 config，避免 config$ 後續 emission 重跑 auth 與 providerInit。
        // Startup consumes one config only, preventing later emissions from rerunning auth/providerInit.
        take(1),

        // Observable 也可能正常 complete 卻沒有 value；這不會觸發 timeout，必須另外轉成 error。
        // An Observable may complete without a value; timeout does not cover that, so convert it to an error.
        throwIfEmpty(() => new Error('Fab application config completed without a value.')),

        // Config ready 後才決定是否需要 authentication，明確避免不同 initializer 之間的競態。
        // Decide whether auth is required only after config is ready, avoiding races across initializers.
        switchMap((config) => {
          // Disabled 不需要 token 或 HTTP；直接交由 providerInit 產生 disabled terminal state。
          // Disabled mode needs neither token nor HTTP; providerInit will produce the disabled terminal state.
          if (!config.enabled) {
            return fabConfigManagementService.providerInit(config);
          }

          // 只有 authenticationReady$ emit 後才建立 Config Center request，確保 interceptor 已取得 token。
          // Create the Config Center request only after auth emits, ensuring the interceptor can read the token.
          return fakeKeycloakService.initialize().pipe(
            // Authentication 也可能永遠 pending，因此需要獨立 watchdog。
            // Authentication may also remain pending forever, so it needs an independent watchdog.
            timeout({ first: FAB_AUTHENTICATION_TIMEOUT_MS }),

            // 只接受第一個 ready signal，避免 auth stream 後續 emission 重複觸發初始化。
            // Consume the first ready signal only, preventing repeated provider initialization.
            take(1),

            // Auth 若 complete 但沒 emit，代表沒有可確認的 ready signal，應進入 fallback。
            // Completion without a ready signal is not success and must enter fallback.
            throwIfEmpty(
              () => new Error('Authentication initialization completed without a value.'),
            ),
            switchMap(() => fabConfigManagementService.providerInit(config)),
          );
        }),
        // 捕捉 config/auth/provider chain 的任何上游錯誤，主動把 idle/loading 轉成 fallback。
        // Catch every upstream config/auth/provider-chain failure and force idle/loading into fallback.
        // 如此 flag consumer 會收到自己的 default，而不是永遠等待或收到 error notification。
        // Consumers then receive their own defaults instead of waiting forever or receiving an error notification.
        catchError((error: unknown) => fabConfigManagementService.providerFallback(error)),
      )
      // RxJS pipeline 是 cold；必須 subscribe 才會開始，但 subscribe 的結果不可 return 給 Angular。
      // The RxJS pipeline is cold and needs a subscription, but that subscription must not be returned to Angular.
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
