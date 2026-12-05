import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, Injector, inject, signal } from '@angular/core';
import { AuthError, SupabaseClient, User as SupabaseUser } from '@supabase/supabase-js';
import { Observable, firstValueFrom } from 'rxjs';

import { SUPABASE_REST_URL } from '../supabase-rest-url.token';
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
const PROFILE_NOT_FOUND_ERROR = 'Não foi possível carregar o perfil da sua conta.';
const WALLET_NOT_FOUND_ERROR = 'Não foi possível carregar a carteira da sua conta.';

interface SupabaseUserRow {
  id: string;
  email: string;
  name: string;
  campus: string;
  role: User['role'];
  status: User['status'];
}

interface SupabaseWalletRow {
  id: string;
  user_id: string;
  token_balance: number;
  penalty_points: number;
  updated_at: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly restUrl = inject(SUPABASE_REST_URL).replace(/\/+$/, '');
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private supabaseClient: SupabaseClient | null = null;
  private readonly institutionalDomains = new Set(
    inject(INSTITUTIONAL_EMAIL_DOMAINS).map((domain) => domain.trim().toLowerCase()),
  );
  private readonly sessionState = signal<AuthSession | null>(null);
  private readonly pendingAccessToken = signal<string | null>(null);
  private authListenerRegistered = false;
  private restorePromise: Promise<AuthSession | null> | null = null;

  readonly session = this.sessionState.asReadonly();

  getRestAccessToken(): string | null {
    return this.sessionState()?.token ?? this.pendingAccessToken();
  }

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

    return this.syncSessionFromSupabaseUser(signUpResult.data.user, normalizedEmail, accessToken);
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
    this.pendingAccessToken.set(null);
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
  ): Promise<AuthSession> {
    this.pendingAccessToken.set(accessToken);

    try {
      const user = await this.findUser(email, supabaseUser);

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

      const wallet = await this.findWallet(user.id);
      const session: AuthSession = {
        user,
        wallet,
        token: accessToken,
      };
      this.sessionState.set(session);
      return session;
    } finally {
      this.pendingAccessToken.set(null);
    }
  }

  private async findUser(
    email: string,
    supabaseUser: SupabaseUser | null | undefined,
  ): Promise<User> {
    const userId = supabaseUser?.id;
    if (!userId) {
      throw new Error(PROFILE_NOT_FOUND_ERROR);
    }

    const users = await this.requestJson(
      this.http.get<SupabaseUserRow[]>(
        `${this.restUrl}/users?id=eq.${encodeURIComponent(userId)}&select=id,email,name,campus,role,status&limit=1`,
      ),
    );

    const row = users[0];
    if (!row || row.email.toLowerCase() !== email) {
      throw new Error(PROFILE_NOT_FOUND_ERROR);
    }

    return {
      id: row.id,
      email: row.email,
      name: row.name,
      campus: row.campus,
      role: row.role,
      status: row.status,
    };
  }

  private async findWallet(userId: string): Promise<Wallet> {
    const wallets = await this.requestJson(
      this.http.get<SupabaseWalletRow[]>(
        `${this.restUrl}/wallets?user_id=eq.${encodeURIComponent(userId)}&select=id,user_id,token_balance,penalty_points,updated_at&limit=1`,
      ),
    );

    const row = wallets[0];
    if (!row) {
      throw new Error(WALLET_NOT_FOUND_ERROR);
    }

    return {
      id: row.id,
      userId: row.user_id,
      tokenBalance: row.token_balance,
      penaltyPoints: row.penalty_points,
      updatedAt: row.updated_at,
    };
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
      await this.getSupabase().auth.signOut({ scope: 'local' });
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
