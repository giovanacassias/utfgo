import { Ride, RideStatus } from './ride.model';

export const MIN_TOTAL_SEATS = 1;
export const MAX_TOTAL_SEATS = 4;

const MINIMUM_DEPARTURE_LEAD_TIME_MS = 90 * 60 * 1000;
const MINIMUM_RIDE_INTERVAL_MS = 30 * 60 * 1000;
const ACTIVE_RIDE_STATUSES: readonly RideStatus[] = ['SCHEDULED', 'IN_PROGRESS'];
const CAMPUS_TIME_ZONE = 'America/Sao_Paulo';
const campusDateTimeFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: CAMPUS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export interface RidePublicationInput {
  /** An ISO-8601 instant with a timezone offset; local form values must be converted first. */
  departureTime: string;
  totalSeats: number | null;
  meetingPointIsActive: boolean;
}

export type RideValidationIssue =
  | 'INVALID_DEPARTURE_TIME'
  | 'DEPARTURE_TOO_SOON'
  | 'INVALID_TOTAL_SEATS'
  | 'INACTIVE_MEETING_POINT'
  | 'DRIVER_SCHEDULE_CONFLICT';

export function campusLocalDateTimeToIso(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }

  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const localAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  const localDate = new Date(localAsUtc);

  if (
    localDate.getUTCFullYear() !== year ||
    localDate.getUTCMonth() !== month - 1 ||
    localDate.getUTCDate() !== day ||
    localDate.getUTCHours() !== hour ||
    localDate.getUTCMinutes() !== minute
  ) {
    return null;
  }

  const campusParts = getCampusDateTimeParts(localDate);
  const campusAsUtc = Date.UTC(
    campusParts.year,
    campusParts.month - 1,
    campusParts.day,
    campusParts.hour,
    campusParts.minute,
  );
  const instant = new Date(localAsUtc - (campusAsUtc - localAsUtc));
  const convertedParts = getCampusDateTimeParts(instant);

  if (
    convertedParts.year !== year ||
    convertedParts.month !== month ||
    convertedParts.day !== day ||
    convertedParts.hour !== hour ||
    convertedParts.minute !== minute
  ) {
    return null;
  }

  return instant.toISOString();
}

export function validateRidePublication(
  input: RidePublicationInput,
  existingRides: readonly Pick<Ride, 'departureTime' | 'status'>[],
  now: Date = new Date(),
): RideValidationIssue[] {
  const issues: RideValidationIssue[] = [];
  const nowTimestamp = now.getTime();
  if (!Number.isFinite(nowTimestamp)) {
    throw new RangeError('now must be a valid date.');
  }

  const departureTimestamp = parseZonedInstant(input.departureTime);
  if (!Number.isFinite(departureTimestamp)) {
    issues.push('INVALID_DEPARTURE_TIME');
  } else {
    if (departureTimestamp - nowTimestamp < MINIMUM_DEPARTURE_LEAD_TIME_MS) {
      issues.push('DEPARTURE_TOO_SOON');
    }

    const hasScheduleConflict = existingRides.some((ride) => {
      if (!ACTIVE_RIDE_STATUSES.includes(ride.status)) {
        return false;
      }

      const existingDepartureTimestamp = parseZonedInstant(ride.departureTime);
      return (
        !Number.isFinite(existingDepartureTimestamp) ||
        Math.abs(departureTimestamp - existingDepartureTimestamp) < MINIMUM_RIDE_INTERVAL_MS
      );
    });

    if (hasScheduleConflict) {
      issues.push('DRIVER_SCHEDULE_CONFLICT');
    }
  }

  if (
    input.totalSeats === null ||
    !Number.isInteger(input.totalSeats) ||
    input.totalSeats < MIN_TOTAL_SEATS ||
    input.totalSeats > MAX_TOTAL_SEATS
  ) {
    issues.push('INVALID_TOTAL_SEATS');
  }

  if (!input.meetingPointIsActive) {
    issues.push('INACTIVE_MEETING_POINT');
  }

  return issues;
}

function parseZonedInstant(value: string): number {
  if (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) {
    return Number.NaN;
  }
  return Date.parse(value);
}

function getCampusDateTimeParts(date: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const parts = campusDateTimeFormatter.formatToParts(date);
  const partValue = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value);

  return {
    year: partValue('year'),
    month: partValue('month'),
    day: partValue('day'),
    hour: partValue('hour'),
    minute: partValue('minute'),
  };
}
