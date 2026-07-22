import { Injectable } from '@angular/core';
import { BehaviorSubject, map, Observable, shareReplay, tap, timer } from 'rxjs';

export const FAKE_KEYCLOAK_ACCESS_TOKEN = 'fake-keycloak-access-token';
export const FAKE_KEYCLOAK_INITIALIZATION_DELAY_MS = 1_000;

@Injectable({ providedIn: 'root' })
export class FakeKeycloakService {
  private readonly tokenSubject = new BehaviorSubject<string | null>(null);
  private initialization$?: Observable<void>;

  initialize(): Observable<void> {
    if (!this.initialization$) {
      this.initialization$ = timer(FAKE_KEYCLOAK_INITIALIZATION_DELAY_MS).pipe(
        tap(() => this.tokenSubject.next(FAKE_KEYCLOAK_ACCESS_TOKEN)),
        map(() => undefined),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    }

    return this.initialization$;
  }

  getToken(): string | null {
    return this.tokenSubject.value;
  }

  getToken$(): Observable<string | null> {
    return this.tokenSubject.asObservable();
  }
}
