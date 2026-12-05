import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { catchError, firstValueFrom, map, Observable, of } from 'rxjs';
import { SUPABASE_REST_URL } from '../../../core/supabase-rest-url.token';
import { CreateMeetingPointPayload, MeetingPoint } from '../models/meeting-point.model';

export const DUPLICATE_MEETING_POINT_ERROR =
  'Já existe um ponto de encontro com este nome neste endereço.';

const LOAD_ERROR = 'Não foi possível carregar os pontos de encontro. Tente novamente.';
const CREATE_ERROR = 'Não foi possível cadastrar o ponto de encontro. Tente novamente.';
const TOGGLE_ERROR = 'Não foi possível atualizar o status do ponto de encontro. Tente novamente.';
const NOT_FOUND_ERROR = 'Ponto de encontro não encontrado.';
const NETWORK_ERROR =
  'Não foi possível conectar ao servidor de pontos de encontro. Verifique sua conexão e tente novamente.';
const RETURN_REPRESENTATION_HEADERS = new HttpHeaders({ Prefer: 'return=representation' });

interface SupabaseMeetingPoint {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  is_active: boolean;
  created_at: string;
}

export interface MeetingPointDetails {
  point: MeetingPoint | null;
  error: string | null;
}

/** Manages the meeting point list, creation with uniqueness check and soft delete (status toggle). */
@Injectable({ providedIn: 'root' })
export class MeetingPointsService {
  private readonly http = inject(HttpClient);
  private readonly tableUrl = `${inject(SUPABASE_REST_URL).replace(/\/+$/, '')}/meeting_points`;

  private readonly _points = signal<MeetingPoint[]>([]);
  private readonly _loadingLoad = signal<boolean>(false);
  private readonly _loadingCreate = signal<boolean>(false);
  private readonly pendingToggles = signal(0);
  private readonly _error = signal<string | null>(null);

  readonly points = this._points.asReadonly();
  readonly loading = {
    load: this._loadingLoad.asReadonly(),
    create: this._loadingCreate.asReadonly(),
    toggle: computed(() => this.pendingToggles() > 0),
  };
  readonly isLoading = computed(
    () => this.loading.load() || this.loading.create() || this.loading.toggle(),
  );
  readonly error = this._error.asReadonly();

  /** Loads every meeting point from the backend. */
  async loadPoints(): Promise<void> {
    this._loadingLoad.set(true);
    this._error.set(null);

    try {
      const points = await firstValueFrom(
        this.http
          .get<SupabaseMeetingPoint[]>(`${this.tableUrl}?select=*`)
          .pipe(map((rows) => rows.map((row) => this.fromSupabase(row)))),
      );

      this._points.set(points);
    } catch (err: unknown) {
      this._error.set(this.formatError(err, LOAD_ERROR));
    } finally {
      this._loadingLoad.set(false);
    }
  }

  loadPoint(id: string): Observable<MeetingPointDetails> {
    return this.getPointById(id).pipe(
      map((point) => {
        this.storePoint(point);
        return { point, error: null };
      }),
      catchError((err: unknown) =>
        of({
          point: null,
          error:
            err instanceof HttpErrorResponse && err.status === 404
              ? null
              : this.formatError(err, LOAD_ERROR),
        }),
      ),
    );
  }

  /** Creates a meeting point with isActive forced to true, unless name + address duplicate an existing one. */
  async createPoint(payload: CreateMeetingPointPayload): Promise<MeetingPoint | null> {
    if (this._loadingCreate()) {
      return null;
    }

    if (this.hasDuplicate(payload.name, payload.address)) {
      this._error.set(DUPLICATE_MEETING_POINT_ERROR);
      return null;
    }

    this._loadingCreate.set(true);
    this._error.set(null);

    try {
      const created = await firstValueFrom(
        this.http
          .post<SupabaseMeetingPoint[]>(
            `${this.tableUrl}?select=*`,
            {
              name: payload.name,
              address: payload.address,
              latitude: payload.latitude,
              longitude: payload.longitude,
              is_active: true,
            },
            { headers: RETURN_REPRESENTATION_HEADERS },
          )
          .pipe(map((rows) => this.fromSupabase(this.requireRow(rows)))),
      );

      this._points.update((current) => [created, ...current]);
      return created;
    } catch (err: unknown) {
      this._error.set(this.formatError(err, CREATE_ERROR));
      return null;
    } finally {
      this._loadingCreate.set(false);
    }
  }

  /** Toggles isActive through PATCH, replacing the list item with the server response (no physical deletion). */
  async toggleStatus(id: string): Promise<MeetingPoint | null> {
    this.pendingToggles.update((pending) => pending + 1);
    this._error.set(null);

    try {
      const currentPoint =
        this._points().find((point) => point.id === id) ??
        (await firstValueFrom(this.getPointById(id)));

      const updated = await firstValueFrom(
        this.http
          .patch<SupabaseMeetingPoint[]>(
            `${this.tableUrl}?id=eq.${encodeURIComponent(id)}&select=*`,
            { is_active: !currentPoint.isActive },
            { headers: RETURN_REPRESENTATION_HEADERS },
          )
          .pipe(map((rows) => this.fromSupabase(this.requireRow(rows)))),
      );

      this.storePoint(updated);
      return updated;
    } catch (err: unknown) {
      this._error.set(
        err instanceof HttpErrorResponse && err.status === 404
          ? NOT_FOUND_ERROR
          : this.formatError(err, TOGGLE_ERROR),
      );
      return null;
    } finally {
      this.pendingToggles.update((pending) => pending - 1);
    }
  }

  private getPointById(id: string): Observable<MeetingPoint> {
    const url = `${this.tableUrl}?id=eq.${encodeURIComponent(id)}&select=*&limit=1`;
    return this.http
      .get<SupabaseMeetingPoint[]>(url)
      .pipe(map((rows) => this.fromSupabase(this.requireRow(rows))));
  }

  private requireRow(rows: SupabaseMeetingPoint[]): SupabaseMeetingPoint {
    const row = rows[0];
    if (!row) {
      throw new HttpErrorResponse({ status: 404, statusText: 'Not Found' });
    }
    return row;
  }

  private fromSupabase(row: SupabaseMeetingPoint): MeetingPoint {
    return {
      id: row.id,
      name: row.name,
      address: row.address,
      latitude: row.latitude,
      longitude: row.longitude,
      isActive: row.is_active,
      createdAt: row.created_at,
    };
  }

  private storePoint(point: MeetingPoint): void {
    this._points.update((current) => {
      if (!current.some(({ id }) => id === point.id)) {
        return [...current, point];
      }

      return current.map((item) => item.id === point.id ? point : item);
    });
  }

  private hasDuplicate(name: string, address: string): boolean {
    const normalizedName = this.normalize(name);
    const normalizedAddress = this.normalize(address);

    return this._points().some(
      (point) =>
        this.normalize(point.name) === normalizedName &&
        this.normalize(point.address) === normalizedAddress,
    );
  }

  private normalize(value: string): string {
    return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
      .replace(/\s+/g, ' ').replace(/\s*([,/—])\s*/g, '$1');
  }

  private formatError(err: unknown, fallbackMessage: string): string {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 401 || err.status === 403) {
        return 'Entre novamente com uma conta de administrador para gerenciar pontos de encontro.';
      }
      if (err.status === 0) {
        return NETWORK_ERROR;
      }

      if (err.status === 409 || err.status === 422) {
        const serverMessage =
          typeof err.error?.message === 'string' ? err.error.message.trim() : '';
        return serverMessage || (err.status === 409 ? DUPLICATE_MEETING_POINT_ERROR : fallbackMessage);
      }
    }

    return fallbackMessage;
  }
}
