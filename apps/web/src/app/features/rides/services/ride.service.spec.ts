import { HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { authInterceptor } from '../../../core/auth/auth.interceptor';
import { AuthService } from '../../../core/auth/auth.service';
import { AuthSession } from '../../../core/models/auth.model';
import { SUPABASE_REST_URL } from '../../../core/supabase-rest-url.token';
import { RideDriverEligibilityIssue } from '../models/ride-eligibility';
import { Ride } from '../models/ride.model';
import { RideService } from './ride.service';

const DRIVER_ID = 'c1103a10-55fa-4ae3-9592-8b2ad5e301f8';
const RIDE_ID = 'd2203a10-55fa-4ae3-9592-8b2ad5e30101';
const REST_URL = 'https://utfgo.supabase.co/rest/v1';
const RIDE_COLUMNS = 'id,driver_id,meeting_point_id,direction,departure_time,total_seats,status';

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

const ride = {
  id: RIDE_ID,
  driverId: DRIVER_ID,
  meetingPointId: rideRow.meeting_point_id,
  direction: 'TO_CAMPUS',
  departureTime: rideRow.departure_time,
  totalSeats: 3,
  availableSeats: 1,
  status: 'SCHEDULED',
};

const rideColumns = RIDE_COLUMNS;
const rideCountsUrl = `${REST_URL}/rpc/get_confirmed_booking_counts`;
const updateTotalSeatsUrl = `${REST_URL}/rpc/update_ride_total_seats`;
const cancelRideUrl = `${REST_URL}/rpc/cancel_ride`;
const cancelledRow = {
  status: 'CANCELLED',
  penalty_points_added: 2,
  refunded_bookings: 3,
  already_cancelled: false,
};
const cancelledResult = {
  cancellation: {
    status: 'CANCELLED',
    penaltyPointsAdded: 2,
    refundedBookings: 3,
    alreadyCancelled: false,
  },
  error: null,
};
const unconfirmedCancellation = {
  cancellation: null,
  error: 'Não foi possível confirmar o cancelamento da carona. Tente novamente.',
  retryable: true,
};

describe('RideService Supabase requests', () => {
  const driverProfileUrl =
    `${REST_URL}/driver_profiles?user_id=eq.${DRIVER_ID}` +
    '&select=status,cnh_number,crlv_number&limit=1';
  let service: RideService;
  let httpMock: HttpTestingController;
  let authSession: ReturnType<typeof signal<AuthSession | null>>;

  beforeEach(() => {
    authSession = signal<AuthSession | null>(session);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: SUPABASE_REST_URL, useValue: REST_URL },
        { provide: AuthService, useValue: { session: authSession.asReadonly() } },
      ],
    });

    service = TestBed.inject(RideService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('loads every ride for the authenticated driver and maps the aggregate count', () => {
    let result: Ride[] | undefined;

    service.getMyRides().subscribe((rides) => (result = rides));

    const request = httpMock.expectOne(
      `${REST_URL}/rides?driver_id=eq.${DRIVER_ID}&select=${RIDE_COLUMNS}`,
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer driver-access-token');
    expect(request.request.url).not.toContain('status=');
    request.flush([rideRow]);

    const countsRequest = httpMock.expectOne(rideCountsUrl);
    expect(countsRequest.request.method).toBe('POST');
    expect(countsRequest.request.body).toEqual({ p_ride_ids: [RIDE_ID] });
    expect(countsRequest.request.headers.get('Authorization')).toBe('Bearer driver-access-token');
    countsRequest.flush([{ ride_id: RIDE_ID, confirmed_count: 2 }]);

    expect(result).toEqual([ride]);
  });

  it('returns an empty list without requesting an aggregate when the driver has no rides', () => {
    let result: Ride[] | undefined;

    service.getMyRides().subscribe((rides) => (result = rides));

    httpMock
      .expectOne(`${REST_URL}/rides?driver_id=eq.${DRIVER_ID}&select=${rideColumns}`)
      .flush([]);

    expect(result).toEqual([]);
    httpMock.expectNone(rideCountsUrl);
  });

  it('does not request the driver list without an authenticated session', () => {
    let error: unknown;
    authSession.set(null);

    service.getMyRides().subscribe({ error: (requestError) => (error = requestError) });

    expect(error).toBeInstanceOf(HttpErrorResponse);
    expect((error as HttpErrorResponse).status).toBe(401);
    httpMock.expectNone(`${REST_URL}/rides`);
  });

  it('loads one ride by ID with the authenticated session and maps its columns', () => {
    let result: Ride | undefined;

    service.getRideById(RIDE_ID).subscribe((foundRide) => (result = foundRide));

    const request = httpMock.expectOne(
      `${REST_URL}/rides?id=eq.${RIDE_ID}&select=${RIDE_COLUMNS}&limit=1`,
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer driver-access-token');
    request.flush([rideRow]);

    const countsRequest = httpMock.expectOne(rideCountsUrl);
    expect(countsRequest.request.method).toBe('POST');
    expect(countsRequest.request.body).toEqual({ p_ride_ids: [RIDE_ID] });
    expect(countsRequest.request.headers.get('Authorization')).toBe('Bearer driver-access-token');
    countsRequest.flush([{ ride_id: RIDE_ID, confirmed_count: 2 }]);

    expect(result).toEqual(ride);
  });

  it('does not request a ride by ID without an authenticated session', () => {
    let error: unknown;
    authSession.set(null);

    service.getRideById(RIDE_ID).subscribe({ error: (requestError) => (error = requestError) });

    expect(error).toBeInstanceOf(HttpErrorResponse);
    expect((error as HttpErrorResponse).status).toBe(401);
    httpMock.expectNone(`${REST_URL}/rides`);
  });

  it('loads the authenticated driver profile and evaluates eligibility', () => {
    let result: RideDriverEligibilityIssue[] | undefined;

    service.getDriverEligibility().subscribe((issues) => (result = issues));

    const request = httpMock.expectOne(driverProfileUrl);
    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer driver-access-token');
    request.flush([{ status: 'APPROVED', cnh_number: 'CNH-123', crlv_number: 'CRLV-456' }]);

    expect(result).toEqual([]);
  });

  it('marks a missing driver profile as ineligible', () => {
    let result: RideDriverEligibilityIssue[] | undefined;

    service.getDriverEligibility().subscribe((issues) => (result = issues));
    httpMock.expectOne(driverProfileUrl).flush([]);

    expect(result).toEqual(['DRIVER_PROFILE_NOT_APPROVED']);
  });

  it('marks blank driver documents as invalid', () => {
    let result: RideDriverEligibilityIssue[] | undefined;

    service.getDriverEligibility().subscribe((issues) => (result = issues));
    httpMock
      .expectOne(driverProfileUrl)
      .flush([{ status: 'APPROVED', cnh_number: ' ', crlv_number: '' }]);

    expect(result).toEqual(['DRIVER_DOCUMENTS_INVALID']);
  });

  it('does not request a driver profile without an authenticated session', () => {
    let error: unknown;
    authSession.set(null);

    service.getDriverEligibility().subscribe({ error: (requestError) => (error = requestError) });

    expect(error).toBeInstanceOf(HttpErrorResponse);
    expect((error as HttpErrorResponse).status).toBe(401);
    httpMock.expectNone(`${REST_URL}/driver_profiles`);
  });

  it('treats an empty detail response as not found', () => {
    let error: unknown;

    service.getRideById(RIDE_ID).subscribe({ error: (requestError) => (error = requestError) });

    httpMock
      .expectOne(`${REST_URL}/rides?id=eq.${RIDE_ID}&select=${RIDE_COLUMNS}&limit=1`)
      .flush([]);

    expect(error).toBeInstanceOf(HttpErrorResponse);
    expect((error as HttpErrorResponse).status).toBe(404);
  });

  it('preserves network errors when loading a ride', () => {
    let error: unknown;

    service.getRideById(RIDE_ID).subscribe({ error: (requestError) => (error = requestError) });

    httpMock
      .expectOne(`${REST_URL}/rides?id=eq.${RIDE_ID}&select=${RIDE_COLUMNS}&limit=1`)
      .error(new ProgressEvent('error'));

    expect(error).toBeInstanceOf(HttpErrorResponse);
    expect((error as HttpErrorResponse).status).toBe(0);
  });

  it('propagates errors from the confirmed-booking aggregate', () => {
    let error: unknown;

    service.getRideById(RIDE_ID).subscribe({ error: (requestError) => (error = requestError) });

    httpMock
      .expectOne(`${REST_URL}/rides?id=eq.${RIDE_ID}&select=${RIDE_COLUMNS}&limit=1`)
      .flush([rideRow]);
    httpMock
      .expectOne(rideCountsUrl)
      .flush({ message: 'Aggregate unavailable' }, { status: 500, statusText: 'Server Error' });

    expect(error).toBeInstanceOf(HttpErrorResponse);
    expect((error as HttpErrorResponse).status).toBe(500);
  });

  it('fails when the aggregate does not return a count for the ride', () => {
    let error: unknown;

    service.getRideById(RIDE_ID).subscribe({ error: (requestError) => (error = requestError) });

    httpMock
      .expectOne(`${REST_URL}/rides?id=eq.${RIDE_ID}&select=${RIDE_COLUMNS}&limit=1`)
      .flush([rideRow]);
    httpMock.expectOne(rideCountsUrl).flush([]);

    expect(error).toBeInstanceOf(HttpErrorResponse);
    expect((error as HttpErrorResponse).status).toBe(403);
  });

  it('creates a scheduled ride for the authenticated driver', () => {
    let result: Ride | undefined;

    service
      .createRide({
        meetingPointId: rideRow.meeting_point_id,
        direction: 'TO_CAMPUS',
        departureTime: '2026-12-10T12:30:00.000Z',
        totalSeats: 3,
      })
      .subscribe((createdRide) => (result = createdRide));

    const request = httpMock.expectOne(`${REST_URL}/rides?select=${RIDE_COLUMNS}`);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Authorization')).toBe('Bearer driver-access-token');
    expect(request.request.headers.get('Prefer')).toBe('return=representation');
    expect(request.request.body).toEqual({
      driver_id: DRIVER_ID,
      meeting_point_id: rideRow.meeting_point_id,
      direction: 'TO_CAMPUS',
      departure_time: '2026-12-10T12:30:00.000Z',
      total_seats: 3,
    });
    request.flush([rideRow]);

    expect(result).toEqual({ ...ride, availableSeats: 3 });
  });

  it('does not create a ride without an authenticated session', () => {
    let error: unknown;
    authSession.set(null);

    service
      .createRide({
        meetingPointId: rideRow.meeting_point_id,
        direction: 'TO_CAMPUS',
        departureTime: '2026-12-10T12:30:00.000Z',
        totalSeats: 3,
      })
      .subscribe({ error: (requestError) => (error = requestError) });

    expect(error).toBeInstanceOf(HttpErrorResponse);
    expect((error as HttpErrorResponse).status).toBe(401);
    httpMock.expectNone(`${REST_URL}/rides`);
  });

  describe('cancelling a ride', () => {
    it('sends an authenticated POST and returns the confirmed cancellation', async () => {
      const result = firstValueFrom(service.cancelRide(RIDE_ID));

      const request = httpMock.expectOne({ method: 'POST', url: cancelRideUrl });
      expect(request.request.headers.get('Authorization')).toBe('Bearer driver-access-token');
      expect(request.request.headers.has('apikey')).toBe(true);
      expect(request.request.body).toEqual({ p_ride_id: RIDE_ID });
      request.flush([cancelledRow]);

      await expect(result).resolves.toEqual(cancelledResult);
    });

    it('reports an already cancelled ride without repeating points or refunds', async () => {
      const result = firstValueFrom(service.cancelRide(RIDE_ID));

      httpMock
        .expectOne(cancelRideUrl)
        .flush([
          {
            ...cancelledRow,
            penalty_points_added: 0,
            refunded_bookings: 0,
            already_cancelled: true,
          },
        ]);

      await expect(result).resolves.toEqual({
        cancellation: {
          status: 'CANCELLED',
          penaltyPointsAdded: 0,
          refundedBookings: 0,
          alreadyCancelled: true,
        },
        error: null,
      });
    });

    it('does not send the request without a session at subscription time', async () => {
      const cancellation = service.cancelRide(RIDE_ID);
      authSession.set(null);

      const result = firstValueFrom(cancellation);

      httpMock.expectNone(cancelRideUrl);
      await expect(result).resolves.toEqual({
        cancellation: null,
        error: 'Entre novamente para cancelar a carona.',
        retryable: false,
      });
    });

    it.each([
      ['PT409', 'ride_cancel_window_closed', 409, 'O prazo para cancelar a carona terminou.'],
      ['PT409', 'ride_cancel_requires_scheduled', 409, 'Só é possível cancelar caronas agendadas.'],
      ['42501', 'ride_cancel_requires_owner', 403, 'Só o condutor desta carona pode cancelá-la.'],
    ])('maps confirmed rejection %s/%s', async (code, message, status, error) => {
      const result = firstValueFrom(service.cancelRide(RIDE_ID));

      httpMock
        .expectOne(cancelRideUrl)
        .flush({ code, message }, { status, statusText: 'Rejected' });

      await expect(result).resolves.toEqual({ cancellation: null, error, retryable: false });
    });

    it('reports an expired session when the interceptor redirects to login', async () => {
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const result = firstValueFrom(service.cancelRide(RIDE_ID));

      httpMock
        .expectOne(cancelRideUrl)
        .flush(
          { code: 'PGRST301', message: 'JWT expired' },
          { status: 401, statusText: 'Unauthorized' },
        );

      await expect(result).resolves.toEqual({
        cancellation: null,
        error: 'Entre novamente para cancelar a carona.',
        retryable: false,
      });
      expect(navigate).toHaveBeenCalledWith(['/entrar']);
    });

    it('reports a network failure and sends a new POST on retry', async () => {
      const cancellation = service.cancelRide(RIDE_ID);
      const result = firstValueFrom(cancellation);

      httpMock.expectOne(cancelRideUrl).error(new ProgressEvent('error'));

      await expect(result).resolves.toEqual(unconfirmedCancellation);

      const retry = firstValueFrom(cancellation);
      httpMock.expectOne({ method: 'POST', url: cancelRideUrl }).flush([cancelledRow]);
      await expect(retry).resolves.toEqual(cancelledResult);
    });

    it('reports a concurrent booking write as recoverable', async () => {
      const result = firstValueFrom(service.cancelRide(RIDE_ID));

      httpMock
        .expectOne(cancelRideUrl)
        .flush({ code: '55P03' }, { status: 500, statusText: 'Error' });

      await expect(result).resolves.toEqual(unconfirmedCancellation);
    });

    it.each([
      { name: 'empty', body: [] },
      { name: 'unwrapped', body: cancelledRow },
      { name: 'unexpected status', body: [{ ...cancelledRow, status: 'SCHEDULED' }] },
      { name: 'invalid points', body: [{ ...cancelledRow, penalty_points_added: '2' }] },
      { name: 'invalid booking count', body: [{ ...cancelledRow, refunded_bookings: -1 }] },
      { name: 'missing result flag', body: [{ ...cancelledRow, already_cancelled: undefined }] },
      { name: 'multiple rows', body: [cancelledRow, cancelledRow] },
    ])('treats the $name response as unconfirmed', async ({ body }) => {
      const result = firstValueFrom(service.cancelRide(RIDE_ID));

      httpMock.expectOne(cancelRideUrl).flush(body);

      await expect(result).resolves.toEqual(unconfirmedCancellation);
    });

    it('keeps a single pending cancellation after the caller unsubscribes', async () => {
      const caller = service.cancelRide(RIDE_ID).subscribe();
      const request = httpMock.expectOne(cancelRideUrl);
      caller.unsubscribe();

      expect(request.cancelled).toBe(false);
      expect(service.isCancellationPending(RIDE_ID)).toBe(true);
      const reopened = firstValueFrom(service.getRideDetails(RIDE_ID));
      httpMock
        .expectOne(`${REST_URL}/rides?id=eq.${RIDE_ID}&select=${RIDE_COLUMNS}&limit=1`)
        .flush([rideRow]);
      const joined = firstValueFrom(service.cancelRide(RIDE_ID));
      httpMock.expectNone(cancelRideUrl);
      request.flush([cancelledRow]);
      httpMock.expectOne(rideCountsUrl).flush([{ ride_id: RIDE_ID, confirmed_count: 2 }]);

      const pendingCancellation = (await reopened).pendingCancellation;
      expect(pendingCancellation).toBeDefined();
      if (pendingCancellation) {
        await expect(firstValueFrom(pendingCancellation)).resolves.toEqual(cancelledResult);
      }
      await expect(joined).resolves.toEqual(cancelledResult);
      expect(service.isCancellationPending(RIDE_ID)).toBe(false);
    });
  });

  describe('updating total seats', () => {
    it('sends the ride ID and numeric total with auth and returns the confirmed counts', async () => {
      const result = firstValueFrom(service.updateTotalSeats(RIDE_ID, 4));

      const request = httpMock.expectOne({ method: 'POST', url: updateTotalSeatsUrl });
      expect(request.request.headers.get('Authorization')).toBe('Bearer driver-access-token');
      expect(request.request.headers.has('apikey')).toBe(true);
      expect(request.request.body).toEqual({ p_ride_id: RIDE_ID, p_total_seats: 4 });
      request.flush([{ total_seats: 3, available_seats: 2 }]);

      await expect(result).resolves.toEqual({
        seats: { totalSeats: 3, availableSeats: 2 },
        error: null,
      });
    });

    it('does not send an update without an authenticated session', async () => {
      authSession.set(null);

      const result = firstValueFrom(service.updateTotalSeats(RIDE_ID, 4));

      httpMock.expectNone(updateTotalSeatsUrl);
      await expect(result).resolves.toEqual({
        seats: null,
        error: 'Entre novamente para editar as vagas.',
      });
    });

    it.each([
      ['ride_seat_edit_window_closed', 'O prazo para editar as vagas terminou.'],
      [
        'ride_seat_edit_below_confirmed_count',
        'O novo total de vagas deve cobrir as reservas confirmadas.',
      ],
    ])('maps PostgREST conflict %s to a message for the driver', async (message, error) => {
      const result = firstValueFrom(service.updateTotalSeats(RIDE_ID, 1));

      httpMock
        .expectOne({ method: 'POST', url: updateTotalSeatsUrl })
        .flush({ code: 'PT409', message }, { status: 409, statusText: 'Conflict' });

      await expect(result).resolves.toEqual({ seats: null, error });
    });

    it('reports that the update could not be confirmed after a network failure', async () => {
      const result = firstValueFrom(service.updateTotalSeats(RIDE_ID, 4));

      httpMock
        .expectOne({ method: 'POST', url: updateTotalSeatsUrl })
        .error(new ProgressEvent('error'));

      await expect(result).resolves.toEqual({
        seats: null,
        error: 'Não foi possível confirmar o salvamento das vagas. Tente novamente.',
      });
    });
  });
});
