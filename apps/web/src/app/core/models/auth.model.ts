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
  // TODO #12: tornar password obrigatório após migrar AuthService e testes legados na Tarefa 2.
  password?: string;
}

// TODO #12: remover OtpPurpose e OtpChallenge após migrar AuthService e VerifyPinPage nas Tarefas 2 e 4.
export type OtpPurpose = 'LOGIN' | 'REGISTRATION';

export interface OtpChallenge {
  email: string;
  code: string;
  expiresAt: string;
  purpose: OtpPurpose;
  registration?: RegistrationData;
  serverVerified?: boolean;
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
