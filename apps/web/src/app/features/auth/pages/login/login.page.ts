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
import { sanitizeReturnUrl } from '../../../../core/auth/return-url.util';
import { ConnectionService } from '../../../../core/connectivity/connection.service';

const AUTH_FALLBACK_ERROR =
  'Não foi possível concluir a autenticação. Verifique sua conexão e tente novamente.';

@Component({
  selector: 'app-login-page',
  imports: [ReactiveFormsModule, RouterLink],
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
            <p class="mt-8 text-small text-text-secondary lg:mt-4">
              Acesse o aplicativo usando exclusivamente seu e-mail institucional de aluno ou
              professor da UTFPR
            </p>
          </header>

          <form
            class="grid gap-5 rounded-card bg-background p-5 lg:gap-4 lg:border lg:border-border lg:p-8"
            [formGroup]="form"
            [attr.aria-busy]="isSubmitting()"
            (ngSubmit)="login()"
          >
            <div class="grid gap-2">
              <label for="login-email" class="text-small font-semibold">E-mail institucional</label>
              <div class="relative">
                <svg
                  aria-hidden="true"
                  class="pointer-events-none absolute inset-y-0 start-4 my-auto text-tertiary"
                  width="19"
                  height="15"
                  viewBox="0 0 19 15"
                  fill="currentColor"
                >
                  <path
                    d="M9.16667 15L3.33333 11.8333V6.83333L0 5L9.16667 0L18.3333 5V11.6667H16.6667V5.91667L15 6.83333V11.8333L9.16667 15M9.16667 8.08333L14.875 5L9.16667 1.91667L3.45833 5L9.16667 8.08333M9.16667 13.1042L13.3333 10.8542V7.70833L9.16667 10L5 7.70833V10.8542L9.16667 13.1042"
                  />
                </svg>
                <input
                  id="login-email"
                  type="email"
                  aria-required="true"
                  autocomplete="email"
                  formControlName="email"
                  placeholder="usuario@alunos.utfpr.edu.br"
                  [readOnly]="isSubmitting()"
                  [attr.aria-invalid]="showEmailError()"
                  [attr.aria-describedby]="showEmailError() ? 'login-email-error' : null"
                  [class.border-transparent]="!showEmailError()"
                  [class.border-danger]="showEmailError()"
                  class="min-h-12 w-full rounded-control border bg-surface-muted ps-12 pe-3
                         py-2 text-body placeholder:text-text-secondary focus-visible:outline-2
                         focus-visible:outline-offset-2 focus-visible:outline-tertiary"
                />
              </div>
              @if (showEmailError()) {
                <p id="login-email-error" class="text-small text-danger" role="alert">
                  Informe um e-mail institucional da UTFPR.
                </p>
              }
            </div>

            <div class="grid gap-2">
              <label for="login-password" class="text-small font-semibold">Senha</label>
              <div class="relative">
                <input
                  id="login-password"
                  [type]="showPassword() ? 'text' : 'password'"
                  aria-required="true"
                  autocomplete="current-password"
                  formControlName="password"
                  [readOnly]="isSubmitting()"
                  [attr.aria-invalid]="showPasswordError()"
                  [attr.aria-describedby]="showPasswordError() ? 'login-password-error' : null"
                  [class.border-transparent]="!showPasswordError()"
                  [class.border-danger]="showPasswordError()"
                  class="min-h-12 w-full rounded-control border bg-surface-muted ps-3 pe-12
                         py-2 text-body placeholder:text-text-secondary focus-visible:outline-2
                         focus-visible:outline-offset-2 focus-visible:outline-tertiary"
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
              @if (showPasswordError()) {
                <p id="login-password-error" class="text-small text-danger" role="alert">
                  Informe sua senha.
                </p>
              }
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
              class="min-h-12 rounded-control bg-primary px-4 py-3 text-small font-bold
                     text-on-primary hover:bg-primary-hover focus-visible:outline-2
                     focus-visible:outline-offset-2 focus-visible:outline-tertiary
                     disabled:bg-control-disabled disabled:text-text-secondary"
            >
              {{ isSubmitting() ? 'Entrando…' : 'Entrar' }}
            </button>
          </form>

          <p class="mt-12 pt-3 text-center text-small font-semibold text-text-secondary lg:mt-6 lg:pt-0 lg:text-left">
            <a
              routerLink="/criar-conta"
              queryParamsHandling="preserve"
              aria-label="É o primeiro acesso? Clique aqui para criar conta"
              class="inline-flex min-h-12 items-center rounded-control px-2
                     text-text-secondary focus-visible:outline-2 focus-visible:outline-offset-2
                     focus-visible:outline-tertiary"
            >
              É o primeiro acesso? Clique aqui
            </a>
          </p>
        </div>
      </div>
    </main>
  `,
})
export class LoginPage {
  protected readonly offline = inject(ConnectionService).offline;
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly form = new FormGroup({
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
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  private readonly email = this.form.controls.email;
  private readonly password = this.form.controls.password;
  private readonly emailEvents = toSignal(this.email.events);
  private readonly passwordEvents = toSignal(this.password.events);

  protected readonly showPassword = signal(false);
  protected readonly hasSubmitted = signal(false);
  protected readonly isSubmitting = signal(false);
  protected readonly requestError = signal<string | null>(null);

  protected readonly showEmailError = computed(() => {
    this.emailEvents();
    return this.email.touched && this.email.invalid;
  });

  protected readonly showPasswordError = computed(() => {
    this.passwordEvents();
    return this.hasSubmitted() && this.password.invalid;
  });

  protected togglePasswordVisibility(): void {
    this.showPassword.update((visible) => !visible);
  }

  protected async login(): Promise<void> {
    if (this.offline() || this.isSubmitting()) {
      return;
    }

    this.hasSubmitted.set(true);
    this.requestError.set(null);
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      return;
    }

    this.isSubmitting.set(true);
    try {
      await this.authService.login(this.form.getRawValue());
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
