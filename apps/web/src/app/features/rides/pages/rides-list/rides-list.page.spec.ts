import { provideRouter } from '@angular/router';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Observable, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Ride, RideStatus } from '../../models/ride.model';
import { RideService } from '../../services/ride.service';
import { RidesListPage } from './rides-list.page';

function makeRide(id: string, status: RideStatus, departureTime: string): Ride {
  return {
    id,
    driverId: 'driver-1',
    meetingPointId: 'point-1',
    direction: 'TO_CAMPUS',
    departureTime,
    totalSeats: 3,
    availableSeats: 2,
    status,
  };
}

describe('RidesListPage', () => {
  let response$: Observable<Ride[]>;
  let getMyRides: ReturnType<typeof vi.fn>;
  let element: HTMLElement;
  let fixture: ComponentFixture<RidesListPage>;

  async function render(): Promise<void> {
    fixture = TestBed.createComponent(RidesListPage);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    response$ = of([]);
    getMyRides = vi.fn(() => response$);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: RideService, useValue: { getMyRides } },
      ],
    });
  });

  it('loads the authenticated driver rides on init', async () => {
    await render();

    expect(getMyRides).toHaveBeenCalledTimes(1);
  });

  it('shows scheduled and in-progress rides first, then history in reverse departure order', async () => {
    response$ = of([
      makeRide('completed', 'COMPLETED', '2026-12-05T15:00:00.000Z'),
      makeRide('scheduled-later', 'SCHEDULED', '2026-12-05T14:00:00.000Z'),
      makeRide('cancelled', 'CANCELLED', '2026-12-05T16:00:00.000Z'),
      makeRide('in-progress', 'IN_PROGRESS', '2026-12-05T12:00:00.000Z'),
      makeRide('scheduled-soon', 'SCHEDULED', '2026-12-05T13:00:00.000Z'),
      makeRide('expired', 'EXPIRED', '2026-12-05T17:00:00.000Z'),
    ]);

    await render();

    const rideIds = Array.from(element.querySelectorAll<HTMLElement>('[data-ride-id]')).map(
      (item) => item.dataset['rideId'],
    );
    expect(rideIds).toEqual([
      'in-progress',
      'scheduled-soon',
      'scheduled-later',
      'expired',
      'cancelled',
      'completed',
    ]);
  });

  it('displays a recognizable label for every ride status', async () => {
    response$ = of([
      makeRide('scheduled', 'SCHEDULED', '2026-12-05T13:00:00.000Z'),
      makeRide('in-progress', 'IN_PROGRESS', '2026-12-05T12:00:00.000Z'),
      makeRide('completed', 'COMPLETED', '2026-12-04T13:00:00.000Z'),
      makeRide('cancelled', 'CANCELLED', '2026-12-03T13:00:00.000Z'),
      makeRide('expired', 'EXPIRED', '2026-12-02T13:00:00.000Z'),
    ]);

    await render();

    expect(element.textContent).toContain('Agendada');
    expect(element.textContent).toContain('Em andamento');
    expect(element.textContent).toContain('Concluída');
    expect(element.textContent).toContain('Cancelada');
    expect(element.textContent).toContain('Expirada');
  });

  it('shows an empty state when no rides are returned', async () => {
    await render();

    expect(element.querySelector('[data-rides-empty]')?.textContent).toContain(
      'Você ainda não publicou nenhuma carona.',
    );
  });

  it('confirms a successful publication when returning to the list', async () => {
    vi.spyOn(TestBed.inject(Router), 'currentNavigation').mockReturnValue(
      { extras: { info: 'ride-created' } } as never,
    );

    await render();

    expect(element.querySelector('[role="status"]')?.textContent).toContain(
      'Carona publicada com sucesso.',
    );
  });

  it('shows loading while the request is pending', () => {
    response$ = new Subject<Ride[]>();
    fixture = TestBed.createComponent(RidesListPage);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();

    expect(element.querySelector('[data-rides-loading]')?.getAttribute('role')).toBe('status');
  });

  it('shows an error and retries the request without rendering a false empty state', async () => {
    let shouldFail = true;
    getMyRides.mockImplementation(() =>
      shouldFail ? throwError(() => new Error('network failure')) : of([]),
    );
    await render();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Não foi possível carregar suas caronas.',
    );
    expect(element.querySelector('[data-rides-empty]')).toBeNull();

    shouldFail = false;
    element.querySelector<HTMLButtonElement>('[data-rides-retry]')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await Promise.resolve();

    expect(getMyRides).toHaveBeenCalledTimes(2);
    expect(element.querySelector('[role="alert"]')).toBeNull();
    expect(element.querySelector('[data-rides-empty]')).not.toBeNull();
  });

  it('links each ride to its details and offers the create route', async () => {
    response$ = of([makeRide('ride-42', 'SCHEDULED', '2026-12-05T13:00:00.000Z')]);
    await render();

    expect(element.querySelector('a[href="/caronas/ride-42"]')).not.toBeNull();
    expect(element.querySelector<HTMLAnchorElement>('a[href="/caronas/nova"]')?.textContent).toContain(
      'Publicar carona',
    );
  });
});
