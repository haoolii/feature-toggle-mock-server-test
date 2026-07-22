import { fakeAsync, tick } from '@angular/core/testing';

import { FAKE_KEYCLOAK_ACCESS_TOKEN, FakeKeycloakService } from './fake-keycloak.service';

describe('FakeKeycloakService', () => {
  it('initializes after exactly one second and exposes the fixed token', fakeAsync(() => {
    const service = new FakeKeycloakService();
    let completed = false;

    service.initialize().subscribe(() => (completed = true));

    tick(999);
    expect(completed).toBe(false);
    expect(service.getToken()).toBeNull();

    tick(1);
    expect(completed).toBe(true);
    expect(service.getToken()).toBe(FAKE_KEYCLOAK_ACCESS_TOKEN);
  }));

  it('shares one initialization across multiple callers', fakeAsync(() => {
    const service = new FakeKeycloakService();
    const first = service.initialize();
    const second = service.initialize();
    const completions: string[] = [];

    expect(first).toBe(second);

    first.subscribe(() => completions.push('first'));
    second.subscribe(() => completions.push('second'));
    tick(1_000);

    expect(completions).toEqual(['first', 'second']);
  }));
});
