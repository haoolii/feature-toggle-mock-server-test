import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { FeatureFlagService } from './feature-flags/feature-flag.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  private readonly featureFlags = inject(FeatureFlagService);

  protected readonly flagKey = 'demo-feature';
  protected readonly isFeatureEnabled = this.featureFlags.isEnabled(
    this.flagKey,
    false,
  );

  protected showFeatureFlag(): void {
    const enabled = this.featureFlags.isEnabled(this.flagKey, false);
    alert(`${this.flagKey}: ${enabled}`);
  }
}
