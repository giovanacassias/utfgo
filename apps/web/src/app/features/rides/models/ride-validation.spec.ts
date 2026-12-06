import { describe, expect, it } from 'vitest';

import { RideStatus } from './ride.model';
import {
  campusLocalDateTimeToIso,
  RidePublicationInput,
  validateRidePublication,
} from './ride-validation';

const NOW = new Date('2026-12-05T12:00:00.000Z');
const DEPARTURE_TIME = '2026-12-05T13:30:00.000Z';

const validInput: RidePublicationInput = {
  departureTime: DEPARTURE_TIME,
  totalSeats: 2,
  meetingPointIsActive: true,
};

describe('validateRidePublication', () => {
  it('converts campus-local form time to an ISO instant with the São Paulo timezone', () => {
    expect(campusLocalDateTimeToIso('2026-12-05T13:30')).toBe('2026-12-05T16:30:00.000Z');
  });

  it('rejects invalid or nonexistent campus-local times', () => {
    expect(campusLocalDateTimeToIso('2026-02-30T13:30')).toBeNull();
    expect(campusLocalDateTimeToIso('2018-11-04T00:30')).toBeNull();
  });

  it('accepts a departure exactly 90 minutes from now and rejects anything sooner', () => {
    expect(validateRidePublication(validInput, [], NOW)).toEqual([]);
    expect(
      validateRidePublication(
        { ...validInput, departureTime: '2026-12-05T13:29:59.999Z' },
        [],
        NOW,
      ),
    ).toContain('DEPARTURE_TOO_SOON');
  });

  it('rejects an invalid departure timestamp', () => {
    expect(
      validateRidePublication({ ...validInput, departureTime: 'not-a-date' }, [], NOW),
    ).toContain('INVALID_DEPARTURE_TIME');
    expect(
      validateRidePublication({ ...validInput, departureTime: '2026-12-05T13:30:00' }, [], NOW),
    ).toContain('INVALID_DEPARTURE_TIME');
  });

  it.each([1, 2, 3, 4])('accepts %i integer seat(s)', (totalSeats) => {
    expect(validateRidePublication({ ...validInput, totalSeats }, [], NOW)).not.toContain(
      'INVALID_TOTAL_SEATS',
    );
  });

  it.each([null, 0, 5, 1.5, Number.NaN])('rejects invalid seat count %s', (totalSeats) => {
    expect(validateRidePublication({ ...validInput, totalSeats }, [], NOW)).toContain(
      'INVALID_TOTAL_SEATS',
    );
  });

  it('rejects an inactive meeting point', () => {
    expect(
      validateRidePublication({ ...validInput, meetingPointIsActive: false }, [], NOW),
    ).toContain('INACTIVE_MEETING_POINT');
  });

  it.each<RideStatus>(['SCHEDULED', 'IN_PROGRESS'])(
    'rejects another %s ride less than 30 minutes away',
    (status) => {
      expect(
        validateRidePublication(
          validInput,
          [{ departureTime: '2026-12-05T13:00:01.000Z', status }],
          NOW,
        ),
      ).toContain('DRIVER_SCHEDULE_CONFLICT');
    },
  );

  it('allows exactly 30 minutes between active rides', () => {
    expect(
      validateRidePublication(
        validInput,
        [{ departureTime: '2026-12-05T13:00:00.000Z', status: 'SCHEDULED' }],
        NOW,
      ),
    ).not.toContain('DRIVER_SCHEDULE_CONFLICT');
  });

  it.each<RideStatus>(['COMPLETED', 'CANCELLED', 'EXPIRED'])(
    'ignores another %s ride when checking the 30-minute interval',
    (status) => {
      expect(
        validateRidePublication(
          validInput,
          [{ departureTime: '2026-12-05T13:29:00.000Z', status }],
          NOW,
        ),
      ).not.toContain('DRIVER_SCHEDULE_CONFLICT');
    },
  );
});
