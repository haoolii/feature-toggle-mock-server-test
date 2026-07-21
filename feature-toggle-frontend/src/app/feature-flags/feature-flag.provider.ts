import {
  EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideAppInitializer,
} from '@angular/core';
import { GoFeatureFlagWebProvider } from '@openfeature/go-feature-flag-web-provider';
import { OpenFeature } from '@openfeature/web-sdk';
import {
  firstValueFrom,
  from,
  race,
  switchMap,
  throwError,
  timer,
} from 'rxjs';

import {
  FEATURE_FLAG_CONFIG,
  FeatureFlagConfig,
} from './feature-flag.config';

export function provideFeatureFlags(
  config: FeatureFlagConfig,
): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: FEATURE_FLAG_CONFIG, useValue: config },
    provideAppInitializer(() => {
      void (async () => {
        const featureFlagConfig = inject(FEATURE_FLAG_CONFIG);

        if (!featureFlagConfig.endpoint.trim()) {
          console.warn(
            'Feature flag provider was not initialized because its endpoint is empty.',
          );
          return;
        }

        // if (!featureFlagConfig.enabled) return;

        await OpenFeature.setContext({
          targetingKey: featureFlagConfig.targetingKey,
        });

        const timeout = featureFlagConfig.apiTimeout ?? 10_000;

        const providerInitialization = OpenFeature.setProviderAndWait(
          new GoFeatureFlagWebProvider({
            endpoint: featureFlagConfig.endpoint,
            apiKey: featureFlagConfig.apiKey,
            apiTimeout: timeout,
            maxRetries: 3,
            disableDataCollection: true,
          }),
        );

        try {
          const providerInitialization$ = from(providerInitialization);
          const initializationTimeout$ = timer(timeout).pipe(
            switchMap(() =>
              throwError(
                () =>
                  new Error(
                    `Feature flag initialization exceeded ${timeout}ms.`,
                  ),
              ),
            ),
          );

          await firstValueFrom(
            race(providerInitialization$, initializationTimeout$),
          );
        } catch (error) {
          console.warn(
            'Feature flag provider initialization failed; using default values.',
            error,
          );
        }
      })();
    }),
  ]);
}
