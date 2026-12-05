import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';

import { SUPABASE_REST_URL } from '../../../../core/supabase-rest-url.token';
import { AuthService } from '../../../../core/auth/auth.service';
import { AuthSession } from '../../../../core/models/auth.model';
import { Order, User, Wallet } from '../../models/wallet.model';
import { WalletService } from '../../services/wallet.service';
import { flushWalletLoad } from '../../testing/wallet-test-helpers';
import { PaymentMethodPage } from './payment-method.page';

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
const MSG_PAYMENT_UNAVAILABLE = 'As operações de pagamento não estão disponíveis nesta etapa.';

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

describe('PaymentMethodPage', () => {
  let httpMock: HttpTestingController;
  let service: WalletService;
  let fixture: ComponentFixture<PaymentMethodPage>;
  let element: HTMLElement;
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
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
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SUPABASE_REST_URL, useValue: API },
        { provide: AuthService, useValue: { session: session.asReadonly() } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    service = TestBed.inject(WalletService);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  afterEach(() => {
    httpMock.verify();
  });

  async function flushLoad(options: { user?: User; orders?: Order[] } = {}): Promise<void> {
    await flushWalletLoad(
      httpMock,
      API,
      AUTH_USER_ID,
      options.user ?? activeUser,
      baseWallet,
      options.orders ?? [],
      [],
    );
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();
  }

  async function render(options: { user?: User; orders?: Order[] } = {}): Promise<void> {
    fixture = TestBed.createComponent(PaymentMethodPage);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await flushLoad(options);
    await settle();
  }

  function submitButton(): HTMLButtonElement {
    return element.querySelector<HTMLButtonElement>('[data-submit]') as HTMLButtonElement;
  }

  function methodButton(method: 'PIX' | 'CREDIT_CARD'): HTMLButtonElement {
    return element.querySelector<HTMLButtonElement>(
      `[data-method="${method}"]`,
    ) as HTMLButtonElement;
  }

  async function choose(method: 'PIX' | 'CREDIT_CARD'): Promise<void> {
    methodButton(method).click();
    await settle();
  }

  it('shows the summary with quantity, unit price and total for the draft', async () => {
    service.setDraftTokensCount(8);
    await render();

    expect(element.textContent).toContain('8 fichas');
    expect(element.textContent).toContain('R$ 2,00');
    expect(element.textContent).toContain('R$ 16,00');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('starts with Pix selected and toggles the method and the button label', async () => {
    service.setDraftTokensCount(8);
    await render();

    expect(methodButton('PIX').getAttribute('aria-checked')).toBe('true');
    expect(methodButton('CREDIT_CARD').getAttribute('aria-checked')).toBe('false');
    expect(submitButton().textContent?.trim()).toBe('Confirmar e gerar Pix');

    await choose('CREDIT_CARD');
    expect(methodButton('PIX').getAttribute('aria-checked')).toBe('false');
    expect(methodButton('CREDIT_CARD').getAttribute('aria-checked')).toBe('true');
    expect(submitButton().textContent?.trim()).toBe('Continuar com cartão');

    await choose('PIX');
    expect(submitButton().textContent?.trim()).toBe('Confirmar e gerar Pix');
  });

  it('reports that Pix creation is unavailable without writing or navigating', async () => {
    service.setDraftTokensCount(8);
    await render();

    submitButton().click();
    await settle();

    expect(element.querySelector('[data-error][role="alert"]')?.textContent).toContain(
      MSG_PAYMENT_UNAVAILABLE,
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(service.wallet()?.tokenBalance).toBe(10);
    httpMock.expectNone((req) => req.method !== 'GET');
  });

  it('goes to /cofrinho/cartao with Card selected without any creation call', async () => {
    service.setDraftTokensCount(8);
    await render();
    await choose('CREDIT_CARD');

    submitButton().click();
    await settle();

    expect(navigate).toHaveBeenCalledWith(['/cofrinho/cartao']);
    httpMock.expectNone((req) => req.method === 'POST');
  });

  it('retry does not write or navigate when payment operations are unavailable', async () => {
    service.setDraftTokensCount(3);
    service.selectActiveOrder(pendingOrder.id);
    await render({ orders: [pendingOrder] });

    expect(navigate).not.toHaveBeenCalled();
    expect(element.textContent).toContain('5 fichas');
    expect(element.textContent).toContain('R$ 10,00');

    submitButton().click();
    await settle();

    expect(element.querySelector('[data-error][role="alert"]')?.textContent).toContain(
      MSG_PAYMENT_UNAVAILABLE,
    );
    expect(service.activeOrderId()).toBe('order-9');
    expect(navigate).not.toHaveBeenCalled();
    httpMock.expectNone((req) => req.method !== 'GET');
  });

  it('a new draft remains selected and is not submitted when payments are unavailable', async () => {
    const oldOrder: Order = { ...pendingOrder, id: 'order-old', tokensCount: 8, amountCents: 1600 };
    service.selectActiveOrder(oldOrder.id);
    service.setDraftTokensCount(20);
    await render({ orders: [oldOrder] });

    expect(navigate).not.toHaveBeenCalled();
    expect(element.textContent).toContain('20 fichas');
    expect(element.textContent).toContain('R$ 40,00');

    submitButton().click();
    await settle();

    expect(service.draftTokensCount()).toBe(20);
    expect(service.activeOrderId()).toBeNull();
    expect(element.querySelector('[data-error][role="alert"]')?.textContent).toContain(
      MSG_PAYMENT_UNAVAILABLE,
    );
    expect(navigate).not.toHaveBeenCalled();
    httpMock.expectNone((req) => req.method !== 'GET');
  });

  it('repeated submit attempts do not create orders or payments', async () => {
    service.setDraftTokensCount(8);
    await render();

    await fixture.componentInstance.confirm();
    submitButton().click();
    await fixture.componentInstance.confirm();
    fixture.detectChanges();
    await settle();

    expect(navigate).not.toHaveBeenCalled();
    expect(service.draftTokensCount()).toBe(8);
    expect(element.textContent).toContain('R$ 16,00');
    expect(methodButton('PIX').getAttribute('aria-checked')).toBe('true');
    expect(element.querySelector('[data-error][role="alert"]')?.textContent).toContain(
      MSG_PAYMENT_UNAVAILABLE,
    );
    httpMock.expectNone((req) => req.method !== 'GET');
  });

  it('redirects to /cofrinho/comprar without a draft and without an active order', async () => {
    await render();

    expect(navigate).toHaveBeenCalledWith(['/cofrinho/comprar']);
  });

  it('does not redirect while the wallet data is still loading', async () => {
    service.selectActiveOrder(pendingOrder.id);
    fixture = TestBed.createComponent(PaymentMethodPage);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();

    expect(navigate).not.toHaveBeenCalled();
    flushLoad({ orders: [pendingOrder] });
    await settle();

    expect(navigate).not.toHaveBeenCalled();
    expect(element.textContent).toContain('5 fichas');
  });

  it('blocked account: shows the message, disables method and button and refuses to advance', async () => {
    service.setDraftTokensCount(8);
    await render({ user: { ...activeUser, status: 'SUSPENDED' } });

    const alert = element.querySelector<HTMLElement>('[role="alert"]');
    expect(alert?.textContent).toContain(
      'Sua conta está suspensa e não pode realizar compras de fichas.',
    );
    expect(submitButton().disabled).toBe(true);
    expect(methodButton('PIX').disabled).toBe(true);
    expect(methodButton('CREDIT_CARD').disabled).toBe(true);

    await fixture.componentInstance.confirm();
    httpMock.expectNone((req) => req.method === 'POST');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('uses decorative <img> icons exported from Figma and no inline svg', async () => {
    service.setDraftTokensCount(8);
    await render();

    const images = Array.from(element.querySelectorAll('img'));
    const sources = images.map((image) => image.getAttribute('src') ?? '');
    expect(sources.some((src) => src.endsWith('ticket.svg'))).toBe(true);
    expect(sources.some((src) => src.endsWith('card.svg'))).toBe(true);
    expect(sources.some((src) => src.endsWith('bolt.svg'))).toBe(true);
    for (const image of images) {
      // The src is relative to the base href, so it must exist under apps/web/public/.
      const src = image.getAttribute('src') ?? '';
      expect(publicFileExists(src), `missing public file for ${src}`).toBe(true);
      expect(image.getAttribute('alt')).toBe('');
      expect(image.getAttribute('aria-hidden')).toBe('true');
    }
    expect(element.querySelector('svg')).toBeNull();
  });
});
