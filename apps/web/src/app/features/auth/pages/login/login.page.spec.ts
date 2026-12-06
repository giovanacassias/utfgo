import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { routes } from '../../../../app.routes';
import { AuthService } from '../../../../core/auth/auth.service';
import { AuthSession } from '../../../../core/models/auth.model';

const activeSession: AuthSession = {
  token: 'supabase-jwt-token',
  user: {
    id: 'user-1',
    name: 'Ana UTFPR',
    email: 'ana@alunos.utfpr.edu.br',
    campus: 'Curitiba',
    role: 'PASSENGER',
    status: 'ACTIVE',
  },
};

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('Login page', () => {
  let harness: RouterTestingHarness;
  const session = signal<AuthSession | null>(null);
  const isInstitutionalEmail = vi.fn<AuthService['isInstitutionalEmail']>();
  const login = vi.fn<AuthService['login']>();

  beforeEach(async () => {
    session.set(null);
    isInstitutionalEmail
      .mockReset()
      .mockImplementation((email: string) =>
        /^[^@\s]+@(?:alunos\.utfpr\.edu\.br|utfpr\.edu\.br)$/i.test(email.trim()),
      );
    login.mockReset();

    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        {
          provide: AuthService,
          useValue: {
            session: session.asReadonly(),
            ensureSessionRestored: async () => session(),
            isInstitutionalEmail,
            login,
          },
        },
      ],
    });
    harness = await RouterTestingHarness.create('/entrar');
    await harness.fixture.whenStable();
  });

  it('provides labeled institutional email and password fields and a login button without PIN notice, strength bar, or 8-char hint', () => {
    const page = harness.routeNativeElement;
    const email = page?.querySelector<HTMLInputElement>('input[type="email"]');
    const password = page?.querySelector<HTMLInputElement>('#login-password');
    const submit = page?.querySelector('button[type="submit"]');

    expect(email?.labels?.[0]?.textContent.trim()).toBe('E-mail institucional');
    expect(password?.labels?.[0]?.textContent.trim()).toBe('Senha');
    expect(password?.type).toBe('password');
    expect(password?.getAttribute('placeholder')).toBeNull();
    expect(submit?.textContent?.trim()).toBe('Entrar');
    expect(page?.textContent).not.toMatch(/código PIN de uso único/i);
    expect(page?.textContent).not.toMatch(/sem campo de senha necessário/i);
    expect(page?.textContent).not.toMatch(/8\s*caracteres/i);
    expect(page?.textContent).not.toMatch(/mínimo/i);
    expect(page?.querySelector('app-password-strength-bar')).toBeNull();
  });

  it('blocks login while offline and keeps the form ready after reconnecting', async () => {
    const online = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      window.dispatchEvent(new Event('offline'));
      fillEmail('ana@alunos.utfpr.edu.br');
      const password = fillPassword('Senha123!');
      await harness.fixture.whenStable();

      const submit =
        harness.routeNativeElement?.querySelector<HTMLButtonElement>('button[type="submit"]');
      expect(submit?.disabled).toBe(true);
      submitForm();
      await harness.fixture.whenStable();
      expect(login).not.toHaveBeenCalled();

      online.mockReturnValue(true);
      window.dispatchEvent(new Event('online'));
      await harness.fixture.whenStable();
      expect(submit?.disabled).toBe(false);
      expect(password.value).toBe('Senha123!');
    } finally {
      online.mockRestore();
    }
  });

  it('provides an accessible back control and toggles password visibility', async () => {
    const page = harness.routeNativeElement;
    const back = page?.querySelector('a[aria-label="Voltar"]');
    const password = page?.querySelector<HTMLInputElement>('#login-password');
    const toggle = page?.querySelector<HTMLButtonElement>('button[aria-label="Mostrar senha"]');

    expect(back?.getAttribute('href')).toBe('/');
    expect(toggle).not.toBeNull();
    expect(toggle?.type).toBe('button');
    expect(toggle?.getAttribute('aria-pressed')).toBe('false');
    expect(password?.type).toBe('password');

    toggle?.click();
    await harness.fixture.whenStable();

    expect(password?.type).toBe('text');
    expect(toggle?.getAttribute('aria-label')).toBe('Ocultar senha');
    expect(toggle?.getAttribute('aria-pressed')).toBe('true');

    toggle?.click();
    await harness.fixture.whenStable();

    expect(password?.type).toBe('password');
    expect(toggle?.getAttribute('aria-label')).toBe('Mostrar senha');
    expect(toggle?.getAttribute('aria-pressed')).toBe('false');
  });

  it('limits the login form container to the theme small breakpoint', () => {
    const formContainer = harness.routeNativeElement?.querySelector('form')?.parentElement;

    expect(Array.from(formContainer?.classList ?? [])).toContain('max-w-(--breakpoint-sm)');
  });

  it.each([
    { kind: 'an empty address', value: '' },
    { kind: 'a malformed address', value: 'pessoa@@utfpr.edu.br' },
    { kind: 'an outside domain', value: 'pessoa@gmail.com' },
    { kind: 'a similar outside domain', value: 'pessoa@utfpr.edu.br.example' },
  ])(
    'blocks $kind and associates the institutional email validation message',
    async ({ value }) => {
      const email = fillEmail(value);
      fillPassword('Senha123!');
      submitForm();
      await harness.fixture.whenStable();

      const descriptionId = email.getAttribute('aria-describedby');
      const description = descriptionId
        ? harness.routeNativeElement?.querySelector(`#${descriptionId}`)
        : null;

      expect(email.getAttribute('aria-invalid')).toBe('true');
      expect(description?.textContent?.trim()).toBe('Informe um e-mail institucional da UTFPR.');
      expect(login).not.toHaveBeenCalled();
      expect(TestBed.inject(Router).url).toBe('/entrar');
    },
  );

  it('does not show any password validation feedback before submitting', async () => {
    const password = fillPassword('123');
    password.dispatchEvent(new Event('blur', { bubbles: true }));
    await harness.fixture.whenStable();

    expect(password.getAttribute('aria-invalid')).toBe('false');
    expect(password.getAttribute('aria-describedby')).toBeNull();
    expect(harness.routeNativeElement?.querySelector('#login-password-error')).toBeNull();

    fillPassword('');
    password.dispatchEvent(new Event('blur', { bubbles: true }));
    await harness.fixture.whenStable();

    expect(password.getAttribute('aria-invalid')).toBe('false');
    expect(password.getAttribute('aria-describedby')).toBeNull();
    expect(harness.routeNativeElement?.querySelector('#login-password-error')).toBeNull();
  });

  it('blocks an empty password on submit and associates the required password message', async () => {
    fillEmail('ana@alunos.utfpr.edu.br');
    const password = fillPassword('');
    submitForm();
    await harness.fixture.whenStable();

    const descriptionId = password.getAttribute('aria-describedby');
    const description = descriptionId
      ? harness.routeNativeElement?.querySelector(`#${descriptionId}`)
      : null;

    expect(password.getAttribute('aria-invalid')).toBe('true');
    expect(description?.textContent?.trim()).toBe('Informe sua senha.');
    expect(harness.routeNativeElement?.textContent).not.toContain(
      'A senha deve ter pelo menos 8 caracteres.',
    );
    expect(login).not.toHaveBeenCalled();
    expect(TestBed.inject(Router).url).toBe('/entrar');
  });

  it('submits a short non-empty password to AuthService.login and shows invalid credentials message on rejection', async () => {
    login.mockRejectedValue(new Error('E-mail ou senha incorretos.'));
    fillEmail('ana@alunos.utfpr.edu.br');
    const password = fillPassword('1234567');
    getSubmitButton().click();
    await waitForSubmission();

    expect(login).toHaveBeenCalledExactlyOnceWith({
      email: 'ana@alunos.utfpr.edu.br',
      password: '1234567',
    });
    expect(password.getAttribute('aria-invalid')).toBe('false');
    expect(harness.routeNativeElement?.querySelector('#login-password-error')).toBeNull();
    expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'E-mail ou senha incorretos.',
    );
    expect(TestBed.inject(Router).url).toBe('/entrar');
  });

  it('authenticates with AuthService.login, disables repeat submissions while pending, and redirects to /inicio by default', async () => {
    const router = TestBed.inject(Router);
    const deferred = createDeferred<AuthSession>();
    login.mockReturnValue(deferred.promise);

    fillEmail('ANA@UTFPR.EDU.BR');
    fillPassword('Senha123!');
    const submit = getSubmitButton();
    submit.click();
    await harness.fixture.whenStable();

    expect(login).toHaveBeenCalledExactlyOnceWith({
      email: 'ANA@UTFPR.EDU.BR',
      password: 'Senha123!',
    });
    expect(submit.disabled).toBe(true);
    expect(submit.textContent?.trim()).toBe('Entrando…');
    expect(router.url).toBe('/entrar');

    submitForm();
    expect(login).toHaveBeenCalledTimes(1);

    session.set(activeSession);
    deferred.resolve(activeSession);
    await waitForSubmission();

    expect(router.url).toBe('/inicio');
  });

  it('redirects to a valid relative internal returnUrl after login', async () => {
    await harness.navigateByUrl('/entrar?returnUrl=%2Fmeu-perfil');
    const router = TestBed.inject(Router);
    login.mockImplementation(async () => {
      session.set(activeSession);
      return activeSession;
    });

    fillEmail('ana@alunos.utfpr.edu.br');
    fillPassword('Senha123!');
    getSubmitButton().click();
    await waitForSubmission();

    expect(router.url).toBe('/meu-perfil');
  });

  it.each(['https://evil.com', '//evil.com'])(
    'CA7: ignores external returnUrl (%s) and redirects to /inicio',
    async (maliciousReturnUrl) => {
      await harness.navigateByUrl(`/entrar?returnUrl=${encodeURIComponent(maliciousReturnUrl)}`);
      const router = TestBed.inject(Router);
      login.mockImplementation(async () => {
        session.set(activeSession);
        return activeSession;
      });

      fillEmail('ana@alunos.utfpr.edu.br');
      fillPassword('Senha123!');
      getSubmitButton().click();
      await waitForSubmission();

      expect(router.url).toBe('/inicio');
    },
  );

  it('CA7: redirects an already authenticated user visiting /entrar to /inicio', async () => {
    await harness.navigateByUrl('/');
    session.set(activeSession);
    await harness.navigateByUrl('/entrar');

    expect(TestBed.inject(Router).url).toBe('/inicio');
  });

  it.each([
    { outcome: 'invalid credentials', message: 'E-mail ou senha incorretos.' },
    { outcome: 'suspended', message: 'Sua conta está suspensa.' },
    { outcome: 'banned', message: 'Sua conta está banida.' },
    {
      outcome: 'network failure',
      message: 'Não foi possível concluir a autenticação. Verifique sua conexão e tente novamente.',
    },
  ])('displays the exact Portuguese error message on $outcome', async ({ message }) => {
    login.mockRejectedValue(new Error(message));
    fillEmail('ana@alunos.utfpr.edu.br');
    fillPassword('Senha123!');
    getSubmitButton().click();
    await waitForSubmission();

    expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      message,
    );
    expect(TestBed.inject(Router).url).toBe('/entrar');
  });

  it('retains inputs after failure, clears the alert on retry, and succeeds', async () => {
    login.mockRejectedValueOnce(
      new Error('Não foi possível concluir a autenticação. Verifique sua conexão e tente novamente.'),
    );
    const email = fillEmail('ana@alunos.utfpr.edu.br');
    const password = fillPassword('Senha123!');
    const submit = getSubmitButton();
    submit.click();
    await waitForSubmission();

    const router = TestBed.inject(Router);
    expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Não foi possível concluir a autenticação. Verifique sua conexão e tente novamente.',
    );
    expect(email.value).toBe('ana@alunos.utfpr.edu.br');
    expect(password.value).toBe('Senha123!');
    expect(submit.disabled).toBe(false);
    expect(router.url).toBe('/entrar');

    const retryDeferred = createDeferred<AuthSession>();
    login.mockReturnValueOnce(retryDeferred.promise);
    submit.click();
    await harness.fixture.whenStable();

    expect(harness.routeNativeElement?.querySelector('[role="alert"]')).toBeNull();
    expect(login).toHaveBeenNthCalledWith(2, {
      email: 'ana@alunos.utfpr.edu.br',
      password: 'Senha123!',
    });

    session.set(activeSession);
    retryDeferred.resolve(activeSession);
    await waitForSubmission();

    expect(router.url).toBe('/inicio');
  });

  function fillEmail(value: string): HTMLInputElement {
    const email =
      harness.routeNativeElement?.querySelector<HTMLInputElement>('input[type="email"]');
    if (!email) {
      throw new Error('Expected the institutional email field');
    }
    email.value = value;
    email.dispatchEvent(new Event('input', { bubbles: true }));
    return email;
  }

  function fillPassword(value: string): HTMLInputElement {
    const password = harness.routeNativeElement?.querySelector<HTMLInputElement>('#login-password');
    if (!password) {
      throw new Error('Expected the password field');
    }
    password.value = value;
    password.dispatchEvent(new Event('input', { bubbles: true }));
    return password;
  }

  function getSubmitButton(): HTMLButtonElement {
    const submit =
      harness.routeNativeElement?.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (!submit) {
      throw new Error('Expected the login submission button');
    }
    return submit;
  }

  function submitForm(): void {
    harness.routeNativeElement
      ?.querySelector('form')
      ?.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }));
  }

  async function waitForSubmission(): Promise<void> {
    await Promise.resolve();
    await harness.fixture.whenStable();
  }
});
