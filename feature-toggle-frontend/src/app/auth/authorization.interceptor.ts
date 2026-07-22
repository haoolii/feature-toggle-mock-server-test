import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';

import { FakeKeycloakService } from './fake-keycloak.service';

export const authorizationInterceptor: HttpInterceptorFn = (request, next) => {
  const token = inject(FakeKeycloakService).getToken();

  if (!token) {
    return next(request);
  }

  return next(
    request.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`,
      },
    }),
  );
};
