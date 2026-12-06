import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { catchError, map, of, startWith, Subject, switchMap } from 'rxjs';

import { Ride, RideStatus } from '../../models/ride.model';
import { RideService } from '../../services/ride.service';
import { ConnectionService } from '../../../../core/connectivity/connection.service';

const LOAD_ERROR = 'Não foi possível carregar suas caronas. Tente novamente.';
interface RidesListState {
  rides: Ride[];
  loading: boolean;
  error: string | null;
}

const LOADING_RIDES: RidesListState = { rides: [], loading: true, error: null };
const ACTIVE_RIDE_STATUSES: readonly RideStatus[] = ['SCHEDULED', 'IN_PROGRESS'];

const RIDE_STATUS_LABELS: Record<RideStatus, string> = {
  SCHEDULED: 'Agendada',
  IN_PROGRESS: 'Em andamento',
  COMPLETED: 'Concluída',
  CANCELLED: 'Cancelada',
  EXPIRED: 'Expirada',
};

@Component({
  selector: 'app-rides-list-page',
  imports: [DatePipe, NgTemplateOutlet, RouterLink],
  template: `
    <section class="flex flex-col gap-6">
      <header class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 class="text-title font-bold text-text-primary">Minhas caronas</h1>
          <p class="mt-1 text-small text-text-secondary">
            Acompanhe as caronas que você publicou.
          </p>
        </div>
        <a
          routerLink="/caronas/nova"
          class="inline-flex min-h-12 items-center rounded-control bg-primary px-4 text-small font-semibold text-on-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary"
        >
          Publicar carona
        </a>
      </header>

      @if (rideCreated) {
        <p role="status" class="text-small text-success">Carona publicada com sucesso.</p>
      }

      @if (loading()) {
        <p data-rides-loading role="status" class="text-small text-text-secondary">
          Carregando suas caronas…
        </p>
      } @else if (error(); as loadError) {
        <div class="flex flex-col items-start gap-3" role="alert">
          <p class="text-small text-danger">{{ loadError }}</p>
          <button
            data-rides-retry
            type="button"
            class="inline-flex min-h-11 items-center rounded-control border border-border px-4 text-small font-semibold text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary disabled:bg-control-disabled disabled:text-text-secondary"
            [disabled]="offline()"
            (click)="retry()"
          >
            Tentar novamente
          </button>
        </div>
      } @else if (rides().length === 0) {
        <div
          data-rides-empty
          class="flex flex-col items-start gap-3 rounded-card border border-border bg-background p-6"
        >
          <p class="text-small text-text-secondary">Você ainda não publicou nenhuma carona.</p>
          <a
            routerLink="/caronas/nova"
            class="rounded-control text-small font-semibold text-tertiary underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary"
          >
            Publicar primeira carona
          </a>
        </div>
      } @else {
        @if (upcomingRides().length > 0) {
          <section aria-labelledby="upcoming-rides-title" class="flex flex-col gap-3">
            <h2 id="upcoming-rides-title" class="text-heading font-semibold text-text-primary">
              Próximas e em andamento
            </h2>
            <ul class="grid gap-4 md:grid-cols-2">
              @for (ride of upcomingRides(); track ride.id) {
                <li>
                  <ng-container *ngTemplateOutlet="rideCard; context: { $implicit: ride }" />
                </li>
              }
            </ul>
          </section>
        }

        @if (historyRides().length > 0) {
          <section aria-labelledby="ride-history-title" class="flex flex-col gap-3">
            <h2 id="ride-history-title" class="text-heading font-semibold text-text-primary">
              Histórico
            </h2>
            <ul class="grid gap-4 md:grid-cols-2">
              @for (ride of historyRides(); track ride.id) {
                <li>
                  <ng-container *ngTemplateOutlet="rideCard; context: { $implicit: ride }" />
                </li>
              }
            </ul>
          </section>
        }
      }

      <ng-template #rideCard let-ride>
        <a
          [routerLink]="['/caronas', ride.id]"
          [attr.data-ride-id]="ride.id"
          class="flex min-h-11 flex-col gap-3 rounded-card border border-border bg-background p-4 text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary"
        >
          <div class="flex items-start justify-between gap-3">
            <h3 class="font-semibold">
              {{ ride.direction === 'TO_CAMPUS' ? 'Para o câmpus' : 'Do câmpus' }}
            </h3>
            <span class="rounded-control bg-surface-muted px-3 py-1 text-small">
              {{ statusLabel(ride.status) }}
            </span>
          </div>
          <p class="text-small text-text-secondary">
            {{ ride.departureTime | date: 'dd/MM/yyyy HH:mm' : 'America/Sao_Paulo' }}
          </p>
          <p class="text-small text-text-secondary">
            {{ ride.availableSeats }} de {{ ride.totalSeats }} vagas disponíveis
          </p>
        </a>
      </ng-template>
    </section>
  `,
})
export class RidesListPage {
  protected readonly offline = inject(ConnectionService).offline;
  private readonly rideService = inject(RideService);
  private readonly reload = new Subject<void>();
  protected readonly rideCreated =
    inject(Router).currentNavigation()?.extras.info === 'ride-created';
  private readonly listState = toSignal(
    this.reload.pipe(
      startWith(undefined),
      switchMap(() =>
        this.rideService.getMyRides().pipe(
          map((rides): RidesListState => ({ rides, loading: false, error: null })),
          catchError(() => of({ rides: [], loading: false, error: LOAD_ERROR })),
          startWith(LOADING_RIDES),
        ),
      ),
    ),
    { requireSync: true },
  );

  protected readonly rides = computed(() => this.listState().rides);
  protected readonly loading = computed(() => this.listState().loading);
  protected readonly error = computed(() => this.listState().error);

  protected readonly upcomingRides = computed(() =>
    this.rides()
      .filter((ride) => ACTIVE_RIDE_STATUSES.includes(ride.status))
      .sort((left, right) => Date.parse(left.departureTime) - Date.parse(right.departureTime)),
  );

  protected readonly historyRides = computed(() =>
    this.rides()
      .filter((ride) => !ACTIVE_RIDE_STATUSES.includes(ride.status))
      .sort((left, right) => Date.parse(right.departureTime) - Date.parse(left.departureTime)),
  );

  protected retry(): void {
    this.reload.next();
  }

  protected statusLabel(status: RideStatus): string {
    return RIDE_STATUS_LABELS[status];
  }

}
