import {
  HttpClient,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { appConfig } from '../../app.config';
import { API_URL } from '../api-url.token';
import { AuthSession } from '../models/auth.model';

import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';
import { SUPABASE_CLIENT } from './supabase-client.token';

describe('authInterceptor (CA9, CA10, CA11, CA14)', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let sessionSignal: WritableSignal<AuthSession | null>;
  let clearLocalSessionSpy: ReturnType<typeof vi.fn>;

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

  function setup(apiUrl = '/api/', authMock?: Partial<AuthService>): void {
    TestBed.resetTestingModule();
    sessionSignal = signal<AuthSession | null>(activeSession);
    clearLocalSessionSpy = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: apiUrl },
        {
          provide: AuthService,
          useValue: authMock ?? {
            session: sessionSignal.asReadonly(),
            clearLocalSession: clearLocalSessionSpy,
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

  it('CA9: attaches Authorization Bearer token to internal /api/... requests when authenticated', () => {
    http.get('/api/meeting-points').subscribe();
    http.get('/api').subscribe();
    http.get('/api?page=1').subscribe();

    const first = httpTesting.expectOne('/api/meeting-points');
    expect(first.request.headers.get('Authorization')).toBe('Bearer jwt-access-token-123');
    first.flush([]);

    const second = httpTesting.expectOne('/api');
    expect(second.request.headers.get('Authorization')).toBe('Bearer jwt-access-token-123');
    second.flush({});

    const third = httpTesting.expectOne('/api?page=1');
    expect(third.request.headers.get('Authorization')).toBe('Bearer jwt-access-token-123');
    third.flush([]);
  });

  it('CA9: does not attach Authorization header when there is no active session', () => {
    sessionSignal.set(null);

    http.get('/api/meeting-points').subscribe();

    const req = httpTesting.expectOne('/api/meeting-points');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush([]);
  });

  it('CA10: does not attach Authorization header to external URLs such as ViaCEP', () => {
    http.get('https://viacep.com.br/ws/80230901/json/').subscribe();

    const req = httpTesting.expectOne('https://viacep.com.br/ws/80230901/json/');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  it('CA10: does not attach Authorization header to URLs with matching prefix but different segment (/api-fake)', () => {
    http.get('/api-fake/users').subscribe();

    const req = httpTesting.expectOne('/api-fake/users');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush([]);
  });

  it('CA11: clears local session on internal 401 and rethrows the HttpErrorResponse', () => {
    let capturedError: HttpErrorResponse | undefined;

    http.get('/api/wallet').subscribe({
      error: (err: HttpErrorResponse) => {
        capturedError = err;
      },
    });

    const req = httpTesting.expectOne('/api/wallet');
    req.flush({ message: 'Token expirado' }, { status: 401, statusText: 'Unauthorized' });

    expect(clearLocalSessionSpy).toHaveBeenCalledTimes(1);
    expect(capturedError).toBeInstanceOf(HttpErrorResponse);
    expect(capturedError?.status).toBe(401);
  });

  it('CA11: safely handles partial AuthService mocks without clearLocalSession on internal 401', () => {
    setup('/api', {
      session: signal<AuthSession | null>(activeSession).asReadonly(),
    });

    let capturedError: HttpErrorResponse | undefined;

    http.get('/api/wallet').subscribe({
      error: (err: HttpErrorResponse) => {
        capturedError = err;
      },
    });

    const req = httpTesting.expectOne('/api/wallet');
    req.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    expect(capturedError).toBeInstanceOf(HttpErrorResponse);
    expect(capturedError?.status).toBe(401);
  });

  it('CA11: does not clear local session on 401 from external URLs', () => {
    let capturedError: HttpErrorResponse | undefined;

    http.get('https://viacep.com.br/ws/80230901/json/').subscribe({
      error: (err: HttpErrorResponse) => {
        capturedError = err;
      },
    });

    const req = httpTesting.expectOne('https://viacep.com.br/ws/80230901/json/');
    req.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    expect(clearLocalSessionSpy).not.toHaveBeenCalled();
    expect(capturedError?.status).toBe(401);
  });

  it('CA11: does not clear local session on 403 or 500 from internal API', () => {
    let forbiddenError: HttpErrorResponse | undefined;
    let serverError: HttpErrorResponse | undefined;

    http.post('/api/meeting-points', {}).subscribe({
      error: (err: HttpErrorResponse) => {
        forbiddenError = err;
      },
    });
    http.get('/api/meeting-points').subscribe({
      error: (err: HttpErrorResponse) => {
        serverError = err;
      },
    });

    httpTesting
      .expectOne({ method: 'POST', url: '/api/meeting-points' })
      .flush({ message: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });
    httpTesting
      .expectOne({ method: 'GET', url: '/api/meeting-points' })
      .flush({ message: 'Server error' }, { status: 500, statusText: 'Internal Server Error' });

    expect(clearLocalSessionSpy).not.toHaveBeenCalled();
    expect(forbiddenError?.status).toBe(403);
    expect(serverError?.status).toBe(500);
  });

  it('CA11, CA14: registers authInterceptor globally in appConfig without touching real Supabase', () => {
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
          },
        },
      ],
    });

    const appHttp = TestBed.inject(HttpClient);
    const appHttpTesting = TestBed.inject(HttpTestingController);

    appHttp.get('/api/meeting-points').subscribe();
    appHttp.get('https://viacep.com.br/ws/80230901/json/').subscribe();

    const apiReq = appHttpTesting.expectOne('/api/meeting-points');
    expect(apiReq.request.headers.get('Authorization')).toBe('Bearer jwt-access-token-123');
    apiReq.flush([]);

    const externalReq = appHttpTesting.expectOne('https://viacep.com.br/ws/80230901/json/');
    expect(externalReq.request.headers.has('Authorization')).toBe(false);
    externalReq.flush({});

    appHttpTesting.verify();
  });
});
