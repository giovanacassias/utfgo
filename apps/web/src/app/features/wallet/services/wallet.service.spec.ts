import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { WALLET_API_URL } from '../../../app.config';
import { AuthService } from '../../../core/auth/auth.service';
import { AuthSession } from '../../../core/models/auth.model';
import { Order, Payment, User, Wallet } from '../models/wallet.model';
import { WalletService } from './wallet.service';

const AUTH_USER_ID = 'user-42';

function buildAuthSession(userId: string): AuthSession {
  return {
    token: 'jwt-token',
    user: {
      id: userId,
      email: 'caio@alunos.utfpr.edu.br',
      name: 'Caio',
      campus: 'Curitiba',
      role: 'PASSENGER',
      status: 'ACTIVE',
    },
  };
}

describe('WalletService (part 1)', () => {
  const mockApiUrl = 'http://api.utfgo.test';

  let service: WalletService;
  let httpMock: HttpTestingController;
  let session: ReturnType<typeof signal<AuthSession | null>>;

  const activeUser: User = {
    id: AUTH_USER_ID,
    email: 'caio@alunos.utfpr.edu.br',
    name: 'Caio',
    role: 'PASSENGER',
    status: 'ACTIVE',
    createdAt: '2026-10-01T10:00:00.000Z',
  };

  const baseWallet: Wallet = {
    id: 'wallet-1',
    userId: AUTH_USER_ID,
    tokenBalance: 10,
    penaltyPoints: 0,
    updatedAt: '2026-10-10T14:26:00.000Z',
  };

  function flushLoadWalletData(
    user: User = activeUser,
    wallets: Wallet[] = [baseWallet],
    orders: Order[] = [],
    payments: Payment[] = [],
    userId: string = user.id,
  ): void {
    httpMock.expectOne(`${mockApiUrl}/users/${userId}`).flush(user);
    httpMock.expectOne(`${mockApiUrl}/wallets?userId=${userId}`).flush(wallets);
    httpMock.expectOne(`${mockApiUrl}/orders?userId=${userId}`).flush(orders);
    httpMock.expectOne(`${mockApiUrl}/payments`).flush(payments);
  }

  beforeEach(() => {
    session = signal<AuthSession | null>(buildAuthSession(AUTH_USER_ID));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: WALLET_API_URL, useValue: mockApiUrl },
        { provide: AuthService, useValue: { session: session.asReadonly() } },
      ],
    });

    service = TestBed.inject(WalletService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('starts with empty/default readonly signals', () => {
    expect(service.user()).toBeNull();
    expect(service.wallet()).toBeNull();
    expect(service.orders()).toEqual([]);
    expect(service.payments()).toEqual([]);
    expect(service.transactions()).toEqual([]);
    expect(service.filteredTransactions()).toEqual([]);
    expect(service.statementFilter()).toBe('ALL');
    expect(service.isAccountBlocked()).toBe(false);
    expect(service.draftTokensCount()).toBeNull();
    expect(service.activeOrderId()).toBeNull();
    expect(service.activeOrder()).toBeNull();
    expect(service.activePayment()).toBeNull();
    expect(service.loading()).toBe(false);
    expect(service.error()).toBeNull();
  });

  describe('loadWalletData and statement assembly (CA1)', () => {
    it('loads authenticated user, wallet, orders and payments sorted newest first and ignores other users payments', async () => {
      const orders: Order[] = [
        {
          id: 'order-old',
          userId: AUTH_USER_ID,
          tokensCount: 5,
          amountCents: 1000,
          status: 'COMPLETED',
          createdAt: '2026-10-01T10:00:00.000Z',
        },
        {
          id: 'order-newest',
          userId: AUTH_USER_ID,
          tokensCount: 10,
          amountCents: 2000,
          status: 'PENDING',
          createdAt: '2026-10-12T15:30:00.000Z',
        },
        {
          id: 'order-mid',
          userId: AUTH_USER_ID,
          tokensCount: 1,
          amountCents: 200,
          status: 'CANCELLED',
          createdAt: '2026-10-05T12:00:00.000Z',
        },
      ];

      const payments: Payment[] = [
        {
          id: 'pay-old',
          orderId: 'order-old',
          gatewayPaymentId: 'mp-pix-001',
          method: 'PIX',
          amountCents: 1000,
          status: 'PAID',
          paidAt: '2026-10-01T10:01:00.000Z',
          createdAt: '2026-10-01T10:00:10.000Z',
        },
        {
          id: 'pay-newest-1',
          orderId: 'order-newest',
          gatewayPaymentId: 'mp-pix-002',
          method: 'PIX',
          amountCents: 2000,
          status: 'FAILED',
          paidAt: null,
          createdAt: '2026-10-12T15:31:00.000Z',
        },
        {
          id: 'pay-newest-2',
          orderId: 'order-newest',
          gatewayPaymentId: 'mp-card-003',
          method: 'CREDIT_CARD',
          amountCents: 2000,
          status: 'PENDING',
          paidAt: null,
          createdAt: '2026-10-12T15:35:00.000Z',
        },
        {
          id: 'pay-other-user',
          orderId: 'order-other-user',
          gatewayPaymentId: 'mp-pix-999',
          method: 'PIX',
          amountCents: 4000,
          status: 'PAID',
          paidAt: '2026-10-12T16:00:00.000Z',
          createdAt: '2026-10-12T15:59:00.000Z',
        },
      ];

      const loadPromise = service.loadWalletData();
      expect(service.loading()).toBe(true);

      flushLoadWalletData(activeUser, [baseWallet], orders, payments);
      await loadPromise;

      expect(service.loading()).toBe(false);
      expect(service.error()).toBeNull();
      expect(service.user()).toEqual(activeUser);
      expect(service.wallet()).toEqual(baseWallet);
      expect(service.walletBalanceCents()).toBe(2000);
      expect(service.isAccountBlocked()).toBe(false);
      expect(service.payments().some((payment) => payment.id === 'pay-other-user')).toBe(false);

      const transactions = service.transactions();
      expect(transactions.map((tx) => tx.order.id)).toEqual([
        'order-newest',
        'order-mid',
        'order-old',
      ]);

      expect(transactions[0].payments.map((payment) => payment.id)).toEqual([
        'pay-newest-2',
        'pay-newest-1',
      ]);
      expect(transactions[0].latestPayment?.id).toBe('pay-newest-2');
      expect(transactions[1].payments).toEqual([]);
      expect(transactions[1].latestPayment).toBeNull();
      expect(transactions[2].latestPayment?.id).toBe('pay-old');
    });

    it('handles empty orders and payments gracefully (CA1 empty state)', async () => {
      const loadPromise = service.loadWalletData();
      flushLoadWalletData(activeUser, [baseWallet], [], []);
      await loadPromise;

      expect(service.error()).toBeNull();
      expect(service.wallet()?.tokenBalance).toBe(10);
      expect(service.transactions()).toEqual([]);
      expect(service.filteredTransactions()).toEqual([]);
    });

    it('sets clear error when wallet is missing from response', async () => {
      const loadPromise = service.loadWalletData();
      flushLoadWalletData(activeUser, [], [], []);
      await loadPromise;

      expect(service.wallet()).toBeNull();
      expect(service.error()).toBeTruthy();
    });
  });

  describe('in-memory statement filtering (CA2)', () => {
    it('filters transactions by ALL, COMPLETED, PENDING, and FAILED_OR_CANCELLED without extra HTTP requests', async () => {
      const orders: Order[] = [
        {
          id: 'order-completed',
          userId: AUTH_USER_ID,
          tokensCount: 10,
          amountCents: 2000,
          status: 'COMPLETED',
          createdAt: '2026-10-10T14:00:00.000Z',
        },
        {
          id: 'order-pending',
          userId: AUTH_USER_ID,
          tokensCount: 5,
          amountCents: 1000,
          status: 'PENDING',
          createdAt: '2026-10-11T14:00:00.000Z',
        },
        {
          id: 'order-pending-failed',
          userId: AUTH_USER_ID,
          tokensCount: 20,
          amountCents: 4000,
          status: 'PENDING',
          createdAt: '2026-10-12T14:00:00.000Z',
        },
        {
          id: 'order-cancelled',
          userId: AUTH_USER_ID,
          tokensCount: 1,
          amountCents: 200,
          status: 'CANCELLED',
          createdAt: '2026-10-13T14:00:00.000Z',
        },
      ];

      const payments: Payment[] = [
        {
          id: 'pay-completed',
          orderId: 'order-completed',
          gatewayPaymentId: 'mp-1',
          method: 'PIX',
          amountCents: 2000,
          status: 'PAID',
          paidAt: '2026-10-10T14:05:00.000Z',
          createdAt: '2026-10-10T14:00:10.000Z',
        },
        {
          id: 'pay-pending',
          orderId: 'order-pending',
          gatewayPaymentId: 'mp-2',
          method: 'PIX',
          amountCents: 1000,
          status: 'PENDING',
          paidAt: null,
          createdAt: '2026-10-11T14:00:10.000Z',
        },
        {
          id: 'pay-failed',
          orderId: 'order-pending-failed',
          gatewayPaymentId: 'mp-3',
          method: 'CREDIT_CARD',
          amountCents: 4000,
          status: 'FAILED',
          paidAt: null,
          createdAt: '2026-10-12T14:00:10.000Z',
        },
      ];

      const loadPromise = service.loadWalletData();
      flushLoadWalletData(activeUser, [baseWallet], orders, payments);
      await loadPromise;

      expect(service.filteredTransactions().map((tx) => tx.order.id)).toEqual([
        'order-cancelled',
        'order-pending-failed',
        'order-pending',
        'order-completed',
      ]);

      service.setStatementFilter('COMPLETED');
      expect(service.statementFilter()).toBe('COMPLETED');
      expect(service.filteredTransactions().map((tx) => tx.order.id)).toEqual(['order-completed']);
      expect(service.wallet()?.tokenBalance).toBe(10);

      service.setStatementFilter('PENDING');
      expect(service.filteredTransactions().map((tx) => tx.order.id)).toEqual([
        'order-pending-failed',
        'order-pending',
      ]);

      service.setStatementFilter('FAILED_OR_CANCELLED');
      expect(service.filteredTransactions().map((tx) => tx.order.id)).toEqual([
        'order-cancelled',
        'order-pending-failed',
      ]);

      service.setStatementFilter('ALL');
      expect(service.filteredTransactions()).toHaveLength(4);
      expect(service.wallet()?.tokenBalance).toBe(10);
    });
  });

  describe('account restriction for SUSPENDED and BANNED users (CA13)', () => {
    it('blocks purchase creation and retry when User.status is SUSPENDED', async () => {
      const suspendedUser: User = { ...activeUser, status: 'SUSPENDED' };
      const pendingOrder: Order = {
        id: 'order-pending',
        userId: AUTH_USER_ID,
        tokensCount: 5,
        amountCents: 1000,
        status: 'PENDING',
        createdAt: '2026-10-11T10:00:00.000Z',
      };

      const loadPromise = service.loadWalletData();
      flushLoadWalletData(suspendedUser, [baseWallet], [pendingOrder], []);
      await loadPromise;

      expect(service.isAccountBlocked()).toBe(true);
      expect(service.accountBlockMessage()?.toLowerCase()).toContain('suspensa');

      const created = await service.createOrderAndPayment(5, 'PIX');
      expect(created).toBeNull();
      expect(service.error()?.toLowerCase()).toContain('suspensa');

      const retried = await service.createPaymentForOrder('order-pending', 'CREDIT_CARD');
      expect(retried).toBeNull();
      expect(service.error()?.toLowerCase()).toContain('suspensa');
    });

    it('blocks purchase creation when User.status is BANNED', async () => {
      const bannedUser: User = { ...activeUser, status: 'BANNED' };

      const loadPromise = service.loadWalletData();
      flushLoadWalletData(bannedUser, [baseWallet], [], []);
      await loadPromise;

      expect(service.isAccountBlocked()).toBe(true);
      expect(service.accountBlockMessage()?.toLowerCase()).toContain('banida');

      const created = await service.createOrderAndPayment(10, 'PIX');
      expect(created).toBeNull();
      expect(service.error()?.toLowerCase()).toContain('banida');
    });
  });

  describe('creating Order and Payment without premature balance credit (CA6)', () => {
    it('tracks draftTokensCount and computes draftAmountCents', () => {
      service.setDraftTokensCount(8);
      expect(service.draftTokensCount()).toBe(8);
      expect(service.draftAmountCents()).toBe(1600);

      service.setDraftTokensCount(null);
      expect(service.draftTokensCount()).toBeNull();
      expect(service.draftAmountCents()).toBe(0);

      service.setDraftTokensCount(0);
      expect(service.draftTokensCount()).toBeNull();
    });

    describe('new draft vs active Order (a new purchase never reuses an old Order)', () => {
      const oldOrder: Order = {
        id: 'order-old',
        userId: AUTH_USER_ID,
        tokensCount: 8,
        amountCents: 1600,
        status: 'PENDING',
        createdAt: '2026-11-18T11:00:00.000Z',
      };

      async function loadWithOldOrder(): Promise<void> {
        const loadPromise = service.loadWalletData();
        flushLoadWalletData(activeUser, [baseWallet], [oldOrder], []);
        await loadPromise;
      }

      it('clears the active Order when a new valid draft is set', async () => {
        await loadWithOldOrder();
        service.selectActiveOrder('order-old');
        expect(service.activeOrder()?.id).toBe('order-old');

        service.setDraftTokensCount(20);

        expect(service.activeOrderId()).toBeNull();
        expect(service.activeOrder()).toBeNull();
        expect(service.draftTokensCount()).toBe(20);
      });

      it('clears the Order created by createOrderAndPayment when a new draft is set', async () => {
        await loadWithOldOrder();
        const createPromise = service.createOrderAndPayment(8, 'PIX');
        const orderReq = httpMock.expectOne({ method: 'POST', url: `${mockApiUrl}/orders` });
        orderReq.flush({ ...oldOrder, id: 'order-created' });
        await Promise.resolve();
        httpMock
          .expectOne({ method: 'POST', url: `${mockApiUrl}/payments` })
          .flush({ id: 'pay-created', orderId: 'order-created' });
        await createPromise;
        expect(service.activeOrderId()).toBe('order-created');

        service.setDraftTokensCount(20);

        expect(service.activeOrderId()).toBeNull();
      });

      it('keeps the active Order when the draft is cleared or invalid', async () => {
        await loadWithOldOrder();
        service.selectActiveOrder('order-old');

        service.setDraftTokensCount(null);
        expect(service.activeOrderId()).toBe('order-old');

        service.setDraftTokensCount(0);
        expect(service.activeOrderId()).toBe('order-old');
        expect(service.draftTokensCount()).toBeNull();
      });

      it('resuming an Order without a draft keeps it active', async () => {
        await loadWithOldOrder();

        service.selectActiveOrder('order-old');

        expect(service.draftTokensCount()).toBeNull();
        expect(service.activeOrder()?.id).toBe('order-old');
      });

      it('selecting an Order after the draft keeps both (retry wins)', async () => {
        await loadWithOldOrder();

        service.setDraftTokensCount(3);
        service.selectActiveOrder('order-old');

        expect(service.draftTokensCount()).toBe(3);
        expect(service.activeOrder()?.id).toBe('order-old');
      });
    });

    it('creates PENDING Order and Payment with unique gatewayPaymentId without changing Wallet.tokenBalance', async () => {
      const loadPromise = service.loadWalletData();
      flushLoadWalletData(activeUser, [baseWallet], [], []);
      await loadPromise;

      const createPromise1 = service.createOrderAndPayment(5, 'PIX');
      expect(service.loading()).toBe(true);

      const orderReq1 = httpMock.expectOne({
        method: 'POST',
        url: `${mockApiUrl}/orders`,
      });
      expect(orderReq1.request.body).toEqual({
        userId: AUTH_USER_ID,
        tokensCount: 5,
        amountCents: 1000,
        status: 'PENDING',
        createdAt: expect.any(String),
      });

      const createdOrder1: Order = {
        id: 'order-101',
        userId: AUTH_USER_ID,
        tokensCount: 5,
        amountCents: 1000,
        status: 'PENDING',
        createdAt: '2026-11-18T12:00:00.000Z',
      };
      orderReq1.flush(createdOrder1);

      const paymentReq1 = httpMock.expectOne({
        method: 'POST',
        url: `${mockApiUrl}/payments`,
      });
      expect(paymentReq1.request.body).toEqual({
        orderId: 'order-101',
        gatewayPaymentId: expect.any(String),
        method: 'PIX',
        amountCents: 1000,
        status: 'PENDING',
        paidAt: null,
        createdAt: expect.any(String),
      });
      const gatewayId1 = paymentReq1.request.body.gatewayPaymentId as string;
      expect(gatewayId1.length).toBeGreaterThan(0);

      const createdPayment1: Payment = {
        id: 'pay-101',
        orderId: 'order-101',
        gatewayPaymentId: gatewayId1,
        method: 'PIX',
        amountCents: 1000,
        status: 'PENDING',
        paidAt: null,
        createdAt: '2026-11-18T12:00:01.000Z',
      };
      paymentReq1.flush(createdPayment1);

      const tx1 = await createPromise1;

      expect(service.loading()).toBe(false);
      expect(service.error()).toBeNull();
      expect(tx1?.order).toEqual(createdOrder1);
      expect(tx1?.latestPayment).toEqual(createdPayment1);
      expect(service.activeOrderId()).toBe('order-101');
      expect(service.activeOrder()).toEqual(createdOrder1);
      expect(service.activePayment()).toEqual(createdPayment1);
      expect(service.wallet()?.tokenBalance).toBe(10);

      // Second order produces a distinct gatewayPaymentId and never credits wallet prematurely
      const createPromise2 = service.createOrderAndPayment(8, 'CREDIT_CARD');
      const orderReq2 = httpMock.expectOne({
        method: 'POST',
        url: `${mockApiUrl}/orders`,
      });
      const createdOrder2: Order = {
        id: 'order-102',
        userId: AUTH_USER_ID,
        tokensCount: 8,
        amountCents: 1600,
        status: 'PENDING',
        createdAt: '2026-11-18T12:01:00.000Z',
      };
      orderReq2.flush(createdOrder2);

      const paymentReq2 = httpMock.expectOne({
        method: 'POST',
        url: `${mockApiUrl}/payments`,
      });
      const gatewayId2 = paymentReq2.request.body.gatewayPaymentId as string;
      expect(gatewayId2).not.toBe(gatewayId1);
      expect(paymentReq2.request.body.amountCents).toBe(1600);
      expect(paymentReq2.request.body.method).toBe('CREDIT_CARD');

      paymentReq2.flush({
        id: 'pay-102',
        orderId: 'order-102',
        gatewayPaymentId: gatewayId2,
        method: 'CREDIT_CARD',
        amountCents: 1600,
        status: 'PENDING',
        paidAt: null,
        createdAt: '2026-11-18T12:01:01.000Z',
      } satisfies Payment);

      await createPromise2;
      expect(service.wallet()?.tokenBalance).toBe(10);
      expect(service.orders()).toHaveLength(2);
    });

    it('rejects out-of-range or non-integer token quantities without calling HTTP', async () => {
      for (const invalidCount of [0, -2, 1.5, 101, Number.NaN]) {
        const result = await service.createOrderAndPayment(invalidCount, 'PIX');
        expect(result).toBeNull();
        expect(service.error()).toBeTruthy();
      }
    });
  });

  describe('retrying payment on existing PENDING Order (CA10)', () => {
    it('creates a new Payment for an existing PENDING orderId without duplicating Order', async () => {
      const pendingOrder: Order = {
        id: 'order-pending-1',
        userId: AUTH_USER_ID,
        tokensCount: 10,
        amountCents: 2000,
        status: 'PENDING',
        createdAt: '2026-11-18T11:00:00.000Z',
      };
      const failedPayment: Payment = {
        id: 'pay-failed-1',
        orderId: 'order-pending-1',
        gatewayPaymentId: 'mp-pix-failed-1',
        method: 'PIX',
        amountCents: 2000,
        status: 'FAILED',
        paidAt: null,
        createdAt: '2026-11-18T11:00:10.000Z',
      };

      const loadPromise = service.loadWalletData();
      flushLoadWalletData(activeUser, [baseWallet], [pendingOrder], [failedPayment]);
      await loadPromise;

      service.selectActiveOrder('order-pending-1');
      expect(service.activeOrder()?.id).toBe('order-pending-1');
      expect(service.activePayment()?.id).toBe('pay-failed-1');

      const retryPromise = service.createPaymentForOrder('order-pending-1', 'CREDIT_CARD');
      expect(service.loading()).toBe(true);

      httpMock.expectNone({ method: 'POST', url: `${mockApiUrl}/orders` });
      const paymentReq = httpMock.expectOne({
        method: 'POST',
        url: `${mockApiUrl}/payments`,
      });
      expect(paymentReq.request.body).toEqual({
        orderId: 'order-pending-1',
        gatewayPaymentId: expect.any(String),
        method: 'CREDIT_CARD',
        amountCents: 2000,
        status: 'PENDING',
        paidAt: null,
        createdAt: expect.any(String),
      });
      expect(paymentReq.request.body.gatewayPaymentId).not.toBe('mp-pix-failed-1');

      const retryPayment: Payment = {
        id: 'pay-retry-2',
        orderId: 'order-pending-1',
        gatewayPaymentId: paymentReq.request.body.gatewayPaymentId as string,
        method: 'CREDIT_CARD',
        amountCents: 2000,
        status: 'PENDING',
        paidAt: null,
        createdAt: '2026-11-18T11:05:00.000Z',
      };
      paymentReq.flush(retryPayment);

      const createdPayment = await retryPromise;

      expect(service.loading()).toBe(false);
      expect(service.error()).toBeNull();
      expect(createdPayment).toEqual(retryPayment);
      expect(service.orders()).toHaveLength(1);
      expect(service.payments()).toHaveLength(2);
      expect(service.activeOrder()?.id).toBe('order-pending-1');
      expect(service.activePayment()?.id).toBe('pay-retry-2');
      expect(service.transactions()[0].latestPayment?.id).toBe('pay-retry-2');
      expect(service.wallet()?.tokenBalance).toBe(10);

      service.selectActiveOrder(null);
      expect(service.activeOrderId()).toBeNull();
      expect(service.activeOrder()).toBeNull();
      expect(service.activePayment()).toBeNull();
    });

    it('rejects new payment attempt when order is COMPLETED or CANCELLED', async () => {
      const orders: Order[] = [
        {
          id: 'order-completed',
          userId: AUTH_USER_ID,
          tokensCount: 5,
          amountCents: 1000,
          status: 'COMPLETED',
          createdAt: '2026-11-18T10:00:00.000Z',
        },
        {
          id: 'order-cancelled',
          userId: AUTH_USER_ID,
          tokensCount: 5,
          amountCents: 1000,
          status: 'CANCELLED',
          createdAt: '2026-11-18T10:05:00.000Z',
        },
      ];

      const loadPromise = service.loadWalletData();
      flushLoadWalletData(activeUser, [baseWallet], orders, []);
      await loadPromise;

      expect(await service.createPaymentForOrder('order-completed', 'PIX')).toBeNull();
      expect(service.error()).toBeTruthy();

      service.clearError();
      expect(await service.createPaymentForOrder('order-cancelled', 'PIX')).toBeNull();
      expect(service.error()).toBeTruthy();
    });
  });

  describe('network and HTTP failure handling preserving state (CA14)', () => {
    it('sets friendly error and preserves draftTokensCount when initial load fails', async () => {
      service.setDraftTokensCount(10);

      const loadPromise = service.loadWalletData();
      httpMock
        .expectOne(`${mockApiUrl}/users/${AUTH_USER_ID}`)
        .error(new ProgressEvent('error'));
      httpMock.expectOne(`${mockApiUrl}/wallets?userId=${AUTH_USER_ID}`);
      httpMock.expectOne(`${mockApiUrl}/orders?userId=${AUTH_USER_ID}`);
      httpMock.expectOne(`${mockApiUrl}/payments`);

      await loadPromise;

      expect(service.loading()).toBe(false);
      expect(service.error()).toBeTruthy();
      expect(service.draftTokensCount()).toBe(10);
      expect(service.wallet()).toBeNull();
    });

    it('preserves wallet, draftTokensCount and activeOrderId when createOrderAndPayment fails', async () => {
      const existingOrder: Order = {
        id: 'order-existing',
        userId: AUTH_USER_ID,
        tokensCount: 5,
        amountCents: 1000,
        status: 'PENDING',
        createdAt: '2026-11-18T09:00:00.000Z',
      };

      const loadPromise = service.loadWalletData();
      flushLoadWalletData(activeUser, [baseWallet], [existingOrder], []);
      await loadPromise;

      service.setDraftTokensCount(20);
      service.selectActiveOrder('order-existing');

      const createPromise = service.createOrderAndPayment(20, 'PIX');
      httpMock
        .expectOne({ method: 'POST', url: `${mockApiUrl}/orders` })
        .flush({ message: 'Server error' }, { status: 500, statusText: 'Internal Server Error' });

      const result = await createPromise;

      expect(result).toBeNull();
      expect(service.loading()).toBe(false);
      expect(service.error()).toBeTruthy();
      expect(service.draftTokensCount()).toBe(20);
      expect(service.activeOrderId()).toBe('order-existing');
      expect(service.wallet()).toEqual(baseWallet);
      expect(service.orders()).toEqual([existingOrder]);
    });

    it('preserves selected state when createPaymentForOrder fails due to network outage', async () => {
      const pendingOrder: Order = {
        id: 'order-pending-1',
        userId: AUTH_USER_ID,
        tokensCount: 10,
        amountCents: 2000,
        status: 'PENDING',
        createdAt: '2026-11-18T11:00:00.000Z',
      };

      const loadPromise = service.loadWalletData();
      flushLoadWalletData(activeUser, [baseWallet], [pendingOrder], []);
      await loadPromise;

      service.setDraftTokensCount(10);
      service.selectActiveOrder('order-pending-1');

      const retryPromise = service.createPaymentForOrder('order-pending-1', 'PIX');
      httpMock
        .expectOne({ method: 'POST', url: `${mockApiUrl}/payments` })
        .error(new ProgressEvent('error'));

      const result = await retryPromise;

      expect(result).toBeNull();
      expect(service.loading()).toBe(false);
      expect(service.error()).toBeTruthy();
      expect(service.draftTokensCount()).toBe(10);
      expect(service.activeOrderId()).toBe('order-pending-1');
      expect(service.wallet()).toEqual(baseWallet);
      expect(service.payments()).toEqual([]);
    });

    it('preserves previously loaded state when a subsequent loadWalletData fails', async () => {
      const existingOrder: Order = {
        id: 'order-existing',
        userId: AUTH_USER_ID,
        tokensCount: 5,
        amountCents: 1000,
        status: 'PENDING',
        createdAt: '2026-11-18T09:00:00.000Z',
      };

      const firstLoad = service.loadWalletData();
      flushLoadWalletData(activeUser, [baseWallet], [existingOrder], []);
      await firstLoad;

      service.setDraftTokensCount(8);
      service.selectActiveOrder('order-existing');

      const reloadPromise = service.loadWalletData();
      httpMock.expectOne(`${mockApiUrl}/users/${AUTH_USER_ID}`).flush(activeUser);
      httpMock
        .expectOne(`${mockApiUrl}/wallets?userId=${AUTH_USER_ID}`)
        .flush({ message: 'Unavailable' }, { status: 503, statusText: 'Service Unavailable' });
      httpMock.expectOne(`${mockApiUrl}/orders?userId=${AUTH_USER_ID}`);
      httpMock.expectOne(`${mockApiUrl}/payments`);

      await reloadPromise;

      expect(service.loading()).toBe(false);
      expect(service.error()).toBeTruthy();
      expect(service.user()).toEqual(activeUser);
      expect(service.wallet()).toEqual(baseWallet);
      expect(service.orders()).toEqual([existingOrder]);
      expect(service.draftTokensCount()).toBe(8);
      expect(service.activeOrderId()).toBe('order-existing');
    });

    it('preserves selected state if POST /payments fails after POST /orders succeeds', async () => {
      const loadPromise = service.loadWalletData();
      flushLoadWalletData(activeUser, [baseWallet], [], []);
      await loadPromise;

      service.setDraftTokensCount(5);

      const createPromise = service.createOrderAndPayment(5, 'PIX');
      httpMock.expectOne({ method: 'POST', url: `${mockApiUrl}/orders` }).flush({
        id: 'order-temp',
        userId: AUTH_USER_ID,
        tokensCount: 5,
        amountCents: 1000,
        status: 'PENDING',
        createdAt: '2026-11-18T12:00:00.000Z',
      } satisfies Order);

      httpMock
        .expectOne({ method: 'POST', url: `${mockApiUrl}/payments` })
        .error(new ProgressEvent('error'));

      const result = await createPromise;

      expect(result).toBeNull();
      expect(service.loading()).toBe(false);
      expect(service.error()).toBeTruthy();
      expect(service.draftTokensCount()).toBe(5);
      expect(service.activeOrderId()).toBeNull();
      expect(service.wallet()).toEqual(baseWallet);
      expect(service.orders()).toEqual([]);
      expect(service.payments()).toEqual([]);
    });
  });

  describe('active AuthService session integration (CA12)', () => {
    it('loads wallet and orders using the active session user.id when session switches', async () => {
      const firstLoad = service.loadWalletData();
      flushLoadWalletData(activeUser, [baseWallet], [], []);
      await firstLoad;

      const secondUserId = 'user-99';
      const secondUser: User = {
        ...activeUser,
        id: secondUserId,
        email: 'outra@alunos.utfpr.edu.br',
        name: 'Outra Pessoa',
      };
      const secondWallet: Wallet = {
        ...baseWallet,
        id: 'wallet-99',
        userId: secondUserId,
        tokenBalance: 25,
      };
      session.set(buildAuthSession(secondUserId));

      const secondLoad = service.loadWalletData();
      flushLoadWalletData(secondUser, [secondWallet], [], [], secondUserId);
      await secondLoad;

      expect(service.user()).toEqual(secondUser);
      expect(service.wallet()).toEqual(secondWallet);
      expect(service.error()).toBeNull();
    });

    it('clears exposed wallet data and avoids invalid HTTP requests when session is null on loadWalletData', async () => {
      const existingOrder: Order = {
        id: 'order-existing',
        userId: AUTH_USER_ID,
        tokensCount: 5,
        amountCents: 1000,
        status: 'PENDING',
        createdAt: '2026-11-18T09:00:00.000Z',
      };
      const existingPayment: Payment = {
        id: 'pay-existing',
        orderId: 'order-existing',
        gatewayPaymentId: 'mp-pix-existing',
        method: 'PIX',
        amountCents: 1000,
        status: 'PENDING',
        paidAt: null,
        createdAt: '2026-11-18T09:00:10.000Z',
      };

      const firstLoad = service.loadWalletData();
      flushLoadWalletData(activeUser, [baseWallet], [existingOrder], [existingPayment]);
      await firstLoad;
      service.selectActiveOrder('order-existing');

      session.set(null);

      await service.loadWalletData();

      httpMock.expectNone(() => true);
      expect(service.loading()).toBe(false);
      expect(service.error()).toBeTruthy();
      expect(service.user()).toBeNull();
      expect(service.wallet()).toBeNull();
      expect(service.orders()).toEqual([]);
      expect(service.payments()).toEqual([]);
      expect(service.activeOrder()).toBeNull();
      expect(service.activePayment()).toBeNull();
    });

    it('clears previous user data when reload fails after switching to a different authenticated user', async () => {
      const firstLoad = service.loadWalletData();
      flushLoadWalletData(activeUser, [baseWallet], [], []);
      await firstLoad;

      session.set(buildAuthSession('user-99'));
      const reloadPromise = service.loadWalletData();
      httpMock
        .expectOne(`${mockApiUrl}/users/user-99`)
        .flush({ message: 'Server error' }, { status: 500, statusText: 'Internal Server Error' });
      httpMock.expectOne(`${mockApiUrl}/wallets?userId=user-99`);
      httpMock.expectOne(`${mockApiUrl}/orders?userId=user-99`);
      httpMock.expectOne(`${mockApiUrl}/payments`);
      await reloadPromise;

      expect(service.error()).toBeTruthy();
      expect(service.user()).toBeNull();
      expect(service.wallet()).toBeNull();
      expect(service.orders()).toEqual([]);
      expect(service.payments()).toEqual([]);
    });

    it('does not send HTTP requests, clears stale state and sets error when createOrderAndPayment runs without session', async () => {
      const firstLoad = service.loadWalletData();
      flushLoadWalletData(activeUser, [baseWallet], [], []);
      await firstLoad;

      session.set(null);
      const created = await service.createOrderAndPayment(5, 'PIX');

      expect(created).toBeNull();
      httpMock.expectNone(() => true);
      expect(service.error()).toBeTruthy();
      expect(service.user()).toBeNull();
      expect(service.wallet()).toBeNull();
      expect(service.orders()).toEqual([]);
      expect(service.payments()).toEqual([]);
    });
  });
});

describe('WalletService (part 2)', () => {
  const mockApiUrl = 'http://api.utfgo.test';

  let service: WalletService;
  let httpMock: HttpTestingController;
  let session: ReturnType<typeof signal<AuthSession | null>>;

  const activeUser: User = {
    id: AUTH_USER_ID,
    email: 'caio@alunos.utfpr.edu.br',
    name: 'Caio',
    role: 'PASSENGER',
    status: 'ACTIVE',
    createdAt: '2026-10-01T10:00:00.000Z',
  };

  const baseWallet: Wallet = {
    id: 'wallet-1',
    userId: AUTH_USER_ID,
    tokenBalance: 10,
    penaltyPoints: 0,
    updatedAt: '2026-10-10T14:26:00.000Z',
  };

  const pendingOrder: Order = {
    id: 'order-1',
    userId: AUTH_USER_ID,
    tokensCount: 5,
    amountCents: 1000,
    status: 'PENDING',
    createdAt: '2026-11-18T11:00:00.000Z',
  };

  const pendingPix: Payment = {
    id: 'pay-1',
    orderId: 'order-1',
    gatewayPaymentId: 'mp-pix-1',
    method: 'PIX',
    amountCents: 1000,
    status: 'PENDING',
    paidAt: null,
    createdAt: '2026-11-18T11:00:10.000Z',
  };

  const paidAtIso = '2026-11-18T11:05:00.000Z';

  /** Lets sequential `await firstValueFrom` continuations run before the next expectOne. */
  function tick(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  async function load(
    orders: Order[] = [pendingOrder],
    payments: Payment[] = [pendingPix],
  ): Promise<void> {
    const loadPromise = service.loadWalletData();
    httpMock.expectOne(`${mockApiUrl}/users/${AUTH_USER_ID}`).flush(activeUser);
    httpMock.expectOne(`${mockApiUrl}/wallets?userId=${AUTH_USER_ID}`).flush([baseWallet]);
    httpMock.expectOne(`${mockApiUrl}/orders?userId=${AUTH_USER_ID}`).flush(orders);
    httpMock.expectOne(`${mockApiUrl}/payments`).flush(payments);
    await loadPromise;
  }

  /** Drives a full successful confirmation, asserting order and bodies of the 3 PATCH calls. */
  async function confirmSuccessfully(payment: Payment): Promise<string[]> {
    const bodies: string[] = [];
    const promise = service.confirmPayment(payment.id);

    const paymentReq = httpMock.expectOne({
      method: 'PATCH',
      url: `${mockApiUrl}/payments/${payment.id}`,
    });
    expect(paymentReq.request.body).toEqual({ status: 'PAID', paidAt: expect.any(String) });
    bodies.push(JSON.stringify(paymentReq.request.body));
    httpMock.expectNone({ method: 'PATCH', url: `${mockApiUrl}/orders/order-1` });
    paymentReq.flush({ ...payment, status: 'PAID', paidAt: paidAtIso } satisfies Payment);
    await tick();

    const orderReq = httpMock.expectOne({ method: 'PATCH', url: `${mockApiUrl}/orders/order-1` });
    expect(orderReq.request.body).toEqual({ status: 'COMPLETED' });
    bodies.push(JSON.stringify(orderReq.request.body));
    httpMock.expectNone({ method: 'PATCH', url: `${mockApiUrl}/wallets/wallet-1` });
    orderReq.flush({ ...pendingOrder, status: 'COMPLETED' } satisfies Order);
    await tick();

    const walletReq = httpMock.expectOne({
      method: 'PATCH',
      url: `${mockApiUrl}/wallets/wallet-1`,
    });
    expect(walletReq.request.body).toEqual({ tokenBalance: 15, updatedAt: expect.any(String) });
    bodies.push(JSON.stringify(walletReq.request.body));
    walletReq.flush({ ...baseWallet, tokenBalance: 15 } satisfies Wallet);

    expect(await promise).toBe(true);
    return bodies;
  }

  beforeEach(() => {
    session = signal<AuthSession | null>(buildAuthSession(AUTH_USER_ID));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: WALLET_API_URL, useValue: mockApiUrl },
        { provide: AuthService, useValue: { session: session.asReadonly() } },
      ],
    });

    service = TestBed.inject(WalletService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  describe('Pix confirmation (CA7)', () => {
    it('sets Payment PAID with paidAt, Order COMPLETED and credits Wallet.tokenBalance in order', async () => {
      await load();

      await confirmSuccessfully(pendingPix);

      expect(service.loading()).toBe(false);
      expect(service.error()).toBeNull();
      expect(service.wallet()?.tokenBalance).toBe(15);
      expect(service.orders()[0].status).toBe('COMPLETED');
      expect(service.payments()[0].status).toBe('PAID');
      expect(service.payments()[0].paidAt).toBe(paidAtIso);
    });
  });

  describe('credit card approval and RNF06 (CA8)', () => {
    it('approves CREDIT_CARD payment without any card data in request bodies', async () => {
      const pendingCard: Payment = { ...pendingPix, id: 'pay-card', method: 'CREDIT_CARD' };
      await load([pendingOrder], [pendingCard]);

      const bodies = await confirmSuccessfully(pendingCard);

      for (const body of bodies) {
        expect(body).not.toMatch(/4111|cvv|cardNumber|number|expiry|validade|holder/i);
      }
      expect(service.payments()[0].method).toBe('CREDIT_CARD');
      expect(service.payments()[0].status).toBe('PAID');
      expect(service.orders()[0].status).toBe('COMPLETED');
      expect(service.wallet()?.tokenBalance).toBe(15);
    });
  });

  describe('failure simulation (CA9)', () => {
    it('marks Payment FAILED keeping Order PENDING and Wallet untouched', async () => {
      await load();

      const promise = service.failPayment('pay-1');
      const req = httpMock.expectOne({ method: 'PATCH', url: `${mockApiUrl}/payments/pay-1` });
      expect(req.request.body).toEqual({ status: 'FAILED' });
      req.flush({ ...pendingPix, status: 'FAILED' } satisfies Payment);

      expect(await promise).toBe(true);
      expect(service.loading()).toBe(false);
      expect(service.payments()[0].status).toBe('FAILED');
      expect(service.orders()[0].status).toBe('PENDING');
      expect(service.wallet()).toEqual(baseWallet);
    });

    it('rejects failure on a payment that is not PENDING without HTTP', async () => {
      await load([pendingOrder], [{ ...pendingPix, status: 'PAID', paidAt: paidAtIso }]);

      expect(await service.failPayment('pay-1')).toBe(false);
      expect(service.error()).toBeTruthy();
    });
  });

  describe('order cancellation (CA11)', () => {
    it('cancels a PENDING Order, keeps balance and blocks later confirmation', async () => {
      await load();

      const promise = service.cancelOrder('order-1');
      const req = httpMock.expectOne({ method: 'PATCH', url: `${mockApiUrl}/orders/order-1` });
      expect(req.request.body).toEqual({ status: 'CANCELLED' });
      req.flush({ ...pendingOrder, status: 'CANCELLED' } satisfies Order);

      expect(await promise).toBe(true);
      expect(service.orders()[0].status).toBe('CANCELLED');
      expect(service.wallet()?.tokenBalance).toBe(10);

      expect(await service.confirmPayment('pay-1')).toBe(false);
      expect(service.error()).toBeTruthy();
      expect(service.wallet()?.tokenBalance).toBe(10);
    });

    it('rejects cancelling an order that is not PENDING', async () => {
      await load([{ ...pendingOrder, status: 'COMPLETED' }], [pendingPix]);

      expect(await service.cancelOrder('order-1')).toBe(false);
      expect(service.error()).toBeTruthy();
    });
  });

  describe('idempotency (CA12)', () => {
    it('ignores a second confirmation while the first is in progress and credits once', async () => {
      await load();

      const first = service.confirmPayment('pay-1');
      expect(service.loading()).toBe(true);
      const second = await service.confirmPayment('pay-1');
      expect(second).toBe(false);

      const paymentReqs = httpMock.match({ method: 'PATCH', url: `${mockApiUrl}/payments/pay-1` });
      expect(paymentReqs).toHaveLength(1);
      paymentReqs[0].flush({ ...pendingPix, status: 'PAID', paidAt: paidAtIso } satisfies Payment);
      await tick();
      httpMock
        .expectOne({ method: 'PATCH', url: `${mockApiUrl}/orders/order-1` })
        .flush({ ...pendingOrder, status: 'COMPLETED' } satisfies Order);
      await tick();
      httpMock
        .expectOne({ method: 'PATCH', url: `${mockApiUrl}/wallets/wallet-1` })
        .flush({ ...baseWallet, tokenBalance: 15 } satisfies Wallet);

      expect(await first).toBe(true);
      expect(service.wallet()?.tokenBalance).toBe(15);
    });

    it('rejects confirming an already COMPLETED Order or PAID Payment without HTTP', async () => {
      await load(
        [{ ...pendingOrder, status: 'COMPLETED' }],
        [{ ...pendingPix, status: 'PAID', paidAt: paidAtIso }],
      );

      expect(await service.confirmPayment('pay-1')).toBe(false);
      expect(service.error()).toBeTruthy();
      expect(service.wallet()?.tokenBalance).toBe(10);
    });

    it('rejects confirming a PAID Payment even if Order is PENDING', async () => {
      await load([pendingOrder], [{ ...pendingPix, status: 'PAID', paidAt: paidAtIso }]);

      expect(await service.confirmPayment('pay-1')).toBe(false);
      expect(service.wallet()?.tokenBalance).toBe(10);
    });
  });

  describe('network failure on confirmation (CA14)', () => {
    it('shows friendly connection error, keeps state and allows retry', async () => {
      await load();
      service.setDraftTokensCount(5);

      const promise = service.confirmPayment('pay-1');
      httpMock
        .expectOne({ method: 'PATCH', url: `${mockApiUrl}/payments/pay-1` })
        .error(new ProgressEvent('error'));

      expect(await promise).toBe(false);
      expect(service.loading()).toBe(false);
      expect(service.error()).toContain('conectar');
      expect(service.draftTokensCount()).toBe(5);
      expect(service.payments()[0].status).toBe('PENDING');
      expect(service.wallet()).toEqual(baseWallet);

      const retry = service.confirmPayment('pay-1');
      const retryReq = httpMock.expectOne({
        method: 'PATCH',
        url: `${mockApiUrl}/payments/pay-1`,
      });
      expect(service.loading()).toBe(true);
      expect(service.error()).toBeNull();
      retryReq.error(new ProgressEvent('error'));
      expect(await retry).toBe(false);
    });
  });

  describe('compensation on partial failure (CA15)', () => {
    it('reverts Payment to PENDING when Order update fails and reports no success', async () => {
      await load();

      const promise = service.confirmPayment('pay-1');
      httpMock
        .expectOne({ method: 'PATCH', url: `${mockApiUrl}/payments/pay-1` })
        .flush({ ...pendingPix, status: 'PAID', paidAt: paidAtIso } satisfies Payment);
      await tick();
      httpMock
        .expectOne({ method: 'PATCH', url: `${mockApiUrl}/orders/order-1` })
        .flush({ message: 'boom' }, { status: 500, statusText: 'Server Error' });
      await tick();

      const rollback = httpMock.expectOne({
        method: 'PATCH',
        url: `${mockApiUrl}/payments/pay-1`,
      });
      expect(rollback.request.body).toEqual({ status: 'PENDING', paidAt: null });
      rollback.flush({ ...pendingPix } satisfies Payment);

      expect(await promise).toBe(false);
      expect(service.loading()).toBe(false);
      expect(service.error()).toBeTruthy();
      expect(service.payments()[0].status).toBe('PENDING');
      expect(service.orders()[0].status).toBe('PENDING');
      expect(service.wallet()).toEqual(baseWallet);
    });

    it('reverts Order then Payment when Wallet update fails', async () => {
      await load();

      const promise = service.confirmPayment('pay-1');
      httpMock
        .expectOne({ method: 'PATCH', url: `${mockApiUrl}/payments/pay-1` })
        .flush({ ...pendingPix, status: 'PAID', paidAt: paidAtIso } satisfies Payment);
      await tick();
      httpMock
        .expectOne({ method: 'PATCH', url: `${mockApiUrl}/orders/order-1` })
        .flush({ ...pendingOrder, status: 'COMPLETED' } satisfies Order);
      await tick();
      httpMock
        .expectOne({ method: 'PATCH', url: `${mockApiUrl}/wallets/wallet-1` })
        .error(new ProgressEvent('error'));
      await tick();

      const orderRollback = httpMock.expectOne({
        method: 'PATCH',
        url: `${mockApiUrl}/orders/order-1`,
      });
      expect(orderRollback.request.body).toEqual({ status: 'PENDING' });
      orderRollback.flush({ ...pendingOrder } satisfies Order);
      await tick();

      const paymentRollback = httpMock.expectOne({
        method: 'PATCH',
        url: `${mockApiUrl}/payments/pay-1`,
      });
      expect(paymentRollback.request.body).toEqual({ status: 'PENDING', paidAt: null });
      paymentRollback.flush({ ...pendingPix } satisfies Payment);

      expect(await promise).toBe(false);
      expect(service.error()).toContain('conectar');
      expect(service.payments()[0].status).toBe('PENDING');
      expect(service.orders()[0].status).toBe('PENDING');
      expect(service.wallet()?.tokenBalance).toBe(10);
    });

    it('never reports success when the compensation itself fails', async () => {
      await load();

      const promise = service.confirmPayment('pay-1');
      httpMock
        .expectOne({ method: 'PATCH', url: `${mockApiUrl}/payments/pay-1` })
        .flush({ ...pendingPix, status: 'PAID', paidAt: paidAtIso } satisfies Payment);
      await tick();
      httpMock
        .expectOne({ method: 'PATCH', url: `${mockApiUrl}/orders/order-1` })
        .error(new ProgressEvent('error'));
      await tick();
      httpMock
        .expectOne({ method: 'PATCH', url: `${mockApiUrl}/payments/pay-1` })
        .error(new ProgressEvent('error'));

      expect(await promise).toBe(false);
      expect(service.loading()).toBe(false);
      expect(service.error()).toContain('recarregue');
      expect(service.orders()[0].status).toBe('PENDING');
      expect(service.wallet()?.tokenBalance).toBe(10);
    });
  });
});
