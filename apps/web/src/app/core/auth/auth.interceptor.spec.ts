import {
  HttpClient,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { appConfig } from '../../app.config';
import { SUPABASE_REST_URL } from '../supabase-rest-url.token';
import { AuthSession } from '../models/auth.model';
import { environment } from '../../../environments/environment';

import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';
import { SUPABASE_CLIENT } from './supabase-client.token';

describe('authInterceptor (CA9, CA10, CA11, CA14)', () => {
  const restUrl = `${environment.supabaseUrl}/rest/v1`;
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let sessionSignal: WritableSignal<AuthSession | null>;
  let clearLocalSessionSpy: ReturnType<typeof vi.fn>;
  let logoutSpy: ReturnType<typeof vi.fn>;
  let navigateSpy: ReturnType<typeof vi.fn>;

  const activeSession: AuthSession = {
    user: {
      id: 'user-1',
      name: 'Ana UTFPR',
      email: 'ana@alunos.utfpr.edu.br',
      campus: 'Curitiba',
      role: 'PASSENGER',
      status: 'ACTIVE',
    },
    token: 'jwt-access-token-123',
  };

  function setup(apiBase = restUrl, authMock?: Partial<AuthService>): void {
    TestBed.resetTestingModule();
    sessionSignal = signal<AuthSession | null>(activeSession);
    clearLocalSessionSpy = vi.fn();
    logoutSpy = vi.fn().mockResolvedValue(undefined);
    navigateSpy = vi.fn().mockResolvedValue(true);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: SUPABASE_REST_URL, useValue: apiBase },
        { provide: Router, useValue: { navigate: navigateSpy } },
        {
          provide: AuthService,
          useValue: authMock ?? {
            session: sessionSignal.asReadonly(),
            clearLocalSession: clearLocalSessionSpy,
            logout: logoutSpy,
          },
        },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
  }

  beforeEach(() => {
    setup();
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('attaches the Supabase key and session Bearer only to this project REST requests', () => {
    http.get(`${restUrl}/meeting_points?select=*`).subscribe();
    http.get(restUrl).subscribe();
    http.get(`${restUrl}?page=1`).subscribe();

    const first = httpTesting.expectOne(`${restUrl}/meeting_points?select=*`);
    expect(first.request.headers.get('Authorization')).toBe('Bearer jwt-access-token-123');
    expect(first.request.headers.get('apikey')).toBe(environment.supabasePublishableKey);
    first.flush([]);

    const second = httpTesting.expectOne(restUrl);
    expect(second.request.headers.get('Authorization')).toBe('Bearer jwt-access-token-123');
    expect(second.request.headers.get('apikey')).toBe(environment.supabasePublishableKey);
    second.flush({});

    const third = httpTesting.expectOne(`${restUrl}?page=1`);
    expect(third.request.headers.get('Authorization')).toBe('Bearer jwt-access-token-123');
    expect(third.request.headers.get('apikey')).toBe(environment.supabasePublishableKey);
    third.flush([]);
  });

  it('sends only the Supabase key when there is no active session', () => {
    sessionSignal.set(null);

    http.get(`${restUrl}/meeting_points`).subscribe();

    const req = httpTesting.expectOne(`${restUrl}/meeting_points`);
    expect(req.request.headers.has('Authorization')).toBe(false);
    expect(req.request.headers.get('apikey')).toBe(environment.supabasePublishableKey);
    req.flush([]);
  });

  it('does not attach credentials to external URLs such as ViaCEP', () => {
    http.get('https://viacep.com.br/ws/80230901/json/').subscribe();

    const req = httpTesting.expectOne('https://viacep.com.br/ws/80230901/json/');
    expect(req.request.headers.has('Authorization')).toBe(false);
    expect(req.request.headers.has('apikey')).toBe(false);
    req.flush({});
  });

  it('does not attach credentials to a URL with a matching REST prefix but different segment', () => {
    http.get(`${restUrl}ish/users`).subscribe();

    const req = httpTesting.expectOne(`${restUrl}ish/users`);
    expect(req.request.headers.has('Authorization')).toBe(false);
    expect(req.request.headers.has('apikey')).toBe(false);
    req.flush([]);
  });

  it('logs out locally before redirecting to sign-in and rethrows Supabase 401', async () => {
    let capturedError: HttpErrorResponse | undefined;
    let finishLogout!: () => void;
    logoutSpy.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishLogout = resolve;
        }),
    );

    http.get(`${restUrl}/wallets`).subscribe({
      error: (err: HttpErrorResponse) => {
        capturedError = err;
      },
    });

    const req = httpTesting.expectOne(`${restUrl}/wallets`);
    req.flush({ message: 'Token expirado' }, { status: 401, statusText: 'Unauthorized' });

    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(navigateSpy).not.toHaveBeenCalled();
    finishLogout();
    await Promise.resolve();

    expect(navigateSpy).toHaveBeenCalledWith(['/entrar']);
    expect(capturedError).toBeInstanceOf(HttpErrorResponse);
    expect(capturedError?.status).toBe(401);
  });

  it('redirects safely when a partial AuthService mock has no logout method', () => {
    setup(restUrl, {
      session: signal<AuthSession | null>(activeSession).asReadonly(),
    });

    let capturedError: HttpErrorResponse | undefined;

    http.get(`${restUrl}/wallets`).subscribe({
      error: (err: HttpErrorResponse) => {
        capturedError = err;
      },
    });

    const req = httpTesting.expectOne(`${restUrl}/wallets`);
    req.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    expect(capturedError).toBeInstanceOf(HttpErrorResponse);
    expect(capturedError?.status).toBe(401);
    expect(navigateSpy).toHaveBeenCalledWith(['/entrar']);
  });

  it('does not clear local session or redirect on a 401 from external URLs', () => {
    let capturedError: HttpErrorResponse | undefined;

    http.get('https://viacep.com.br/ws/80230901/json/').subscribe({
      error: (err: HttpErrorResponse) => {
        capturedError = err;
      },
    });

    const req = httpTesting.expectOne('https://viacep.com.br/ws/80230901/json/');
    req.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    expect(clearLocalSessionSpy).not.toHaveBeenCalled();
    expect(logoutSpy).not.toHaveBeenCalled();
    expect(navigateSpy).not.toHaveBeenCalled();
    expect(capturedError?.status).toBe(401);
  });

  it('does not clear local session on 403 or 500 from Supabase', () => {
    let forbiddenError: HttpErrorResponse | undefined;
    let serverError: HttpErrorResponse | undefined;

    http.post(`${restUrl}/meeting_points`, {}).subscribe({
      error: (err: HttpErrorResponse) => {
        forbiddenError = err;
      },
    });
    http.get(`${restUrl}/meeting_points`).subscribe({
      error: (err: HttpErrorResponse) => {
        serverError = err;
      },
    });

    httpTesting
      .expectOne({ method: 'POST', url: `${restUrl}/meeting_points` })
      .flush({ message: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });
    httpTesting
      .expectOne({ method: 'GET', url: `${restUrl}/meeting_points` })
      .flush({ message: 'Server error' }, { status: 500, statusText: 'Internal Server Error' });

    expect(clearLocalSessionSpy).not.toHaveBeenCalled();
    expect(logoutSpy).not.toHaveBeenCalled();
    expect(forbiddenError?.status).toBe(403);
    expect(serverError?.status).toBe(500);
  });

  it('registers authInterceptor globally and leaves external service requests untouched', () => {
    TestBed.resetTestingModule();
    const localSession = signal<AuthSession | null>(activeSession);
    const localClear = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        provideHttpClientTesting(),
        { provide: SUPABASE_CLIENT, useValue: { auth: {} } as unknown as SupabaseClient },
        {
          provide: AuthService,
          useValue: {
            session: localSession.asReadonly(),
            clearLocalSession: localClear,
            logout: vi.fn().mockResolvedValue(undefined),
          },
        },
      ],
    });

    const appHttp = TestBed.inject(HttpClient);
    const appHttpTesting = TestBed.inject(HttpTestingController);

    appHttp.get(`${restUrl}/meeting_points`).subscribe();
    appHttp.get('https://viacep.com.br/ws/80230901/json/').subscribe();

    const apiReq = appHttpTesting.expectOne(`${restUrl}/meeting_points`);
    expect(apiReq.request.headers.get('Authorization')).toBe('Bearer jwt-access-token-123');
    expect(apiReq.request.headers.get('apikey')).toBe(environment.supabasePublishableKey);
    apiReq.flush([]);

    const externalReq = appHttpTesting.expectOne('https://viacep.com.br/ws/80230901/json/');
    expect(externalReq.request.headers.has('Authorization')).toBe(false);
    expect(externalReq.request.headers.has('apikey')).toBe(false);
    externalReq.flush({});

    appHttpTesting.verify();
  });
});
