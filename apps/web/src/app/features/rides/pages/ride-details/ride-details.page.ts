import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, input, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { RideStatus } from '../../models/ride.model';
import { RideDetails, RideService } from '../../services/ride.service';

const RIDE_STATUS_LABELS: Record<RideStatus, string> = {
  SCHEDULED: 'Agendada',
  IN_PROGRESS: 'Em andamento',
  COMPLETED: 'Concluída',
  CANCELLED: 'Cancelada',
  EXPIRED: 'Expirada',
};

const LOAD_RIDE_ERROR = 'Não foi possível carregar os detalhes da carona.';

@Component({
  selector: 'app-ride-details-page',
  imports: [DatePipe, RouterLink],
  template: `
    <section class="flex max-w-2xl flex-col items-start gap-4">
      <a
        routerLink="/caronas"
        class="rounded-control text-small font-semibold text-tertiary underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary"
      >
        Voltar para minhas caronas
      </a>

      @if (loading()) {
        <p role="status" class="text-small text-text-secondary">Carregando detalhes da carona…</p>
      } @else if (loadError(); as error) {
        <div class="flex flex-col items-start gap-3" role="alert">
          <p>{{ error }}</p>
          <button
            data-ride-retry
            type="button"
            class="min-h-11 rounded-control border border-border px-4 text-small font-semibold text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary"
            (click)="retry()"
          >
            Tentar novamente
          </button>
        </div>
      } @else if (ride(); as currentRide) {
        <h1 class="text-title font-bold text-text-primary">Detalhes da carona</h1>
        <p class="text-body text-text-secondary">
          {{ currentRide.direction === 'TO_CAMPUS' ? 'Para o câmpus' : 'Do câmpus' }}
        </p>
        <p class="text-small text-text-secondary">
          Saída:
          {{ currentRide.departureTime | date: 'dd/MM/yyyy HH:mm' : 'America/Sao_Paulo' }}
        </p>
        <p class="text-small text-text-secondary">
          {{ currentRide.availableSeats }} de {{ currentRide.totalSeats }} vagas disponíveis
        </p>
        <p class="text-small text-text-secondary">
          Ponto de encontro: {{ currentRide.meetingPointId }}
        </p>
        <span class="rounded-control bg-surface-muted px-3 py-1 text-small">
          {{ statusLabel(currentRide.status) }}
        </span>
      } @else {
        <h1 data-ride-not-found class="text-title font-bold text-text-primary">
          Carona não encontrada.
        </h1>
      }
    </section>
  `,
})
export class RideDetailsPage {
  readonly id = input.required<string>();
  readonly details = input.required<RideDetails>();

  private readonly rideService = inject(RideService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly ride = linkedSignal({
    source: this.details,
    computation: ({ ride }) => ride,
  });
  protected readonly loadError = linkedSignal({
    source: this.details,
    computation: ({ error }) => error,
  });
  protected readonly loading = signal(false);

  protected statusLabel(status: RideStatus): string {
    return RIDE_STATUS_LABELS[status];
  }

  protected retry(): void {
    if (this.loading()) {
      return;
    }

    const rideId = this.id();
    this.loading.set(true);
    this.rideService
      .getRideDetails(rideId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (details) => {
          if (rideId !== this.id()) {
            return;
          }
          this.ride.set(details.ride);
          this.loadError.set(details.error);
        },
        error: () => {
          if (rideId === this.id()) {
            this.ride.set(null);
            this.loadError.set(LOAD_RIDE_ERROR);
          }
        },
      });
  }
}
