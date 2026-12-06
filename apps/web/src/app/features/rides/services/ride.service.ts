import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import {
  catchError,
  combineLatest,
  defer,
  filter,
  finalize,
  map,
  Observable,
  of,
  shareReplay,
  startWith,
  switchMap,
  tap,
  throwError,
} from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { SUPABASE_REST_URL } from '../../../core/supabase-rest-url.token';
import {
  DriverProfileStatus,
  evaluateRideDriverEligibility,
  RideDriverEligibilityIssue,
} from '../models/ride-eligibility';
import { CreateRideInput, Ride } from '../models/ride.model';

interface SupabaseRideRow {
  id: string;
  driver_id: string;
  meeting_point_id: string;
  direction: Ride['direction'];
  departure_time: string;
  total_seats: number;
  status: Ride['status'];
}

export interface RideDetails {
  ride: Ride | null;
  error: string | null;
  seatUpdate?: PendingSeatUpdate;
  pendingCancellation?: Observable<RideCancellationResult>;
}

interface SupabaseRideSeatsRow {
  total_seats: number;
  available_seats: number;
}

export type RideSeatUpdateResult =
  | { seats: Pick<Ride, 'totalSeats' | 'availableSeats'>; error: null }
  | { seats: null; error: string };

interface RideCancellation {
  status: 'CANCELLED';
  penaltyPointsAdded: number;
  refundedBookings: number;
  alreadyCancelled: boolean;
}

export type RideCancellationResult =
  | { cancellation: RideCancellation; error: null }
  | { cancellation: null; error: string; retryable: boolean };

interface PendingSeatUpdate {
  userId: string;
  totalSeats: number;
  result: Observable<RideSeatUpdateResult>;
}

interface PendingRideCancellation {
  driverId: string;
  rideId: string;
  result: Observable<RideCancellationResult>;
}

interface SupabaseRideBookingCount {
  ride_id: string;
  confirmed_count: number;
}

interface SupabaseDriverProfileRow {
  status: DriverProfileStatus;
  cnh_number: string;
  crlv_number: string;
}

const RIDE_COLUMNS = 'id,driver_id,meeting_point_id,direction,departure_time,total_seats,status';
const RETURN_REPRESENTATION_HEADERS = new HttpHeaders({ Prefer: 'return=representation' });
const LOAD_RIDE_ERROR = 'Não foi possível carregar os detalhes da carona.';
const UPDATE_RIDE_SEATS_ERROR = 'Não foi possível confirmar o salvamento das vagas.';
const UPDATE_RIDE_SEATS_SESSION_ERROR = 'Entre novamente para editar as vagas.';
const CANCEL_RIDE_SESSION_ERROR = 'Entre novamente para cancelar a carona.';
const UNCONFIRMED_RIDE_CANCELLATION: RideCancellationResult = {
  cancellation: null,
  error: 'Não foi possível confirmar o cancelamento da carona. Tente novamente.',
  retryable: true,
};

/** Accesses rides in Supabase under the authenticated session and RLS policies. */
@Injectable({ providedIn: 'root' })
export class RideService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly restUrl = inject(SUPABASE_REST_URL).replace(/\/+$/, '');
  private readonly ridesUrl = `${this.restUrl}/rides`;
  private readonly bookingCountsUrl = `${this.restUrl}/rpc/get_confirmed_booking_counts`;

  private readonly pendingSeatUpdates = signal(new Map<string, PendingSeatUpdate>());
  private readonly pendingCancellations = signal(new Map<string, PendingRideCancellation>());

  isSeatUpdatePending(rideId: string): boolean {
    return this.pendingSeatUpdate(rideId) !== undefined;
  }

  getDriverEligibility(): Observable<RideDriverEligibilityIssue[]> {
    const session = this.authService.session();
    if (!session) {
      return throwError(() => this.unauthorizedError());
    }

    const profileUrl =
      `${this.restUrl}/driver_profiles?user_id=eq.${encodeURIComponent(session.user.id)}` +
      '&select=status,cnh_number,crlv_number&limit=1';

    return this.http.get<SupabaseDriverProfileRow[]>(profileUrl).pipe(
      map((rows) => {
        const row = rows[0];
        return evaluateRideDriverEligibility({
          user: {
            role: session.user.role,
            status: session.user.status,
          },
          profile: row
            ? {
                status: row.status,
                cnhNumber: row.cnh_number,
                crlvNumber: row.crlv_number,
              }
            : null,
        });
      }),
    );
  }

  createRide(input: CreateRideInput): Observable<Ride> {
    const driverId = this.authService.session()?.user.id;
    if (!driverId) {
      return throwError(() => this.unauthorizedError());
    }

    return this.http
      .post<SupabaseRideRow[]>(
        `${this.ridesUrl}?select=${RIDE_COLUMNS}`,
        {
          driver_id: driverId,
          meeting_point_id: input.meetingPointId,
          direction: input.direction,
          departure_time: input.departureTime,
          total_seats: input.totalSeats,
        },
        { headers: RETURN_REPRESENTATION_HEADERS },
      )
      .pipe(
        map((rows) => {
          const row = rows[0];
          if (!row) {
            throw new HttpErrorResponse({ status: 502, statusText: 'Missing Created Ride' });
          }
          return this.fromSupabase(row, 0);
        }),
      );
  }

  updateTotalSeats(rideId: string, totalSeats: number): Observable<RideSeatUpdateResult> {
    return defer(() => {
      const userId = this.authService.session()?.user.id;
      if (!userId) {
        return of({ seats: null, error: UPDATE_RIDE_SEATS_SESSION_ERROR });
      }

      const key = this.rideMutationKey(userId, rideId);
      const pending = this.pendingSeatUpdates().get(key);
      if (pending) {
        return pending.result;
      }

      const update = this.http
        .post<SupabaseRideSeatsRow[]>(`${this.restUrl}/rpc/update_ride_total_seats`, {
          p_ride_id: rideId,
          p_total_seats: totalSeats,
        })
        .pipe(
          map((rows): RideSeatUpdateResult => {
            const row = rows?.[0];
            if (!row) {
              return { seats: null, error: UPDATE_RIDE_SEATS_ERROR };
            }
            return {
              seats: { totalSeats: row.total_seats, availableSeats: row.available_seats },
              error: null,
            };
          }),
          catchError((error: unknown) =>
            of({ seats: null, error: this.updateRideSeatsErrorMessage(error) }),
          ),
          finalize(() =>
            this.pendingSeatUpdates.update((updates) => {
              const remaining = new Map(updates);
              remaining.delete(key);
              return remaining;
            }),
          ),
          // Keep tracking a started POST even when the details page is destroyed.
          shareReplay({ bufferSize: 1, refCount: false }),
        );

      this.pendingSeatUpdates.update((updates) =>
        new Map(updates).set(key, { userId, totalSeats, result: update }),
      );
      return update;
    });
  }

  cancelRide(rideId: string): Observable<RideCancellationResult> {
    return defer(() => {
      const userId = this.authService.session()?.user.id;
      if (!userId) {
        return of({ cancellation: null, error: CANCEL_RIDE_SESSION_ERROR, retryable: false });
      }

      const key = this.rideMutationKey(userId, rideId);
      const pending = this.pendingCancellations().get(key);
      if (pending) {
        return pending.result;
      }

      const cancellation = this.http
        .post<unknown>(`${this.restUrl}/rpc/cancel_ride`, { p_ride_id: rideId })
        .pipe(
          map((body) => this.readCancellationResult(body)),
          catchError((error: unknown) => {
            const message = this.cancelRideRejectionMessage(error);
            const result: RideCancellationResult = message
              ? { cancellation: null, error: message, retryable: false }
              : UNCONFIRMED_RIDE_CANCELLATION;
            return of(result);
          }),
          tap(() =>
            this.pendingCancellations.update((cancellations) => {
              const remaining = new Map(cancellations);
              remaining.delete(key);
              return remaining;
            }),
          ),
          // Keep the started POST and its result available across details page instances.
          shareReplay({ bufferSize: 1, refCount: false }),
        );

      this.pendingCancellations.update((cancellations) =>
        new Map(cancellations).set(key, { driverId: userId, rideId, result: cancellation }),
      );
      return cancellation;
    });
  }

  isCancellationPending(rideId: string): boolean {
    return this.pendingCancellation(rideId) !== undefined;
  }

  getMyRides(): Observable<Ride[]> {
    return defer(() => {
      const driverId = this.authService.session()?.user.id;
      if (!driverId) {
        return throwError(() => this.unauthorizedError());
      }

      const url = `${this.ridesUrl}?driver_id=eq.${encodeURIComponent(driverId)}&select=${RIDE_COLUMNS}`;
      const rides = this.http
        .get<SupabaseRideRow[]>(url)
        .pipe(switchMap((rows) => this.withAvailableSeats(rows)));
      const pending = [...this.pendingCancellations().values()].filter(
        (cancellation) => cancellation.driverId === driverId,
      );
      if (pending.length === 0) {
        return rides;
      }

      // A read started during cancellation can return a snapshot from before the POST committed.
      const cancelledIds = combineLatest(
        pending.map(({ rideId, result }) =>
          result.pipe(
            filter(({ cancellation }) => cancellation !== null),
            map(() => rideId),
            startWith(null),
          ),
        ),
      );
      return combineLatest([cancelledIds, rides]).pipe(
        filter(() => this.authService.session()?.user.id === driverId),
        map(([ids, list]): Ride[] =>
          list.map((ride) =>
            ids.includes(ride.id)
              ? { ...ride, status: 'CANCELLED', availableSeats: ride.totalSeats }
              : ride,
          ),
        ),
      );
    });
  }

  getRideById(id: string): Observable<Ride> {
    if (!this.authService.session()) {
      return throwError(() => this.unauthorizedError());
    }

    const url = `${this.ridesUrl}?id=eq.${encodeURIComponent(id)}&select=${RIDE_COLUMNS}&limit=1`;
    return this.http.get<SupabaseRideRow[]>(url).pipe(
      map((rows) => {
        const row = rows[0];
        if (!row) {
          throw new HttpErrorResponse({ status: 404, statusText: 'Not Found' });
        }
        return row;
      }),
      switchMap((row) => this.withAvailableSeats([row])),
      map(([ride]) => ride),
    );
  }

  getRideDetails(id: string): Observable<RideDetails> {
    return defer(() => {
      // Keep the in-flight result with this read through route activation.
      const seatUpdate = this.pendingSeatUpdate(id);
      const pendingCancellation = this.pendingCancellation(id);
      return this.getRideById(id).pipe(
        map((ride) => ({ ride, error: null, seatUpdate, pendingCancellation })),
        catchError((error: unknown) =>
          of({
            ride: null,
            error:
              error instanceof HttpErrorResponse && error.status === 404 ? null : LOAD_RIDE_ERROR,
          }),
        ),
      );
    });
  }

  private withAvailableSeats(rows: SupabaseRideRow[]): Observable<Ride[]> {
    if (rows.length === 0) {
      return of([]);
    }

    return this.http
      .post<SupabaseRideBookingCount[]>(this.bookingCountsUrl, {
        p_ride_ids: rows.map((row) => row.id),
      })
      .pipe(
        map((counts) => {
          const countByRideId = new Map(
            counts.map(({ ride_id, confirmed_count }) => [ride_id, confirmed_count]),
          );
          return rows.map((row) => {
            const confirmedCount = countByRideId.get(row.id);
            if (confirmedCount === undefined) {
              throw new HttpErrorResponse({ status: 403, statusText: 'Forbidden' });
            }
            if (!Number.isInteger(confirmedCount) || confirmedCount < 0) {
              throw new HttpErrorResponse({
                status: 502,
                statusText: 'Invalid Aggregate Response',
              });
            }
            return this.fromSupabase(row, confirmedCount);
          });
        }),
      );
  }

  private fromSupabase(row: SupabaseRideRow, confirmedCount: number): Ride {
    return {
      id: row.id,
      driverId: row.driver_id,
      meetingPointId: row.meeting_point_id,
      direction: row.direction,
      departureTime: row.departure_time,
      totalSeats: row.total_seats,
      availableSeats: row.total_seats - confirmedCount,
      status: row.status,
    };
  }

  private pendingCancellation(rideId: string): Observable<RideCancellationResult> | undefined {
    const userId = this.authService.session()?.user.id;
    return userId === undefined
      ? undefined
      : this.pendingCancellations().get(this.rideMutationKey(userId, rideId))?.result;
  }

  private readCancellationResult(body: unknown): RideCancellationResult {
    const row: unknown = Array.isArray(body) && body.length === 1 ? body[0] : null;
    if (
      typeof row !== 'object' ||
      row === null ||
      !('status' in row) ||
      row.status !== 'CANCELLED' ||
      !('penalty_points_added' in row) ||
      typeof row.penalty_points_added !== 'number' ||
      !Number.isSafeInteger(row.penalty_points_added) ||
      row.penalty_points_added < 0 ||
      !('refunded_bookings' in row) ||
      typeof row.refunded_bookings !== 'number' ||
      !Number.isSafeInteger(row.refunded_bookings) ||
      row.refunded_bookings < 0 ||
      !('already_cancelled' in row) ||
      typeof row.already_cancelled !== 'boolean'
    ) {
      return UNCONFIRMED_RIDE_CANCELLATION;
    }

    return {
      cancellation: {
        status: row.status,
        penaltyPointsAdded: row.penalty_points_added,
        refundedBookings: row.refunded_bookings,
        alreadyCancelled: row.already_cancelled,
      },
      error: null,
    };
  }

  private cancelRideRejectionMessage(error: unknown): string | undefined {
    if (!(error instanceof HttpErrorResponse)) {
      return undefined;
    }
    if (error.status === 401) {
      return CANCEL_RIDE_SESSION_ERROR;
    }

    const payload: unknown = error.error;
    if (
      typeof payload !== 'object' ||
      payload === null ||
      !('code' in payload) ||
      !('message' in payload)
    ) {
      return undefined;
    }

    if (payload.code === '42501' && payload.message === 'ride_cancel_requires_owner') {
      return 'Só o condutor desta carona pode cancelá-la.';
    }
    if (payload.code === 'PT409') {
      switch (payload.message) {
        case 'ride_cancel_window_closed':
          return 'O prazo para cancelar a carona terminou.';
        case 'ride_cancel_requires_scheduled':
          return 'Só é possível cancelar caronas agendadas.';
      }
    }

    return undefined;
  }

  private pendingSeatUpdate(rideId: string): PendingSeatUpdate | undefined {
    const userId = this.authService.session()?.user.id;
    return userId === undefined
      ? undefined
      : this.pendingSeatUpdates().get(this.rideMutationKey(userId, rideId));
  }

  private rideMutationKey(userId: string, rideId: string): string {
    return `${userId}/${rideId}`;
  }

  private updateRideSeatsErrorMessage(error: unknown): string {
    if (!(error instanceof HttpErrorResponse)) {
      return UPDATE_RIDE_SEATS_ERROR;
    }
    if (error.status === 0) {
      return `${UPDATE_RIDE_SEATS_ERROR} Tente novamente.`;
    }
    if (error.status === 401) {
      return UPDATE_RIDE_SEATS_SESSION_ERROR;
    }

    const payload: unknown = error.error;
    const message =
      typeof payload === 'object' && payload !== null && 'message' in payload
        ? payload.message
        : null;

    switch (message) {
      case 'ride_seat_edit_window_closed':
        return 'O prazo para editar as vagas terminou.';
      case 'ride_seat_edit_below_confirmed_count':
        return 'O novo total de vagas deve cobrir as reservas confirmadas.';
      case 'ride_seat_edit_requires_scheduled':
        return 'Só é possível editar as vagas de caronas agendadas.';
      case 'ride_seat_edit_requires_owner':
        return 'Só o condutor desta carona pode editar as vagas.';
      case 'ride_seat_edit_invalid_total':
        return 'Informe um número inteiro de 1 a 4.';
      default:
        return UPDATE_RIDE_SEATS_ERROR;
    }
  }

  private unauthorizedError(): HttpErrorResponse {
    return new HttpErrorResponse({ status: 401, statusText: 'Unauthorized' });
  }
}
