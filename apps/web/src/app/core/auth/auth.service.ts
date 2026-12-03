import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, Injector, inject, signal } from '@angular/core';
import { AuthError, SupabaseClient, User as SupabaseUser } from '@supabase/supabase-js';
import { Observable, catchError, firstValueFrom, map, of, switchMap, throwError } from 'rxjs';

import { API_URL } from '../api-url.token';
import {
  AuthSession,
  LoginCredentials,
  OtpChallenge,
  OtpPurpose,
  RegistrationData,
  User,
  Wallet,
} from '../models/auth.model';

import { INSTITUTIONAL_EMAIL_DOMAINS } from './institutional-email.config';
import { SUPABASE_CLIENT } from './supabase-client.token';

const INSTITUTIONAL_EMAIL_ERROR = 'Informe um e-mail institucional da UTFPR.';
const NAME_REQUIRED_ERROR = 'Informe seu nome completo.';
const CAMPUS_REQUIRED_ERROR = 'Informe seu câmpus.';
const PASSWORD_LENGTH_ERROR = 'A senha deve ter pelo menos 8 caracteres.';
const PASSWORD_REQUIRED_ERROR = 'Informe sua senha.';
const INVALID_CREDENTIALS_ERROR = 'E-mail ou senha incorretos.';
const DUPLICATE_EMAIL_ERROR = 'Este e-mail já está cadastrado. Entre na sua conta.';
const SUSPENDED_ACCOUNT_ERROR = 'Sua conta está suspensa.';
const BANNED_ACCOUNT_ERROR = 'Sua conta está banida.';
const AUTH_NETWORK_ERROR =
  'Não foi possível concluir a autenticação. Verifique sua conexão e tente novamente.';

// TODO #12: remover constantes/métodos legados de OTP nas Tarefas 4 e 5.
const OTP_VALIDITY_MS = 10 * 60 * 1000;
const LEGACY_NETWORK_ERROR =
  'Não foi possível enviar o código. Verifique sua conexão e tente novamente.';
const RECOVERY_STORAGE_KEY = 'utfgo.auth.registration-recovery';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL).replace(/\/+$/, '');
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private supabaseClient: SupabaseClient | null = null;
  private readonly institutionalDomains = new Set(
    inject(INSTITUTIONAL_EMAIL_DOMAINS).map((domain) => domain.trim().toLowerCase()),
  );
  private readonly sessionState = signal<AuthSession | null>(null);
  private authListenerRegistered = false;
  private restorePromise: Promise<AuthSession | null> | null = null;

  // TODO #12: remover métodos legados de OTP nas Tarefas 4 e 5.
  private readonly currentChallenge = signal<OtpChallenge | null>(null);
  readonly pendingRegistration = signal<RegistrationData | null>(null);

  readonly session = this.sessionState.asReadonly();

  isInstitutionalEmail(email: string): boolean {
    const domain = /^[^\s@]+@([^\s@]+)$/.exec(email.trim().toLowerCase())?.[1];
    return domain !== undefined && this.institutionalDomains.has(domain);
  }

  async register(data: RegistrationData & { password: string }): Promise<AuthSession> {
    const name = data.name.trim();
    const normalizedEmail = this.normalizeEmail(data.email);
    const campus = data.campus.trim();
    const password = data.password ?? '';

    if (!name) {
      throw new Error(NAME_REQUIRED_ERROR);
    }
    if (!normalizedEmail) {
      throw new Error(INSTITUTIONAL_EMAIL_ERROR);
    }
    if (!campus) {
      throw new Error(CAMPUS_REQUIRED_ERROR);
    }
    if (password.length < 8) {
      throw new Error(PASSWORD_LENGTH_ERROR);
    }

    this.ensureAuthListener();

    let signUpResult;
    try {
      signUpResult = await this.getSupabase().auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: {
            name,
            campus,
          },
        },
      });
    } catch {
      throw new Error(AUTH_NETWORK_ERROR);
    }

    if (signUpResult.error) {
      if (this.isDuplicateEmailError(signUpResult.error)) {
        throw new Error(DUPLICATE_EMAIL_ERROR);
      }
      throw new Error(AUTH_NETWORK_ERROR);
    }

    if (
      Array.isArray(signUpResult.data?.user?.identities) &&
      signUpResult.data.user.identities.length === 0
    ) {
      throw new Error(DUPLICATE_EMAIL_ERROR);
    }

    const accessToken = signUpResult.data?.session?.access_token;
    if (!accessToken) {
      throw new Error(AUTH_NETWORK_ERROR);
    }

    return this.syncSessionFromSupabaseUser(signUpResult.data.user, normalizedEmail, accessToken, {
      name,
      campus,
    });
  }

  async login(credentials: LoginCredentials): Promise<AuthSession> {
    const normalizedEmail = this.normalizeEmail(credentials.email);
    const password = credentials.password ?? '';

    if (!normalizedEmail) {
      throw new Error(INSTITUTIONAL_EMAIL_ERROR);
    }
    if (!password) {
      throw new Error(PASSWORD_REQUIRED_ERROR);
    }

    this.ensureAuthListener();

    let signInResult;
    try {
      signInResult = await this.getSupabase().auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });
    } catch {
      throw new Error(AUTH_NETWORK_ERROR);
    }

    if (signInResult.error) {
      if (this.isInvalidCredentialsError(signInResult.error)) {
        throw new Error(INVALID_CREDENTIALS_ERROR);
      }
      throw new Error(AUTH_NETWORK_ERROR);
    }

    const accessToken = signInResult.data?.session?.access_token;
    if (!accessToken) {
      throw new Error(AUTH_NETWORK_ERROR);
    }

    return this.syncSessionFromSupabaseUser(signInResult.data.user, normalizedEmail, accessToken);
  }

  async ensureSessionRestored(): Promise<AuthSession | null> {
    this.ensureAuthListener();

    const activeSession = this.sessionState();
    if (activeSession) {
      return activeSession;
    }

    if (this.restorePromise) {
      return this.restorePromise;
    }

    this.restorePromise = this.restoreFromSupabase().finally(() => {
      this.restorePromise = null;
    });

    return this.restorePromise;
  }

  async logout(): Promise<void> {
    await this.safeSignOut();
    this.clearLocalSession();
  }

  clearLocalSession(): void {
    this.currentChallenge.set(null);
    this.pendingRegistration.set(null);
    this.sessionState.set(null);
  }

  private ensureAuthListener(): void {
    if (this.authListenerRegistered) {
      return;
    }
    this.authListenerRegistered = true;

    const { data } = this.getSupabase().auth.onAuthStateChange((event, supabaseSession) => {
      if (event === 'SIGNED_OUT') {
        this.clearLocalSession();
        return;
      }

      if ((event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') && supabaseSession?.access_token) {
        const sessionEmail = supabaseSession.user?.email?.trim().toLowerCase();
        this.sessionState.update((current) => {
          if (!current) {
            return null;
          }
          if (sessionEmail && current.user.email.toLowerCase() !== sessionEmail) {
            return current;
          }
          return { ...current, token: supabaseSession.access_token };
        });
      }
    });

    this.destroyRef.onDestroy(() => data?.subscription?.unsubscribe());
  }

  private async restoreFromSupabase(): Promise<AuthSession | null> {
    let sessionResult;
    try {
      sessionResult = await this.getSupabase().auth.getSession();
    } catch {
      this.sessionState.set(null);
      return null;
    }

    if (sessionResult.error) {
      this.sessionState.set(null);
      return null;
    }

    const supabaseSession = sessionResult.data?.session;
    const accessToken = supabaseSession?.access_token;
    const email = supabaseSession?.user?.email;

    if (!accessToken || !email) {
      this.sessionState.set(null);
      return null;
    }

    const normalizedEmail = this.normalizeEmail(email);
    if (!normalizedEmail) {
      await this.safeSignOut();
      this.sessionState.set(null);
      return null;
    }

    try {
      return await this.syncSessionFromSupabaseUser(
        supabaseSession.user,
        normalizedEmail,
        accessToken,
      );
    } catch {
      this.sessionState.set(null);
      return null;
    }
  }

  private async syncSessionFromSupabaseUser(
    supabaseUser: SupabaseUser | null | undefined,
    email: string,
    accessToken: string,
    fallbackProfile?: { name: string; campus: string },
  ): Promise<AuthSession> {
    const user = await this.findOrCreateUser(email, supabaseUser, fallbackProfile);

    if (user.status === 'SUSPENDED') {
      await this.safeSignOut();
      this.sessionState.set(null);
      throw new Error(SUSPENDED_ACCOUNT_ERROR);
    }

    if (user.status === 'BANNED') {
      await this.safeSignOut();
      this.sessionState.set(null);
      throw new Error(BANNED_ACCOUNT_ERROR);
    }

    const wallet = await this.findOrCreateWallet(user.id);
    const session: AuthSession = {
      user,
      wallet,
      token: accessToken,
    };
    this.sessionState.set(session);
    return session;
  }

  private async findOrCreateUser(
    email: string,
    supabaseUser: SupabaseUser | null | undefined,
    fallbackProfile?: { name: string; campus: string },
  ): Promise<User> {
    const users = await this.requestJson(
      this.http.get<User[]>(`${this.apiUrl}/users?email=${encodeURIComponent(email)}`),
    );

    if (users[0]) {
      return users[0];
    }

    const metadata = (supabaseUser?.user_metadata ?? {}) as Record<string, unknown>;
    const metadataName = typeof metadata['name'] === 'string' ? metadata['name'].trim() : '';
    const metadataCampus = typeof metadata['campus'] === 'string' ? metadata['campus'].trim() : '';

    const newUser: User = {
      id: supabaseUser?.id || crypto.randomUUID(),
      name: fallbackProfile?.name || metadataName || email.split('@')[0],
      email,
      campus: fallbackProfile?.campus || metadataCampus || 'UTFPR',
      role: 'PASSENGER',
      status: 'ACTIVE',
    };

    return this.requestJson(this.http.post<User>(`${this.apiUrl}/users`, newUser));
  }

  private async findOrCreateWallet(userId: string): Promise<Wallet> {
    const wallets = await this.requestJson(
      this.http.get<Wallet[]>(`${this.apiUrl}/wallets?userId=${encodeURIComponent(userId)}`),
    );

    if (wallets[0]) {
      return wallets[0];
    }

    const newWallet: Wallet = {
      id: `wallet-${userId}`,
      userId,
      tokenBalance: 0,
      penaltyPoints: 0,
      updatedAt: new Date().toISOString(),
    };

    return this.requestJson(this.http.post<Wallet>(`${this.apiUrl}/wallets`, newWallet));
  }

  private async requestJson<T>(request$: Observable<T>): Promise<T> {
    try {
      return await firstValueFrom(request$);
    } catch {
      throw new Error(AUTH_NETWORK_ERROR);
    }
  }

  private async safeSignOut(): Promise<void> {
    try {
      await this.getSupabase().auth.signOut();
    } catch {
      // Garante limpeza da sessão local mesmo se a chamada remota falhar.
    }
  }

  private getSupabase(): SupabaseClient {
    return (this.supabaseClient ??= this.injector.get(SUPABASE_CLIENT));
  }

  private isDuplicateEmailError(error: Partial<AuthError> | null | undefined): boolean {
    const message = error?.message ?? '';
    const code = (error as { code?: string } | null | undefined)?.code ?? '';
    return (
      /user already registered/i.test(message) ||
      code === 'user_already_exists' ||
      code === 'email_exists'
    );
  }

  private isInvalidCredentialsError(error: Partial<AuthError> | null | undefined): boolean {
    const message = error?.message ?? '';
    const code = (error as { code?: string } | null | undefined)?.code ?? '';
    return (
      /invalid login credentials/i.test(message) ||
      code === 'invalid_credentials' ||
      error?.status === 400
    );
  }

  private normalizeEmail(email: string): string | null {
    const normalizedEmail = email.trim().toLowerCase();
    return this.isInstitutionalEmail(normalizedEmail) ? normalizedEmail : null;
  }

  // TODO #12: remover métodos legados de OTP nas Tarefas 4 e 5.
  confirmOtp(code: string): Observable<AuthSession> {
    const challenge = this.currentChallenge();
    if (!challenge) {
      return throwError(() => new Error('Solicite um código antes de confirmar.'));
    }
    if (code.length !== 6) {
      return throwError(() => new Error('O código deve ter 6 dígitos.'));
    }
    if (Date.now() >= new Date(challenge.expiresAt).getTime()) {
      return throwError(() => new Error('Este código expirou. Solicite um novo.'));
    }
    if (challenge.serverVerified) {
      return this.http
        .post<{ user: User; wallet: Wallet; token: string }>(`${this.apiUrl}/auth/otp/verify`, {
          email: challenge.email,
          code,
        })
        .pipe(
          catchError((error: HttpErrorResponse) =>
            throwError(
              () =>
                new Error(
                  error.status === 401
                    ? 'O código informado é inválido ou expirou.'
                    : LEGACY_NETWORK_ERROR,
                ),
            ),
          ),
          switchMap(({ user, wallet, token }) => this.authenticateLegacy(user, wallet, false, token)),
        );
    }
    if (code !== challenge.code) {
      return throwError(() => new Error('O código informado é inválido.'));
    }

    if (challenge.purpose === 'LOGIN') {
      return this.findUsersByEmailLegacy(challenge.email).pipe(
        map((users) => this.requireLoginUserLegacy(users)),
        switchMap((user) =>
          this.http.get<Wallet[]>(`${this.apiUrl}/wallets?userId=${encodeURIComponent(user.id)}`).pipe(
            catchError(() => throwError(() => new Error(LEGACY_NETWORK_ERROR))),
            switchMap((wallets) =>
              wallets[0]
                ? this.authenticateLegacy(user, wallets[0])
                : this.createWalletLegacy(user),
            ),
          ),
        ),
      );
    }

    const registration = this.pendingRegistration();
    if (!registration) {
      return throwError(() => new Error('Os dados do cadastro não estão mais disponíveis.'));
    }

    const newUser: User = {
      name: registration.name,
      email: registration.email,
      campus: registration.campus,
      id: crypto.randomUUID(),
      role: 'PASSENGER',
      status: 'ACTIVE',
    };
    localStorage.setItem(this.recoveryKey(newUser.email), JSON.stringify(newUser));
    return this.createRegistrationUserLegacy(newUser);
  }

  // TODO #12: remover métodos legados de OTP nas Tarefas 4 e 5.
  sendLoginOtp(email: string): Observable<OtpChallenge> {
    const normalizedEmail = this.normalizeEmail(email);
    if (!normalizedEmail) {
      return throwError(() => new Error(INSTITUTIONAL_EMAIL_ERROR));
    }

    return this.findUsersByEmailLegacy(normalizedEmail).pipe(
      map((users) => this.requireLoginUserLegacy(users)),
      map((user) => this.createChallenge(user.email, 'LOGIN')),
      switchMap((challenge) => this.sendChallenge(challenge)),
    );
  }

  // TODO #12: remover métodos legados de OTP nas Tarefas 4 e 5.
  sendRegistrationOtp(data: RegistrationData): Observable<OtpChallenge> {
    const name = data.name.trim();
    const normalizedEmail = this.normalizeEmail(data.email);
    const campus = data.campus.trim();

    if (!name) {
      return throwError(() => new Error(NAME_REQUIRED_ERROR));
    }
    if (!normalizedEmail) {
      return throwError(() => new Error(INSTITUTIONAL_EMAIL_ERROR));
    }
    if (!campus) {
      return throwError(() => new Error(CAMPUS_REQUIRED_ERROR));
    }

    const registration: RegistrationData = {
      name,
      email: normalizedEmail,
      campus,
    };

    return this.findUsersByEmailLegacy(registration.email).pipe(
      map((users) => {
        if (users.length > 0) {
          throw new Error(DUPLICATE_EMAIL_ERROR);
        }
        this.pendingRegistration.set(registration);
        return this.createChallenge(registration.email, 'REGISTRATION', registration);
      }),
      switchMap((challenge) => this.sendChallenge(challenge)),
    );
  }

  // TODO #12: remover métodos legados de OTP nas Tarefas 4 e 5.
  resendOtp(): Observable<OtpChallenge> {
    const previousChallenge = this.currentChallenge();
    if (!previousChallenge) {
      return throwError(() => new Error('Solicite um código antes de reenviar.'));
    }

    const challenge = this.createChallenge(
      previousChallenge.email,
      previousChallenge.purpose,
      previousChallenge.registration,
      previousChallenge.code,
    );
    return this.sendChallenge(challenge);
  }

  private createRegistrationUserLegacy(userData: User): Observable<AuthSession> {
    return this.http.post<User>(`${this.apiUrl}/users`, userData).pipe(
      catchError(() => throwError(() => new Error(LEGACY_NETWORK_ERROR))),
      switchMap((user) => this.createWalletLegacy(user)),
    );
  }

  private createWalletLegacy(user: User): Observable<AuthSession> {
    return this.http
      .post<Wallet>(`${this.apiUrl}/wallets`, {
        id: `wallet-${user.id}`,
        userId: user.id,
        tokenBalance: 0,
        penaltyPoints: 0,
        updatedAt: new Date().toISOString(),
      })
      .pipe(
        catchError(() => throwError(() => new Error(LEGACY_NETWORK_ERROR))),
        switchMap((wallet) => this.authenticateLegacy(user, wallet, true)),
      );
  }

  private findUsersByEmailLegacy(email: string): Observable<User[]> {
    return this.http
      .get<User[]>(`${this.apiUrl}/users?email=${encodeURIComponent(email)}`)
      .pipe(catchError(() => throwError(() => new Error(LEGACY_NETWORK_ERROR))));
  }

  private requireLoginUserLegacy(users: User[]): User {
    const user = users[0];
    if (!user) {
      throw new Error('E-mail não cadastrado. Crie uma conta primeiro.');
    }
    if (user.status === 'SUSPENDED') {
      throw new Error(SUSPENDED_ACCOUNT_ERROR);
    }
    if (user.status === 'BANNED') {
      throw new Error(BANNED_ACCOUNT_ERROR);
    }
    return user;
  }

  private createChallenge(
    email: string,
    purpose: OtpPurpose,
    registration?: RegistrationData,
    previousCode?: string,
  ): OtpChallenge {
    let code = Math.floor(Math.random() * 1_000_000)
      .toString()
      .padStart(6, '0');
    while (code === previousCode) {
      code = Math.floor(Math.random() * 1_000_000)
        .toString()
        .padStart(6, '0');
    }

    return {
      email,
      code,
      expiresAt: new Date(Date.now() + OTP_VALIDITY_MS).toISOString(),
      purpose,
      ...(registration ? { registration } : {}),
    };
  }

  private sendChallenge(challenge: OtpChallenge): Observable<OtpChallenge> {
    return this.http
      .post<{ serverVerified: boolean } | null>(`${this.apiUrl}/auth/otp/send`, challenge)
      .pipe(
        map((response) => {
          const issuedChallenge = response?.serverVerified
            ? { ...challenge, serverVerified: true }
            : challenge;
          this.currentChallenge.set(issuedChallenge);
          return issuedChallenge;
        }),
        catchError(() => throwError(() => new Error(LEGACY_NETWORK_ERROR))),
      );
  }

  private authenticateLegacy(
    user: User,
    wallet: Wallet,
    clearPendingRegistration = false,
    token = `utfgo-session-${user.id}`,
  ): Observable<AuthSession> {
    const session: AuthSession = { user, wallet, token };
    this.sessionState.set(session);
    this.currentChallenge.set(null);
    if (clearPendingRegistration) {
      this.pendingRegistration.set(null);
      localStorage.removeItem(this.recoveryKey(user.email));
    }
    return of(session);
  }

  private recoveryKey(email: string): string {
    return `${RECOVERY_STORAGE_KEY}.${encodeURIComponent(email)}`;
  }
}
