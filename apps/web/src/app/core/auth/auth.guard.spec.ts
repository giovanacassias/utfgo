import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';

import { AuthService } from './auth.service';
import { AuthSession } from '../models/auth.model';
import { routes } from '../../app.routes';
import { adminGuard, authGuard, guestGuard } from './auth.guard';

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createSession(overrides: Partial<AuthSession['user']> = {}): AuthSession {
  return {
    token: 'session-token',
    user: {
      id: 'user-1',
      name: 'Ana UTFPR',
      email: 'ana@alunos.utfpr.edu.br',
      campus: 'Curitiba',
      role: 'PASSENGER',
      status: 'ACTIVE',
      ...overrides,
    },
  };
}

describe('authGuard and protected routing', () => {
  let harness: RouterTestingHarness;
  let router: Router;
  const session = signal<AuthSession | null>(null);
  const ensureSessionRestored = vi.fn<() => Promise<AuthSession | null>>();

  beforeEach(async () => {
    session.set(null);
    ensureSessionRestored.mockReset().mockImplementation(async () => session());
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        {
          provide: AuthService,
          useValue: { session: session.asReadonly(), ensureSessionRestored },
        },
      ],
    });

    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create();
  });

  it('keeps UI component declarations outside the application route composition', () => {
    expect(routes.every((route) => route.component === undefined)).toBe(true);
  });

  it('lazy-loads public routes, the app shell, and protected feature routes', () => {
    const publicRoutes = routes[0];
    const protectedRoutes = routes.find((route) => route.canActivate?.includes(authGuard));

    expect(publicRoutes.loadChildren).toEqual(expect.any(Function));
    expect(protectedRoutes?.loadComponent).toEqual(expect.any(Function));
    expect(
      protectedRoutes?.children?.every(
        (route) => route.loadComponent !== undefined || route.loadChildren !== undefined,
      ),
    ).toBe(true);
  });

  it('redirects a visitor without a session from /inicio to /entrar preserving returnUrl', async () => {
    await harness.navigateByUrl('/inicio');

    expect(router.url).toBe('/entrar?returnUrl=%2Finicio');
  });

  it('renders /inicio as a child route inside the authenticated app shell', async () => {
    session.set(createSession());

    await harness.navigateByUrl('/inicio');

    expect(router.url).toBe('/inicio');
    const shell = harness.fixture.nativeElement.querySelector('app-shell');
    expect(shell?.textContent).toContain('Olá, Ana UTFPR');
  });

  it.each([
    ['/caronas', 'Minhas caronas'],
    ['/cofrinho', 'Cofrinho'],
    ['/pontos-de-encontro', 'Pontos de encontro'],
    ['/meu-historico', 'Meu histórico'],
    ['/meu-perfil', 'Meu perfil'],
  ])('protects %s and displays its active destination', async (path, label) => {
    await harness.navigateByUrl(path);
    expect(router.url).toBe(`/entrar?returnUrl=${encodeURIComponent(path)}`);
    session.set(
      createSession({
        id: '1',
        name: 'Ana',
        email: 'ana@utfpr.edu.br',
        role: path === '/pontos-de-encontro' ? 'ADMIN' : 'PASSENGER',
      }),
    );
    await harness.navigateByUrl(path);
    harness.detectChanges();
    const shell = harness.fixture.nativeElement.querySelector('app-shell');
    expect(router.url).toBe(path);
    expect(shell.querySelector('main').textContent).toContain(label);
    expect(shell.querySelector(`nav a[href="${path}"]`).classList.contains('bg-tertiary')).toBe(
      true,
    );
  });

  it('CA3: waits for ensureSessionRestored() before authGuard decides on reload', async () => {
    const deferred = createDeferred<AuthSession | null>();
    ensureSessionRestored.mockReturnValueOnce(deferred.promise);

    let resolved = false;
    const navigation = harness.navigateByUrl('/inicio').then(() => {
      resolved = true;
    });

    await vi.waitFor(() => expect(ensureSessionRestored).toHaveBeenCalledOnce());
    expect(resolved).toBe(false);
    expect(router.url).toBe('/');

    const restoredSession = createSession();
    session.set(restoredSession);
    deferred.resolve(restoredSession);
    await navigation;

    expect(resolved).toBe(true);
    expect(router.url).toBe('/inicio');
  });

  it('CA3, CA6: redirects to /entrar?returnUrl=... when ensureSessionRestored() resolves with null', async () => {
    const deferred = createDeferred<AuthSession | null>();
    ensureSessionRestored.mockReturnValueOnce(deferred.promise);

    const navigation = harness.navigateByUrl('/meu-perfil?aba=dados');
    await vi.waitFor(() => expect(ensureSessionRestored).toHaveBeenCalledOnce());
    expect(router.url).toBe('/');

    deferred.resolve(null);
    await navigation;

    expect(router.url).toBe('/entrar?returnUrl=%2Fmeu-perfil%3Faba%3Ddados');
  });

  it('CA3, CA8: waits for ensureSessionRestored() in adminGuard and blocks non-admin or non-active users', async () => {
    const deferred = createDeferred<AuthSession | null>();
    ensureSessionRestored.mockImplementation(async () => {
      const value = await deferred.promise;
      session.set(value);
      return value;
    });

    let resolved = false;
    const navigation = harness.navigateByUrl('/pontos-de-encontro').then(() => {
      resolved = true;
    });

    await vi.waitFor(() => expect(ensureSessionRestored).toHaveBeenCalled());
    expect(resolved).toBe(false);

    deferred.resolve(createSession({ role: 'PASSENGER', status: 'ACTIVE' }));
    await navigation;
    expect(router.url).toBe('/inicio');

    const suspendedAdmin = createSession({ role: 'ADMIN', status: 'SUSPENDED' });
    session.set(suspendedAdmin);
    ensureSessionRestored.mockResolvedValueOnce(suspendedAdmin);
    await harness.navigateByUrl('/pontos-de-encontro');
    expect(router.url).toBe('/inicio');
  });

  it('CA7: waits for ensureSessionRestored() in guestGuard and redirects authenticated users to /inicio', async () => {
    const deferred = createDeferred<AuthSession | null>();
    ensureSessionRestored.mockReturnValueOnce(deferred.promise);

    let resolved = false;
    const navigation = harness.navigateByUrl('/entrar').then(() => {
      resolved = true;
    });

    await vi.waitFor(() => expect(ensureSessionRestored).toHaveBeenCalledOnce());
    expect(resolved).toBe(false);

    const authenticated = createSession();
    session.set(authenticated);
    deferred.resolve(authenticated);
    await navigation;

    expect(resolved).toBe(true);
    expect(router.url).toBe('/inicio');

    await harness.navigateByUrl('/criar-conta');
    expect(router.url).toBe('/inicio');
  });

  it('allows anonymous visitors on /entrar and /criar-conta via guestGuard', async () => {
    ensureSessionRestored.mockResolvedValue(null);

    await harness.navigateByUrl('/entrar');
    expect(router.url).toBe('/entrar');

    await harness.navigateByUrl('/criar-conta');
    expect(router.url).toBe('/criar-conta');
  });

  it('supports partial AuthService test doubles without ensureSessionRestored in guards', async () => {
    TestBed.resetTestingModule();
    const partialSession = signal<AuthSession | null>(createSession({ role: 'ADMIN' }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { session: partialSession.asReadonly() } },
      ],
    });
    const localRouter = TestBed.inject(Router);

    const authResult = await TestBed.runInInjectionContext(() =>
      authGuard({} as never, { url: '/inicio' } as never),
    );
    const adminResult = await TestBed.runInInjectionContext(() =>
      adminGuard({} as never, { url: '/pontos-de-encontro' } as never),
    );
    const guestResult = await TestBed.runInInjectionContext(() =>
      guestGuard({} as never, { url: '/entrar' } as never),
    );

    expect(authResult).toBe(true);
    expect(adminResult).toBe(true);
    expect(localRouter.serializeUrl(guestResult as ReturnType<Router['parseUrl']>)).toBe('/inicio');
  });
});
