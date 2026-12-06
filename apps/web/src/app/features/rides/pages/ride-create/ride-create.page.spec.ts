import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RideDriverEligibilityIssue } from '../../models/ride-eligibility';
import { MeetingPointsService } from '../../../meeting-points/services/meeting-points.service';
import { MeetingPoint } from '../../../meeting-points/models/meeting-point.model';
import { Ride } from '../../models/ride.model';
import { RideService } from '../../services/ride.service';
import { RideCreatePage } from './ride-create.page';

const activePoint: MeetingPoint = {
  id: 'point-active',
  name: 'Portão principal',
  address: 'Rua A, 100',
  latitude: -25.44,
  longitude: -49.27,
  isActive: true,
  createdAt: '2026-10-01T00:00:00.000Z',
};

const inactivePoint: MeetingPoint = {
  ...activePoint,
  id: 'point-inactive',
  name: 'Ponto desativado',
  isActive: false,
};

const createdRide: Ride = {
  id: 'ride-created',
  driverId: 'driver-1',
  meetingPointId: activePoint.id,
  direction: 'TO_CAMPUS',
  departureTime: '2030-01-01T17:00:00.000Z',
  totalSeats: 2,
  availableSeats: 2,
  status: 'SCHEDULED',
};

describe('RideCreatePage', () => {
  let fixture: ComponentFixture<RideCreatePage>;
  let element: HTMLElement;
  let points: MeetingPoint[];
  let pointsError: ReturnType<typeof vi.fn>;
  let loadPoints: ReturnType<typeof vi.fn>;
  let getDriverEligibility: ReturnType<typeof vi.fn>;
  let createRide: ReturnType<typeof vi.fn>;

  async function render(): Promise<void> {
    fixture = TestBed.createComponent(RideCreatePage);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    points = [activePoint, inactivePoint];
    pointsError = vi.fn(() => null);
    loadPoints = vi.fn().mockResolvedValue(undefined);
    getDriverEligibility = vi.fn(() => of<RideDriverEligibilityIssue[]>([]));
    createRide = vi.fn(() => of(createdRide));

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: MeetingPointsService,
          useValue: {
            points: () => points,
            loading: { load: () => false },
            error: pointsError,
            loadPoints,
          },
        },
        { provide: RideService, useValue: { getDriverEligibility, createRide } },
      ],
    });
  });

  it('loads active meeting points and driver eligibility on init', async () => {
    await render();

    expect(loadPoints).toHaveBeenCalledTimes(1);
    expect(getDriverEligibility).toHaveBeenCalledTimes(1);
    expect(element.querySelector('h1')?.textContent).toContain('Publicar carona');
  });

  it('collects direction, departure time, seats and an active meeting point only', async () => {
    await render();

    expect(element.querySelector('#ride-direction')).not.toBeNull();
    expect(element.querySelector('#ride-departure-time')).not.toBeNull();
    expect(element.querySelector('#ride-total-seats')).not.toBeNull();
    expect(element.querySelector('#ride-meeting-point')).not.toBeNull();

    const options = Array.from(
      element.querySelectorAll<HTMLOptionElement>('#ride-meeting-point option'),
    );
    expect(options.map((option) => option.value)).toEqual(['', activePoint.id]);
    expect(
      options.some((option) => option.textContent?.includes(activePoint.name)),
    ).toBe(true);
    expect(options.some((option) => option.value === inactivePoint.id)).toBe(false);
  });

  it('provides guidance and hides the form when the driver is ineligible', async () => {
    getDriverEligibility.mockReturnValue(
      of<RideDriverEligibilityIssue[]>(['DRIVER_PROFILE_NOT_APPROVED']),
    );
    await render();

    expect(element.querySelector('[data-driver-ineligible]')?.textContent).toContain(
      'Seu perfil de condutor ainda não foi aprovado.',
    );
    expect(element.querySelector('form')).toBeNull();
  });

  it('shows a verification error and allows retry when eligibility cannot be loaded', async () => {
    let shouldFail = true;
    getDriverEligibility.mockImplementation(() =>
      shouldFail ? throwError(() => new Error('network failure')) : of([]),
    );
    await render();

    expect(element.querySelector('[data-eligibility-error]')?.textContent).toContain(
      'Não foi possível verificar sua elegibilidade.',
    );
    shouldFail = false;
    element.querySelector<HTMLButtonElement>('[data-eligibility-retry]')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(getDriverEligibility).toHaveBeenCalledTimes(2);
    expect(element.querySelector('form')).not.toBeNull();
  });

  it('marks required fields and validates the seat range on submit', async () => {
    await render();

    const seats = element.querySelector<HTMLInputElement>('#ride-total-seats')!;
    seats.value = '5';
    seats.dispatchEvent(new Event('input', { bubbles: true }));
    element.querySelector('form')!.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    fixture.detectChanges();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Informe o sentido da carona.',
    );
    expect(element.textContent).toContain('O total deve ser um número inteiro entre 1 e 4.');
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Escolha um ponto de encontro ativo.',
    );
  });

  it('rejects a departure time with less than 90 minutes of lead time', async () => {
    await render();

    const departure = element.querySelector<HTMLInputElement>('#ride-departure-time')!;
    departure.value = '2026-12-05T13:30';
    departure.dispatchEvent(new Event('input', { bubbles: true }));
    element.querySelector('form')!.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    fixture.detectChanges();

    expect(element.textContent).toContain(
      'A saída deve ocorrer com pelo menos 1h30 de antecedência.',
    );
  });

  it('offers retry when meeting points fail to load', async () => {
    pointsError.mockReturnValue('Não foi possível carregar os pontos de encontro.');
    await render();

    expect(element.querySelector('[data-points-error]')?.textContent).toContain(
      'Não foi possível carregar os pontos de encontro.',
    );

    element.querySelector<HTMLButtonElement>('[data-points-retry]')?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(loadPoints).toHaveBeenCalledTimes(2);
  });

  it('creates a ride once and returns to the list with success feedback', async () => {
    await render();
    const router = TestBed.inject(Router);
    const navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture.componentInstance['form'].setValue({
      direction: 'TO_CAMPUS',
      departureTime: '2030-01-01T14:00',
      totalSeats: 2,
      meetingPointId: activePoint.id,
    });

    element.querySelector('form')!.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    fixture.detectChanges();
    await fixture.whenStable();

    expect(createRide).toHaveBeenCalledTimes(1);
    expect(createRide).toHaveBeenCalledWith({
      meetingPointId: activePoint.id,
      direction: 'TO_CAMPUS',
      departureTime: '2030-01-01T17:00:00.000Z',
      totalSeats: 2,
    });
    expect(navigateByUrl).toHaveBeenCalledWith('/caronas', { info: 'ride-created' });
  });

  it('prevents duplicate submissions while a creation is pending', async () => {
    const pendingCreation = new Subject<Ride>();
    createRide.mockReturnValue(pendingCreation);
    await render();
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture.componentInstance['form'].setValue({
      direction: 'TO_CAMPUS',
      departureTime: '2030-01-01T14:00',
      totalSeats: 2,
      meetingPointId: activePoint.id,
    });

    const form = element.querySelector('form')!;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();

    expect(createRide).toHaveBeenCalledTimes(1);
    expect(element.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
    expect(element.textContent).toContain('Publicando…');
    pendingCreation.next(createdRide);
    pendingCreation.complete();
  });

  it('preserves form values and offers another attempt after a creation error', async () => {
    let shouldFail = true;
    createRide.mockImplementation(() =>
      shouldFail ? throwError(() => new Error('validation rejected')) : of(createdRide),
    );
    await render();
    fixture.componentInstance['form'].setValue({
      direction: 'FROM_CAMPUS',
      departureTime: '2030-01-01T14:00',
      totalSeats: 4,
      meetingPointId: activePoint.id,
    });

    const form = element.querySelector('form')!;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(element.querySelector('[data-save-error]')?.textContent).toContain(
      'Não foi possível publicar sua carona.',
    );
    expect(element.querySelector<HTMLSelectElement>('#ride-direction')?.value).toBe(
      'FROM_CAMPUS',
    );
    expect(element.querySelector<HTMLInputElement>('#ride-total-seats')?.value).toBe('4');

    shouldFail = false;
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(createRide).toHaveBeenCalledTimes(2);
  });
});
