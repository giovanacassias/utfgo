import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom, forkJoin } from 'rxjs';
import { SUPABASE_REST_URL } from '../../../core/supabase-rest-url.token';
import { AuthService } from '../../../core/auth/auth.service';
import {
  MAX_TOKENS_PER_ORDER,
  MIN_TOKENS_PER_ORDER,
  Order,
  Payment,
  PaymentMethod,
  StatementFilter,
  tokensToAmountCents,
  User,
  Wallet,
  WalletTransaction,
} from '../models/wallet.model';

const UNAUTHENTICATED_ERROR =
  'Sessão não autenticada. Entre na sua conta para acessar a carteira.';
const PAYMENT_UNAVAILABLE_ERROR =
  'As operações de pagamento não estão disponíveis nesta etapa.';

interface SupabaseUserRow {
  id: string;
  email: string;
  name: string;
  role: User['role'];
  status: User['status'];
  created_at: string;
}

interface SupabaseWalletRow {
  id: string;
  user_id: string;
  token_balance: number;
  penalty_points: number;
  updated_at: string;
}

interface SupabaseOrderRow {
  id: string;
  user_id: string;
  tokens_count: number;
  amount_cents: number;
  status: Order['status'];
  created_at: string;
}

interface SupabasePaymentRow {
  id: string;
  order_id: string;
  gateway_payment_id: string;
  method: PaymentMethod;
  amount_cents: number;
  status: Payment['status'];
  paid_at: string | null;
  created_at: string;
}

function compareTimestampsDesc(firstIso: string, secondIso: string): number {
  const firstTime = Date.parse(firstIso);
  const secondTime = Date.parse(secondIso);

  if (Number.isNaN(firstTime) && Number.isNaN(secondTime)) {
    return 0;
  }
  if (Number.isNaN(firstTime)) {
    return 1;
  }
  if (Number.isNaN(secondTime)) {
    return -1;
  }

  return secondTime - firstTime;
}

function isValidTokensCount(tokensCount: number): boolean {
  return (
    Number.isInteger(tokensCount) &&
    tokensCount >= MIN_TOKENS_PER_ORDER &&
    tokensCount <= MAX_TOKENS_PER_ORDER
  );
}

/** Manages wallet data and statement filtering; payment mutations are unavailable in this stage. */
@Injectable({ providedIn: 'root' })
export class WalletService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly restUrl = inject(SUPABASE_REST_URL).replace(/\/+$/, '');

  private loadedUserId: string | null = null;

  private readonly _user = signal<User | null>(null);
  private readonly _wallet = signal<Wallet | null>(null);
  private readonly _orders = signal<Order[]>([]);
  private readonly _payments = signal<Payment[]>([]);
  private readonly _statementFilter = signal<StatementFilter>('ALL');
  private readonly _draftTokensCount = signal<number | null>(null);
  private readonly _activeOrderId = signal<string | null>(null);
  private readonly _activePaymentId = signal<string | null>(null);
  private readonly _loading = signal<boolean>(false);
  private readonly _error = signal<string | null>(null);

  readonly user = this._user.asReadonly();
  readonly wallet = this._wallet.asReadonly();
  readonly orders = this._orders.asReadonly();
  readonly payments = this._payments.asReadonly();
  readonly statementFilter = this._statementFilter.asReadonly();
  readonly draftTokensCount = this._draftTokensCount.asReadonly();
  readonly activeOrderId = this._activeOrderId.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  constructor() {
    effect(() => {
      const sessionUserId = this.getAuthenticatedUserId();
      if (!sessionUserId || (this.loadedUserId !== null && this.loadedUserId !== sessionUserId)) {
        this.clearWalletState();
      }
    });
  }

  readonly isAccountBlocked = computed<boolean>(() => {
    const status = this._user()?.status;
    return status === 'SUSPENDED' || status === 'BANNED';
  });

  readonly accountBlockMessage = computed<string | null>(() => {
    const status = this._user()?.status;
    if (status === 'SUSPENDED') {
      return 'Sua conta está suspensa e não pode realizar compras de fichas.';
    }
    if (status === 'BANNED') {
      return 'Sua conta está banida e não pode realizar compras de fichas.';
    }
    return null;
  });

  readonly walletBalanceCents = computed<number>(() => {
    const currentWallet = this._wallet();
    return currentWallet ? tokensToAmountCents(currentWallet.tokenBalance) : 0;
  });

  readonly draftAmountCents = computed<number>(() => {
    const tokensCount = this._draftTokensCount();
    return tokensCount === null ? 0 : tokensToAmountCents(tokensCount);
  });

  readonly transactions = computed<WalletTransaction[]>(() => {
    const paymentsByOrder = new Map<string, Payment[]>();

    for (const payment of this._payments()) {
      const existing = paymentsByOrder.get(payment.orderId);
      if (existing) {
        existing.push(payment);
      } else {
        paymentsByOrder.set(payment.orderId, [payment]);
      }
    }

    const sortedOrders = [...this._orders()].sort((first, second) =>
      compareTimestampsDesc(first.createdAt, second.createdAt),
    );

    return sortedOrders.map((order) => {
      const orderPayments = [...(paymentsByOrder.get(order.id) ?? [])].sort((first, second) =>
        compareTimestampsDesc(first.createdAt, second.createdAt),
      );

      return {
        order,
        payments: orderPayments,
        latestPayment: orderPayments[0] ?? null,
      };
    });
  });

  readonly filteredTransactions = computed<WalletTransaction[]>(() => {
    const allTransactions = this.transactions();
    const filter = this._statementFilter();

    switch (filter) {
      case 'ALL':
        return allTransactions;
      case 'COMPLETED':
        return allTransactions.filter((tx) => tx.order.status === 'COMPLETED');
      case 'PENDING':
        return allTransactions.filter((tx) => tx.order.status === 'PENDING');
      case 'FAILED_OR_CANCELLED':
        return allTransactions.filter(
          (tx) =>
            tx.order.status === 'CANCELLED' ||
            (tx.order.status !== 'COMPLETED' && tx.latestPayment?.status === 'FAILED'),
        );
    }
  });

  readonly activeOrder = computed<Order | null>(() => {
    const activeId = this._activeOrderId();
    if (!activeId) {
      return null;
    }

    return this._orders().find((order) => order.id === activeId) ?? null;
  });

  readonly activePayment = computed<Payment | null>(() => {
    const activePaymentId = this._activePaymentId();
    const activeOrderId = this._activeOrderId();

    if (activePaymentId) {
      const matched = this._payments().find((payment) => payment.id === activePaymentId);
      if (matched && (!activeOrderId || matched.orderId === activeOrderId)) {
        return matched;
      }
    }

    if (!activeOrderId) {
      return null;
    }

    return this.transactions().find((tx) => tx.order.id === activeOrderId)?.latestPayment ?? null;
  });

  setStatementFilter(filter: StatementFilter): void {
    this._statementFilter.set(filter);
  }

  setDraftTokensCount(tokensCount: number | null): void {
    if (tokensCount === null || !isValidTokensCount(tokensCount)) {
      this._draftTokensCount.set(null);
      return;
    }

    this._draftTokensCount.set(tokensCount);
    // A new purchase must never reuse an Order from a previous one (retry is selectActiveOrder AFTER the draft).
    this._activeOrderId.set(null);
    this._activePaymentId.set(null);
  }

  selectActiveOrder(orderId: string | null): void {
    this._activeOrderId.set(orderId);
    this._activePaymentId.set(null);
  }

  clearError(): void {
    this._error.set(null);
  }

  /** Loads the authenticated user's wallet data using Supabase RLS without mutating state on error. */
  async loadWalletData(): Promise<void> {
    const userId = this.requireAuthenticatedUserId();
    if (!userId) {
      this._loading.set(false);
      return;
    }

    if (this.loadedUserId !== null && this.loadedUserId !== userId) {
      this.clearWalletState();
    }

    this._loading.set(true);
    this._error.set(null);

    try {
      const encodedUserId = encodeURIComponent(userId);
      const [users, wallets, orders] = await firstValueFrom(
        forkJoin([
          this.http.get<SupabaseUserRow[]>(
            `${this.restUrl}/users?id=eq.${encodedUserId}&select=id,email,name,role,status,created_at&limit=1`,
          ),
          this.http.get<SupabaseWalletRow[]>(
            `${this.restUrl}/wallets?user_id=eq.${encodedUserId}&select=id,user_id,token_balance,penalty_points,updated_at&limit=1`,
          ),
          this.http.get<SupabaseOrderRow[]>(
            `${this.restUrl}/orders?user_id=eq.${encodedUserId}&select=id,user_id,tokens_count,amount_cents,status,created_at`,
          ),
        ]),
      );
      const orderIds = orders.map((order) => encodeURIComponent(order.id));
      const paymentRows = orderIds.length
        ? await firstValueFrom(
            this.http.get<SupabasePaymentRow[]>(
              `${this.restUrl}/payments?order_id=in.(${orderIds.join(',')})&select=id,order_id,gateway_payment_id,method,amount_cents,status,paid_at,created_at`,
            ),
          )
        : [];

      if (this.getAuthenticatedUserId() !== userId) {
        this.clearWalletState();
        if (!this.getAuthenticatedUserId()) {
          this._error.set(UNAUTHENTICATED_ERROR);
        }
        return;
      }

      const userRow = users[0];
      if (!userRow) {
        throw new HttpErrorResponse({ status: 404, statusText: 'Not Found' });
      }

      const user = this.fromSupabaseUser(userRow);
      const userOrders = orders.map((order) => this.fromSupabaseOrder(order));
      const userOrderIds = new Set(userOrders.map((order) => order.id));
      const userPayments = paymentRows
        .map((payment) => this.fromSupabasePayment(payment))
        .filter((payment) => userOrderIds.has(payment.orderId));
      const userWallet = wallets[0] ? this.fromSupabaseWallet(wallets[0]) : null;

      this.loadedUserId = userId;
      this._user.set(user);
      this._wallet.set(userWallet);
      this._orders.set(userOrders);
      this._payments.set(userPayments);

      if (!userWallet) {
        this._error.set('Carteira não encontrada para este usuário.');
      }
    } catch (err: unknown) {
      if (!this.getAuthenticatedUserId()) {
        this.clearWalletState();
        this._error.set(UNAUTHENTICATED_ERROR);
        return;
      }

      this._error.set(
        this.formatNetworkError(
          err,
          'Não foi possível carregar os dados da carteira. Tente novamente.',
        ),
      );
    } finally {
      this._loading.set(false);
    }
  }

  /** Validates an order request, then reports that payment operations are unavailable in this stage. */
  async createOrderAndPayment(
    tokensCount: number,
    _method: PaymentMethod,
  ): Promise<WalletTransaction | null> {
    if (!this.requireAuthenticatedUserId()) {
      return null;
    }
    if (this.accountBlockMessage()) {
      this._error.set(this.accountBlockMessage());
      return null;
    }
    if (!isValidTokensCount(tokensCount)) {
      this._error.set(
        `Informe uma quantidade inteira entre ${MIN_TOKENS_PER_ORDER} e ${MAX_TOKENS_PER_ORDER} fichas.`,
      );
      return null;
    }

    this._error.set(PAYMENT_UNAVAILABLE_ERROR);
    return null;
  }

  /** Reports that payment retries are unavailable in this stage without making a write request. */
  async createPaymentForOrder(orderId: string, _method: PaymentMethod): Promise<Payment | null> {
    if (!this.requireAuthenticatedUserId()) {
      return null;
    }

    const blockMessage = this.accountBlockMessage();
    if (blockMessage) {
      this._error.set(blockMessage);
      return null;
    }

    const existingOrder = this._orders().find((order) => order.id === orderId);
    if (!existingOrder) {
      this._error.set('Pedido não encontrado para nova tentativa de pagamento.');
      return null;
    }

    if (existingOrder.status !== 'PENDING') {
      this._error.set('Apenas pedidos pendentes podem receber uma nova tentativa de pagamento.');
      return null;
    }

    if (!isValidTokensCount(existingOrder.tokensCount)) {
      this._error.set('Quantidade de fichas do pedido é inválida.');
      return null;
    }

    this._error.set(PAYMENT_UNAVAILABLE_ERROR);
    return null;
  }

  /** Reports that payment confirmation is unavailable without changing payment or wallet state. */
  async confirmPayment(paymentId: string): Promise<boolean> {
    if (!this.requireAuthenticatedUserId()) {
      return false;
    }

    const blockMessage = this.accountBlockMessage();
    if (blockMessage) {
      this._error.set(blockMessage);
      return false;
    }

    const payment = this._payments().find((item) => item.id === paymentId);
    const order = payment ? this._orders().find((item) => item.id === payment.orderId) : undefined;
    const wallet = this._wallet();

    if (!payment || !order) {
      this._error.set('Pagamento não encontrado para confirmação.');
      return false;
    }
    if (order.status !== 'PENDING') {
      this._error.set('Apenas pedidos pendentes aceitam confirmação de pagamento.');
      return false;
    }
    if (payment.status !== 'PENDING') {
      this._error.set('Apenas pagamentos pendentes podem ser confirmados.');
      return false;
    }
    if (!wallet) {
      this._error.set('Carteira não encontrada para este usuário.');
      return false;
    }

    this._error.set(PAYMENT_UNAVAILABLE_ERROR);
    return false;
  }

  /** Reports that payment failures cannot be recorded in this stage without changing state. */
  async failPayment(paymentId: string): Promise<boolean> {
    if (!this.requireAuthenticatedUserId()) {
      return false;
    }

    const payment = this._payments().find((item) => item.id === paymentId);
    const order = payment ? this._orders().find((item) => item.id === payment.orderId) : undefined;

    if (!payment || !order) {
      this._error.set('Pagamento não encontrado.');
      return false;
    }
    if (order.status !== 'PENDING') {
      this._error.set('Apenas pedidos pendentes podem ter o pagamento marcado como falho.');
      return false;
    }
    if (payment.status !== 'PENDING') {
      this._error.set('Apenas pagamentos pendentes podem falhar.');
      return false;
    }

    this._error.set(PAYMENT_UNAVAILABLE_ERROR);
    return false;
  }

  /** Reports that order cancellation is unavailable in this stage without changing state. */
  async cancelOrder(orderId: string): Promise<boolean> {
    if (!this.requireAuthenticatedUserId()) {
      return false;
    }

    const order = this._orders().find((item) => item.id === orderId);
    if (!order) {
      this._error.set('Pedido não encontrado.');
      return false;
    }
    if (order.status !== 'PENDING') {
      this._error.set('Apenas pedidos pendentes podem ser cancelados.');
      return false;
    }

    this._error.set(PAYMENT_UNAVAILABLE_ERROR);
    return false;
  }

  private fromSupabaseUser(row: SupabaseUserRow): User {
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      status: row.status,
      createdAt: row.created_at,
    };
  }

  private fromSupabaseWallet(row: SupabaseWalletRow): Wallet {
    return {
      id: row.id,
      userId: row.user_id,
      tokenBalance: row.token_balance,
      penaltyPoints: row.penalty_points,
      updatedAt: row.updated_at,
    };
  }

  private fromSupabaseOrder(row: SupabaseOrderRow): Order {
    return {
      id: row.id,
      userId: row.user_id,
      tokensCount: row.tokens_count,
      amountCents: row.amount_cents,
      status: row.status,
      createdAt: row.created_at,
    };
  }

  private fromSupabasePayment(row: SupabasePaymentRow): Payment {
    return {
      id: row.id,
      orderId: row.order_id,
      gatewayPaymentId: row.gateway_payment_id,
      method: row.method,
      amountCents: row.amount_cents,
      status: row.status,
      paidAt: row.paid_at,
      createdAt: row.created_at,
    };
  }

  private getAuthenticatedUserId(): string | null {
    return this.authService.session()?.user?.id ?? null;
  }

  private requireAuthenticatedUserId(): string | null {
    const userId = this.getAuthenticatedUserId();
    if (!userId) {
      this.clearWalletState();
      this._error.set(UNAUTHENTICATED_ERROR);
      return null;
    }

    return userId;
  }

  private clearWalletState(): void {
    this.loadedUserId = null;
    this._user.set(null);
    this._wallet.set(null);
    this._orders.set([]);
    this._payments.set([]);
    this._activeOrderId.set(null);
    this._activePaymentId.set(null);
  }

  private formatNetworkError(err: unknown, fallbackMessage: string): string {
    if (err instanceof HttpErrorResponse && err.status === 0) {
      return 'Não foi possível conectar ao servidor da carteira. Verifique sua conexão e tente novamente.';
    }

    return fallbackMessage;
  }
}
