import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';

import { environment } from '../../../environments/environment';
import { SUPABASE_REST_URL } from '../supabase-rest-url.token';

import { AuthService } from './auth.service';

function isSupabaseRestUrl(url: string, restBase: string): boolean {
  try {
    const base = new URL(restBase);
    const request = new URL(url, base);
    const basePath = base.pathname.replace(/\/+$/, '');

    return (
      request.origin === base.origin &&
      (request.pathname === basePath || request.pathname.startsWith(`${basePath}/`))
    );
  } catch {
    return false;
  }
}

/** Adds Supabase credentials only to this project's REST API and clears expired sessions on 401. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const restBase = inject(SUPABASE_REST_URL).replace(/\/+$/, '');

  if (!isSupabaseRestUrl(req.url, restBase)) {
    return next(req);
  }

  const token = authService.getRestAccessToken?.() ?? authService.session()?.token;
  const request = req.clone({
    setHeaders: {
      apikey: environment.supabasePublishableKey,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  return next(request).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        const logout = authService.logout?.();
        if (logout) {
          void logout.then(
            () => router.navigate(['/entrar']),
            () => {
              authService.clearLocalSession?.();
              return router.navigate(['/entrar']);
            },
          );
        } else {
          authService.clearLocalSession?.();
          void router.navigate(['/entrar']);
        }
      }
      return throwError(() => error);
    }),
  );
};
