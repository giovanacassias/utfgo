import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';

import { API_URL } from '../api-url.token';

import { AuthService } from './auth.service';

function isInternalApiUrl(url: string, apiBase: string): boolean {
  return url === apiBase || url.startsWith(`${apiBase}/`) || url.startsWith(`${apiBase}?`);
}

/** Attaches the session Bearer token to internal API requests and clears invalid local sessions on 401. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const apiBase = inject(API_URL).replace(/\/+$/, '');

  if (!isInternalApiUrl(req.url, apiBase)) {
    return next(req);
  }

  const token = authService.session()?.token;
  const request = token
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;

  return next(request).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        authService.clearLocalSession?.();
      }
      return throwError(() => error);
    }),
  );
};
