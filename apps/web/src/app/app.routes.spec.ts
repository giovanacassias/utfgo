import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { routes } from './app.routes';
import { SUPABASE_REST_URL } from './core/supabase-rest-url.token';
import { AuthService } from './core/auth/auth.service';
import { AuthSession } from './core/models/auth.model';
import { AUTH_ROUTES } from './features/auth/auth.routes';
import { PlaceholderPage } from './features/home/placeholder.page';
import { WALLET_ROUTES } from './features/wallet/wallet.routes';
import { WalletOverviewPage } from './features/wallet/pages/wallet-overview/wallet-overview.page';

describe('app routes', () => {
  const restUrl = 'http://api.utfgo.test/rest/v1';
  const session = signal<AuthSession | null>(null);
  let harness: RouterTestingHarness;
  let router: Router;
  let httpMock: HttpTestingController;

  function flushWallet(): void {
    httpMock.expectOne(
      `${restUrl}/users?id=eq.user-1&select=id,email,name,role,status,created_at&limit=1`,
    ).flush([{
      id: 'user-1',
      email: 'caio@alunos.utfpr.edu.br',
      name: 'Caio',
      role: 'PASSENGER',
      status: 'ACTIVE',
      created_at: '2026-10-01T10:00:00.000Z',
    }]);
    httpMock.expectOne(
      `${restUrl}/wallets?user_id=eq.user-1&select=id,user_id,token_balance,penalty_points,updated_at&limit=1`,
    ).flush([{
      id: 'wallet-1',
      user_id: 'user-1',
      token_balance: 8,
      penalty_points: 0,
      updated_at: '2026-10-10T14:26:00.000Z',
    }]);
    httpMock.expectOne(
      `${restUrl}/orders?user_id=eq.user-1&select=id,user_id,tokens_count,amount_cents,status,created_at`,
    ).flush([]);
  }

  beforeEach(async () => {
    session.set({
      token: 'token',
      user: {
        id: 'user-1',
        name: 'Ana',
        email: 'ana@utfpr.edu.br',
        campus: 'Curitiba',
        role: 'PASSENGER',
        status: 'ACTIVE',
      },
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SUPABASE_REST_URL, useValue: restUrl },
        {
          provide: AuthService,
          useValue: {
            session: session.asReadonly(),
            ensureSessionRestored: async () => session(),
          },
        },
      ],
    });
    router = TestBed.inject(Router);
    httpMock = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('replaces the placeholder with wallet child routes loaded via loadChildren', () => {
    const shell = routes.find((route) => route.children !== undefined);
    const cofrinho = shell?.children?.find((route) => route.path === 'cofrinho');

    expect(cofrinho?.loadChildren).toEqual(expect.any(Function));
    expect(cofrinho?.loadComponent).toBeUndefined();
  });

  it('exposes the overview page at the wallet root path', async () => {
    const root = WALLET_ROUTES.find((route) => route.path === '');
    expect(root).toBeDefined();
    const page = await (root?.loadComponent as () => Promise<unknown>)();
    expect(page).toBe(WalletOverviewPage);
    expect(page).not.toBe(PlaceholderPage);
  });

  it('renders the wallet overview inside the authenticated shell and loads the wallet', async () => {
    await harness.navigateByUrl('/cofrinho');
    flushWallet();
    await harness.fixture.whenStable();
    harness.detectChanges();

    const shell = harness.fixture.nativeElement.querySelector('app-shell') as HTMLElement;
    expect(router.url).toBe('/cofrinho');
    expect(shell.querySelector('main [data-wallet-balance]')?.textContent).toContain('8 fichas');
    expect(shell.querySelector('nav a[href="/cofrinho"]')?.classList.contains('bg-tertiary')).toBe(
      true,
    );
  });

  it('keeps /cofrinho protected by authGuard with returnUrl', async () => {
    session.set(null);
    await harness.navigateByUrl('/cofrinho');

    expect(router.url).toBe('/entrar?returnUrl=%2Fcofrinho');
  });

  it('CA6: allows anonymous access to /, /entrar and /criar-conta', async () => {
    session.set(null);

    for (const path of ['/', '/entrar', '/criar-conta']) {
      await harness.navigateByUrl(path);
      expect(router.url).toBe(path);
    }
  });

  it.each([
    '/inicio',
    '/caronas',
    '/cofrinho',
    '/meu-historico',
    '/meu-perfil',
    '/pontos-de-encontro',
  ])('CA6: redirects an anonymous visitor from %s to /entrar preserving returnUrl', async (path) => {
    session.set(null);

    await harness.navigateByUrl(path);

    expect(router.url).toBe(`/entrar?returnUrl=${encodeURIComponent(path)}`);
  });

  it.each(['/entrar', '/criar-conta'])(
    'CA7: redirects an already authenticated user from %s to /inicio',
    async (path) => {
      await harness.navigateByUrl(path);

      expect(router.url).toBe('/inicio');
    },
  );

  it.each(['PASSENGER', 'DRIVER'] as const)(
    'CA8: blocks %s from /pontos-de-encontro and redirects to /inicio',
    async (role) => {
      session.update((current) => (current ? { ...current, user: { ...current.user, role } } : null));

      await harness.navigateByUrl('/pontos-de-encontro');

      expect(router.url).toBe('/inicio');
    },
  );

  it('removes /validar-codigo from AUTH_ROUTES and router matching', async () => {
    expect(AUTH_ROUTES.some((route) => route.path === 'validar-codigo')).toBe(false);
    await expect(harness.navigateByUrl('/validar-codigo')).rejects.toThrow();
  });
});
