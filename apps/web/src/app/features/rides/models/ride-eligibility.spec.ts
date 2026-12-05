import { describe, expect, it } from 'vitest';

import { evaluateRideDriverEligibility, RideDriverEligibilityInput } from './ride-eligibility';

const approvedProfile = {
  status: 'APPROVED' as const,
  cnhNumber: 'CNH-123',
  crlvNumber: 'CRLV-456',
};

const eligibleDriver: RideDriverEligibilityInput = {
  user: { role: 'DRIVER', status: 'ACTIVE' },
  profile: approvedProfile,
};

describe('evaluateRideDriverEligibility', () => {
  it('accepts an active driver with an approved profile and non-empty documents', () => {
    expect(evaluateRideDriverEligibility(eligibleDriver)).toEqual([]);
  });

  it('requires an active account', () => {
    expect(
      evaluateRideDriverEligibility({
        ...eligibleDriver,
        user: { ...eligibleDriver.user, status: 'SUSPENDED' },
      }),
    ).toContain('ACCOUNT_NOT_ACTIVE');
  });

  it('requires the DRIVER role', () => {
    expect(
      evaluateRideDriverEligibility({
        ...eligibleDriver,
        user: { ...eligibleDriver.user, role: 'PASSENGER' },
      }),
    ).toContain('USER_NOT_DRIVER');
  });

  it('requires an approved driver profile', () => {
    expect(
      evaluateRideDriverEligibility({
        ...eligibleDriver,
        profile: { ...approvedProfile, status: 'PENDING' },
      }),
    ).toContain('DRIVER_PROFILE_NOT_APPROVED');
  });

  it('rejects a missing profile or blank documents', () => {
    expect(evaluateRideDriverEligibility({ ...eligibleDriver, profile: null })).toContain(
      'DRIVER_PROFILE_NOT_APPROVED',
    );
    expect(
      evaluateRideDriverEligibility({
        ...eligibleDriver,
        profile: { ...approvedProfile, cnhNumber: '  ' },
      }),
    ).toContain('DRIVER_DOCUMENTS_INVALID');
    expect(
      evaluateRideDriverEligibility({
        ...eligibleDriver,
        profile: { ...approvedProfile, crlvNumber: '' },
      }),
    ).toContain('DRIVER_DOCUMENTS_INVALID');
  });
});
