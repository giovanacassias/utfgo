import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';

import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth.interceptor';
import { SUPABASE_REST_URL } from './core/supabase-rest-url.token';
import { AuthService } from './core/auth/auth.service';
import { AuthSession } from './core/models/auth.model';
import { AUTH_ROUTES } from './features/auth/auth.routes';
import { PlaceholderPage } from './features/home/placeholder.page';
import { MeetingPoint } from './features/meeting-points/models/meeting-point.model';
import { WALLET_ROUTES } from './features/wallet/wallet.routes';
import { WalletOverviewPage } from './features/wallet/pages/wallet-overview/wallet-overview.page';

describe('app routes', () => {
  const restUrl = 'http://api.utfgo.test/rest/v1';
  const driverId = 'c1103a10-55fa-4ae3-9592-8b2ad5e301f8';
  const rideId = 'd2203a10-55fa-4ae3-9592-8b2ad5e30101';
  const rideColumns = 'id,driver_id,meeting_point_id,direction,departure_time,total_seats,status';
  const rideRow = {
    id: rideId,
    driver_id: driverId,
    meeting_point_id: 'e3303a10-55fa-4ae3-9592-8b2ad5e30102',
    direction: 'TO_CAMPUS',
    departure_time: '2026-12-10T12:30:00.000Z',
    total_seats: 3,
    status: 'SCHEDULED',
  };
  const meetingPoint: MeetingPoint = {
    id: rideRow.meeting_point_id,
    name: 'Portão principal',
    address: 'Rua A, 100',
    latitude: -25.44,
    longitude: -49.27,
    isActive: true,
    createdAt: '2026-10-01T00:00:00.000Z',
  };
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
        provideRouter(routes, withComponentInputBinding()),
        provideHttpClient(withInterceptors([authInterceptor])),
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
    vi.useRealTimers();
    httpMock.verify();
  });

  it('replaces the placeholder with wallet child routes loaded via loadChildren', () => {
    const shell = routes.find((route) => route.children !== undefined);
    const cofrinho = shell?.children?.find((route) => route.path === 'cofrinho');

    expect(cofrinho?.loadChildren).toEqual(expect.any(Function));
    expect(cofrinho?.loadComponent).toBeUndefined();
  });

  it('loads carona feature routes lazily inside the authenticated shell', () => {
    const shell = routes.find((route) => route.children !== undefined);
    const caronas = shell?.children?.find((route) => route.path === 'caronas');

    expect(caronas?.loadChildren).toEqual(expect.any(Function));
    expect(caronas?.loadComponent).toBeUndefined();
  });

  it('renders the carona list through the real application route', async () => {
    session.update((current) =>
      current ? { ...current, user: { ...current.user, id: driverId, role: 'DRIVER' } } : null,
    );

    await harness.navigateByUrl('/caronas');
    httpMock
      .expectOne(
        `${restUrl}/rides?driver_id=eq.${driverId}&select=${rideColumns}`,
      )
      .flush([rideRow]);
    httpMock.expectOne(`${restUrl}/rpc/get_confirmed_booking_counts`).flush([
      { ride_id: rideId, confirmed_count: 1 },
    ]);
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(harness.fixture.nativeElement.querySelector('main h1')?.textContent).toContain(
      'Minhas caronas',
    );
    expect(harness.fixture.nativeElement.querySelector(`[data-ride-id="${rideId}"]`)).not.toBeNull();
  });

  it('opens the publication form through the real application route', async () => {
    session.update((current) =>
      current ? { ...current, user: { ...current.user, id: driverId, role: 'DRIVER' } } : null,
    );

    await harness.navigateByUrl('/caronas/nova');
    httpMock
      .expectOne(
        `${restUrl}/driver_profiles?user_id=eq.${driverId}&select=status,cnh_number,crlv_number&limit=1`,
      )
      .flush([{ status: 'APPROVED', cnh_number: 'CNH-123', crlv_number: 'CRLV-456' }]);
    httpMock
      .expectOne(`${restUrl}/meeting_points?select=*`)
      .flush([
        {
          id: meetingPoint.id,
          name: meetingPoint.name,
          address: meetingPoint.address,
          latitude: meetingPoint.latitude,
          longitude: meetingPoint.longitude,
          is_active: true,
          created_at: meetingPoint.createdAt,
        },
      ]);
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(harness.fixture.nativeElement.querySelector('main form')).not.toBeNull();
    expect(harness.fixture.nativeElement.querySelector('main h1')?.textContent).toContain(
      'Publicar carona',
    );
  });

  it('resolves ride details and saves seats through the real application route', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(Date.parse(rideRow.departure_time) - 61 * 60_000));
    session.update((current) =>
      current ? { ...current, user: { ...current.user, id: driverId, role: 'DRIVER' } } : null,
    );

    const navigation = harness.navigateByUrl(`/caronas/${rideId}`);
    const request = await vi.waitFor(() =>
      httpMock.expectOne(
        `${restUrl}/rides?id=eq.${rideId}&select=${rideColumns}&limit=1`,
      ),
    );
    request.flush([rideRow]);
    const counts = httpMock.expectOne(`${restUrl}/rpc/get_confirmed_booking_counts`);
    counts.flush([{ ride_id: rideId, confirmed_count: 1 }]);
    await navigation;

    expect(harness.fixture.nativeElement.querySelector('main h1')?.textContent).toContain(
      'Detalhes da carona',
    );
    expect(harness.fixture.nativeElement.querySelector('main')?.textContent).toContain(
      '2 de 3 vagas disponíveis',
    );
    const main: HTMLElement = harness.fixture.nativeElement.querySelector('main');
    const editButton = Array.from(main.querySelectorAll('button')).find(
      (button) => button.textContent.trim() === 'Editar vagas',
    );
    expect(editButton).toBeDefined();
    editButton!.click();
    await harness.fixture.whenStable();

    const total = main.querySelector<HTMLInputElement>('form input[type="number"]')!;
    expect(total.valueAsNumber).toBe(3);
    total.value = '4';
    total.dispatchEvent(new Event('input'));
    const saveButton = main.querySelector<HTMLButtonElement>('form button[type="submit"]');
    expect(saveButton).not.toBeNull();
    saveButton!.click();

    const update = httpMock.expectOne({
      method: 'POST',
      url: `${restUrl}/rpc/update_ride_total_seats`,
    });
    expect(update.request.body).toEqual({ p_ride_id: rideId, p_total_seats: 4 });
    update.flush([{ total_seats: 4, available_seats: 3 }]);
    await harness.fixture.whenStable();

    expect(router.url).toBe(`/caronas/${rideId}`);
    expect(main.textContent).toContain('3 de 4 vagas disponíveis');
  });

  it('redirects a malformed ride ID to the not-found page without querying Supabase', async () => {
    await harness.navigateByUrl('/caronas/999999');

    expect(router.url).toBe('/nao-encontrado');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'Página não encontrada',
    );
  });

  it('redirects a valid ride ID with no visible row to the not-found page', async () => {
    const navigation = harness.navigateByUrl(`/caronas/${rideId}`);
    const request = await vi.waitFor(() =>
      httpMock.expectOne(`${restUrl}/rides?id=eq.${rideId}&select=${rideColumns}&limit=1`),
    );
    request.flush([]);
    await navigation;

    expect(router.url).toBe('/nao-encontrado');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'Página não encontrada',
    );
  });

  it('keeps the wildcard route last and renders a not-found page for unknown URLs', async () => {
    expect(routes[routes.length - 1]?.path).toBe('**');

    await harness.navigateByUrl('/qualquer-coisa');

    expect(router.url).toBe('/qualquer-coisa');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'Página não encontrada',
    );
    expect(
      harness.routeNativeElement?.querySelector<HTMLAnchorElement>('a[href="/inicio"]'),
    ).not.toBeNull();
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

  it('does not expose /validar-codigo as an auth route', async () => {
    expect(AUTH_ROUTES.some((route) => route.path === 'validar-codigo')).toBe(false);
    await harness.navigateByUrl('/validar-codigo');
    expect(router.url).toBe('/validar-codigo');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'Página não encontrada',
    );
  });
});
