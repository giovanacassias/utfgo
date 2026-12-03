import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthSession } from '../models/auth.model';
import { AuthService } from './auth.service';

async function resolveSession(authService: AuthService): Promise<AuthSession | null> {
  if (typeof authService.ensureSessionRestored === 'function') {
    return await authService.ensureSessionRestored();
  }
  return authService.session?.() ?? null;
}

/** Requires an active restored session; redirects visitors to `/entrar` preserving `returnUrl`. */
export const authGuard: CanActivateFn = async (_route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const session = await resolveSession(authService);

  return session
    ? true
    : router.createUrlTree(['/entrar'], { queryParams: { returnUrl: state.url } });
};

/** Requires an active `ADMIN` session; redirects non-admins to `/inicio` and visitors to `/entrar`. */
export const adminGuard: CanActivateFn = async (_route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const session = await resolveSession(authService);

  if (session?.user.role === 'ADMIN' && session.user.status === 'ACTIVE') {
    return true;
  }

  return session
    ? router.parseUrl('/inicio')
    : router.createUrlTree(['/entrar'], { queryParams: { returnUrl: state.url } });
};

/** Redirects already authenticated users away from guest-only auth routes to `/inicio`. */
export const guestGuard: CanActivateFn = async () => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const session = await resolveSession(authService);

  return session ? router.parseUrl('/inicio') : true;
};
