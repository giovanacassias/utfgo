import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';

import { SUPABASE_REST_URL } from '../../../../core/supabase-rest-url.token';
import { AuthService } from '../../../../core/auth/auth.service';
import { AuthSession } from '../../../../core/models/auth.model';
import { buildPixCopyPasteCode, Order, Payment, User, Wallet } from '../../models/wallet.model';
import { WalletService } from '../../services/wallet.service';
import { flushWalletLoad } from '../../testing/wallet-test-helpers';
import { PixPaymentPage } from './pix-payment.page';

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
const MSG_COPY_FAIL = 'Não foi possível copiar. Selecione o código e copie manualmente.';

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

const pendingPayment: Payment = {
  id: 'pay-1',
  orderId: 'order-9',
  gatewayPaymentId: 'mp-pix-1-abc',
  method: 'PIX',
  amountCents: 1000,
  status: 'PENDING',
  paidAt: null,
  createdAt: '2026-10-11T10:00:01.000Z',
};

interface RenderOptions {
  user?: User;
  orders?: Order[];
  payments?: Payment[];
  activeOrderId?: string | null;
}

describe('PixPaymentPage', () => {
  let httpMock: HttpTestingController;
  let service: WalletService;
  let fixture: ComponentFixture<PixPaymentPage>;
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
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'clipboard');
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

  /** Loads the wallet data into the real service (as the previous page did), then renders. */
  async function render(options: RenderOptions = {}): Promise<void> {
    const activeOrderId = options.activeOrderId === undefined ? 'order-9' : options.activeOrderId;
    service.selectActiveOrder(activeOrderId);

    const load = service.loadWalletData();
    await flushWalletLoad(
      httpMock,
      API,
      AUTH_USER_ID,
      options.user ?? activeUser,
      baseWallet,
      options.orders ?? [pendingOrder],
      options.payments ?? [pendingPayment],
    );
    await load;

    fixture = TestBed.createComponent(PixPaymentPage);
    element = fixture.nativeElement as HTMLElement;
    await settle();
  }

  function one<T extends HTMLElement>(selector: string): T {
    return element.querySelector<T>(selector) as T;
  }

  const approveMobile = () => one<HTMLButtonElement>('[data-approve="mobile"]');
  const approveDesktop = () => one<HTMLButtonElement>('[data-approve="desktop"]');
  const failButton = () => one<HTMLButtonElement>('[data-fail]');
  const cancelButton = () => one<HTMLButtonElement>('[data-cancel]');
  const copyButton = () => one<HTMLButtonElement>('[data-copy]');
  const copyStatus = () => one<HTMLElement>('[data-copy-status]');

  function stubClipboard(writeText: (text: string) => Promise<void>): void {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  }

  it('shows the AGUARDANDO PAGAMENTO label at both sizes, the Pix label and the 3 steps', async () => {
    await render();

    const badges = Array.from(element.querySelectorAll('[data-waiting-badge]'));
    expect(badges.length).toBe(2);
    for (const badge of badges) {
      expect(badge.textContent?.trim()).toBe('AGUARDANDO PAGAMENTO');
      expect(badge.className).toContain('bg-warning-surface');
      expect(badge.className).not.toContain('text-white');
    }
    expect(element.textContent).toContain('PAGAMENTO VIA PIX');
    expect(element.textContent).toContain('Tudo pronto! Agora é só realizar o pagamento');
    expect(element.textContent).toContain('Código Pix Copia e Cola');
    expect(element.querySelectorAll('[data-step]').length).toBe(3);
    expect(element.textContent).toContain('Abra o app do banco desejado e selecione a área Pix');
    expect(element.textContent).toContain('Confirme o pagamento. Suas fichas ficarão disponíveis');
    expect(element.textContent).toContain('R$ 10,00');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows a Pix code derived from the gatewayPaymentId and the amount', async () => {
    await render();

    const expected = buildPixCopyPasteCode('mp-pix-1-abc', 1000);
    expect(element.querySelector('[data-pix-code]')?.textContent?.trim()).toBe(expected);
    expect(expected).toContain('mp-pix-1-abc');
    expect(expected).toContain('10.00');
  });

  it('copies the code: shows "Código copiado!" in a status region and returns to normal after 2s', async () => {
    await render();
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);
    vi.useFakeTimers();

    expect(copyButton().textContent).toContain('Copiar código Pix');
    copyButton().click();
    await tick();
    fixture.detectChanges();

    expect(writeText).toHaveBeenCalledWith(buildPixCopyPasteCode('mp-pix-1-abc', 1000));
    expect(copyButton().textContent).toContain('Código copiado!');
    expect(copyStatus().getAttribute('role')).toBe('status');
    expect(copyStatus().textContent).toContain('Código copiado!');

    vi.advanceTimersByTime(2000);
    fixture.detectChanges();

    expect(copyButton().textContent).toContain('Copiar código Pix');
    expect(copyButton().textContent).not.toContain('Código copiado!');
    expect(copyStatus().textContent?.trim()).toBe('');
  });

  it('clears the copy timer when the component is destroyed', async () => {
    await render();
    stubClipboard(vi.fn().mockResolvedValue(undefined));
    vi.useFakeTimers();

    const setSpy = vi.spyOn(globalThis, 'setTimeout');
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
    copyButton().click();
    await tick();
    const copyTimerCall = setSpy.mock.calls.find((call) => call[1] === 2000);
    expect(copyTimerCall).toBeDefined();
    const handle = setSpy.mock.results[setSpy.mock.calls.indexOf(copyTimerCall!)].value;
    clearSpy.mockClear();

    fixture.destroy();

    expect(clearSpy).toHaveBeenCalledWith(handle);
  });

  it('copy failure (rejected promise): shows the manual-copy message and keeps the code selectable', async () => {
    await render();
    stubClipboard(vi.fn().mockRejectedValue(new Error('denied')));

    copyButton().click();
    await tick();
    fixture.detectChanges();

    expect(copyStatus().textContent).toContain(MSG_COPY_FAIL);
    expect(copyButton().textContent).toContain('Copiar código Pix');
    const code = one('[data-pix-code]');
    expect(code.textContent?.trim()).toBe(buildPixCopyPasteCode('mp-pix-1-abc', 1000));
    expect(code.className).not.toContain('select-none');
  });

  it('copy failure (clipboard unavailable): shows the manual-copy message', async () => {
    await render();
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });

    copyButton().click();
    await tick();
    fixture.detectChanges();

    expect(copyStatus().textContent).toContain(MSG_COPY_FAIL);
  });

  it('payment mutations report unavailable without writing or navigating', async () => {
    await render();

    approveMobile().click();
    await settle();
    expect(element.querySelector('[data-error][role="alert"]')?.textContent).toContain(
      MSG_PAYMENT_UNAVAILABLE,
    );
    expect(navigate).not.toHaveBeenCalled();

    failButton().click();
    await settle();
    cancelButton().click();
    await settle();

    expect(element.querySelector('[data-error][role="alert"]')?.textContent).toContain(
      MSG_PAYMENT_UNAVAILABLE,
    );
    expect(service.wallet()?.tokenBalance).toBe(10);
    expect(service.orders()[0].status).toBe('PENDING');
    expect(service.payments()[0].status).toBe('PENDING');
    expect(navigate).not.toHaveBeenCalled();
    httpMock.expectNone((req) => req.method !== 'GET');
  });

  it('redirects to /cofrinho when there is no active order', async () => {
    await render({ activeOrderId: null });

    expect(navigate).toHaveBeenCalledWith(['/cofrinho']);
    expect(element.querySelector('[data-pix-code]')).toBeNull();
    expect(element.querySelector('[data-approve]')).toBeNull();
  });

  it('redirects to /cofrinho when the active order has no payment', async () => {
    await render({ payments: [] });

    expect(navigate).toHaveBeenCalledWith(['/cofrinho']);
    expect(element.querySelector('[data-pix-code]')).toBeNull();
  });

  it('redirects to /cofrinho when the order is not PENDING (ex.: back after approving)', async () => {
    await render({
      orders: [{ ...pendingOrder, status: 'COMPLETED' }],
      payments: [{ ...pendingPayment, status: 'PAID' }],
    });

    expect(navigate).toHaveBeenCalledWith(['/cofrinho']);
    expect(element.querySelector('[data-pix-code]')).toBeNull();
  });

  it('redirects to /cofrinho when the payment is not PENDING', async () => {
    await render({ payments: [{ ...pendingPayment, status: 'FAILED' }] });

    expect(navigate).toHaveBeenCalledWith(['/cofrinho']);
  });

  it('does not reload wallet data (no GET requests)', async () => {
    await render();

    httpMock.expectNone((req) => req.method === 'GET');
  });

  it('blocked account: shows the block message and refuses to approve', async () => {
    await render({ user: { ...activeUser, status: 'SUSPENDED' } });

    const alert = element.querySelector<HTMLElement>('[role="alert"]');
    expect(alert?.textContent).toContain(
      'Sua conta está suspensa e não pode realizar compras de fichas.',
    );
    expect(approveMobile().disabled).toBe(true);
    expect(approveDesktop().disabled).toBe(true);

    await fixture.componentInstance.approve();
    httpMock.expectNone((req) => req.method === 'PATCH');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows the amount only on desktop markup and has the sandbox box and back link', async () => {
    await render();

    expect(one('[data-amount]').className).toContain('hidden');
    expect(one('[data-amount]').textContent).toContain('Valor');
    expect(one('[data-amount]').textContent).toContain('R$ 10,00');
    const sandbox = one('[data-sandbox]');
    expect(sandbox.textContent).toContain('Ambiente de teste (sandbox)');
    expect(sandbox.className).toContain('border-dashed');
    expect(sandbox.contains(failButton())).toBe(true);
    expect(failButton().textContent).toContain('Simular falha / expiração');
    expect(cancelButton().textContent).toContain('Cancelar pedido');
    expect(one('[data-back]').getAttribute('href')).toBe('/cofrinho/pagamento');
  });

  it('uses <img> assets that exist in public/, a descriptive QR alt, decorative icons and no inline svg', async () => {
    await render();

    const images = Array.from(element.querySelectorAll('img'));
    const sources = images.map((image) => image.getAttribute('src') ?? '');
    expect(sources.some((src) => src.endsWith('qr-code.png'))).toBe(true);
    expect(sources.some((src) => src.endsWith('copy.svg'))).toBe(true);
    expect(sources.some((src) => src.endsWith('sync.svg'))).toBe(true);
    for (const image of images) {
      const src = image.getAttribute('src') ?? '';
      expect(publicFileExists(src), `missing public file for ${src}`).toBe(true);
      if (src.endsWith('.png')) {
        expect(image.getAttribute('alt')).toContain('QR Code');
        expect(image.getAttribute('aria-hidden')).toBeNull();
      } else {
        expect(image.getAttribute('alt')).toBe('');
        expect(image.getAttribute('aria-hidden')).toBe('true');
      }
    }
    expect(element.querySelector('svg')).toBeNull();
  });
});
