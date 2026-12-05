import {
  HttpInterceptorFn,
  HttpRequest,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';

import { SUPABASE_REST_URL } from '../../../../core/supabase-rest-url.token';
import { AuthService } from '../../../../core/auth/auth.service';
import { AuthSession } from '../../../../core/models/auth.model';
import { Order, Payment, User, Wallet } from '../../models/wallet.model';
import { WalletService } from '../../services/wallet.service';
import { flushWalletLoad } from '../../testing/wallet-test-helpers';
import { CardPaymentPage } from './card-payment.page';

const AUTH_USER_ID = 'user-42';

interface NodeProcess {
  cwd(): string;
  getBuiltinModule(name: 'fs'): { existsSync(path: string): boolean };
}

/** The spec tsconfig has no Node types, so Node's fs is reached through the process global. */
function publicFileExists(src: string): boolean {
  const nodeProcess = (globalThis as unknown as { process: NodeProcess }).process;
  const { existsSync } = nodeProcess.getBuiltinModule('fs');
  const cwd = nodeProcess.cwd().replaceAll('\\', '/');
  return [`${cwd}/public/${src}`, `${cwd}/apps/web/public/${src}`].some((path) => existsSync(path));
}

const API = 'http://api.utfgo.test/rest/v1';
const MSG_PAYMENT_UNAVAILABLE =
  'As opera\u00e7\u00f5es de pagamento n\u00e3o est\u00e3o dispon\u00edveis nesta etapa.';

// Bait values (RNF06): they must never leave the component.
const BAIT_NUMBER = '4111111111111111';
const BAIT_CVV = '123';
const BAIT_EXPIRY = '11/26';
const BAIT_HOLDER = 'MARIA TESTE';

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
  id: 'order-9',
  userId: AUTH_USER_ID,
  tokensCount: 5,
  amountCents: 1000,
  status: 'PENDING',
  createdAt: '2026-10-11T10:00:00.000Z',
};

const cardPayment: Payment = {
  id: 'pay-1',
  orderId: 'order-9',
  gatewayPaymentId: 'mp-card-1-abc',
  method: 'CREDIT_CARD',
  amountCents: 1000,
  status: 'PENDING',
  paidAt: null,
  createdAt: '2026-10-11T10:00:01.000Z',
};

interface RenderOptions {
  user?: User;
  orders?: Order[];
  payments?: Payment[];
  /** Order selected as active (retry); null means none. Defaults to the PENDING order. */
  activeOrderId?: string | null;
  /** Draft quantity of a new purchase (cleared active order, as in the real flow). */
  draft?: number | null;
}

interface CapturedRequest {
  method: string;
  url: string;
  body: string;
  headers: string;
}

describe('CardPaymentPage', () => {
  let httpMock: HttpTestingController;
  let service: WalletService;
  let fixture: ComponentFixture<CardPaymentPage>;
  let element: HTMLElement;
  let navigate: ReturnType<typeof vi.spyOn>;
  let captured: CapturedRequest[];

  beforeEach(() => {
    captured = [];
    const capture: HttpInterceptorFn = (req: HttpRequest<unknown>, next) => {
      captured.push({
        method: req.method,
        url: req.urlWithParams,
        body: JSON.stringify(req.body ?? null),
        headers: req.headers
          .keys()
          .map((key) => `${key}=${req.headers.get(key)}`)
          .join(';'),
      });
      return next(req);
    };

    const session = signal<AuthSession | null>({
      token: 'jwt-token',
      user: {
        id: AUTH_USER_ID,
        name: 'Caio',
        email: 'caio@alunos.utfpr.edu.br',
        campus: 'Curitiba',
        role: 'PASSENGER',
        status: 'ACTIVE',
      },
    });

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([capture])),
        provideHttpClientTesting(),
        { provide: SUPABASE_REST_URL, useValue: API },
        { provide: AuthService, useValue: { session: session.asReadonly() } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    service = TestBed.inject(WalletService);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    // Only Date is frozen (promises and timers stay real): today is 2026-11-21.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 21, 12, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    httpMock.verify();
  });

  async function tick(): Promise<void> {
    for (let i = 0; i < 5; i++) {
      await Promise.resolve();
    }
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    await tick();
    fixture.detectChanges();
  }

  /** Loads the wallet into the real service (as the previous page did) and opens the page. */
  async function render(options: RenderOptions = {}): Promise<void> {
    if (options.draft !== undefined && options.draft !== null) {
      service.setDraftTokensCount(options.draft);
    }
    const activeOrderId =
      options.activeOrderId === undefined
        ? options.draft === undefined || options.draft === null
          ? 'order-9'
          : null
        : options.activeOrderId;
    if (activeOrderId !== null) {
      service.selectActiveOrder(activeOrderId);
    }

    const load = service.loadWalletData();
    await flushWalletLoad(
      httpMock,
      API,
      AUTH_USER_ID,
      options.user ?? activeUser,
      baseWallet,
      options.orders ?? [pendingOrder],
      options.payments ?? [cardPayment],
    );
    await load;
    captured.length = 0;

    fixture = TestBed.createComponent(CardPaymentPage);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await tick();
    fixture.detectChanges();
  }

  function one<T extends HTMLElement>(selector: string): T {
    return element.querySelector<T>(selector) as T;
  }

  const payButton = () => one<HTMLButtonElement>('[data-pay]');

  type Field = 'holder' | 'number' | 'expiry' | 'cvv';
  const input = (field: Field) => one<HTMLInputElement>(`#card-${field}`);
  const fieldError = (field: Field) =>
    element.querySelector<HTMLElement>(`[data-field-error="${field}"]`);

  function type(field: Field, value: string): void {
    const control = input(field);
    control.value = value;
    control.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function leave(field: Field): void {
    input(field).dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  }

  function fillValid(): void {
    type('holder', BAIT_HOLDER);
    type('number', BAIT_NUMBER);
    type('expiry', BAIT_EXPIRY);
    type('cvv', BAIT_CVV);
  }

  describe('opening', () => {
    it('starts clean: no values, no errors, no red, Pay disabled', async () => {
      await render();

      for (const field of ['holder', 'number', 'expiry', 'cvv'] as const) {
        expect(input(field).value).toBe('');
        expect(fieldError(field)).toBeNull();
        expect(input(field).getAttribute('aria-invalid')).toBeNull();
        expect(input(field).className).not.toContain('border-danger');
      }
      expect(element.querySelector('[role="alert"]')).toBeNull();
      expect(payButton().disabled).toBe(true);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('keeps order and payment creation unavailable for a new draft', async () => {
      await render({ draft: 5, orders: [], payments: [] });

      expect(element.querySelector('[data-error][role="alert"]')?.textContent).toContain(
        MSG_PAYMENT_UNAVAILABLE,
      );
      expect(payButton().disabled).toBe(true);
      expect(navigate).not.toHaveBeenCalled();
      httpMock.expectNone((req) => req.method !== 'GET');
    });

    it('does not create a card payment for an existing pending order', async () => {
      await render({ orders: [pendingOrder], payments: [] });

      expect(element.querySelector('[data-error][role="alert"]')?.textContent).toContain(
        MSG_PAYMENT_UNAVAILABLE,
      );
      expect(navigate).not.toHaveBeenCalled();
      httpMock.expectNone((req) => req.method !== 'GET');
    });

    it('reuses an existing pending card payment without a request', async () => {
      await render();

      expect(element.querySelector('[data-error][role="alert"]')).toBeNull();
      expect(payButton().disabled).toBe(true);
      httpMock.expectNone((req) => req.method !== 'GET');
    });

    it('without draft and without active order redirects to /cofrinho/comprar', async () => {
      await render({ activeOrderId: null, orders: [], payments: [] });

      expect(navigate).toHaveBeenCalledWith(['/cofrinho/comprar']);
      httpMock.expectNone((req) => req.method !== 'GET');
    });

    it('with an active order that is not PENDING redirects to /cofrinho', async () => {
      await render({ orders: [{ ...pendingOrder, status: 'COMPLETED' }] });

      expect(navigate).toHaveBeenCalledWith(['/cofrinho']);
      httpMock.expectNone((req) => req.method !== 'GET');
    });
  });

  describe('validation messages (Reactive Forms, spec table)', () => {
    interface Case {
      field: Field;
      value: string;
      message: string | null;
    }

    const cases: Case[] = [
      { field: 'holder', value: '', message: 'Informe o nome do titular, como está no cartão.' },
      { field: 'holder', value: '   ', message: 'Informe o nome do titular, como está no cartão.' },
      { field: 'holder', value: 'MARIA TESTE', message: null },
      { field: 'number', value: '', message: 'Informe o número do cartão.' },
      { field: 'number', value: '4111a11111111111', message: 'Digite apenas números.' },
      { field: 'number', value: '4111 1111', message: 'O número do cartão deve ter 16 dígitos.' },
      {
        field: 'number',
        value: '41111111111111111',
        message: 'O número do cartão deve ter 16 dígitos.',
      },
      { field: 'number', value: '4111111111111111', message: null },
      { field: 'number', value: '4111 1111 1111 1111', message: null },
      { field: 'number', value: '4111-1111-1111-1111', message: null },
      { field: 'expiry', value: '', message: 'Informe a validade do cartão.' },
      { field: 'expiry', value: '1126', message: 'Use o formato MM/AA, por exemplo 08/29.' },
      { field: 'expiry', value: '1/26', message: 'Use o formato MM/AA, por exemplo 08/29.' },
      { field: 'expiry', value: '11-26', message: 'Use o formato MM/AA, por exemplo 08/29.' },
      { field: 'expiry', value: '13/29', message: 'Mês inválido. Use de 01 a 12.' },
      { field: 'expiry', value: '00/29', message: 'Mês inválido. Use de 01 a 12.' },
      { field: 'expiry', value: '10/26', message: 'Este cartão está vencido.' },
      { field: 'expiry', value: '12/25', message: 'Este cartão está vencido.' },
      { field: 'expiry', value: '11/26', message: null },
      { field: 'expiry', value: '12/26', message: null },
      { field: 'expiry', value: '08/29', message: null },
      { field: 'cvv', value: '', message: 'Informe o código de segurança (CVV).' },
      { field: 'cvv', value: '12a', message: 'Digite apenas números.' },
      { field: 'cvv', value: '12', message: 'O CVV deve ter 3 ou 4 dígitos.' },
      { field: 'cvv', value: '12345', message: 'O CVV deve ter 3 ou 4 dígitos.' },
      { field: 'cvv', value: '123', message: null },
      { field: 'cvv', value: '1234', message: null },
    ];

    for (const { field, value, message } of cases) {
      it(`${field} "${value}" -> ${message ?? 'valid'}`, async () => {
        await render();

        if (value !== '') {
          type(field, value);
        }
        leave(field);

        const error = fieldError(field);
        if (message === null) {
          expect(error).toBeNull();
          expect(input(field).getAttribute('aria-invalid')).toBeNull();
          expect(input(field).className).not.toContain('border-danger');
        } else {
          expect(error?.textContent?.trim()).toBe(message);
          expect(error?.getAttribute('role')).toBe('alert');
          expect(error?.className).toContain('text-danger');
          expect(error?.className).toContain('bg-danger-surface');
          expect(input(field).getAttribute('aria-invalid')).toBe('true');
          expect(input(field).className).toContain('border-danger');
        }
      });
    }

    it('shows the error right after typing, before leaving the field', async () => {
      await render();

      type('number', '4111a');

      expect(fieldError('number')?.textContent?.trim()).toBe('Digite apenas números.');
    });

    it('does not show an error on a field that was never touched', async () => {
      await render();

      type('holder', BAIT_HOLDER);
      leave('holder');

      expect(fieldError('number')).toBeNull();
      expect(fieldError('expiry')).toBeNull();
      expect(fieldError('cvv')).toBeNull();
    });

    it('shows each empty-field error when leaving the fields in sequence, without typing', async () => {
      await render();

      leave('holder');
      expect(fieldError('holder')?.textContent?.trim()).toBe(
        'Informe o nome do titular, como está no cartão.',
      );

      leave('number');
      expect(fieldError('number')?.textContent?.trim()).toBe('Informe o número do cartão.');

      leave('expiry');
      expect(fieldError('expiry')?.textContent?.trim()).toBe('Informe a validade do cartão.');

      leave('cvv');
      expect(fieldError('cvv')?.textContent?.trim()).toBe('Informe o código de segurança (CVV).');

      expect(fieldError('holder')).not.toBeNull();
      expect(fieldError('number')).not.toBeNull();
      expect(fieldError('expiry')).not.toBeNull();
      expect(fieldError('cvv')).not.toBeNull();
    });

    it('keeps an untouched field without error while other fields were touched', async () => {
      await render();

      leave('holder');
      leave('number');

      expect(fieldError('holder')).not.toBeNull();
      expect(fieldError('number')).not.toBeNull();
      expect(fieldError('expiry')).toBeNull();
      expect(fieldError('cvv')).toBeNull();
    });

    it('the month of the expiry date is still valid until its last day (frozen 2026-11-21)', async () => {
      await render();
      vi.setSystemTime(new Date(2026, 10, 30, 23, 59, 0));

      type('expiry', '11/26');
      leave('expiry');
      expect(fieldError('expiry')).toBeNull();

      vi.setSystemTime(new Date(2026, 11, 1, 0, 0, 0));
      type('expiry', '11/26');
      expect(fieldError('expiry')?.textContent?.trim()).toBe('Este cartão está vencido.');
    });

    it('has labels bound to the inputs, autocomplete tokens, numeric keyboard and type text', async () => {
      await render();

      const expected: Record<Field, { autocomplete: string; inputmode: string | null }> = {
        holder: { autocomplete: 'cc-name', inputmode: null },
        number: { autocomplete: 'cc-number', inputmode: 'numeric' },
        expiry: { autocomplete: 'cc-exp', inputmode: 'numeric' },
        cvv: { autocomplete: 'cc-csc', inputmode: 'numeric' },
      };
      for (const field of ['holder', 'number', 'expiry', 'cvv'] as const) {
        expect(input(field).getAttribute('type')).toBe('text');
        expect(input(field).getAttribute('autocomplete')).toBe(expected[field].autocomplete);
        expect(input(field).getAttribute('inputmode')).toBe(expected[field].inputmode);
        expect(element.querySelector(`label[for="card-${field}"]`)).not.toBeNull();
      }
    });
  });

  describe('pay', () => {
    it('shows the order summary and keeps Pay disabled while the form is invalid', async () => {
      await render();

      expect(payButton().textContent).toContain('Pagar R$ 10,00');
      expect(element.textContent).toContain('5 fichas');
      expect(payButton().disabled).toBe(true);
      httpMock.expectNone((req) => req.method !== 'GET');
    });

    it('valid card data is not sent when payment confirmation is unavailable', async () => {
      await render();
      fillValid();

      await fixture.componentInstance.pay();
      await settle();

      expect(element.querySelector('[data-error][role="alert"]')?.textContent).toContain(
        MSG_PAYMENT_UNAVAILABLE,
      );
      expect(input('number').value).toBe(BAIT_NUMBER);
      expect(input('cvv').value).toBe(BAIT_CVV);
      expect(navigate).not.toHaveBeenCalled();
      expect(service.wallet()?.tokenBalance).toBe(10);
      httpMock.expectNone((req) => req.method !== 'GET');
    });
  });

  describe('refuse (sandbox) and cancel', () => {
    it('keeps the sandbox explanation and the cancel styling', async () => {
      await render();

      expect(one('[data-sandbox]').textContent).toContain('Ambiente de teste (sandbox)');
      expect(one('[data-sandbox]').className).toContain('border-dashed');
      expect(one('[data-cancel]').className).not.toContain('bg-danger');
      httpMock.expectNone((req) => req.method !== 'GET');
    });

    it('reports refusal and cancellation unavailable without writing or navigating', async () => {
      await render();

      await fixture.componentInstance.simulateRefusal();
      await settle();
      expect(element.querySelector('[data-error][role="alert"]')?.textContent).toContain(
        MSG_PAYMENT_UNAVAILABLE,
      );
      await fixture.componentInstance.cancel();
      await settle();

      expect(element.querySelector('[data-error][role="alert"]')?.textContent).toContain(
        MSG_PAYMENT_UNAVAILABLE,
      );
      expect(service.orders()[0].status).toBe('PENDING');
      expect(service.payments()[0].status).toBe('PENDING');
      expect(navigate).not.toHaveBeenCalled();
      httpMock.expectNone((req) => req.method !== 'GET');
    });
  });

  describe('privacy (RNF06)', () => {
    it('card fields never leave the page when payment mutations are unavailable', async () => {
      await render();
      fillValid();
      await fixture.componentInstance.pay();
      await fixture.componentInstance.simulateRefusal();
      await fixture.componentInstance.cancel();

      const text = JSON.stringify({
        captured,
        navigation: navigate.mock.calls,
        localStorage: { ...localStorage },
        sessionStorage: { ...sessionStorage },
      });
      expect(text).not.toContain(BAIT_NUMBER);
      expect(text).not.toContain(BAIT_CVV);
      expect(text).not.toContain(BAIT_EXPIRY);
      expect(text).not.toContain(BAIT_HOLDER);
      httpMock.expectNone((req) => req.method !== 'GET');
    });
  });

  describe('blocked account', () => {
    it('shows the block message, disables Pay even with a valid form and refuses to pay', async () => {
      await render({ user: { ...activeUser, status: 'SUSPENDED' } });
      fillValid();

      expect(element.querySelector('[data-account-blocked][role="alert"]')?.textContent).toContain(
        'Sua conta está suspensa e não pode realizar compras de fichas.',
      );
      expect(payButton().disabled).toBe(true);

      await fixture.componentInstance.pay();
      httpMock.expectNone((req) => req.method === 'PATCH');
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('assets', () => {
    it('uses the decorative icons/card.svg that exists in public/ and no inline svg', async () => {
      await render();

      const images = Array.from(element.querySelectorAll('img'));
      const sources = images.map((image) => image.getAttribute('src') ?? '');
      expect(sources).toContain('icons/card.svg');
      for (const image of images) {
        const src = image.getAttribute('src') ?? '';
        expect(publicFileExists(src), `missing public file for ${src}`).toBe(true);
        expect(image.getAttribute('alt')).toBe('');
        expect(image.getAttribute('aria-hidden')).toBe('true');
      }
      expect(element.querySelector('svg')).toBeNull();
    });
  });
});
