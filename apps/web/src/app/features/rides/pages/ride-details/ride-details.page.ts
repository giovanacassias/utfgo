import { DatePipe } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { AuthService } from '../../../../core/auth/auth.service';
import { MAX_TOTAL_SEATS, MIN_TOTAL_SEATS } from '../../models/ride-validation';
import { RideStatus } from '../../models/ride.model';
import { RideDetails, RideSeatUpdateResult, RideService } from '../../services/ride.service';
import { totalSeatsValidators } from '../../total-seats-validators';

const RIDE_STATUS_LABELS: Record<RideStatus, string> = {
  SCHEDULED: 'Agendada',
  IN_PROGRESS: 'Em andamento',
  COMPLETED: 'Concluída',
  CANCELLED: 'Cancelada',
  EXPIRED: 'Expirada',
};

const LOAD_RIDE_ERROR = 'Não foi possível carregar os detalhes da carona.';
const SEAT_EDIT_NOTICE_MS = 60 * 60_000;

type SeatSaveFeedback =
  | { status: 'idle' | 'saved' }
  | { status: 'failed'; message: string };

@Component({
  selector: 'app-ride-details-page',
  imports: [DatePipe, ReactiveFormsModule, RouterLink],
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

        @let seatSaveState = seatSave();
        @if (seatSaveState.status === 'saved') {
          <p role="status" class="text-small text-success">Vagas atualizadas com sucesso.</p>
        }
        @if (seatEditableRide(); as editableRide) {
          @if (editingSeats() || isSeatEditWindowOpen(editableRide.departureTime)) {
            <button
              type="button"
              class="min-h-11 rounded-control border border-border px-4 text-small font-semibold text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary"
              [attr.aria-expanded]="editingSeats()"
              [disabled]="seatSaveState.status === 'saving'"
              aria-controls="ride-seat-editor"
              (click)="toggleSeatEditor()"
            >
              Editar vagas
            </button>

            <div id="ride-seat-editor">
              @if (editingSeats()) {
                @let seatsInvalid = showSeatsError();
                <form [formGroup]="seatForm" class="grid gap-1" (ngSubmit)="saveSeats()">
                  <label for="ride-total-seats" class="font-semibold">Total de vagas</label>
                  <input
                    id="ride-total-seats"
                    type="number"
                    [min]="minTotalSeats"
                    [max]="maxTotalSeats"
                    step="1"
                    [readOnly]="seatSaveState.status === 'saving'"
                    formControlName="totalSeats"
                    required
                    class="min-h-12 w-full rounded-control border border-border bg-background px-3 text-text-primary focus-visible:outline-2 focus-visible:outline-tertiary"
                    [attr.aria-invalid]="seatsInvalid || null"
                    [attr.aria-describedby]="seatsInvalid ? 'ride-total-seats-error' : null"
                  />
                  @if (seatsInvalid) {
                    <p id="ride-total-seats-error" role="alert" class="text-small text-danger">
                      Informe um número inteiro de 1 a 4.
                    </p>
                  }
                  @if (seatSaveState.status === 'failed') {
                    <p role="alert" class="text-small text-danger">{{ seatSaveState.message }}</p>
                  }
                  <button
                    type="submit"
                    [disabled]="seatSaveState.status === 'saving'"
                    class="min-h-12 justify-self-start rounded-control bg-primary px-4 text-small font-semibold text-on-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary"
                  >
                    {{ seatSaveState.status === 'saving' ? 'Salvando…' : 'Salvar vagas' }}
                  </button>
                </form>
              }
            </div>
          }
        }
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

  private readonly authService = inject(AuthService);
  private readonly rideService = inject(RideService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly userId = computed(() => this.authService.session()?.user.id);

  private readonly resolvedDetails = linkedSignal(this.details);
  protected readonly ride = linkedSignal({
    source: this.resolvedDetails,
    computation: ({ ride }) => ride,
  });
  protected readonly loadError = computed(() => this.resolvedDetails().error);
  protected readonly loading = signal(false);
  protected readonly seatEditableRide = computed(() => {
    const ride = this.ride();
    return ride?.status === 'SCHEDULED' && this.userId() === ride.driverId
      ? ride
      : null;
  });
  protected readonly editingSeats = linkedSignal({
    source: () => this.seatEditableRide()?.id,
    computation: () => false,
  });
  private readonly seatSaveFeedback = linkedSignal({
    source: () => ({ details: this.resolvedDetails(), userId: this.userId() }),
    computation: (): SeatSaveFeedback => ({ status: 'idle' }),
  });
  protected readonly seatSave = computed(() => {
    const ride = this.seatEditableRide();
    return ride && this.rideService.isSeatUpdatePending(ride.id)
      ? ({ status: 'saving' } as const)
      : this.seatSaveFeedback();
  });
  protected readonly minTotalSeats = MIN_TOTAL_SEATS;
  protected readonly maxTotalSeats = MAX_TOTAL_SEATS;
  protected readonly seatForm = new FormGroup({
    totalSeats: new FormControl<number | null>(null, totalSeatsValidators),
  });

  constructor() {
    effect((onCleanup) => {
      const details = this.resolvedDetails();
      const { seatUpdate } = details;
      if (!seatUpdate) {
        return;
      }

      const subscription = untracked(() =>
        seatUpdate.result.subscribe((result) =>
          this.applySeatUpdate(details, seatUpdate.userId, seatUpdate.totalSeats, result),
        ),
      );
      onCleanup(() => subscription.unsubscribe());
    });
  }

  protected statusLabel(status: RideStatus): string {
    return RIDE_STATUS_LABELS[status];
  }

  protected isSeatEditWindowOpen(departureTime: string): boolean {
    return Date.parse(departureTime) - Date.now() > SEAT_EDIT_NOTICE_MS;
  }

  protected toggleSeatEditor(): void {
    const { status } = this.seatSave();
    if (status === 'saving') {
      return;
    }

    if (this.editingSeats()) {
      this.editingSeats.set(false);
      return;
    }

    const ride = this.seatEditableRide();
    if (ride && this.isSeatEditWindowOpen(ride.departureTime)) {
      if (status !== 'failed') {
        this.seatForm.reset({ totalSeats: ride.totalSeats });
        this.seatSaveFeedback.set({ status: 'idle' });
      }
      this.editingSeats.set(true);
    }
  }

  protected showSeatsError(): boolean {
    const { totalSeats } = this.seatForm.controls;
    return totalSeats.touched && totalSeats.invalid;
  }

  protected saveSeats(): void {
    const ride = this.seatEditableRide();
    if (!ride || !this.editingSeats() || this.seatSave().status === 'saving') {
      return;
    }

    const totalSeats = this.seatForm.controls.totalSeats.value;
    if (this.seatForm.invalid || totalSeats === null) {
      this.seatForm.markAllAsTouched();
      return;
    }

    const details = this.resolvedDetails();
    this.rideService
      .updateTotalSeats(ride.id, totalSeats)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => this.applySeatUpdate(details, ride.driverId, totalSeats, result));
  }

  private applySeatUpdate(
    details: RideDetails,
    userId: string,
    totalSeats: number,
    result: RideSeatUpdateResult,
  ): void {
    const ride = this.seatEditableRide();
    if (!ride || this.resolvedDetails() !== details || this.userId() !== userId) {
      return;
    }

    if (result.error !== null) {
      if (!this.editingSeats()) {
        this.seatForm.reset({ totalSeats });
        this.editingSeats.set(true);
      }
      this.seatSaveFeedback.set({ status: 'failed', message: result.error });
      return;
    }

    this.ride.set({ ...ride, ...result.seats });
    this.editingSeats.set(false);
    this.seatSaveFeedback.set({ status: 'saved' });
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
          this.resolvedDetails.set(details);
        },
        error: () => {
          if (rideId === this.id()) {
            this.resolvedDetails.set({ ride: null, error: LOAD_RIDE_ERROR });
          }
        },
      });
  }
}
