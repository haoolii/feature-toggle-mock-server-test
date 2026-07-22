import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { authorizationInterceptor } from './authorization.interceptor';
import { FakeKeycloakService } from './fake-keycloak.service';

describe('authorizationInterceptor', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let token: string | null;

  beforeEach(() => {
    token = null;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authorizationInterceptor])),
        provideHttpClientTesting(),
        {
          provide: FakeKeycloakService,
          useValue: { getToken: () => token },
        },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  it('adds the Fake Keycloak bearer token', () => {
    token = 'fake-keycloak-access-token';

    http.get('/config').subscribe();

    const request = httpTesting.expectOne('/config');
    expect(request.request.headers.get('Authorization')).toBe('Bearer fake-keycloak-access-token');
    request.flush({});
  });

  it('does not add Authorization before a token exists', () => {
    http.get('/config').subscribe();

    const request = httpTesting.expectOne('/config');
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush({});
  });
});
