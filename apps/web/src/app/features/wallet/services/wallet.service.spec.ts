import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SUPABASE_REST_URL } from '../../../core/supabase-rest-url.token';
import { AuthService } from '../../../core/auth/auth.service';
import { AuthSession } from '../../../core/models/auth.model';
import { Order, Payment, User, Wallet } from '../models/wallet.model';
import { WalletService } from './wallet.service';

const USER_ID = 'c1103a10-55fa-4ae3-9592-8b2ad5e301f8';
const ORDER_ID = 'c1103a10-55fa-4ae3-9592-8b2ad5e30101';
const PAYMENT_ID = 'c1103a10-55fa-4ae3-9592-8b2ad5e30102';
const REST_URL = 'https://utfgo.supabase.co/rest/v1';

const session: AuthSession = {
  token: 'user-access-token',
  user: {
    id: USER_ID,
    email: 'aluna@alunos.utfpr.edu.br',
    name: 'Aluna UTFPR',
    campus: 'Curitiba',
    role: 'PASSENGER',
    status: 'ACTIVE',
  },
};

const userRow = {
  id: USER_ID,
  email: 'aluna@alunos.utfpr.edu.br',
  name: 'Aluna UTFPR',
  role: 'PASSENGER',
  status: 'ACTIVE',
  created_at: '2026-10-01T10:00:00.000Z',
};

const walletRow = {
  id: 'c1103a10-55fa-4ae3-9592-8b2ad5e30103',
  user_id: USER_ID,
  token_balance: 10,
  penalty_points: 0,
  updated_at: '2026-10-10T14:26:00.000Z',
};

const orderRow = {
  id: ORDER_ID,
  user_id: USER_ID,
  tokens_count: 5,
  amount_cents: 1000,
  status: 'PENDING',
  created_at: '2026-11-18T11:00:00.000Z',
};

const paymentRow = {
  id: PAYMENT_ID,
  order_id: ORDER_ID,
  gateway_payment_id: 'sandbox-payment-1',
  method: 'PIX',
  amount_cents: 1000,
  status: 'PENDING',
  paid_at: null,
  created_at: '2026-11-18T11:00:10.000Z',
};

describe('WalletService Supabase reads', () => {
  let service: WalletService;
  let httpMock: HttpTestingController;
  let authSession: ReturnType<typeof signal<AuthSession | null>>;

  beforeEach(() => {
    authSession = signal<AuthSession | null>(session);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SUPABASE_REST_URL, useValue: REST_URL },
        { provide: AuthService, useValue: { session: authSession.asReadonly() } },
      ],
    });

    service = TestBed.inject(WalletService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  async function loadWalletData(
    orders: typeof orderRow[] = [orderRow],
    payments: typeof paymentRow[] = [paymentRow],
  ): Promise<void> {
    const loadPromise = service.loadWalletData();
    httpMock
      .expectOne(
        `${REST_URL}/users?id=eq.${USER_ID}&select=id,email,name,role,status,created_at&limit=1`,
      )
      .flush([userRow]);
    httpMock
      .expectOne(
        `${REST_URL}/wallets?user_id=eq.${USER_ID}&select=id,user_id,token_balance,penalty_points,updated_at&limit=1`,
      )
      .flush([walletRow]);
    httpMock
      .expectOne(
        `${REST_URL}/orders?user_id=eq.${USER_ID}&select=id,user_id,tokens_count,amount_cents,status,created_at`,
      )
      .flush(orders);

    if (orders.length > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      const orderIds = orders.map(({ id }) => id).join(',');
      httpMock
        .expectOne(
          `${REST_URL}/payments?order_id=in.(${orderIds})&select=id,order_id,gateway_payment_id,method,amount_cents,status,paid_at,created_at`,
        )
        .flush(payments);
    }

    await loadPromise;
  }

  it('loads and maps only the authenticated user data returned by Supabase', async () => {
    const foreignPayment = { ...paymentRow, id: 'foreign-payment', order_id: 'foreign-order' };

    await loadWalletData([orderRow], [paymentRow, foreignPayment]);

    expect(service.user()).toEqual({
      id: USER_ID,
      email: userRow.email,
      name: userRow.name,
      role: 'PASSENGER',
      status: 'ACTIVE',
      createdAt: userRow.created_at,
    } satisfies User);
    expect(service.wallet()).toEqual({
      id: walletRow.id,
      userId: USER_ID,
      tokenBalance: 10,
      penaltyPoints: 0,
      updatedAt: walletRow.updated_at,
    } satisfies Wallet);
    expect(service.orders()).toEqual([
      {
        id: ORDER_ID,
        userId: USER_ID,
        tokensCount: 5,
        amountCents: 1000,
        status: 'PENDING',
        createdAt: orderRow.created_at,
      } satisfies Order,
    ]);
    expect(service.payments()).toEqual([
      {
        id: PAYMENT_ID,
        orderId: ORDER_ID,
        gatewayPaymentId: paymentRow.gateway_payment_id,
        method: 'PIX',
        amountCents: 1000,
        status: 'PENDING',
        paidAt: null,
        createdAt: paymentRow.created_at,
      } satisfies Payment,
    ]);
    expect(service.walletBalanceCents()).toBe(2000);
    expect(service.error()).toBeNull();
  });

  it('does not request payments when the user has no orders', async () => {
    await loadWalletData([], []);

    expect(service.orders()).toEqual([]);
    expect(service.payments()).toEqual([]);
    expect(service.error()).toBeNull();
    httpMock.expectNone(`${REST_URL}/payments`);
  });

  it('preserves previously loaded data when a later Supabase read fails', async () => {
    await loadWalletData();

    const loadPromise = service.loadWalletData();
    const userRequest = httpMock.expectOne(
      `${REST_URL}/users?id=eq.${USER_ID}&select=id,email,name,role,status,created_at&limit=1`,
    );
    httpMock
      .expectOne(
        `${REST_URL}/wallets?user_id=eq.${USER_ID}&select=id,user_id,token_balance,penalty_points,updated_at&limit=1`,
      )
      .flush([walletRow]);
    httpMock
      .expectOne(
        `${REST_URL}/orders?user_id=eq.${USER_ID}&select=id,user_id,tokens_count,amount_cents,status,created_at`,
      )
      .flush([orderRow]);
    userRequest.error(new ProgressEvent('error'));
    await loadPromise;

    expect(service.wallet()?.tokenBalance).toBe(10);
    expect(service.orders()).toHaveLength(1);
    expect(service.payments()).toHaveLength(1);
    expect(service.error()).toContain('conectar');
  });

  it('reports that payment actions are unavailable without making write requests', async () => {
    await loadWalletData();

    expect(await service.createOrderAndPayment(5, 'PIX')).toBeNull();
    expect(service.error()).toContain('não estão disponíveis');
    service.clearError();

    expect(await service.createPaymentForOrder(ORDER_ID, 'CREDIT_CARD')).toBeNull();
    expect(service.error()).toContain('não estão disponíveis');
    service.clearError();

    expect(await service.confirmPayment(PAYMENT_ID)).toBe(false);
    expect(service.error()).toContain('não estão disponíveis');
    service.clearError();

    expect(await service.failPayment(PAYMENT_ID)).toBe(false);
    expect(service.error()).toContain('não estão disponíveis');
    service.clearError();

    expect(await service.cancelOrder(ORDER_ID)).toBe(false);
    expect(service.error()).toContain('não estão disponíveis');

    expect(service.wallet()?.tokenBalance).toBe(10);
    expect(service.orders()[0].status).toBe('PENDING');
    expect(service.payments()[0].status).toBe('PENDING');
    httpMock.expectNone(() => true);
  });

  it('clears wallet data and avoids requests when the session is missing', async () => {
    authSession.set(null);

    await service.loadWalletData();

    expect(service.user()).toBeNull();
    expect(service.wallet()).toBeNull();
    expect(service.error()).toContain('Sessão não autenticada');
    httpMock.expectNone(() => true);
  });
});
