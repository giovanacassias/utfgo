import { HttpTestingController } from '@angular/common/http/testing';
import { Order, Payment, User, Wallet } from '../models/wallet.model';

export async function flushWalletLoad(
  httpMock: HttpTestingController,
  restUrl: string,
  userId: string,
  user: User,
  wallet: Wallet,
  orders: Order[],
  payments: Payment[],
): Promise<void> {
  const encodedUserId = encodeURIComponent(userId);

  httpMock
    .expectOne(
      `${restUrl}/users?id=eq.${encodedUserId}&select=id,email,name,role,status,created_at&limit=1`,
    )
    .flush([{
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      status: user.status,
      created_at: user.createdAt,
    }]);
  httpMock
    .expectOne(
      `${restUrl}/wallets?user_id=eq.${encodedUserId}&select=id,user_id,token_balance,penalty_points,updated_at&limit=1`,
    )
    .flush([{
      id: wallet.id,
      user_id: wallet.userId,
      token_balance: wallet.tokenBalance,
      penalty_points: wallet.penaltyPoints,
      updated_at: wallet.updatedAt,
    }]);
  httpMock
    .expectOne(
      `${restUrl}/orders?user_id=eq.${encodedUserId}&select=id,user_id,tokens_count,amount_cents,status,created_at`,
    )
    .flush(orders.map((order) => ({
      id: order.id,
      user_id: order.userId,
      tokens_count: order.tokensCount,
      amount_cents: order.amountCents,
      status: order.status,
      created_at: order.createdAt,
    })));

  if (orders.length > 0) {
    await Promise.resolve();
    const orderIds = orders.map((order) => encodeURIComponent(order.id)).join(',');
    httpMock
      .expectOne(
        `${restUrl}/payments?order_id=in.(${orderIds})&select=id,order_id,gateway_payment_id,method,amount_cents,status,paid_at,created_at`,
      )
      .flush(payments.map((payment) => ({
        id: payment.id,
        order_id: payment.orderId,
        gateway_payment_id: payment.gatewayPaymentId,
        method: payment.method,
        amount_cents: payment.amountCents,
        status: payment.status,
        paid_at: payment.paidAt,
        created_at: payment.createdAt,
      })));
  }
}
