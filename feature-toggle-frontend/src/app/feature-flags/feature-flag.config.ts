import { InjectionToken } from '@angular/core';

export interface FeatureFlagConfig {
  endpoint: string;
  apiKey?: string;
  targetingKey: string;
  apiTimeout?: number;
  enabled?: boolean;
}

export const FEATURE_FLAG_CONFIG = new InjectionToken<FeatureFlagConfig>(
  'FEATURE_FLAG_CONFIG',
);

// TODO: Fill in the URL of your GO Feature Flag relay proxy.
export const featureFlagConfig: FeatureFlagConfig = {
  endpoint: 'https://localhost:3443',
  targetingKey: 'anonymous-user',
  apiTimeout: 1_000,
  enabled: false
};
