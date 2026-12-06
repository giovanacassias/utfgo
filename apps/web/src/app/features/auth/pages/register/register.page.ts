import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { AuthService } from '../../../../core/auth/auth.service';
import { evaluatePasswordStrength } from '../../../../core/auth/password-strength';
import { sanitizeReturnUrl } from '../../../../core/auth/return-url.util';
import { PasswordStrengthBarComponent } from '../../components/password-strength-bar/password-strength-bar.component';
import { ConnectionService } from '../../../../core/connectivity/connection.service';

const AUTH_FALLBACK_ERROR =
  'Não foi possível concluir a autenticação. Verifique sua conexão e tente novamente.';

@Component({
  selector: 'app-register-page',
  imports: [ReactiveFormsModule, RouterLink, PasswordStrengthBarComponent],
  template: `
    <main class="min-h-dvh bg-surface-muted font-sans text-text-primary lg:grid lg:grid-cols-3">
      <aside class="hidden bg-tertiary p-12 text-on-tertiary lg:block">
        <p class="text-title font-extrabold">UTFgo</p>
        <h2 class="mt-10 text-display font-bold">Caronas solidárias no seu câmpus</h2>
        <p class="mt-4 text-body">
          Conectamos estudantes, professores e servidores em viagens mais sustentáveis e econômicas.
        </p>
      </aside>
      <div class="flex flex-col px-6 py-6 lg:col-span-2 lg:bg-background lg:px-12 lg:py-12">
        <a
          routerLink="/"
          aria-label="Voltar"
          class="inline-flex size-12 items-center justify-center self-start rounded-control
                 hover:bg-background lg:hover:bg-surface-muted
                 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary"
        >
          <svg
            aria-hidden="true"
            class="size-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="m12 5-7 7 7 7M5 12h14" />
          </svg>
        </a>

        <div class="mx-auto my-auto w-full max-w-(--breakpoint-sm)">
          <header class="pt-12 pb-12 text-center lg:pt-6 lg:pb-8 lg:text-left">
            <p class="text-brand font-extrabold">UTF<span class="text-primary">go</span></p>
            <h1 class="mt-4 text-title font-bold">Criar conta</h1>
            <p class="mt-2 text-small text-text-secondary">
              Use seu e-mail institucional da UTFPR.
            </p>
          </header>
          <form
            class="grid gap-5 rounded-card bg-background p-5 lg:gap-4 lg:border lg:border-border lg:p-8"
            [formGroup]="form"
            [attr.aria-busy]="isSubmitting()"
            (ngSubmit)="register()"
          >
            @for (field of fields; track field.key) {
              <div class="grid gap-2">
                <label [for]="field.key" class="text-small font-semibold">{{ field.label }}</label>
                <input
                  [id]="field.key"
                  [type]="field.type"
                  [formControlName]="field.key"
                  [attr.autocomplete]="field.autocomplete"
                  aria-required="true"
                  [readOnly]="isSubmitting()"
                  [attr.aria-invalid]="hasError(field.key)"
                  [attr.aria-describedby]="hasError(field.key) ? field.key + '-error' : null"
                  [class.border-transparent]="!hasError(field.key)"
                  [class.border-danger]="hasError(field.key)"
                  class="min-h-12 w-full rounded-control border bg-surface-muted px-3 py-2 text-body
                         focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary"
                />
                @if (hasError(field.key)) {
                  <p [id]="field.key + '-error'" class="text-small text-danger" role="alert">
                    {{ field.error }}
                  </p>
                }
              </div>
            }

            <div class="grid gap-2">
              <label for="password" class="text-small font-semibold">Senha</label>
              <div class="relative">
                <input
                  id="password"
                  [type]="showPassword() ? 'text' : 'password'"
                  formControlName="password"
                  autocomplete="new-password"
                  placeholder="Mínimo de 8 caracteres"
                  aria-required="true"
                  [readOnly]="isSubmitting()"
                  [attr.aria-invalid]="hasError('password')"
                  [attr.aria-describedby]="passwordDescribedBy()"
                  [class.border-transparent]="!hasError('password')"
                  [class.border-danger]="hasError('password')"
                  class="min-h-12 w-full rounded-control border bg-surface-muted ps-3 pe-12 py-2 text-body
                         placeholder:text-text-secondary focus-visible:outline-2 focus-visible:outline-offset-2
                         focus-visible:outline-tertiary"
                />
                <button
                  type="button"
                  (click)="togglePasswordVisibility()"
                  [attr.aria-label]="showPassword() ? 'Ocultar senha' : 'Mostrar senha'"
                  [attr.aria-pressed]="showPassword()"
                  class="absolute inset-y-0 end-1 my-auto inline-flex size-11 items-center justify-center
                         rounded-control text-text-secondary hover:text-text-primary
                         focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary"
                >
                  @if (showPassword()) {
                    <svg
                      aria-hidden="true"
                      class="size-5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    >
                      <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a21.77 21.77 0 0 1 5.06-6.94" />
                      <path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-3.17 4.5" />
                      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                      <path d="m1 1 22 22" />
                    </svg>
                  } @else {
                    <svg
                      aria-hidden="true"
                      class="size-5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    >
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  }
                </button>
              </div>
              @if (hasError('password')) {
                <p id="password-error" class="text-small text-danger" role="alert">
                  A senha deve ter pelo menos 8 caracteres.
                </p>
              }
              <app-password-strength-bar id="password-strength" [password]="passwordValue()" />
            </div>

            @if (requestError(); as message) {
              <p
                class="rounded-control border-s-4 border-danger bg-danger-surface p-3 text-small text-danger"
                role="alert"
              >
                {{ message }}
              </p>
            }

            <button
              type="submit"
              [disabled]="offline() || isSubmitting()"
              class="min-h-12 rounded-control bg-primary px-4 py-3 text-small font-bold text-on-primary
                     hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2
                     focus-visible:outline-tertiary disabled:bg-control-disabled disabled:text-text-secondary"
            >
              {{ isSubmitting() ? 'Criando conta…' : 'Criar conta' }}
            </button>
          </form>
          <p class="mt-12 pt-3 text-center text-small font-semibold text-text-secondary lg:mt-6 lg:pt-0 lg:text-left">
            <a
              routerLink="/entrar"
              queryParamsHandling="preserve"
              class="inline-flex min-h-12 items-center rounded-control px-2 text-text-secondary
                     focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary"
            >
              Já tem uma conta? Entrar
            </a>
          </p>
        </div>
      </div>
    </main>
  `,
})
export class RegisterPage {
  protected readonly offline = inject(ConnectionService).offline;
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly fields = [
    {
      key: 'name',
      label: 'Nome completo',
      type: 'text',
      autocomplete: 'name',
      error: 'Informe seu nome completo.',
    },
    {
      key: 'email',
      label: 'E-mail institucional',
      type: 'email',
      autocomplete: 'email',
      error: 'Informe um e-mail institucional da UTFPR.',
    },
    {
      key: 'campus',
      label: 'Câmpus',
      type: 'text',
      autocomplete: 'off',
      error: 'Informe seu câmpus.',
    },
  ] as const;

  protected readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [
        (control: AbstractControl<string>) => (control.value.trim() ? null : { required: true }),
      ],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.email,
        (control: AbstractControl<string>) =>
          !control.value || this.authService.isInstitutionalEmail(control.value)
            ? null
            : { institutionalEmail: true },
      ],
    }),
    campus: new FormControl('', {
      nonNullable: true,
      validators: [
        (control: AbstractControl<string>) => (control.value.trim() ? null : { required: true }),
      ],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(8)],
    }),
  });

  private readonly passwordEvents = toSignal(this.form.controls.password.events);

  protected readonly passwordValue = toSignal(this.form.controls.password.valueChanges, {
    initialValue: this.form.controls.password.value,
  });

  protected readonly showPassword = signal(false);
  protected readonly isSubmitting = signal(false);
  protected readonly requestError = signal<string | null>(null);
  protected readonly passwordDescribedBy = computed(() => {
    this.passwordEvents();
    return this.hasError('password') ? 'password-error password-strength' : 'password-strength';
  });

  protected togglePasswordVisibility(): void {
    this.showPassword.update((visible) => !visible);
  }

  protected hasError(key: 'name' | 'email' | 'campus' | 'password'): boolean {
    const control = this.form.controls[key];
    return control.touched && control.invalid;
  }

  protected async register(): Promise<void> {
    if (this.offline() || this.isSubmitting()) {
      return;
    }

    this.requestError.set(null);
    this.form.markAllAsTouched();
    if (
      this.form.invalid ||
      !evaluatePasswordStrength(this.form.controls.password.value).isAcceptable
    ) {
      return;
    }

    this.isSubmitting.set(true);
    try {
      await this.authService.register(this.form.getRawValue());
      if (!this.destroyRef.destroyed) {
        const target = sanitizeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'));
        await this.router.navigateByUrl(target);
      }
    } catch (error) {
      this.requestError.set(error instanceof Error ? error.message : AUTH_FALLBACK_ERROR);
    } finally {
      this.isSubmitting.set(false);
    }
  }
}
