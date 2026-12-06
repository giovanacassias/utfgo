import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { MeetingPointsService } from '../../../meeting-points/services/meeting-points.service';
import {
  campusLocalDateTimeToIso,
  MAX_TOTAL_SEATS,
  MIN_TOTAL_SEATS,
  RideValidationIssue,
  validateRidePublication,
} from '../../models/ride-validation';
import { RideDirection } from '../../models/ride.model';
import { RideDriverEligibilityIssue } from '../../models/ride-eligibility';
import { RideService } from '../../services/ride.service';
import { totalSeatsValidators } from '../../total-seats-validators';
import { ConnectionService } from '../../../../core/connectivity/connection.service';

const ELIGIBILITY_MESSAGES: Record<RideDriverEligibilityIssue, string> = {
  ACCOUNT_NOT_ACTIVE: 'Sua conta não está ativa. Entre em contato com o suporte.',
  USER_NOT_DRIVER: 'Sua conta ainda não está habilitada como condutor.',
  DRIVER_PROFILE_NOT_APPROVED: 'Seu perfil de condutor ainda não foi aprovado.',
  DRIVER_DOCUMENTS_INVALID: 'Verifique se os documentos de condutor estão válidos.',
};

const VALIDATION_MESSAGES: Record<RideValidationIssue, string> = {
  INVALID_DEPARTURE_TIME: 'Informe uma data e horário válidos para a saída.',
  DEPARTURE_TOO_SOON: 'A saída deve ocorrer com pelo menos 1h30 de antecedência.',
  INVALID_TOTAL_SEATS: 'O total deve ser um número inteiro entre 1 e 4.',
  INACTIVE_MEETING_POINT: 'Escolha um ponto de encontro ativo.',
  DRIVER_SCHEDULE_CONFLICT: 'Esta saída está muito próxima de outra carona sua.',
};

@Component({
  selector: 'app-ride-create-page',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <section class="flex max-w-2xl flex-col gap-6">
      <header class="flex flex-col gap-2">
        <h1 class="text-title font-bold text-text-primary">Publicar carona</h1>
        <p class="text-small text-text-secondary">
          Informe os dados da saída. O horário será considerado no fuso de São Paulo.
        </p>
      </header>

      @if (eligibilityLoading()) {
        <p role="status" class="text-small text-text-secondary">
          Verificando sua elegibilidade para publicar…
        </p>
      } @else if (eligibilityError(); as error) {
        <div class="flex flex-col items-start gap-3" role="alert">
          <p data-eligibility-error>{{ error }}</p>
          <button
            data-eligibility-retry
            type="button"
            class="min-h-11 rounded-control border border-border px-4 text-small font-semibold text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary disabled:bg-control-disabled disabled:text-text-secondary"
            [disabled]="offline()"
            (click)="retryEligibility()"
          >
            Tentar novamente
          </button>
        </div>
      } @else if (eligibilityIssues().length > 0) {
        <div
          data-driver-ineligible
          role="alert"
          class="rounded-card border border-warning-surface bg-background p-4"
        >
          <p class="font-semibold text-text-primary">
            Você ainda não pode publicar uma carona:
          </p>
          <ul class="mt-2 list-inside list-disc text-small text-text-secondary">
            @for (issue of eligibilityIssues(); track issue) {
              <li>{{ eligibilityMessage(issue) }}</li>
            }
          </ul>
        </div>
      } @else {
        <form [formGroup]="form" (ngSubmit)="save()" class="grid gap-5">
          <div class="grid gap-1">
            <label for="ride-direction" class="font-semibold">Sentido</label>
            <select
              id="ride-direction"
              formControlName="direction"
              required
              [class]="fieldClass"
              [attr.aria-invalid]="showDirectionError() || null"
            >
              <option value="">Selecione o sentido</option>
              <option value="TO_CAMPUS">Para o câmpus</option>
              <option value="FROM_CAMPUS">Do câmpus</option>
            </select>
            @if (showDirectionError()) {
              <p class="text-small text-danger">Informe o sentido da carona.</p>
            }
          </div>

          <div class="grid gap-1">
            <label for="ride-departure-time" class="font-semibold">Data e horário de saída</label>
            <input
              id="ride-departure-time"
              type="datetime-local"
              step="60"
              formControlName="departureTime"
              required
              [class]="fieldClass"
              aria-describedby="ride-departure-hint"
              [attr.aria-invalid]="showDepartureError() || null"
            />
            <p id="ride-departure-hint" class="text-small text-text-secondary">
              A saída precisa ocorrer pelo menos 1h30 após o envio.
            </p>
            @if (showDepartureError()) {
              <p class="text-small text-danger">Informe a data e o horário da saída.</p>
            }
          </div>

          <div class="grid gap-1">
            <label for="ride-total-seats" class="font-semibold">Total de vagas</label>
            <input
              id="ride-total-seats"
              type="number"
              [min]="minTotalSeats"
              [max]="maxTotalSeats"
              step="1"
              formControlName="totalSeats"
              required
              [class]="fieldClass"
              aria-describedby="ride-seats-hint"
              [attr.aria-invalid]="showSeatsError() || null"
            />
            <p id="ride-seats-hint" class="text-small text-text-secondary">De 1 a 4 vagas.</p>
            @if (showSeatsError()) {
              <p class="text-small text-danger">Informe um número inteiro de 1 a 4.</p>
            }
          </div>

          <div class="grid gap-1">
            <label for="ride-meeting-point" class="font-semibold">Ponto de encontro</label>
            <select
              id="ride-meeting-point"
              formControlName="meetingPointId"
              required
              [class]="fieldClass"
              [attr.aria-invalid]="showMeetingPointError() || null"
            >
              <option value="">Selecione um ponto ativo</option>
              @for (point of activePoints(); track point.id) {
                <option [value]="point.id">{{ point.name }} — {{ point.address }}</option>
              }
            </select>
            @if (activePoints().length === 0 && !meetingPoints.loading.load()) {
              <p class="text-small text-text-secondary">Nenhum ponto ativo disponível.</p>
            }
            @if (showMeetingPointError()) {
              <p class="text-small text-danger">Escolha um ponto de encontro ativo.</p>
            }
          </div>

          @if (meetingPoints.error(); as pointsError) {
            <div class="flex flex-col items-start gap-2" role="alert">
              <p data-points-error class="text-small text-danger">{{ pointsError }}</p>
              <button
                data-points-retry
                type="button"
                class="min-h-11 rounded-control border border-border px-4 text-small font-semibold text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary disabled:bg-control-disabled disabled:text-text-secondary"
                [disabled]="offline()"
                (click)="retryPoints()"
              >
                Tentar novamente
              </button>
            </div>
          }

          @if (saveError(); as error) {
            <p data-save-error role="alert" class="text-small text-danger">{{ error }}</p>
          }

          @if (validationMessages().length > 0) {
            <ul role="alert" class="list-inside list-disc text-small text-danger">
              @for (message of validationMessages(); track message) {
                <li>{{ message }}</li>
              }
            </ul>
          } @else if (validated()) {
            <p role="status" class="text-small text-success">Dados válidos.</p>
          }

          <div class="flex flex-wrap items-center gap-4">
            <button
              type="submit"
              [disabled]="offline() || saving()"
              class="min-h-12 rounded-control bg-primary px-4 text-small font-semibold text-on-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary disabled:bg-control-disabled disabled:text-text-secondary"
            >
              {{ saving() ? 'Publicando…' : 'Publicar carona' }}
            </button>
            <a
              routerLink="/caronas"
              class="inline-flex min-h-12 items-center rounded-control px-2 text-small font-semibold text-tertiary underline focus-visible:outline-2 focus-visible:outline-tertiary"
            >
              Cancelar
            </a>
          </div>
        </form>
      }
    </section>
  `,
})
export class RideCreatePage implements OnInit {
  protected readonly offline = inject(ConnectionService).offline;
  private readonly formBuilder = inject(FormBuilder);
  private readonly rideService = inject(RideService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly meetingPoints = inject(MeetingPointsService);

  protected readonly fieldClass =
    'min-h-12 w-full rounded-control border border-border bg-background px-3 text-text-primary focus-visible:outline-2 focus-visible:outline-tertiary';

  protected readonly minTotalSeats = MIN_TOTAL_SEATS;
  protected readonly maxTotalSeats = MAX_TOTAL_SEATS;

  protected readonly form = this.formBuilder.group({
    direction: this.formBuilder.control<RideDirection | ''>('', [Validators.required]),
    departureTime: this.formBuilder.nonNullable.control('', [Validators.required]),
    totalSeats: this.formBuilder.control<number | null>(null, totalSeatsValidators),
    meetingPointId: this.formBuilder.nonNullable.control('', [Validators.required]),
  });

  protected readonly activePoints = computed(() =>
    this.meetingPoints.points().filter((point) => point.isActive),
  );
  protected readonly eligibilityLoading = signal(true);
  protected readonly eligibilityIssues = signal<RideDriverEligibilityIssue[]>([]);
  protected readonly eligibilityError = signal<string | null>(null);
  protected readonly validationMessages = signal<string[]>([]);
  protected readonly validated = signal(false);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);

  ngOnInit(): void {
    void this.meetingPoints.loadPoints();
    this.loadEligibility();
  }

  protected eligibilityMessage(issue: RideDriverEligibilityIssue): string {
    return ELIGIBILITY_MESSAGES[issue];
  }

  protected showDirectionError(): boolean {
    return this.form.controls.direction.touched && this.form.controls.direction.invalid;
  }

  protected showDepartureError(): boolean {
    return this.form.controls.departureTime.touched && this.form.controls.departureTime.invalid;
  }

  protected showSeatsError(): boolean {
    return this.form.controls.totalSeats.touched && this.form.controls.totalSeats.invalid;
  }

  protected showMeetingPointError(): boolean {
    return this.form.controls.meetingPointId.touched && this.form.controls.meetingPointId.invalid;
  }

  protected retryEligibility(): void {
    this.loadEligibility();
  }

  protected retryPoints(): void {
    void this.meetingPoints.loadPoints();
  }

  protected validateForm(): void {
    this.form.markAllAsTouched();
    this.validated.set(false);

    const formValue = this.form.getRawValue();
    const selectedPoint = this.activePoints().find(
      (point) => point.id === formValue.meetingPointId,
    );
    const departureTime = campusLocalDateTimeToIso(formValue.departureTime);
    const issues = validateRidePublication(
      {
        departureTime: departureTime ?? '',
        totalSeats: formValue.totalSeats,
        meetingPointIsActive: selectedPoint !== undefined,
      },
      [],
    );

    const messages: string[] = [];
    if (!formValue.direction) {
      messages.push('Informe o sentido da carona.');
    }
    if (!formValue.departureTime) {
      messages.push('Informe a data e o horário da saída.');
    }
    if (formValue.totalSeats === null) {
      messages.push('Informe o total de vagas.');
    }
    if (!formValue.meetingPointId) {
      messages.push('Escolha um ponto de encontro ativo.');
    }

    for (const issue of issues) {
      if (
        (issue === 'INVALID_DEPARTURE_TIME' && !formValue.departureTime) ||
        (issue === 'INVALID_TOTAL_SEATS' && formValue.totalSeats === null) ||
        (issue === 'INACTIVE_MEETING_POINT' && !formValue.meetingPointId)
      ) {
        continue;
      }
      messages.push(VALIDATION_MESSAGES[issue]);
    }

    this.validationMessages.set([...new Set(messages)]);
    this.validated.set(this.form.valid && messages.length === 0);
  }

  protected save(): void {
    if (this.offline() || this.saving()) {
      return;
    }

    this.validateForm();
    if (!this.validated()) {
      return;
    }

    const formValue = this.form.getRawValue();
    const departureTime = campusLocalDateTimeToIso(formValue.departureTime);
    if (!formValue.direction || !departureTime || formValue.totalSeats === null) {
      return;
    }

    this.saving.set(true);
    this.saveError.set(null);
    this.rideService
      .createRide({
        meetingPointId: formValue.meetingPointId,
        direction: formValue.direction,
        departureTime,
        totalSeats: formValue.totalSeats,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          void this.router.navigateByUrl('/caronas', { info: 'ride-created' });
        },
        error: () => {
          this.saveError.set('Não foi possível publicar sua carona. Verifique os dados e tente novamente.');
          this.saving.set(false);
        },
        complete: () => this.saving.set(false),
      });
  }

  private loadEligibility(): void {
    this.eligibilityLoading.set(true);
    this.eligibilityError.set(null);

    this.rideService
      .getDriverEligibility()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (issues) => {
          this.eligibilityIssues.set(issues);
          this.eligibilityLoading.set(false);
        },
        error: () => {
          this.eligibilityError.set(
            'Não foi possível verificar sua elegibilidade. Tente novamente.',
          );
          this.eligibilityLoading.set(false);
        },
      });
  }
}
