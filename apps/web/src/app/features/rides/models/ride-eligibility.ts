import { UserRole, UserStatus } from '../../../core/models/auth.model';

export type DriverProfileStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface RideDriverEligibilityInput {
  user: {
    role: UserRole;
    status: UserStatus;
  };
  profile: {
    status: DriverProfileStatus;
    cnhNumber: string;
    crlvNumber: string;
  } | null;
}

export type RideDriverEligibilityIssue =
  | 'ACCOUNT_NOT_ACTIVE'
  | 'USER_NOT_DRIVER'
  | 'DRIVER_PROFILE_NOT_APPROVED'
  | 'DRIVER_DOCUMENTS_INVALID';

export function evaluateRideDriverEligibility(
  input: RideDriverEligibilityInput,
): RideDriverEligibilityIssue[] {
  const issues: RideDriverEligibilityIssue[] = [];

  if (input.user.status !== 'ACTIVE') {
    issues.push('ACCOUNT_NOT_ACTIVE');
  }
  if (input.user.role !== 'DRIVER') {
    issues.push('USER_NOT_DRIVER');
  }
  if (!input.profile || input.profile.status !== 'APPROVED') {
    issues.push('DRIVER_PROFILE_NOT_APPROVED');
  }
  if (
    input.profile &&
    (!input.profile.cnhNumber.trim() || !input.profile.crlvNumber.trim())
  ) {
    issues.push('DRIVER_DOCUMENTS_INVALID');
  }

  return issues;
}
