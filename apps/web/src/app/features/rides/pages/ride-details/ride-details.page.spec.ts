import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';

import { authInterceptor } from '../../../../core/auth/auth.interceptor';
import { AuthService } from '../../../../core/auth/auth.service';
import { AuthSession } from '../../../../core/models/auth.model';
import { SUPABASE_REST_URL } from '../../../../core/supabase-rest-url.token';
import { NotFoundPage } from '../../../../core/pages/not-found/not-found.page';
import { RIDES_ROUTES } from '../../rides.routes';

const REST_URL = 'https://utfgo.supabase.co/rest/v1';
const RIDE_ID = 'd2203a10-55fa-4ae3-9592-8b2ad5e30101';
const DRIVER_ID = 'c1103a10-55fa-4ae3-9592-8b2ad5e301f8';
const RIDE_COLUMNS = 'id,driver_id,meeting_point_id,direction,departure_time,total_seats,status';
const rideUrl = (id: string) =>
  `${REST_URL}/rides?id=eq.${encodeURIComponent(id)}&select=${RIDE_COLUMNS}&limit=1`;
const countsUrl = `${REST_URL}/rpc/get_confirmed_booking_counts`;
const DEPARTURE_TIME_WITH_OFFSET = '2026-12-10T09:30:00-03:00';

const session: AuthSession = {
  token: 'driver-access-token',
  user: {
    id: DRIVER_ID,
    email: 'condutor@alunos.utfpr.edu.br',
    name: 'Condutor UTFPR',
    campus: 'Curitiba',
    role: 'DRIVER',
    status: 'ACTIVE',
  },
};

const rideRow = {
  id: RIDE_ID,
  driver_id: DRIVER_ID,
  meeting_point_id: 'e3303a10-55fa-4ae3-9592-8b2ad5e30102',
  direction: 'TO_CAMPUS',
  departure_time: '2026-12-10T12:30:00.000Z',
  total_seats: 3,
  status: 'SCHEDULED',
};

describe('RideDetailsPage route', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  const activeSession = signal<AuthSession | null>(session);

  beforeEach(async () => {
    activeSession.set(session);
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            { path: 'nao-encontrado', component: NotFoundPage },
            { path: 'caronas', children: RIDES_ROUTES },
          ],
          withComponentInputBinding(),
        ),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: SUPABASE_REST_URL, useValue: REST_URL },
        { provide: AuthService, useValue: { session: activeSession } },
      ],
    });

    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  function detailsView(): HTMLElement {
    const routeElement = harness.routeNativeElement!;
    return routeElement.matches('app-ride-details-page')
      ? routeElement
      : routeElement.querySelector<HTMLElement>('app-ride-details-page')!;
  }

  async function startNavigation(id: string) {
    const navigation = harness.navigateByUrl(`/caronas/${id}`);
    const request = await vi.waitFor(() => http.expectOne({ method: 'GET', url: rideUrl(id) }));
    return { navigation, request };
  }

  async function showRideWithSeats(row: typeof rideRow = rideRow) {
    const { navigation, request } = await startNavigation(row.id);
    request.flush([row]);
    const counts = await vi.waitFor(() => http.expectOne(countsUrl));
    counts.flush([{ ride_id: row.id, confirmed_count: 2 }]);
    await navigation;
  }

  function setMinutesUntilDeparture(minutes: number) {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(Date.parse(rideRow.departure_time) - minutes * 60_000));
  }

  function editSeatsButton(): HTMLButtonElement | undefined {
    return Array.from(detailsView().querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent.trim() === 'Editar vagas',
    );
  }

  async function openSeatForm(): Promise<HTMLInputElement> {
    const action = editSeatsButton();
    expect(action).toBeDefined();
    action!.click();
    await harness.fixture.whenStable();
    const input = detailsView().querySelector<HTMLInputElement>('form input[type="number"]');
    expect(input).not.toBeNull();
    return input!;
  }

  it('lets the owner open the form at 61 minutes and starts with the total seats', async () => {
    setMinutesUntilDeparture(61);
    await showRideWithSeats({ ...rideRow, departure_time: DEPARTURE_TIME_WITH_OFFSET });

    const input = await openSeatForm();

    expect(input.labels?.[0].textContent?.trim()).toBe('Total de vagas');
    expect(input.valueAsNumber).toBe(3);
    expect(input.getAttribute('aria-invalid')).toBeNull();
  });

  it('does not offer seat editing to another authenticated user', async () => {
    setMinutesUntilDeparture(61);
    activeSession.set({ ...session, user: { ...session.user, id: 'another-driver' } });
    await showRideWithSeats();

    expect(editSeatsButton()).toBeUndefined();
  });

  it('removes the seat editor if the session ends while details remain visible', async () => {
    setMinutesUntilDeparture(61);
    await showRideWithSeats();
    await openSeatForm();

    activeSession.set(null);
    await harness.fixture.whenStable();

    expect(detailsView().textContent).toContain('1 de 3 vagas disponíveis');
    expect(editSeatsButton()).toBeUndefined();
    expect(detailsView().querySelector('form')).toBeNull();
  });

  it.each(['IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'EXPIRED'])(
    'does not offer seat editing for a ride with status %s',
    async (status) => {
      setMinutesUntilDeparture(61);
      await showRideWithSeats({ ...rideRow, status });

      expect(editSeatsButton()).toBeUndefined();
    },
  );

  it.each([60, 59])('does not offer seat editing with %i minutes left', async (minutes) => {
    setMinutesUntilDeparture(minutes);
    await showRideWithSeats({ ...rideRow, departure_time: DEPARTURE_TIME_WITH_OFFSET });

    expect(editSeatsButton()).toBeUndefined();
  });

  it.each(['', '0', '5', '2.5'])('flags %j as an invalid seat total', async (value) => {
    setMinutesUntilDeparture(61);
    await showRideWithSeats();
    const input = await openSeatForm();

    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    await harness.fixture.whenStable();

    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.form?.textContent).toContain('Informe um número inteiro de 1 a 4.');
  });

  it('resolves the ride and its authorized seat aggregate before activating details', async () => {
    const { navigation, request } = await startNavigation(RIDE_ID);
    expect(harness.routeNativeElement?.matches('app-ride-details-page')).not.toBe(true);
    expect(request.request.headers.get('Authorization')).toBe('Bearer driver-access-token');
    request.flush([rideRow]);

    const counts = await vi.waitFor(() => http.expectOne(countsUrl));
    expect(counts.request.body).toEqual({ p_ride_ids: [RIDE_ID] });
    counts.flush([{ ride_id: RIDE_ID, confirmed_count: 2 }]);
    await navigation;

    expect(detailsView().textContent).toContain('Para o câmpus');
    expect(detailsView().textContent).toContain('1 de 3 vagas disponíveis');
  });

  it('shows a not-found state for a ride that returns 404', async () => {
    const { navigation, request } = await startNavigation('00000000-0000-4000-8000-000000000001');
    request.flush(null, { status: 404, statusText: 'Not Found' });
    await navigation;

    expect(TestBed.inject(Router).url).toBe('/nao-encontrado');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'Página não encontrada',
    );
  });

  it('shows network failures separately and retries the resolver data', async () => {
    const { navigation, request } = await startNavigation(RIDE_ID);
    request.error(new ProgressEvent('error'));
    await navigation;

    expect(detailsView().querySelector('[role="alert"]')?.textContent).toContain(
      'Não foi possível carregar os detalhes da carona.',
    );
    expect(detailsView().textContent).not.toContain('Carona não encontrada.');

    detailsView().querySelector<HTMLButtonElement>('[data-ride-retry]')?.click();
    const retry = await vi.waitFor(() => http.expectOne({ method: 'GET', url: rideUrl(RIDE_ID) }));
    retry.flush([rideRow]);
    const counts = await vi.waitFor(() => http.expectOne(countsUrl));
    counts.flush([{ ride_id: RIDE_ID, confirmed_count: 0 }]);
    await harness.fixture.whenStable();

    expect(detailsView().textContent).toContain('3 de 3 vagas disponíveis');
    expect(detailsView().querySelector('[role="alert"]')).toBeNull();
  });
});
