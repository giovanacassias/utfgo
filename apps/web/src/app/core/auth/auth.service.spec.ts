import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthChangeEvent, Session, SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { API_URL } from '../api-url.token';
import { AuthSession, User, Wallet } from '../models/auth.model';

import { AuthService } from './auth.service';
import { INSTITUTIONAL_EMAIL_DOMAINS } from './institutional-email.config';
import { SUPABASE_CLIENT } from './supabase-client.token';

type AuthStateCallback = (event: AuthChangeEvent, session: Session | null) => void;

interface SupabaseMockHarness {
  client: SupabaseClient;
  auth: {
    signUp: ReturnType<typeof vi.fn>;
    signInWithPassword: ReturnType<typeof vi.fn>;
    getSession: ReturnType<typeof vi.fn>;
    signOut: ReturnType<typeof vi.fn>;
    onAuthStateChange: ReturnType<typeof vi.fn>;
  };
  unsubscribe: ReturnType<typeof vi.fn>;
  emitAuthChange: (event: AuthChangeEvent, session: Partial<Session> | null) => void;
}

function createSupabaseMock(): SupabaseMockHarness {
  let listener: AuthStateCallback | null = null;
  const unsubscribe = vi.fn();

  const auth = {
    signUp: vi.fn(),
    signInWithPassword: vi.fn(),
    getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
    signOut: vi.fn().mockResolvedValue({ error: null }),
    onAuthStateChange: vi.fn((callback: AuthStateCallback) => {
      listener = callback;
      return { data: { subscription: { unsubscribe } } };
    }),
  };

  return {
    client: { auth } as unknown as SupabaseClient,
    auth,
    unsubscribe,
    emitAuthChange(event, session) {
      listener?.(event, session as Session | null);
    },
  };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('AuthService — Supabase Auth', () => {
  let service: AuthService;
  let http: HttpTestingController;
  let supabaseMock: SupabaseMockHarness;

  const activeUser: User = {
    id: 'user-1',
    name: 'Ana UTFPR',
    email: 'ana@alunos.utfpr.edu.br',
    campus: 'Curitiba',
    role: 'PASSENGER',
    status: 'ACTIVE',
  };

  const activeWallet: Wallet = {
    id: 'wallet-user-1',
    userId: 'user-1',
    tokenBalance: 7,
    penaltyPoints: 0,
    updatedAt: '2026-10-02T00:00:00.000Z',
  };

  function setupService(providers: unknown[] = []): void {
    TestBed.resetTestingModule();
    supabaseMock = createSupabaseMock();

    TestBed.configureTestingModule({
      providers: [
        AuthService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SUPABASE_CLIENT, useValue: supabaseMock.client },
        { provide: API_URL, useValue: '/api/' },
        ...providers,
      ],
    });

    service = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  }

  beforeEach(() => {
    setupService();
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
  });

  it('does not call Supabase Auth on instantiation', () => {
    expect(supabaseMock.auth.getSession).not.toHaveBeenCalled();
    expect(supabaseMock.auth.onAuthStateChange).not.toHaveBeenCalled();
    expect(supabaseMock.auth.signOut).not.toHaveBeenCalled();
    expect(service.session()).toBeNull();
  });

  describe('validação de e-mail institucional', () => {
    it('accepts only the institutional allowlist for login and registration', () => {
      expect(service.isInstitutionalEmail('ana@alunos.utfpr.edu.br')).toBe(true);
      expect(service.isInstitutionalEmail('servidor@utfpr.edu.br')).toBe(true);
      expect(service.isInstitutionalEmail('ana@gmail.com')).toBe(false);
      expect(service.isInstitutionalEmail('ana@aluno.utfpr.edu.br')).toBe(false);
      expect(service.isInstitutionalEmail('pessoa@@utfpr.edu.br')).toBe(false);
      expect(service.isInstitutionalEmail('')).toBe(false);
    });

    it('uses configured INSTITUTIONAL_EMAIL_DOMAINS instead of defaults', () => {
      setupService([{ provide: INSTITUTIONAL_EMAIL_DOMAINS, useValue: ['Campus.Example'] }]);

      expect(service.isInstitutionalEmail(' Ana@campus.example ')).toBe(true);
      expect(service.isInstitutionalEmail('ana@utfpr.edu.br')).toBe(false);
      expect(service.isInstitutionalEmail('ana@sub.campus.example')).toBe(false);
    });
  });

  describe('register()', () => {
    it('validates required fields and password length before calling Supabase', async () => {
      await expect(
        service.register({
          name: '   ',
          email: 'ana@alunos.utfpr.edu.br',
          campus: 'Curitiba',
          password: 'Password1!',
        }),
      ).rejects.toThrow('Informe seu nome completo.');

      await expect(
        service.register({
          name: 'Ana UTFPR',
          email: 'ana@gmail.com',
          campus: 'Curitiba',
          password: 'Password1!',
        }),
      ).rejects.toThrow('Informe um e-mail institucional da UTFPR.');

      await expect(
        service.register({
          name: 'Ana UTFPR',
          email: 'ana@alunos.utfpr.edu.br',
          campus: ' ',
          password: 'Password1!',
        }),
      ).rejects.toThrow('Informe seu câmpus.');

      await expect(
        service.register({
          name: 'Ana UTFPR',
          email: 'ana@alunos.utfpr.edu.br',
          campus: 'Curitiba',
          password: '1234567',
        }),
      ).rejects.toThrow('A senha deve ter pelo menos 8 caracteres.');

      expect(supabaseMock.auth.signUp).not.toHaveBeenCalled();
    });

    it('creates account via signUp, syncs User and Wallet in json-server, and stores JWT session', async () => {
      supabaseMock.auth.signUp.mockResolvedValue({
        data: {
          user: {
            id: 'supa-user-1',
            email: 'bia@utfpr.edu.br',
            user_metadata: { name: 'Bia UTFPR', campus: 'Pato Branco' },
          },
          session: { access_token: 'jwt-register-token' },
        },
        error: null,
      });

      const registerPromise = service.register({
        name: '  Bia UTFPR ',
        email: ' BIA@UTFPR.EDU.BR ',
        campus: ' Pato Branco ',
        password: 'Password1!',
      });

      expect(supabaseMock.auth.signUp).toHaveBeenCalledWith({
        email: 'bia@utfpr.edu.br',
        password: 'Password1!',
        options: {
          data: {
            name: 'Bia UTFPR',
            campus: 'Pato Branco',
          },
        },
      });

      await flushMicrotasks();
      const userLookup = http.expectOne('/api/users?email=bia%40utfpr.edu.br');
      expect(userLookup.request.method).toBe('GET');
      userLookup.flush([]);

      await flushMicrotasks();
      const userCreate = http.expectOne('/api/users');
      expect(userCreate.request.method).toBe('POST');
      expect(userCreate.request.body).toMatchObject({
        name: 'Bia UTFPR',
        email: 'bia@utfpr.edu.br',
        campus: 'Pato Branco',
        role: 'PASSENGER',
        status: 'ACTIVE',
      });
      const createdUser: User = {
        ...userCreate.request.body,
      };
      userCreate.flush(createdUser);

      await flushMicrotasks();
      const walletLookup = http.expectOne(
        `/api/wallets?userId=${encodeURIComponent(createdUser.id)}`,
      );
      expect(walletLookup.request.method).toBe('GET');
      walletLookup.flush([]);

      await flushMicrotasks();
      const walletCreate = http.expectOne('/api/wallets');
      expect(walletCreate.request.method).toBe('POST');
      expect(walletCreate.request.body).toMatchObject({
        userId: createdUser.id,
        tokenBalance: 0,
        penaltyPoints: 0,
      });
      const createdWallet: Wallet = {
        ...walletCreate.request.body,
      };
      walletCreate.flush(createdWallet);

      const session = await registerPromise;
      expect(session).toEqual({
        user: createdUser,
        wallet: createdWallet,
        token: 'jwt-register-token',
      });
      expect(service.session()).toEqual(session);
    });

    it('translates duplicate email errors from Supabase into Portuguese', async () => {
      supabaseMock.auth.signUp.mockResolvedValue({
        data: { user: null, session: null },
        error: { message: 'User already registered', status: 422 },
      });

      await expect(
        service.register({
          name: 'Ana UTFPR',
          email: activeUser.email,
          campus: 'Curitiba',
          password: 'Password1!',
        }),
      ).rejects.toThrow('Este e-mail já está cadastrado. Entre na sua conta.');

      supabaseMock.auth.signUp.mockResolvedValueOnce({
        data: {
          user: { id: 'dup-id', email: activeUser.email, identities: [] },
          session: null,
        },
        error: null,
      });

      await expect(
        service.register({
          name: 'Ana UTFPR',
          email: activeUser.email,
          campus: 'Curitiba',
          password: 'Password1!',
        }),
      ).rejects.toThrow('Este e-mail já está cadastrado. Entre na sua conta.');

      expect(service.session()).toBeNull();
    });

    it('translates unexpected Supabase or network errors during registration into Portuguese', async () => {
      supabaseMock.auth.signUp.mockRejectedValue(new TypeError('Failed to fetch'));

      await expect(
        service.register({
          name: 'Ana UTFPR',
          email: activeUser.email,
          campus: 'Curitiba',
          password: 'Password1!',
        }),
      ).rejects.toThrow(
        'Não foi possível concluir a autenticação. Verifique sua conexão e tente novamente.',
      );

      expect(service.session()).toBeNull();
    });

    it('keeps session null and throws friendly error if json-server sync fails on register', async () => {
      supabaseMock.auth.signUp.mockResolvedValue({
        data: {
          user: { id: 'supa-user-err', email: 'erro@utfpr.edu.br' },
          session: { access_token: 'jwt-err' },
        },
        error: null,
      });

      const registerPromise = service.register({
        name: 'Erro UTFPR',
        email: 'erro@utfpr.edu.br',
        campus: 'Curitiba',
        password: 'Password1!',
      });

      await flushMicrotasks();
      http.expectOne('/api/users?email=erro%40utfpr.edu.br').flush([]);

      await flushMicrotasks();
      const createUser = http.expectOne('/api/users');
      createUser.flush(createUser.request.body);

      await flushMicrotasks();
      http.expectOne('/api/wallets?userId=supa-user-err').flush([]);

      await flushMicrotasks();
      http.expectOne('/api/wallets').error(new ProgressEvent('error'));

      await expect(registerPromise).rejects.toThrow(
        'Não foi possível concluir a autenticação. Verifique sua conexão e tente novamente.',
      );
      expect(service.session()).toBeNull();
    });
  });

  describe('login()', () => {
    it('validates institutional email and non-empty password before calling Supabase', async () => {
      await expect(
        service.login({ email: 'ana@gmail.com', password: 'Password1!' }),
      ).rejects.toThrow('Informe um e-mail institucional da UTFPR.');

      await expect(
        service.login({ email: activeUser.email, password: '' }),
      ).rejects.toThrow('Informe sua senha.');

      expect(supabaseMock.auth.signInWithPassword).not.toHaveBeenCalled();
    });

    it('sends short non-empty passwords to signInWithPassword and translates invalid credentials into Portuguese', async () => {
      supabaseMock.auth.signInWithPassword.mockResolvedValue({
        data: { user: null, session: null },
        error: { message: 'Invalid login credentials', status: 400 },
      });

      await expect(
        service.login({ email: activeUser.email, password: 'short' }),
      ).rejects.toThrow('E-mail ou senha incorretos.');

      expect(supabaseMock.auth.signInWithPassword).toHaveBeenCalledWith({
        email: activeUser.email,
        password: 'short',
      });
      expect(service.session()).toBeNull();
    });

    it('authenticates an ACTIVE user via signInWithPassword and keeps access_token in session', async () => {
      supabaseMock.auth.signInWithPassword.mockResolvedValue({
        data: {
          user: { id: activeUser.id, email: activeUser.email },
          session: { access_token: 'jwt-login-token' },
        },
        error: null,
      });

      const loginPromise = service.login({
        email: ' ANA@ALUNOS.UTFPR.EDU.BR ',
        password: 'Password1!',
      });

      expect(supabaseMock.auth.signInWithPassword).toHaveBeenCalledWith({
        email: 'ana@alunos.utfpr.edu.br',
        password: 'Password1!',
      });

      await flushMicrotasks();
      http.expectOne('/api/users?email=ana%40alunos.utfpr.edu.br').flush([activeUser]);

      await flushMicrotasks();
      http.expectOne('/api/wallets?userId=user-1').flush([activeWallet]);

      const session = await loginPromise;
      expect(session).toEqual({
        user: activeUser,
        wallet: activeWallet,
        token: 'jwt-login-token',
      });
      expect(service.session()).toEqual(session);
    });

    it('creates missing User and Wallet in json-server when logging in a Supabase-only user', async () => {
      supabaseMock.auth.signInWithPassword.mockResolvedValue({
        data: {
          user: {
            id: 'supa-only-1',
            email: 'novo@utfpr.edu.br',
            user_metadata: { name: 'Novo Usuário', campus: 'Londrina' },
          },
          session: { access_token: 'jwt-new-user' },
        },
        error: null,
      });

      const loginPromise = service.login({
        email: 'novo@utfpr.edu.br',
        password: 'Password1!',
      });

      await flushMicrotasks();
      http.expectOne('/api/users?email=novo%40utfpr.edu.br').flush([]);

      await flushMicrotasks();
      const createUser = http.expectOne('/api/users');
      expect(createUser.request.body).toMatchObject({
        id: 'supa-only-1',
        name: 'Novo Usuário',
        email: 'novo@utfpr.edu.br',
        campus: 'Londrina',
        role: 'PASSENGER',
        status: 'ACTIVE',
      });
      createUser.flush(createUser.request.body);

      await flushMicrotasks();
      http.expectOne('/api/wallets?userId=supa-only-1').flush([]);

      await flushMicrotasks();
      const createWallet = http.expectOne('/api/wallets');
      createWallet.flush(createWallet.request.body);

      const session = await loginPromise;
      expect(session.user.id).toBe('supa-only-1');
      expect(session.wallet?.tokenBalance).toBe(0);
      expect(session.token).toBe('jwt-new-user');
    });

    it('translates invalid login credentials from Supabase into Portuguese', async () => {
      supabaseMock.auth.signInWithPassword.mockResolvedValue({
        data: { user: null, session: null },
        error: { message: 'Invalid login credentials', status: 400 },
      });

      await expect(
        service.login({ email: activeUser.email, password: 'WrongPassword1!' }),
      ).rejects.toThrow('E-mail ou senha incorretos.');

      expect(service.session()).toBeNull();
    });

    it('translates network or unexpected Supabase errors on login into Portuguese', async () => {
      supabaseMock.auth.signInWithPassword.mockRejectedValue(new Error('Network down'));

      await expect(
        service.login({ email: activeUser.email, password: 'Password1!' }),
      ).rejects.toThrow(
        'Não foi possível concluir a autenticação. Verifique sua conexão e tente novamente.',
      );

      expect(service.session()).toBeNull();
    });

    it.each([
      { status: 'SUSPENDED' as const, expectedMessage: 'Sua conta está suspensa.' },
      { status: 'BANNED' as const, expectedMessage: 'Sua conta está banida.' },
    ])(
      'blocks $status account, calls signOut, clears session, and throws Portuguese message',
      async ({ status, expectedMessage }) => {
        supabaseMock.auth.signInWithPassword.mockResolvedValue({
          data: {
            user: { id: activeUser.id, email: activeUser.email },
            session: { access_token: 'jwt-blocked' },
          },
          error: null,
        });

        const loginPromise = service.login({
          email: activeUser.email,
          password: 'Password1!',
        });

        await flushMicrotasks();
        http
          .expectOne('/api/users?email=ana%40alunos.utfpr.edu.br')
          .flush([{ ...activeUser, status }]);

        await expect(loginPromise).rejects.toThrow(expectedMessage);
        expect(supabaseMock.auth.signOut).toHaveBeenCalledTimes(1);
        expect(service.session()).toBeNull();
      },
    );
  });

  describe('ensureSessionRestored() e onAuthStateChange', () => {
    it('restores active session via getSession and syncs User and Wallet', async () => {
      supabaseMock.auth.getSession.mockResolvedValue({
        data: {
          session: {
            access_token: 'jwt-restored',
            user: { id: activeUser.id, email: activeUser.email },
          },
        },
        error: null,
      });

      const restorePromise = service.ensureSessionRestored();

      await flushMicrotasks();
      http.expectOne('/api/users?email=ana%40alunos.utfpr.edu.br').flush([activeUser]);

      await flushMicrotasks();
      http.expectOne('/api/wallets?userId=user-1').flush([activeWallet]);

      const restored = await restorePromise;
      expect(restored).toEqual({
        user: activeUser,
        wallet: activeWallet,
        token: 'jwt-restored',
      });
      expect(service.session()).toEqual(restored);
      expect(supabaseMock.auth.onAuthStateChange).toHaveBeenCalledTimes(1);
    });

    it('returns null when there is no active Supabase session or when restoration fails', async () => {
      supabaseMock.auth.getSession.mockResolvedValueOnce({
        data: { session: null },
        error: null,
      });

      expect(await service.ensureSessionRestored()).toBeNull();
      expect(service.session()).toBeNull();

      supabaseMock.auth.getSession.mockRejectedValueOnce(new Error('Network error'));
      expect(await service.ensureSessionRestored()).toBeNull();
      expect(service.session()).toBeNull();
      expect(supabaseMock.auth.onAuthStateChange).toHaveBeenCalledTimes(1);
    });

    it('returns the active session without calling getSession again when already restored', async () => {
      supabaseMock.auth.getSession.mockResolvedValueOnce({
        data: {
          session: {
            access_token: 'jwt-once',
            user: { id: activeUser.id, email: activeUser.email },
          },
        },
        error: null,
      });

      const firstPromise = service.ensureSessionRestored();
      await flushMicrotasks();
      http.expectOne('/api/users?email=ana%40alunos.utfpr.edu.br').flush([activeUser]);
      await flushMicrotasks();
      http.expectOne('/api/wallets?userId=user-1').flush([activeWallet]);
      const first = await firstPromise;

      const second = await service.ensureSessionRestored();
      expect(second).toEqual(first);
      expect(supabaseMock.auth.getSession).toHaveBeenCalledTimes(1);
    });

    it.each(['SUSPENDED', 'BANNED'] as const)(
      'signs out and returns null when restored user is %s',
      async (status) => {
        supabaseMock.auth.getSession.mockResolvedValue({
          data: {
            session: {
              access_token: 'jwt-restored',
              user: { id: activeUser.id, email: activeUser.email },
            },
          },
          error: null,
        });

        const restorePromise = service.ensureSessionRestored();

        await flushMicrotasks();
        http
          .expectOne('/api/users?email=ana%40alunos.utfpr.edu.br')
          .flush([{ ...activeUser, status }]);

        const restored = await restorePromise;
        expect(restored).toBeNull();
        expect(supabaseMock.auth.signOut).toHaveBeenCalledTimes(1);
        expect(service.session()).toBeNull();
      },
    );

    it('deduplicates concurrent calls to ensureSessionRestored', async () => {
      let resolveGetSession!: (value: unknown) => void;
      supabaseMock.auth.getSession.mockReturnValue(
        new Promise((resolve) => {
          resolveGetSession = resolve;
        }),
      );

      const firstCall = service.ensureSessionRestored();
      const secondCall = service.ensureSessionRestored();

      expect(supabaseMock.auth.getSession).toHaveBeenCalledTimes(1);
      expect(supabaseMock.auth.onAuthStateChange).toHaveBeenCalledTimes(1);

      resolveGetSession({
        data: {
          session: {
            access_token: 'jwt-dedup',
            user: { id: activeUser.id, email: activeUser.email },
          },
        },
        error: null,
      });

      await flushMicrotasks();
      http.expectOne('/api/users?email=ana%40alunos.utfpr.edu.br').flush([activeUser]);

      await flushMicrotasks();
      http.expectOne('/api/wallets?userId=user-1').flush([activeWallet]);

      const [firstResult, secondResult] = await Promise.all([firstCall, secondCall]);
      expect(firstResult).toEqual(secondResult);
      expect(firstResult?.token).toBe('jwt-dedup');
    });

    it('updates token on TOKEN_REFRESHED/SIGNED_IN, clears session on SIGNED_OUT, and unsubscribes on destroy', async () => {
      supabaseMock.auth.getSession.mockResolvedValue({
        data: {
          session: {
            access_token: 'jwt-initial',
            user: { id: activeUser.id, email: activeUser.email },
          },
        },
        error: null,
      });

      const restorePromise = service.ensureSessionRestored();
      await flushMicrotasks();
      http.expectOne('/api/users?email=ana%40alunos.utfpr.edu.br').flush([activeUser]);
      await flushMicrotasks();
      http.expectOne('/api/wallets?userId=user-1').flush([activeWallet]);
      await restorePromise;

      supabaseMock.emitAuthChange('TOKEN_REFRESHED', {
        access_token: 'jwt-refreshed',
        user: { id: activeUser.id, email: activeUser.email } as Session['user'],
      });
      expect(service.session()?.token).toBe('jwt-refreshed');

      supabaseMock.emitAuthChange('SIGNED_IN', {
        access_token: 'jwt-signed-in',
        user: { id: activeUser.id, email: activeUser.email } as Session['user'],
      });
      expect(service.session()?.token).toBe('jwt-signed-in');

      supabaseMock.emitAuthChange('SIGNED_OUT', null);
      expect(service.session()).toBeNull();

      TestBed.resetTestingModule();
      expect(supabaseMock.unsubscribe).toHaveBeenCalledTimes(1);
    });
  });

  describe('logout() e clearLocalSession()', () => {
    async function authenticateForTest(): Promise<AuthSession> {
      supabaseMock.auth.signInWithPassword.mockResolvedValue({
        data: {
          user: { id: activeUser.id, email: activeUser.email },
          session: { access_token: 'jwt-active' },
        },
        error: null,
      });

      const loginPromise = service.login({
        email: activeUser.email,
        password: 'Password1!',
      });
      await flushMicrotasks();
      http.expectOne('/api/users?email=ana%40alunos.utfpr.edu.br').flush([activeUser]);
      await flushMicrotasks();
      http.expectOne('/api/wallets?userId=user-1').flush([activeWallet]);
      return loginPromise;
    }

    it('calls supabase.auth.signOut() and clears reactive session on logout', async () => {
      await authenticateForTest();
      expect(service.session()).not.toBeNull();

      await service.logout();

      expect(supabaseMock.auth.signOut).toHaveBeenCalledTimes(1);
      expect(service.session()).toBeNull();
    });

    it('clears reactive session even when signOut fails', async () => {
      await authenticateForTest();
      supabaseMock.auth.signOut.mockRejectedValueOnce(new Error('Network error'));

      await service.logout();

      expect(service.session()).toBeNull();
    });

    it('clears local session without calling signOut via clearLocalSession()', async () => {
      await authenticateForTest();

      service.clearLocalSession();

      expect(supabaseMock.auth.signOut).not.toHaveBeenCalled();
      expect(service.session()).toBeNull();
    });
  });
});
