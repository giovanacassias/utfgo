export type UserRole = 'PASSENGER' | 'DRIVER' | 'ADMIN';

export type UserStatus = 'ACTIVE' | 'SUSPENDED' | 'BANNED';

export interface User {
  id: string;
  name: string;
  email: string;
  campus: string;
  role: UserRole;
  status: UserStatus;
}

/** Credentials submitted when signing in with institutional email and password. */
export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegistrationData {
  name: string;
  email: string;
  campus: string;
  password: string;
}

export interface AuthSession {
  user: User;
  token: string;
  wallet?: Wallet;
}

export interface Wallet {
  id: string;
  userId: string;
  tokenBalance: number;
  penaltyPoints: number;
  updatedAt: string;
}
