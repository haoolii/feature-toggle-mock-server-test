import {
  EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideAppInitializer,
} from '@angular/core';
import { GoFeatureFlagWebProvider } from '@openfeature/go-feature-flag-web-provider';
import { OpenFeature, ProviderEvents } from '@openfeature/web-sdk';

import {
  FEATURE_FLAG_CONFIG,
  FeatureFlagConfig,
} from './feature-flag.config';

async function setFeatureFlagProviderOnce(
  config: FeatureFlagConfig,
  timeout: number,
): Promise<void> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  let rejectProviderError: (reason: Error) => void;

  const providerError = new Promise<never>((_, reject) => {
    rejectProviderError = reject;
  });
  const errorHandler = (event?: { message?: string }) => {
    const error = new Error(event?.message ?? 'Unknown provider error');
    console.error('Feature flag provider error:', error.message);
    rejectProviderError(error);
  };
  const initializationTimeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(
      () =>
        reject(
          new Error(`Feature flag initialization exceeded ${timeout}ms.`),
        ),
      timeout,
    );
  });

  OpenFeature.addHandler(ProviderEvents.Error, errorHandler);

  try {
    await Promise.race([
      OpenFeature.setProviderAndWait(
        new GoFeatureFlagWebProvider({
          endpoint: config.endpoint,
          apiKey: config.apiKey,
          apiTimeout: timeout,
          maxRetries: 1,
          disableDataCollection: true,
        }),
      ),
      providerError,
      initializationTimeout,
    ]);
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
    OpenFeature.removeHandler(ProviderEvents.Error, errorHandler);
  }
}

async function setFeatureFlagProviderAndWait(
  config: FeatureFlagConfig,
  timeout: number,
  maxAttempts = 3,
): Promise<void> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await setFeatureFlagProviderOnce(config, timeout);
      return;
    } catch (error) {
      if (attempt === maxAttempts) throw error;

      console.warn(
        `Feature flag initialization failed (${attempt}/${maxAttempts}); retrying.`,
        error,
      );
    }
  }
}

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

        try {
          await setFeatureFlagProviderAndWait(featureFlagConfig, timeout);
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
