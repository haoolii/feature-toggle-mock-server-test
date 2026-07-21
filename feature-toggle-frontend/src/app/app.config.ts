import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';

import { routes } from './app.routes';
import { featureFlagConfig } from './feature-flags/feature-flag.config';
import { provideFeatureFlags } from './feature-flags/feature-flag.provider';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideFeatureFlags(featureFlagConfig),
  ]
};
