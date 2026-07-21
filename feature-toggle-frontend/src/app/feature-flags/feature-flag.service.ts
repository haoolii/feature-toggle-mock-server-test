import { Injectable } from '@angular/core';
import { EvaluationContext, OpenFeature } from '@openfeature/web-sdk';

@Injectable({ providedIn: 'root' })
export class FeatureFlagService {
  private readonly client = OpenFeature.getClient();

  isEnabled(flagKey: string, defaultValue = false): boolean {
    console.log('this.client', this.client.providerStatus)
    return this.client.getBooleanValue(flagKey, defaultValue);
  }

  getString(flagKey: string, defaultValue = ''): string {
    return this.client.getStringValue(flagKey, defaultValue);
  }

  getNumber(flagKey: string, defaultValue = 0): number {
    return this.client.getNumberValue(flagKey, defaultValue);
  }

  setContext(context: EvaluationContext): Promise<void> {
    return OpenFeature.setContext(context);
  }
}
