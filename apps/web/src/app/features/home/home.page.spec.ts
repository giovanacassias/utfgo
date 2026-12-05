import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';

import { appConfig } from '../../app.config';
import { AuthService } from '../../core/auth/auth.service';
import { AuthSession } from '../../core/models/auth.model';
import { environment } from '../../../environments/environment';

@Component({ template: '' })
class RouteInputProbe {
  readonly id = input.required<string>();
}

describe('Meeting point navigation', () => {
  let router: Router;
  let httpMock: HttpTestingController;
  const session = signal<AuthSession | null>(null);

  beforeEach(() => {
    session.set(null);
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { session } },
      ],
    });
    router = TestBed.inject(Router);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('binds a route parameter to a required signal input with the application configuration', async () => {
    const config = [...router.config];
    const wildcardIndex = config.findIndex((route) => route.path === '**');
    config.splice(wildcardIndex, 0, {
      path: 'input-probe/:id',
      component: RouteInputProbe,
    });
    router.resetConfig(config);
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/input-probe/point-42', RouteInputProbe);

    expect(page.id()).toBe('point-42');
  });

  it.each(['/pontos-de-encontro', '/pontos-de-encontro/novo', '/pontos-de-encontro/point-42'])(
    'redirects a visitor from %s to /entrar preserving returnUrl',
    async (path) => {
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(path);

      expect(router.url).toBe(`/entrar?returnUrl=${encodeURIComponent(path)}`);
    },
  );

  it.each(['PASSENGER', 'DRIVER'] as const)('blocks management for %s', async (role) => {
    session.set({
      token: 'session-token',
      user: {
        id: 'user-1',
        name: 'Ana',
        email: 'ana@alunos.utfpr.edu.br',
        campus: 'Curitiba',
        role,
        status: 'ACTIVE',
      },
    });
    const harness = await RouterTestingHarness.create('/inicio');
    expect(harness.routeNativeElement?.querySelector('a[href="/pontos-de-encontro"]')).toBeNull();
    for (const path of [
      '/pontos-de-encontro',
      '/pontos-de-encontro/novo',
      '/pontos-de-encontro/point-42',
    ]) {
      await harness.navigateByUrl(path);
      expect(router.url).toBe('/inicio');
    }
  });

  it('opens meeting point management in the shell when the Home shortcut is clicked', async () => {
    session.set({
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
    const harness = await RouterTestingHarness.create('/inicio');
    const shell = harness.routeNativeElement;
    const shortcut = shell?.querySelector<HTMLAnchorElement>(
      'main app-home-page a[href="/pontos-de-encontro"]',
    );

    expect(shortcut?.textContent?.trim()).toBe('Pontos de encontro');
    shortcut?.click();
    const request = await vi.waitFor(() =>
      httpMock.expectOne(`${environment.supabaseUrl}/rest/v1/meeting_points?select=*`),
    );
    request.flush([]);
    await harness.fixture.whenStable();

    expect(router.url).toBe('/pontos-de-encontro');
    expect(harness.routeNativeElement).toBe(shell);
  });
});
