import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

import { appConfig, WALLET_API_URL } from '../../../app.config';
import { API_URL, SUPABASE_REST_URL } from '../../../core/api-url.token';
import { AuthService } from '../../../core/auth/auth.service';
import { AuthSession } from '../../../core/models/auth.model';
import { CreateMeetingPointPayload, MeetingPoint } from '../models/meeting-point.model';
import { MeetingPointsService } from './meeting-points.service';
import { environment } from '../../../../environments/environment';

const DUPLICATE_MESSAGE = 'Já existe um ponto de encontro com este nome neste endereço.';
const NETWORK_MESSAGE =
  'Não foi possível conectar ao servidor de pontos de encontro. Verifique sua conexão e tente novamente.';

describe('MeetingPointsService (CA11, CA12, CA14)', () => {
  const mockRestUrl = 'http://api.utfgo.test/rest/v1';
  const pointsUrl = `${mockRestUrl}/meeting_points?select=*`;
  const pointUrl = (id: string) =>
    `${mockRestUrl}/meeting_points?id=eq.${encodeURIComponent(id)}&select=*&limit=1`;
  const updatePointUrl = (id: string) =>
    `${mockRestUrl}/meeting_points?id=eq.${encodeURIComponent(id)}&select=*`;

  const asSupabaseRow = (point: MeetingPoint) => ({
    id: point.id,
    name: point.name,
    address: point.address,
    latitude: point.latitude,
    longitude: point.longitude,
    is_active: point.isActive,
    created_at: point.createdAt,
  });

  const activePoint: MeetingPoint = {
    id: 'point-1',
    name: 'Entrada Principal — Câmpus Curitiba',
    address: 'Avenida Sete de Setembro, 3165 — Rebouças, Curitiba/PR',
    latitude: -25.4385,
    longitude: -49.2687,
    isActive: true,
    createdAt: '2026-11-01T12:00:00.000Z',
  };

  const inactivePoint: MeetingPoint = {
    id: 'point-2',
    name: 'Estação de Ônibus — Câmpus Curitiba',
    address: 'Avenida Sete de Setembro, 3165 — Rebouças, Curitiba/PR',
    latitude: -25.439,
    longitude: -49.269,
    isActive: false,
    createdAt: '2026-11-02T12:00:00.000Z',
  };

  const newPointPayload: CreateMeetingPointPayload = {
    name: 'Biblioteca Central',
    address: 'Avenida Sete de Setembro, 3165 — Rebouças, Curitiba/PR',
    latitude: -25.4392,
    longitude: -49.2694,
    isActive: true,
  };

  let service: MeetingPointsService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SUPABASE_REST_URL, useValue: mockRestUrl },
      ],
    });

    service = TestBed.inject(MeetingPointsService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  async function loadPoints(points: MeetingPoint[] = [activePoint, inactivePoint]): Promise<void> {
    const loadPromise = service.loadPoints();
    httpTesting.expectOne(pointsUrl).flush(points.map(asSupabaseRow));
    await loadPromise;
  }

  it('starts with empty/default readonly signals', () => {
    expect(service.points()).toEqual([]);
    expect(service.isLoading()).toBe(false);
    expect(service.loading.load()).toBe(false);
    expect(service.loading.create()).toBe(false);
    expect(service.loading.toggle()).toBe(false);
    expect(service.error()).toBeNull();
  });

  describe('loading', () => {
    it('loads meeting points from Supabase REST', async () => {
      const loadPromise = service.loadPoints();
      expect(service.loading.load()).toBe(true);

      const req = httpTesting.expectOne(pointsUrl);
      expect(req.request.method).toBe('GET');
      req.flush([asSupabaseRow(activePoint), asSupabaseRow(inactivePoint)]);

      await loadPromise;

      expect(service.points()).toEqual([activePoint, inactivePoint]);
      expect(service.loading.load()).toBe(false);
      expect(service.error()).toBeNull();
    });

    it('keeps load and toggle indicators independent when both operations overlap', async () => {
      await loadPoints([activePoint]);

      const secondLoad = service.loadPoints();
      const getRequest = httpTesting.expectOne(pointsUrl);
      const togglePromise = service.toggleStatus(activePoint.id);
      const patchRequest = httpTesting.expectOne(updatePointUrl(activePoint.id));

      expect(service.loading.load()).toBe(true);
      expect(service.loading.toggle()).toBe(true);
      expect(service.isLoading()).toBe(true);

      getRequest.flush([asSupabaseRow(activePoint)]);
      await secondLoad;

      expect(service.loading.load()).toBe(false);
      expect(service.loading.toggle()).toBe(true);
      expect(service.isLoading()).toBe(true);

      patchRequest.flush([asSupabaseRow({ ...activePoint, isActive: false })]);
      await togglePromise;

      expect(service.loading.toggle()).toBe(false);
      expect(service.isLoading()).toBe(false);
    });

    it('reports a network failure on load instead of the generic load message', async () => {
      const loadPromise = service.loadPoints();

      httpTesting
        .expectOne(pointsUrl)
        .error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });

      await loadPromise;

      expect(service.error()).toBe(NETWORK_MESSAGE);
      expect(service.loading.load()).toBe(false);
      expect(service.points()).toEqual([]);
    });
  });

  describe('CA11 — Cadastro com dados válidos', () => {
    it('POSTs a new meeting point forcing isActive true regardless of the payload', async () => {
      const payload: CreateMeetingPointPayload = { ...newPointPayload, isActive: false };

      const createdPoint: MeetingPoint = {
        ...payload,
        id: 'point-new',
        isActive: true,
        createdAt: '2026-11-22T10:00:00.000Z',
      };

      const createPromise = service.createPoint(payload);

      const req = httpTesting.expectOne(pointsUrl);
      expect(req.request.method).toBe('POST');
      expect(req.request.headers.get('Prefer')).toBe('return=representation');
      expect(req.request.body).toEqual({
        name: payload.name,
        address: payload.address,
        latitude: payload.latitude,
        longitude: payload.longitude,
        is_active: true,
      });
      req.flush([asSupabaseRow(createdPoint)]);

      const created = await createPromise;

      expect(created).toEqual(createdPoint);
      expect(service.points()).toContainEqual(createdPoint);
      expect(service.error()).toBeNull();
      expect(service.loading.create()).toBe(false);
    });

    it('ignores a second createPoint while the first POST is still in flight', async () => {
      const first = service.createPoint(newPointPayload);
      const second = service.createPoint(newPointPayload);

      const requests = httpTesting.match(pointsUrl);
      expect(requests).toHaveLength(1);
      expect(requests[0].request.method).toBe('POST');

      const createdPoint: MeetingPoint = {
        ...newPointPayload,
        id: 'point-new',
        createdAt: '2026-11-22T10:00:00.000Z',
      };
      requests[0].flush([asSupabaseRow(createdPoint)]);

      expect(await first).toEqual(createdPoint);
      expect(await second).toBeNull();
      expect(service.points()).toEqual([createdPoint]);
      expect(service.error()).toBeNull();
    });
  });

  describe('CA12 — Bloqueio de duplicidade de nome', () => {
    it('blocks creation when name and address match an existing point after trim/case normalization', async () => {
      await loadPoints([activePoint]);

      const duplicatePayload: CreateMeetingPointPayload = {
        name: '  entrada principal — câmpus curitiba  ',
        address: '  AVENIDA SETE DE SETEMBRO, 3165 — REBOUÇAS, CURITIBA/PR  ',
        latitude: -25.4385,
        longitude: -49.2687,
        isActive: true,
      };

      const created = await service.createPoint(duplicatePayload);

      expect(created).toBeNull();
      expect(service.error()).toBe(DUPLICATE_MESSAGE);
      httpTesting.expectNone((req) => req.method === 'POST');
      expect(service.points()).toEqual([activePoint]);
    });

    it('shows the server uniqueness message when the local list is empty (direct link to /novo)', async () => {
      const created = service.createPoint(newPointPayload);

      const req = httpTesting.expectOne(pointsUrl);
      expect(req.request.method).toBe('POST');
      req.flush({ message: DUPLICATE_MESSAGE }, { status: 409, statusText: 'Conflict' });

      expect(await created).toBeNull();
      expect(service.error()).toBe(DUPLICATE_MESSAGE);
      expect(service.points()).toEqual([]);
      expect(service.loading.create()).toBe(false);
    });
  });

  describe('CA14 — Desativação / Reativação (Soft Delete)', () => {
    it('deactivates a point via PATCH and updates the reactive state without DELETE', async () => {
      await loadPoints([activePoint, inactivePoint]);

      const togglePromise = service.toggleStatus(activePoint.id);

      const req = httpTesting.expectOne(updatePointUrl(activePoint.id));
      expect(req.request.method).toBe('PATCH');
      expect(req.request.headers.get('Prefer')).toBe('return=representation');
      expect(req.request.body).toEqual({ is_active: false });

      const updatedPoint: MeetingPoint = { ...activePoint, isActive: false };
      req.flush([asSupabaseRow(updatedPoint)]);

      const updated = await togglePromise;

      expect(updated).toEqual(updatedPoint);
      expect(service.points()).toEqual([updatedPoint, inactivePoint]);
      expect(service.points()).toHaveLength(2);
      expect(service.loading.toggle()).toBe(false);
      httpTesting.expectNone((req) => req.method === 'DELETE');
    });

    it('reactivates an inactive point via PATCH with isActive true', async () => {
      await loadPoints([inactivePoint]);

      const togglePromise = service.toggleStatus(inactivePoint.id);

      const req = httpTesting.expectOne(updatePointUrl(inactivePoint.id));
      expect(req.request.method).toBe('PATCH');
      expect(req.request.headers.get('Prefer')).toBe('return=representation');
      expect(req.request.body).toEqual({ is_active: true });

      const updatedPoint: MeetingPoint = { ...inactivePoint, isActive: true };
      req.flush([asSupabaseRow(updatedPoint)]);

      const updated = await togglePromise;

      expect(updated).toEqual(updatedPoint);
      expect(service.points()).toEqual([updatedPoint]);
      httpTesting.expectNone((req) => req.method === 'DELETE');
    });

    it('loads a point by id before toggling it when the list is empty', async () => {
      const getUrl = pointUrl(activePoint.id);
      const patchUrl = updatePointUrl(activePoint.id);
      const pending = service.toggleStatus(activePoint.id);

      httpTesting.expectOne({ method: 'GET', url: getUrl }).flush([asSupabaseRow(activePoint)]);
      await Promise.resolve();
      const patch = httpTesting.expectOne({ method: 'PATCH', url: patchUrl });
      expect(patch.request.body).toEqual({ is_active: false });
      const updated = { ...activePoint, isActive: false };
      patch.flush([asSupabaseRow(updated)]);

      expect(await pending).toEqual(updated);
      expect(service.points()).toEqual([updated]);
    });

    it('keeps loading until status changes for both points finish', async () => {
      const activeUrl = pointUrl(activePoint.id);
      const inactiveUrl = pointUrl(inactivePoint.id);
      const activePatchUrl = updatePointUrl(activePoint.id);
      const inactivePatchUrl = updatePointUrl(inactivePoint.id);
      const first = service.toggleStatus(activePoint.id);
      const second = service.toggleStatus(inactivePoint.id);

      httpTesting.expectOne({ method: 'GET', url: activeUrl }).flush([asSupabaseRow(activePoint)]);
      httpTesting.expectOne({ method: 'GET', url: inactiveUrl }).flush([asSupabaseRow(inactivePoint)]);
      await Promise.resolve();

      httpTesting.expectOne({ method: 'PATCH', url: activePatchUrl })
        .flush([asSupabaseRow({ ...activePoint, isActive: false })]);
      await first;
      expect(service.loading.toggle()).toBe(true);

      httpTesting.expectOne({ method: 'PATCH', url: inactivePatchUrl })
        .flush([asSupabaseRow({ ...inactivePoint, isActive: true })]);
      await second;
      expect(service.loading.toggle()).toBe(false);
    });

    it('shows a not-found message when the point id does not exist', async () => {
      const url = pointUrl('missing');
      const pending = service.toggleStatus('missing');
      httpTesting.expectOne({ method: 'GET', url }).flush([]);

      expect(await pending).toBeNull();
      expect(service.error()).toBe('Ponto de encontro não encontrado.');
      expect(service.loading.toggle()).toBe(false);
      httpTesting.expectNone({ method: 'PATCH', url: updatePointUrl('missing') });
    });

    it('uses a generic message for internal server errors', async () => {
      await loadPoints([activePoint]);
      const pending = service.toggleStatus(activePoint.id);
      httpTesting.expectOne({ method: 'PATCH', url: updatePointUrl(activePoint.id) })
        .flush({ message: 'Internal database error' }, { status: 500, statusText: 'Internal Server Error' });

      expect(await pending).toBeNull();
      expect(service.error()).toBe('Não foi possível atualizar o status do ponto de encontro. Tente novamente.');
    });

    it('preserves a server message on toggle failure instead of the generic toggle message', async () => {
      await loadPoints([activePoint]);

      const togglePromise = service.toggleStatus(activePoint.id);

      httpTesting
        .expectOne(updatePointUrl(activePoint.id))
        .flush({ message: 'Ponto bloqueado para alteração.' }, {
          status: 422,
          statusText: 'Unprocessable Entity',
        });

      expect(await togglePromise).toBeNull();
      expect(service.error()).toBe('Ponto bloqueado para alteração.');
      expect(service.points()).toEqual([activePoint]);
      expect(service.loading.toggle()).toBe(false);
    });
  });

  describe('CA11 — Delegação do cabeçalho Authorization ao interceptor', () => {
    const adminSession: AuthSession = {
      user: {
        id: 'admin-1',
        name: 'Admin UTFPR',
        email: 'admin@utfpr.edu.br',
        campus: 'Curitiba',
        role: 'ADMIN',
        status: 'ACTIVE',
      },
      token: 'jwt-admin-token',
    };

    beforeEach(() => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: SUPABASE_REST_URL, useValue: mockRestUrl },
          {
            provide: AuthService,
            useValue: {
              session: signal<AuthSession | null>(adminSession).asReadonly(),
            },
          },
        ],
      });

      service = TestBed.inject(MeetingPointsService);
      httpTesting = TestBed.inject(HttpTestingController);
    });

    it('does not manually attach Authorization header on createPoint or toggleStatus', async () => {
      const createPromise = service.createPoint(newPointPayload);

      const postReq = httpTesting.expectOne(pointsUrl);
      expect(postReq.request.method).toBe('POST');
      expect(postReq.request.headers.get('Prefer')).toBe('return=representation');
      expect(postReq.request.headers.has('Authorization')).toBe(false);
      postReq.flush([asSupabaseRow({
        ...newPointPayload,
        id: 'point-created',
        isActive: true,
        createdAt: '2026-11-22T10:00:00.000Z',
      })]);
      await createPromise;

      const togglePromise = service.toggleStatus('point-created');

      const patchReq = httpTesting.expectOne(updatePointUrl('point-created'));
      expect(patchReq.request.method).toBe('PATCH');
      expect(patchReq.request.headers.get('Prefer')).toBe('return=representation');
      expect(patchReq.request.headers.has('Authorization')).toBe(false);
      patchReq.flush([asSupabaseRow({
        ...newPointPayload,
        id: 'point-created',
        isActive: false,
        createdAt: '2026-11-22T10:00:00.000Z',
      })]);
      await togglePromise;
    });

    it('keeps clear admin feedback when the API responds with 401', async () => {
      const createPromise = service.createPoint(newPointPayload);

      httpTesting
        .expectOne(pointsUrl)
        .flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

      expect(await createPromise).toBeNull();
      expect(service.error()).toBe(
        'Entre novamente com uma conta de administrador para gerenciar pontos de encontro.',
      );
    });
  });
});

describe('meeting points API configuration', () => {
  it('resolves the application API URL for meeting points and wallet', () => {
    TestBed.configureTestingModule({ providers: appConfig.providers });

    expect(TestBed.inject(API_URL)).toBe('/api');
    expect(TestBed.inject(WALLET_API_URL)).toBe('/api');
    expect(TestBed.inject(SUPABASE_REST_URL)).toBe(
      `${environment.supabaseUrl}/rest/v1`,
    );
  });
});
