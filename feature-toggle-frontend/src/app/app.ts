import { JsonPipe } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { take } from 'rxjs';

import { FabConfigManagementService } from './fab-config-management/fab-config-management.service';
import { FabConfigStatus } from './fab-config-management/fab-config-management.types';

interface GatewayOptions {
  strategy: string;
}

@Component({
  selector: 'app-root',
  imports: [JsonPipe, RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  private readonly fabConfigManagementService = inject(FabConfigManagementService);

  protected readonly status = signal<FabConfigStatus>('idle');
  protected readonly booleanValue = signal<boolean | undefined>(undefined);
  protected readonly numberValue = signal<number | undefined>(undefined);
  protected readonly stringValue = signal<string | undefined>(undefined);
  protected readonly arrayValue = signal<string[] | undefined>(undefined);
  protected readonly objectValue = signal<GatewayOptions | undefined>(undefined);

  ngOnInit(): void {
    this.fabConfigManagementService.state$.subscribe((state) => {
      this.status.set(state.status);
    });

    this.fabConfigManagementService
      .getBooleanValue('api-gateway-enabled', false)
      .pipe(take(1))
      .subscribe((value) => {
        alert('booleanValue' + value);
        this.booleanValue.set(value);
        alert(String(value));
      });

    this.fabConfigManagementService
      .getNumberValue('retry-count', 0)
      .pipe(take(1))
      .subscribe((value) => {
        alert('numberValue' + value);
        this.numberValue.set(value);
      });

    this.fabConfigManagementService
      .getStringValue('gateway-name', '')
      .pipe(take(1))
      .subscribe((value) => {
        this.stringValue.set(value);
      });

    this.fabConfigManagementService
      .getArrayValue<string>('regions', [])
      .pipe(take(1))
      .subscribe((value) => {
        this.arrayValue.set(value);
      });

    this.fabConfigManagementService
      .getObjectValue<GatewayOptions>('options', { strategy: 'fallback' })
      .pipe(take(1))
      .subscribe((value) => {
        this.objectValue.set(value);
      });
  }
}
