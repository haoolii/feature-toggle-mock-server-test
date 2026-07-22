import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, Subject } from 'rxjs';

import { App } from './app';
import { FabConfigManagementService } from './fab-config-management/fab-config-management.service';
import { FabConfigState } from './fab-config-management/fab-config-management.types';

describe('App', () => {
  it('keeps values empty until terminal results arrive, then renders them', () => {
    const state$ = new BehaviorSubject<FabConfigState>({ status: 'idle' });
    const boolean$ = new Subject<boolean>();
    const number$ = new Subject<number>();
    const string$ = new Subject<string>();
    const array$ = new Subject<string[]>();
    const object$ = new Subject<{ strategy: string }>();
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});

    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        {
          provide: FabConfigManagementService,
          useValue: {
            state$,
            getBooleanValue: vi.fn(() => boolean$.asObservable()),
            getNumberValue: vi.fn(() => number$.asObservable()),
            getStringValue: vi.fn(() => string$.asObservable()),
            getArrayValue: vi.fn(() => array$.asObservable()),
            getObjectValue: vi.fn(() => object$.asObservable()),
          },
        },
      ],
    });

    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Waiting for terminal state');
    expect(alertSpy).not.toHaveBeenCalled();

    state$.next({ status: 'ready', configs: new Map() });
    boolean$.next(true);
    number$.next(3);
    string$.next('FAB');
    array$.next(['TW', 'JP']);
    object$.next({ strategy: 'round-robin' });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('ready');
    expect(
      fixture.nativeElement.querySelector('[data-testid="boolean-value"]').textContent,
    ).toContain('true');
    expect(
      fixture.nativeElement.querySelector('[data-testid="number-value"]').textContent,
    ).toContain('3');
    expect(
      fixture.nativeElement.querySelector('[data-testid="string-value"]').textContent,
    ).toContain('FAB');
    expect(
      fixture.nativeElement.querySelector('[data-testid="array-value"]').textContent,
    ).toContain('TW');
    expect(
      fixture.nativeElement.querySelector('[data-testid="object-value"]').textContent,
    ).toContain('round-robin');
    expect(alertSpy).toHaveBeenCalledOnce();
    expect(alertSpy).toHaveBeenCalledWith('true');
  });
});
