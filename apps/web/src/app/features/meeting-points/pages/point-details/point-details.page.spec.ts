import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';

import { appConfig } from '../../../../app.config';
import { AuthService } from '../../../../core/auth/auth.service';
import { AuthSession } from '../../../../core/models/auth.model';
import { SUPABASE_REST_URL } from '../../../../core/supabase-rest-url.token';
import { MeetingPoint } from '../../models/meeting-point.model';

const restUrl = 'http://api.utfgo.test/rest/v1';
const pointUrl = (id: string) =>
  `${restUrl}/meeting_points?id=eq.${encodeURIComponent(id)}&select=*&limit=1`;
const updatePointUrl = (id: string) =>
  `${restUrl}/meeting_points?id=eq.${encodeURIComponent(id)}&select=*`;

function asSupabaseRow(point: MeetingPoint) {
  return {
    id: point.id,
    name: point.name,
    address: point.address,
    latitude: point.latitude,
    longitude: point.longitude,
    is_active: point.isActive,
    created_at: point.createdAt,
  };
}

const library: MeetingPoint = {
  id: 'library',
  name: 'Entrada da Biblioteca',
  address: 'Avenida Sete de Setembro, 3165',
  latitude: -25.44,
  longitude: -49.27,
  isActive: true,
  createdAt: '2026-10-01T00:00:00.000Z',
};

const gate: MeetingPoint = {
  ...library,
  id: 'gate',
  name: 'Portão principal',
  address: 'Rua Desembargador Westphalen, 500',
  isActive: false,
};

describe('PointDetailsPage', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;

  beforeEach(async () => {
    const session = signal<AuthSession>({
      token: 'session-token',
      user: {
        id: 'user-1',
        name: 'Ana UTFPR',
        email: 'ana@alunos.utfpr.edu.br',
        campus: 'Curitiba',
        role: 'ADMIN',
        status: 'ACTIVE',
      },
    });

    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        provideHttpClientTesting(),
        { provide: SUPABASE_REST_URL, useValue: restUrl },
        { provide: AuthService, useValue: { session } },
      ],
    });

    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  function detailsView(): HTMLElement {
    return harness.routeNativeElement!.querySelector<HTMLElement>('app-point-details')!;
  }

  async function startDetailsNavigation(id: string) {
    const navigation = harness.navigateByUrl(`/pontos-de-encontro/${id}`);
    const request = await vi.waitFor(() =>
      http.expectOne({ method: 'GET', url: pointUrl(id) }),
    );
    return { navigation, request };
  }

  async function openLibrary(): Promise<HTMLElement> {
    const { navigation, request } = await startDetailsNavigation('library');
    expect(harness.routeNativeElement?.querySelector('app-point-details')).toBeFalsy();
    request.flush([asSupabaseRow(library)]);
    await navigation;
    return detailsView();
  }

  it('selects the point from the URL and switches details when the URL parameter changes', async () => {
    const libraryDetails = await openLibrary();

    expect(libraryDetails.querySelector('h1')?.textContent).toContain(library.name);
    expect(libraryDetails.textContent).toContain(library.address);
    expect(libraryDetails.textContent).not.toContain(gate.name);

    const { navigation, request } = await startDetailsNavigation('gate');
    request.flush([asSupabaseRow(gate)]);
    await navigation;
    expect(detailsView().querySelector('h1')?.textContent).toContain(gate.name);
    expect(detailsView().textContent).toContain(gate.address);
  });

  it('shows the not-found state when the resolver receives a 404', async () => {
    const { navigation, request } = await startDetailsNavigation('missing');
    request.flush(null, { status: 404, statusText: 'Not Found' });
    await navigation;

    expect(detailsView().textContent).toContain('Ponto de encontro não encontrado.');
    expect(detailsView().querySelector('[role="alert"]')).toBeNull();
  });

  it('shows a network error separately from the not-found state', async () => {
    const { navigation, request } = await startDetailsNavigation('library');
    request.error(new ProgressEvent('error'));
    await navigation;

    expect(detailsView().querySelector('[role="alert"]')?.textContent).toContain(
      'Não foi possível conectar',
    );
    expect(detailsView().textContent).not.toContain('Ponto de encontro não encontrado.');
  });

  it('patches the point in each direction and confirms the resulting status', async () => {
    const details = await openLibrary();
    const action = () => details.querySelector<HTMLButtonElement>('button')!;

    expect(action().textContent?.trim()).toBe('Desativar ponto');
    action().click();
    const deactivate = http.expectOne({ method: 'PATCH', url: updatePointUrl('library') });
    expect(deactivate.request.body).toEqual({ is_active: false });
    deactivate.flush([asSupabaseRow({ ...library, isActive: false })]);
    await harness.fixture.whenStable();

    expect(details.querySelector('[role="status"]')?.textContent).toContain('desativado');
    expect(details.textContent).toContain('Inativo');
    expect(action().textContent?.trim()).toBe('Reativar ponto');

    action().click();
    const reactivate = http.expectOne({ method: 'PATCH', url: updatePointUrl('library') });
    expect(reactivate.request.body).toEqual({ is_active: true });
    reactivate.flush([asSupabaseRow(library)]);
    await harness.fixture.whenStable();

    expect(details.querySelector('[role="status"]')?.textContent).toContain('reativado');
    expect(details.textContent).toContain('Ativo');
  });
});
