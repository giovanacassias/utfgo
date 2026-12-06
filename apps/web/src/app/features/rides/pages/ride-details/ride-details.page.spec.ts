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
const cancelRideUrl = `${REST_URL}/rpc/cancel_ride`;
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

  function cancellationButton(): HTMLButtonElement | null {
    return detailsView().querySelector('[data-cancel-ride]');
  }

  function confirmationButton(): HTMLButtonElement | null {
    return detailsView().querySelector('[data-confirm-cancellation]');
  }

  async function openCancellation() {
    const action = cancellationButton();
    expect(action?.disabled).toBe(false);
    action!.click();
    await harness.fixture.whenStable();
    expect(action?.getAttribute('aria-expanded')).toBe('true');
    expect(confirmationButton()).not.toBeNull();
  }

  function submitCancellation() {
    confirmationButton()!.click();
    const request = http.expectOne({ method: 'POST', url: cancelRideUrl });
    expect(request.request.headers.get('Authorization')).toBe('Bearer driver-access-token');
    expect(request.request.body).toEqual({ p_ride_id: RIDE_ID });
    return request;
  }

  function cancellationResponse(points: number, refunds: number, alreadyCancelled = false) {
    return [
      {
        status: 'CANCELLED',
        penalty_points_added: points,
        refunded_bookings: refunds,
        already_cancelled: alreadyCancelled,
      },
    ];
  }

  it('explains the two penalty windows and refunds before asking the owner to confirm', async () => {
    setMinutesUntilDeparture(60);
    await showRideWithSeats();

    await openCancellation();
    expect(detailsView().textContent).toContain('60 minutos ou mais de antecedência');
    expect(detailsView().textContent).toContain('menos de 60 minutos, antes da saída');
    expect(detailsView().textContent).toContain('2 pontos');
    expect(detailsView().textContent).toContain('reservas pendentes ou confirmadas');
    detailsView().querySelector<HTMLButtonElement>('[data-dismiss-cancellation]')!.click();
    await harness.fixture.whenStable();

    http.expectNone(cancelRideUrl);
    expect(confirmationButton()).toBeNull();
    expect(cancellationButton()?.getAttribute('aria-expanded')).toBe('false');
    expect(detailsView().textContent).toContain('Agendada');
  });

  it.each([0, -1])('offers no cancellation with %i minutes until departure', async (minutes) => {
    setMinutesUntilDeparture(minutes);
    await showRideWithSeats();

    expect(cancellationButton()).toBeNull();
  });

  it('offers cancellation at 59 minutes only to the authenticated owner', async () => {
    setMinutesUntilDeparture(59);
    activeSession.set({ ...session, user: { ...session.user, id: 'another-driver' } });
    await showRideWithSeats();
    expect(cancellationButton()).toBeNull();

    activeSession.set(session);
    await harness.fixture.whenStable();
    await openCancellation();
    activeSession.set(null);
    await harness.fixture.whenStable();

    expect(cancellationButton()).toBeNull();
    expect(confirmationButton()).toBeNull();
    http.expectNone(cancelRideUrl);
  });

  it.each(['IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'EXPIRED'])(
    'offers no cancellation for a ride with status %s',
    async (status) => {
      setMinutesUntilDeparture(61);
      await showRideWithSeats({ ...rideRow, status });

      expect(cancellationButton()).toBeNull();
    },
  );

  it('blocks a duplicate confirmation and shows the server outcome only after the POST succeeds', async () => {
    setMinutesUntilDeparture(60);
    await showRideWithSeats();
    await openCancellation();

    const button = confirmationButton()!;
    const request = submitCancellation();
    button.click();
    http.expectNone(cancelRideUrl);
    await vi.waitFor(() => expect(button.disabled).toBe(true));
    expect(detailsView().textContent).toContain('Agendada');
    expect(detailsView().textContent).not.toContain('Carona cancelada.');

    request.flush(cancellationResponse(0, 2));
    await harness.fixture.whenStable();

    expect(detailsView().textContent).toContain('Cancelada');
    expect(detailsView().querySelector('[role="status"]')?.textContent).toContain('Carona cancelada.');
    expect(detailsView().textContent).toContain('Fichas devolvidas em 2 reservas.');
    expect(detailsView().textContent).toContain('Nenhum ponto de penalidade foi adicionado.');
    expect(detailsView().textContent).not.toContain('vagas disponíveis');
    expect(cancellationButton()).toBeNull();
    expect(confirmationButton()).toBeNull();

    const listNavigation = harness.navigateByUrl('/caronas');
    const list = await vi.waitFor(() =>
      http.expectOne(`${REST_URL}/rides?driver_id=eq.${DRIVER_ID}&select=${RIDE_COLUMNS}`),
    );
    const scheduledId = 'e4303a10-55fa-4ae3-9592-8b2ad5e30102';
    list.flush([
      { ...rideRow, status: 'CANCELLED' },
      { ...rideRow, id: scheduledId, departure_time: '2026-12-12T12:30:00.000Z' },
    ]);
    http.expectOne(countsUrl).flush([
      { ride_id: RIDE_ID, confirmed_count: 0 },
      { ride_id: scheduledId, confirmed_count: 0 },
    ]);
    await listNavigation;
    await harness.fixture.whenStable();

    const listView = harness.routeNativeElement!;
    const history = listView.querySelector('[aria-labelledby="ride-history-title"]');
    const upcoming = listView.querySelector('[aria-labelledby="upcoming-rides-title"]');
    expect(history?.querySelector(`[data-ride-id="${RIDE_ID}"]`)?.textContent).toContain(
      'Cancelada',
    );
    expect(upcoming?.querySelector(`[data-ride-id="${RIDE_ID}"]`)).toBeNull();
    expect(upcoming?.querySelector(`[data-ride-id="${scheduledId}"]`)).not.toBeNull();
  });
it.each(['before', 'after'])(
    'moves the ride to history when the list read finishes %s cancellation',
    async (readOrder) => {
      setMinutesUntilDeparture(60);
      await showRideWithSeats();
      await openCancellation();
      const cancel = submitCancellation();

      const navigation = harness.navigateByUrl('/caronas');
      const list = await vi.waitFor(() =>
        http.expectOne(`${REST_URL}/rides?driver_id=eq.${DRIVER_ID}&select=${RIDE_COLUMNS}`),
      );
      list.flush([rideRow]);
      const counts = http.expectOne(countsUrl);
      const rideInSection = (title: string) =>
        harness.routeNativeElement!.querySelector(
          `[aria-labelledby="${title}"] [data-ride-id="${RIDE_ID}"]`,
        );

      if (readOrder === 'before') {
        counts.flush([{ ride_id: RIDE_ID, confirmed_count: 2 }]);
        await navigation;
        await harness.fixture.whenStable();
        expect(rideInSection('upcoming-rides-title')?.textContent).toContain('Agendada');
      }

      expect(cancel.cancelled).toBe(false);
      cancel.flush(cancellationResponse(0, 2));
      if (readOrder === 'after') {
        counts.flush([{ ride_id: RIDE_ID, confirmed_count: 2 }]);
        await navigation;
      }
      await harness.fixture.whenStable();

      expect(rideInSection('ride-history-title')?.textContent ?? '').toContain('Cancelada');
      expect(rideInSection('upcoming-rides-title')).toBeNull();
    },
  );

  it('does not apply a previous account cancellation to the current account list', async () => {
    setMinutesUntilDeparture(60);
    await showRideWithSeats();
    await openCancellation();
    const cancel = submitCancellation();
    const otherDriver = { ...session.user, id: 'another-driver' };
    activeSession.set({ token: 'another-token', user: otherDriver });

    const navigation = harness.navigateByUrl('/caronas');
    const list = await vi.waitFor(() =>
      http.expectOne(`${REST_URL}/rides?driver_id=eq.${otherDriver.id}&select=${RIDE_COLUMNS}`),
    );
    expect(list.request.headers.get('Authorization')).toBe('Bearer another-token');
    list.flush([{ ...rideRow, driver_id: otherDriver.id }]);
    http.expectOne(countsUrl).flush([{ ride_id: RIDE_ID, confirmed_count: 2 }]);
    await navigation;
    expect(cancel.cancelled).toBe(false);
    cancel.flush(cancellationResponse(0, 2));
    await harness.fixture.whenStable();

    expect(harness.routeNativeElement!.textContent).toContain('Agendada');
    expect(
      harness.routeNativeElement!.querySelector('[aria-labelledby="ride-history-title"]'),
    ).toBeNull();
  });

  it('shows two penalty points only when the server reports them', async () => {
    setMinutesUntilDeparture(61);
    await showRideWithSeats();
    await openCancellation();
    setMinutesUntilDeparture(59);

    submitCancellation().flush(cancellationResponse(2, 0));
    await harness.fixture.whenStable();

    expect(detailsView().querySelector('[role="status"]')?.textContent).toContain(
      '2 pontos de penalidade foram adicionados.',
    );
  });

  it('submits an open confirmation at departure and displays the server rejection', async () => {
    setMinutesUntilDeparture(59);
    await showRideWithSeats();
    await openCancellation();
    setMinutesUntilDeparture(0);

    submitCancellation().flush(
      { code: 'PT409', message: 'ride_cancel_window_closed' },
      { status: 409, statusText: 'Conflict' },
    );
    await harness.fixture.whenStable();

    expect(detailsView().querySelector('[role="alert"]')?.textContent).toContain(
      'O prazo para cancelar a carona terminou.',
    );
    expect(detailsView().textContent).toContain('Agendada');
    expect(confirmationButton()?.disabled).toBe(true);
    confirmationButton()?.click();
    http.expectNone(cancelRideUrl);
  });

  it('keeps the confirmation open after a lost response and accepts an already-cancelled retry', async () => {
    setMinutesUntilDeparture(59);
    await showRideWithSeats();
    await openCancellation();

    submitCancellation().error(new ProgressEvent('error'));
    await harness.fixture.whenStable();

    expect(detailsView().querySelector('[role="alert"]')?.textContent).toContain(
      'Não foi possível confirmar o cancelamento da carona.',
    );
    expect(confirmationButton()?.textContent).toContain('Tentar novamente');
    expect(confirmationButton()?.disabled).toBe(false);
    expect(detailsView().textContent).toContain('Agendada');

    setMinutesUntilDeparture(0);
    submitCancellation().flush(cancellationResponse(0, 0, true));
    await harness.fixture.whenStable();

    const outcome = detailsView().querySelector('[role="status"]')?.textContent;
    expect(outcome).toContain('Esta carona já estava cancelada.');
    expect(outcome).not.toContain('Nenhum ponto');
    expect(detailsView().querySelector('[role="alert"]')).toBeNull();
    expect(cancellationButton()).toBeNull();
  });

  it('coordinates cancellation and seat updates on the same page', async () => {
    setMinutesUntilDeparture(61);
    await showRideWithSeats();
    enterTotal(await openSeatForm(), 4);
    const seats = submitSeats(4);
    await vi.waitFor(() => expect(cancellationButton()?.disabled).toBe(true));
    cancellationButton()?.click();
    http.expectNone(cancelRideUrl);

    seats.flush([{ total_seats: 4, available_seats: 3 }]);
    await harness.fixture.whenStable();
    enterTotal(await openSeatForm(), 2);
    await openCancellation();
    const cancel = submitCancellation();
    await vi.waitFor(() => expect(saveSeatsButton().disabled).toBe(true));
    detailsView()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    http.expectNone(updateSeatsUrl);

    cancel.flush(cancellationResponse(0, 1));
    await harness.fixture.whenStable();

    expect(detailsView().textContent).toContain('Cancelada');
    expect(detailsView().textContent).not.toContain('vagas disponíveis');
    expect(detailsView().textContent).not.toContain('Vagas atualizadas com sucesso.');
    expect(editSeatsButton()).toBeUndefined();
    expect(detailsView().querySelector('form')).toBeNull();
  });

  it('restores the pending cancellation after navigating from A to B and back', async () => {
    setMinutesUntilDeparture(61);
    const firstPage = await showRideWithSeats();
    await openCancellation();
    const cancel = submitCancellation();

    const secondId = 'e4303a10-55fa-4ae3-9592-8b2ad5e30102';
    expect(await showRideWithSeats({ ...rideRow, id: secondId })).toBe(firstPage);
    expect(cancel.cancelled).toBe(false);
    expect(cancellationButton()?.disabled).toBe(false);
    expect(confirmationButton()).toBeNull();

    expect(await showRideWithSeats()).toBe(firstPage);
    expect(cancellationButton()?.disabled).toBe(true);
    expect(confirmationButton()?.disabled).toBe(true);
    expect(editSeatsButton()?.disabled).toBe(true);
    confirmationButton()?.click();
    http.expectNone(cancelRideUrl);

    cancel.error(new ProgressEvent('error'));
    await harness.fixture.whenStable();
    expect(detailsView().querySelector('[role="alert"]')?.textContent).toContain(
      'Não foi possível confirmar o cancelamento da carona.',
    );

    submitCancellation().flush(cancellationResponse(0, 0));
    await harness.fixture.whenStable();
    expect(detailsView().textContent).toContain('Cancelada');
  });

  it('applies a cancellation that resolves during the return read of the ride', async () => {
    setMinutesUntilDeparture(61);
    const firstPage = await showRideWithSeats();
    await openCancellation();
    const cancel = submitCancellation();

    const secondId = 'e4303a10-55fa-4ae3-9592-8b2ad5e30102';
    await showRideWithSeats({ ...rideRow, id: secondId });
    const { navigation, request } = await startNavigation(RIDE_ID);
    request.flush([rideRow]);
    const counts = http.expectOne(countsUrl);
    cancel.flush(cancellationResponse(0, 2));
    expect(detailsView().textContent).toContain('Agendada');

    counts.flush([{ ride_id: RIDE_ID, confirmed_count: 0 }]);
    expect(await navigation).toBe(firstPage);
    expect(detailsView().textContent).toContain('Cancelada');
    expect(detailsView().textContent).not.toContain('vagas disponíveis');
    expect(cancellationButton()).toBeNull();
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
