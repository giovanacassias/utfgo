import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { routes } from '../../../../app.routes';
import { AuthService } from '../../../../core/auth/auth.service';
import { SUPABASE_CLIENT } from '../../../../core/auth/supabase-client.token';
import { SUPABASE_REST_URL } from '../../../../core/supabase-rest-url.token';
import { AuthSession } from '../../../../core/models/auth.model';

const registeredSession: AuthSession = {
  token: 'supabase-jwt-token',
  user: {
    id: 'user-1',
    name: 'Ana Silva',
    email: 'ana@utfpr.edu.br',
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

describe('Register page', () => {
  let harness: RouterTestingHarness;
  const session = signal<AuthSession | null>(null);
  const register = vi.fn<AuthService['register']>();
  const isInstitutionalEmail = (email: string) =>
    /^[^@\s]+@(?:alunos\.utfpr\.edu\.br|utfpr\.edu\.br)$/i.test(email.trim());

  beforeEach(async () => {
    session.set(null);
    register.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        {
          provide: AuthService,
          useValue: {
            session: session.asReadonly(),
            ensureSessionRestored: async () => session(),
            register,
            isInstitutionalEmail,
          },
        },
      ],
    });
    harness = await RouterTestingHarness.create('/criar-conta');
    await harness.fixture.whenStable();
  });

  function fill(name: string, email: string, campus: string, password: string): void {
    for (const [key, value] of Object.entries({ name, email, campus, password })) {
      const input = harness.routeNativeElement!.querySelector<HTMLInputElement>(`#${key}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function fillPassword(value: string): HTMLInputElement {
    const input = harness.routeNativeElement!.querySelector<HTMLInputElement>('#password')!;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return input;
  }

  async function submit(): Promise<void> {
    harness
      .routeNativeElement!.querySelector('form')!
      .dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }));
    await Promise.resolve();
    await harness.fixture.whenStable();
  }

  it('renders password field without PIN notice and toggles password visibility accessibly', async () => {
    const page = harness.routeNativeElement!;
    const password = page.querySelector<HTMLInputElement>('#password');
    const toggle = page.querySelector<HTMLButtonElement>('button[aria-label="Mostrar senha"]');
    const submitButton = page.querySelector<HTMLButtonElement>('button[type="submit"]');

    expect(password?.labels?.[0]?.textContent.trim()).toBe('Senha');
    expect(password?.type).toBe('password');
    expect(submitButton?.textContent?.trim()).toBe('Criar conta');
    expect(page.textContent).not.toMatch(/código PIN de uso único/i);
    expect(page.textContent).not.toMatch(/sem campo de senha necessário/i);

    expect(toggle).not.toBeNull();
    expect(toggle?.type).toBe('button');
    expect(toggle?.getAttribute('aria-pressed')).toBe('false');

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

  it('updates the dynamic password strength bar in real time as the user types', async () => {
    const bar = harness.routeNativeElement!.querySelector('app-password-strength-bar');
    expect(bar).not.toBeNull();
    expect(bar?.textContent).toContain('Insuficiente');

    fillPassword('abc');
    await harness.fixture.whenStable();
    expect(bar?.textContent).toContain('Insuficiente');
    expect(bar?.textContent).toContain('Adicione mais 5 caracteres para atingir o mínimo de 8.');

    fillPassword('abcdefgh');
    await harness.fixture.whenStable();
    expect(bar?.textContent).toContain('Fraca');
    expect(bar?.textContent).toMatch(/aceitável/i);
    expect(bar?.textContent).toContain('Incluir número');

    fillPassword('abcd1234');
    await harness.fixture.whenStable();
    expect(bar?.textContent).toContain('Média');
    expect(bar?.textContent).toMatch(/aceitável/i);
    expect(bar?.textContent).toContain('Incluir letra maiúscula');

    fillPassword('Abcd1234!');
    await harness.fixture.whenStable();
    expect(bar?.textContent).toContain('Forte');
    expect(bar?.textContent).toMatch(/sem pendências/i);
  });

  it('blocks empty required fields with exact Portuguese validation messages', async () => {
    await submit();

    expect(register).not.toHaveBeenCalled();
    expect(harness.routeNativeElement!.querySelectorAll('[aria-invalid="true"]').length).toBe(4);
    expect(harness.routeNativeElement!.textContent).toContain('Informe seu nome completo.');
    expect(harness.routeNativeElement!.textContent).toContain(
      'Informe um e-mail institucional da UTFPR.',
    );
    expect(harness.routeNativeElement!.textContent).toContain('Informe seu câmpus.');
    expect(harness.routeNativeElement!.textContent).toContain(
      'A senha deve ter pelo menos 8 caracteres.',
    );
  });

  it('blocks an email outside the institutional allowlist', async () => {
    fill('Ana Silva', 'ana@gmail.com', 'Curitiba', 'Senha123!');
    await submit();

    expect(register).not.toHaveBeenCalled();
    expect(harness.routeNativeElement!.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Informe um e-mail institucional da UTFPR.',
    );
  });

  it('blocks submission when password has fewer than 8 characters', async () => {
    fill('Ana Silva', 'ana@utfpr.edu.br', 'Curitiba', 'Ab12!');
    await submit();

    expect(register).not.toHaveBeenCalled();
    expect(harness.routeNativeElement!.querySelector('#password-error')?.textContent?.trim()).toBe(
      'A senha deve ter pelo menos 8 caracteres.',
    );
  });

  it.each(['abcdefgh', 'abcd1234', 'Abcd1234!'])(
    'allows submission for acceptable password strength (%s)',
    async (password) => {
      register.mockImplementation(async () => {
        session.set(registeredSession);
        return registeredSession;
      });
      fill('Ana Silva', 'ana@utfpr.edu.br', 'Curitiba', password);
      await submit();

      expect(register).toHaveBeenCalledExactlyOnceWith({
        name: 'Ana Silva',
        email: 'ana@utfpr.edu.br',
        campus: 'Curitiba',
        password,
      });
      expect(TestBed.inject(Router).url).toBe('/inicio');
    },
  );

  it('disables repeat submissions while pending and redirects to valid internal returnUrl', async () => {
    await harness.navigateByUrl('/criar-conta?returnUrl=%2Fmeu-perfil');
    const deferred = createDeferred<AuthSession>();
    register.mockReturnValue(deferred.promise);

    fill('Ana Silva', 'ana@utfpr.edu.br', 'Curitiba', 'Abcd1234!');
    const submitButton = harness.routeNativeElement!.querySelector<HTMLButtonElement>(
      'button[type="submit"]',
    )!;
    submitButton.click();
    await harness.fixture.whenStable();

    expect(submitButton.disabled).toBe(true);
    expect(submitButton.textContent?.trim()).toBe('Criando conta…');

    await submit();
    expect(register).toHaveBeenCalledTimes(1);

    session.set(registeredSession);
    deferred.resolve(registeredSession);
    await Promise.resolve();
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/meu-perfil');
  });

  it.each(['https://evil.com', '//evil.com'])(
    'CA7: ignores external returnUrl (%s) and redirects to /inicio',
    async (maliciousReturnUrl) => {
      await harness.navigateByUrl(
        `/criar-conta?returnUrl=${encodeURIComponent(maliciousReturnUrl)}`,
      );
      register.mockImplementation(async () => {
        session.set(registeredSession);
        return registeredSession;
      });

      fill('Ana Silva', 'ana@utfpr.edu.br', 'Curitiba', 'Abcd1234!');
      await submit();

      expect(TestBed.inject(Router).url).toBe('/inicio');
    },
  );

  it('CA7: redirects an already authenticated user visiting /criar-conta to /inicio', async () => {
    await harness.navigateByUrl('/');
    session.set(registeredSession);
    await harness.navigateByUrl('/criar-conta');

    expect(TestBed.inject(Router).url).toBe('/inicio');
  });

  it('explains a duplicate email in Portuguese', async () => {
    register.mockRejectedValue(new Error('Este e-mail já está cadastrado. Entre na sua conta.'));
    fill('Ana Silva', 'ana@utfpr.edu.br', 'Curitiba', 'Abcd1234!');
    await submit();

    expect(harness.routeNativeElement!.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Este e-mail já está cadastrado. Entre na sua conta.',
    );
    expect(TestBed.inject(Router).url).toBe('/criar-conta');
  });

  it('retains inputs and allows retry after a network failure', async () => {
    register.mockRejectedValueOnce(
      new Error('Não foi possível concluir a autenticação. Verifique sua conexão e tente novamente.'),
    );
    fill('Ana Silva', 'ana@utfpr.edu.br', 'Curitiba', 'Abcd1234!');
    await submit();

    expect(harness.routeNativeElement!.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Não foi possível concluir a autenticação. Verifique sua conexão e tente novamente.',
    );
    expect(harness.routeNativeElement!.querySelector<HTMLInputElement>('#name')!.value).toBe(
      'Ana Silva',
    );
    expect(harness.routeNativeElement!.querySelector<HTMLInputElement>('#password')!.value).toBe(
      'Abcd1234!',
    );
    expect(
      harness.routeNativeElement!.querySelector<HTMLButtonElement>('button[type="submit"]')!
        .disabled,
    ).toBe(false);
  });
});

describe('Register page with AuthService', () => {
  it('signs up via Supabase Auth and navigates to /inicio', async () => {
    const restUrl = 'http://api.utfgo.test/rest/v1';
    const signUp = vi.fn().mockResolvedValue({
      data: {
        user: {
          id: 'supabase-user-1',
          email: 'ana@utfpr.edu.br',
          user_metadata: { name: 'Ana Silva', campus: 'Curitiba' },
        },
        session: { access_token: 'jwt-123' },
      },
      error: null,
    });

    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SUPABASE_REST_URL, useValue: restUrl },
        {
          provide: SUPABASE_CLIENT,
          useValue: {
            auth: {
              signUp,
              getSession: async () => ({ data: { session: null }, error: null }),
              onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
            },
          },
        },
      ],
    });
    const harness = await RouterTestingHarness.create('/criar-conta');
    const http = TestBed.inject(HttpTestingController);

    for (const [key, value] of Object.entries({
      name: 'Ana Silva',
      email: 'ana@utfpr.edu.br',
      campus: 'Curitiba',
      password: 'Abcd1234!',
    })) {
      const input = harness.routeNativeElement!.querySelector<HTMLInputElement>(`#${key}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }

    harness
      .routeNativeElement!.querySelector('form')!
      .dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }));

    const flushMicrotasks = async () => {
      await Promise.resolve();
      await Promise.resolve();
    };

    await flushMicrotasks();
    const userQuery = http.expectOne(
      `${restUrl}/users?id=eq.supabase-user-1&select=id,email,name,campus,role,status&limit=1`,
    );
    userQuery.flush([{
      id: 'supabase-user-1',
      email: 'ana@utfpr.edu.br',
      name: 'Ana Silva',
      campus: 'Curitiba',
      role: 'PASSENGER',
      status: 'ACTIVE',
    }]);

    await flushMicrotasks();
    const walletQuery = http.expectOne(
      `${restUrl}/wallets?user_id=eq.supabase-user-1&select=id,user_id,token_balance,penalty_points,updated_at&limit=1`,
    );
    walletQuery.flush([{
      id: 'wallet-supabase-user-1',
      user_id: 'supabase-user-1',
      token_balance: 0,
      penalty_points: 0,
      updated_at: '2026-10-02T00:00:00.000Z',
    }]);

    await flushMicrotasks();
    await harness.fixture.whenStable();

    expect(signUp).toHaveBeenCalledWith({
      email: 'ana@utfpr.edu.br',
      password: 'Abcd1234!',
      options: { data: { name: 'Ana Silva', campus: 'Curitiba' } },
    });
    expect(TestBed.inject(AuthService).session()?.token).toBe('jwt-123');
    expect(TestBed.inject(Router).url).toBe('/inicio');
    http.verify();
  });
});
