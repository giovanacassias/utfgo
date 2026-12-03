import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, Injector, inject, signal } from '@angular/core';
import { AuthError, SupabaseClient, User as SupabaseUser } from '@supabase/supabase-js';
import { Observable, firstValueFrom } from 'rxjs';

import { API_URL } from '../api-url.token';
import {
  AuthSession,
  LoginCredentials,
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

  readonly session = this.sessionState.asReadonly();

  isInstitutionalEmail(email: string): boolean {
    const domain = /^[^\s@]+@([^\s@]+)$/.exec(email.trim().toLowerCase())?.[1];
    return domain !== undefined && this.institutionalDomains.has(domain);
  }

  async register(data: RegistrationData): Promise<AuthSession> {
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
}
