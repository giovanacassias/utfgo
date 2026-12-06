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
const updateSeatsUrl = `${REST_URL}/rpc/update_ride_total_seats`;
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

  async function showRideWithSeats(row: typeof rideRow = rideRow, confirmedCount = 2) {
    const { navigation, request } = await startNavigation(row.id);
    request.flush([row]);
    const counts = await vi.waitFor(() => http.expectOne(countsUrl));
    counts.flush([{ ride_id: row.id, confirmed_count: confirmedCount }]);
    return navigation;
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
    input.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await harness.fixture.whenStable();

    http.expectNone(updateSeatsUrl);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.form?.textContent).toContain('Informe um número inteiro de 1 a 4.');
  });

  function enterTotal(input: HTMLInputElement, value: number) {
    input.value = String(value);
    input.dispatchEvent(new Event('input'));
  }

  function saveSeatsButton(): HTMLButtonElement {
    const button = detailsView().querySelector<HTMLButtonElement>('form button[type="submit"]');
    expect(button).not.toBeNull();
    return button!;
  }

  function submitSeats(total: number, id = RIDE_ID) {
    saveSeatsButton().click();
    const request = http.expectOne({ method: 'POST', url: updateSeatsUrl });
    expect(request.request.headers.get('Authorization')).toBe('Bearer driver-access-token');
    expect(request.request.body).toEqual({ p_ride_id: id, p_total_seats: total });
    return request;
  }

  it.each([
    { initialTotal: 2, confirmed: 1, total: 4, available: 3 },
    { initialTotal: 4, confirmed: 2, total: 2, available: 0 },
  ])(
    'shows $available available seats after saving a total of $total',
    async ({ initialTotal, confirmed, total, available }) => {
      setMinutesUntilDeparture(61);
      await showRideWithSeats({ ...rideRow, total_seats: initialTotal }, confirmed);
      const input = await openSeatForm();
      enterTotal(input, total);
      const request = submitSeats(total);

      input.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      activeSession.set({ ...session, token: 'refreshed-driver-token' });
      input.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      http.expectNone(updateSeatsUrl);
      expect(detailsView().textContent).toContain(
        `${initialTotal - confirmed} de ${initialTotal} vagas disponíveis`,
      );
      await vi.waitFor(() => expect(saveSeatsButton().disabled).toBe(true));

      request.flush([{ total_seats: total, available_seats: available }]);
      await harness.fixture.whenStable();

      expect(detailsView().textContent).toContain(`${available} de ${total} vagas disponíveis`);
      expect(detailsView().querySelector('[role="status"]')?.textContent).toContain(
        'Vagas atualizadas com sucesso.',
      );
      expect((await openSeatForm()).valueAsNumber).toBe(total);
    },
  );

  it('lets the server reject an edit at 60 minutes when the form is already open', async () => {
    setMinutesUntilDeparture(61);
    await showRideWithSeats();
    const input = await openSeatForm();
    enterTotal(input, 4);

    setMinutesUntilDeparture(60);
    submitSeats(4).flush(
      { message: 'ride_seat_edit_window_closed' },
      { status: 400, statusText: 'Bad Request' },
    );
    await harness.fixture.whenStable();

    expect(detailsView().querySelector('[role="alert"]')?.textContent).toContain(
      'O prazo para editar as vagas terminou.',
    );
    expect(input.isConnected).toBe(true);
    expect(input.valueAsNumber).toBe(4);
    expect(detailsView().textContent).toContain('1 de 3 vagas disponíveis');
  });

  it.each([1, 2])(
    'shows a capacity conflict when the initial confirmed count is %i',
    async (confirmed) => {
      setMinutesUntilDeparture(61);
      await showRideWithSeats(rideRow, confirmed);
      const input = await openSeatForm();
      enterTotal(input, 1);

      submitSeats(1).flush(
        { message: 'ride_seat_edit_below_confirmed_count' },
        { status: 409, statusText: 'Conflict' },
      );
      await harness.fixture.whenStable();

      expect(detailsView().querySelector('[role="alert"]')?.textContent).toContain(
        'O novo total de vagas deve cobrir as reservas confirmadas.',
      );
      expect(input.valueAsNumber).toBe(1);
      expect(detailsView().textContent).toContain(`${3 - confirmed} de 3 vagas disponíveis`);
    },
  );

  it('preserves the draft after a network failure and sends a new request to retry', async () => {
    setMinutesUntilDeparture(61);
    await showRideWithSeats();
    const input = await openSeatForm();
    enterTotal(input, 4);

    submitSeats(4).error(new ProgressEvent('error'));
    await harness.fixture.whenStable();

    expect(detailsView().querySelector('[role="alert"]')?.textContent).toContain(
      'Não foi possível confirmar o salvamento das vagas. Tente novamente.',
    );
    expect(input.valueAsNumber).toBe(4);
    expect(detailsView().textContent).toContain('1 de 3 vagas disponíveis');
    expect(saveSeatsButton().disabled).toBe(false);

    editSeatsButton()!.click();
    await harness.fixture.whenStable();
    expect((await openSeatForm()).valueAsNumber).toBe(4);

    submitSeats(4).flush([{ total_seats: 4, available_seats: 1 }]);
    await harness.fixture.whenStable();

    // The confirmed count can change since the details were first loaded.
    expect(detailsView().textContent).toContain('1 de 4 vagas disponíveis');
    expect(detailsView().querySelector('[role="alert"]')).toBeNull();
  });

  it('keeps the draft and current details when the server does not confirm the saved seats', async () => {
    setMinutesUntilDeparture(61);
    await showRideWithSeats();
    const input = await openSeatForm();
    enterTotal(input, 4);

    submitSeats(4).flush([]);
    await harness.fixture.whenStable();

    expect(detailsView().querySelector('[role="alert"]')?.textContent).toContain(
      'Não foi possível confirmar o salvamento das vagas.',
    );
    expect(detailsView().querySelector('[role="status"]')).toBeNull();
    expect(input.valueAsNumber).toBe(4);
    expect(detailsView().textContent).toContain('1 de 3 vagas disponíveis');
  });

  it('ignores an earlier save when navigating between rides that reuse the details page', async () => {
    setMinutesUntilDeparture(61);
    const firstPage = await showRideWithSeats();
    enterTotal(await openSeatForm(), 4);
    const firstRequest = submitSeats(4);

    const secondId = 'e4303a10-55fa-4ae3-9592-8b2ad5e30102';
    const secondPage = await showRideWithSeats({ ...rideRow, id: secondId, total_seats: 2 }, 0);
    expect(secondPage).toBe(firstPage);
    const secondInput = await openSeatForm();
    expect(secondInput.valueAsNumber).toBe(2);
    enterTotal(secondInput, 3);
    const secondRequest = submitSeats(3, secondId);

    firstRequest.flush([{ total_seats: 4, available_seats: 1 }]);
    await harness.fixture.whenStable();

    expect(saveSeatsButton().disabled).toBe(true);
    expect(detailsView().textContent).toContain('2 de 2 vagas disponíveis');
    expect(secondInput.valueAsNumber).toBe(3);
    expect(detailsView().textContent).not.toContain('Vagas atualizadas com sucesso.');

    secondRequest.flush([{ total_seats: 3, available_seats: 3 }]);
    await harness.fixture.whenStable();
    expect(detailsView().textContent).toContain('3 de 3 vagas disponíveis');
  });

  it('keeps A blocked after navigating to B and back while both saves are pending', async () => {
    setMinutesUntilDeparture(61);
    const firstPage = await showRideWithSeats();
    enterTotal(await openSeatForm(), 4);
    const firstRequest = submitSeats(4);

    const secondId = 'e4303a10-55fa-4ae3-9592-8b2ad5e30102';
    const secondPage = await showRideWithSeats({ ...rideRow, id: secondId, total_seats: 2 }, 0);
    expect(secondPage).toBe(firstPage);
    enterTotal(await openSeatForm(), 3);
    const secondRequest = submitSeats(3, secondId);

    expect(await showRideWithSeats()).toBe(firstPage);
    const firstEdit = editSeatsButton()!;
    firstEdit.click();
    await harness.fixture.whenStable();
    expect(firstEdit.disabled).toBe(true);
    expect(detailsView().querySelector('form')).toBeNull();
    http.expectNone(updateSeatsUrl);

    secondRequest.flush([{ total_seats: 3, available_seats: 3 }]);
    await harness.fixture.whenStable();
    expect(firstEdit.disabled).toBe(true);
    expect(detailsView().textContent).toContain('1 de 3 vagas disponíveis');
    expect(detailsView().querySelector('[role="status"]')).toBeNull();

    firstRequest.flush([{ total_seats: 4, available_seats: 2 }]);
    await harness.fixture.whenStable();
    expect(detailsView().textContent).toContain('2 de 4 vagas disponíveis');
    expect(detailsView().querySelector('[role="status"]')?.textContent).toContain(
      'Vagas atualizadas com sucesso.',
    );
    expect((await openSeatForm()).valueAsNumber).toBe(4);
  });

  it('keeps a save pending after leaving details and restores the attempted total on failure', async () => {
    setMinutesUntilDeparture(61);
    const firstPage = await showRideWithSeats();
    enterTotal(await openSeatForm(), 4);
    const request = submitSeats(4);

    await harness.navigateByUrl('/nao-encontrado');
    expect(request.cancelled).toBe(false);

    expect(await showRideWithSeats()).not.toBe(firstPage);
    expect(editSeatsButton()?.disabled).toBe(true);
    http.expectNone(updateSeatsUrl);

    request.error(new ProgressEvent('error'));
    await harness.fixture.whenStable();
    expect(detailsView().querySelector('[role="alert"]')?.textContent).toContain(
      'Não foi possível confirmar o salvamento das vagas. Tente novamente.',
    );
    expect(detailsView().querySelector<HTMLInputElement>('form input')?.valueAsNumber).toBe(4);

    submitSeats(4).flush([{ total_seats: 4, available_seats: 2 }]);
    await harness.fixture.whenStable();
    expect(detailsView().textContent).toContain('2 de 4 vagas disponíveis');
  });

  it('applies a save that succeeds while the return to the ride is waiting for booking counts', async () => {
    setMinutesUntilDeparture(61);
    const firstRow = { ...rideRow, total_seats: 2 };
    const firstPage = await showRideWithSeats(firstRow, 1);
    enterTotal(await openSeatForm(), 4);
    const save = submitSeats(4);

    const secondId = 'e4303a10-55fa-4ae3-9592-8b2ad5e30102';
    await showRideWithSeats({ ...rideRow, id: secondId });
    const { navigation, request } = await startNavigation(RIDE_ID);
    request.flush([firstRow]);
    const counts = http.expectOne(countsUrl);
    expect(counts.request.body).toEqual({ p_ride_ids: [RIDE_ID] });

    save.flush([{ total_seats: 4, available_seats: 3 }]);
    counts.flush([{ ride_id: RIDE_ID, confirmed_count: 1 }]);
    expect(await navigation).toBe(firstPage);

    expect(detailsView().textContent).toContain('3 de 4 vagas disponíveis');
    expect(detailsView().querySelector('[role="status"]')?.textContent).toContain(
      'Vagas atualizadas com sucesso.',
    );
    expect((await openSeatForm()).valueAsNumber).toBe(4);
  });

  it('restores the attempted total when the save fails before the return to the ride activates', async () => {
    setMinutesUntilDeparture(61);
    const firstPage = await showRideWithSeats();
    enterTotal(await openSeatForm(), 4);
    const save = submitSeats(4);

    await harness.navigateByUrl('/nao-encontrado');
    const { navigation, request } = await startNavigation(RIDE_ID);
    request.flush([rideRow]);
    const counts = http.expectOne(countsUrl);
    expect(counts.request.body).toEqual({ p_ride_ids: [RIDE_ID] });

    save.error(new ProgressEvent('error'));
    counts.flush([{ ride_id: RIDE_ID, confirmed_count: 2 }]);
    expect(await navigation).not.toBe(firstPage);

    expect(detailsView().querySelector('[role="alert"]')?.textContent).toContain(
      'Não foi possível confirmar o salvamento das vagas. Tente novamente.',
    );
    expect(detailsView().querySelector<HTMLInputElement>('form input')?.valueAsNumber).toBe(4);
    expect(saveSeatsButton().disabled).toBe(false);

    submitSeats(4).flush([{ total_seats: 4, available_seats: 1 }]);
    await harness.fixture.whenStable();
    expect(detailsView().textContent).toContain('1 de 4 vagas disponíveis');
  });

  it('uses a new server read when the previous save finished before returning to the ride', async () => {
    setMinutesUntilDeparture(61);
    await showRideWithSeats();
    enterTotal(await openSeatForm(), 4);
    const save = submitSeats(4);

    await harness.navigateByUrl('/nao-encontrado');
    save.flush([{ total_seats: 4, available_seats: 2 }]);
    await showRideWithSeats({ ...rideRow, total_seats: 2 }, 1);

    expect(detailsView().textContent).toContain('1 de 2 vagas disponíveis');
    expect(detailsView().querySelector('[role="status"]')).toBeNull();
    expect((await openSeatForm()).valueAsNumber).toBe(2);
  });

  it('does not expose a pending save or its failure to a different account', async () => {
    setMinutesUntilDeparture(61);
    await showRideWithSeats();
    enterTotal(await openSeatForm(), 4);
    const request = submitSeats(4);
    await harness.navigateByUrl('/nao-encontrado');

    const otherDriver = { ...session.user, id: 'another-driver' };
    activeSession.set({ token: 'another-token', user: otherDriver });
    await showRideWithSeats({ ...rideRow, driver_id: otherDriver.id });
    expect(editSeatsButton()?.disabled).toBe(false);

    expect(request.cancelled).toBe(false);
    request.error(new ProgressEvent('error'));
    await harness.fixture.whenStable();
    expect(detailsView().querySelector('[role="alert"]')).toBeNull();
    expect((await openSeatForm()).valueAsNumber).toBe(3);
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
