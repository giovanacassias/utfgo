import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { appConfig } from '../../../app.config';
import { environment } from '../../../../environments/environment';
import { SUPABASE_REST_URL } from '../../../core/supabase-rest-url.token';
import * as walletModel from './wallet.model';
import {
  buildPixCopyPasteCode,
  formatBrlFromCents,
  formatTokensLabel,
  MAX_TOKENS_PER_ORDER,
  MIN_TOKENS_PER_ORDER,
  TOKEN_PACKAGES,
  TOKEN_UNIT_PRICE_CENTS,
  tokensToAmountCents,
} from './wallet.model';

describe('wallet.model', () => {
  describe('business constants (RN05/06)', () => {
    it('defines fixed token unit price, quick packages and order limits without SIMULATED_USER_ID', () => {
      expect(TOKEN_UNIT_PRICE_CENTS).toBe(200);
      expect(TOKEN_PACKAGES).toEqual([1, 5, 10, 20]);
      expect(MIN_TOKENS_PER_ORDER).toBe(1);
      expect(MAX_TOKENS_PER_ORDER).toBe(100);
      expect('SIMULATED_USER_ID' in walletModel).toBe(false);
    });
  });

  describe('tokensToAmountCents', () => {
    it('calculates exact amount in cents for valid token quantities (CA3, CA4)', () => {
      expect(tokensToAmountCents(0)).toBe(0);
      expect(tokensToAmountCents(1)).toBe(200);
      expect(tokensToAmountCents(5)).toBe(1000);
      expect(tokensToAmountCents(8)).toBe(1600);
      expect(tokensToAmountCents(10)).toBe(2000);
      expect(tokensToAmountCents(20)).toBe(4000);
      expect(tokensToAmountCents(100)).toBe(20000);
    });

    it('rejects negative, fractional or non-finite token counts', () => {
      expect(() => tokensToAmountCents(-1)).toThrow(RangeError);
      expect(() => tokensToAmountCents(1.5)).toThrow(RangeError);
      expect(() => tokensToAmountCents(Number.NaN)).toThrow(RangeError);
    });
  });

  describe('formatBrlFromCents', () => {
    it('formats integer cents into Brazilian Real string with standard space (CA1, CA3, CA4)', () => {
      expect(formatBrlFromCents(0)).toBe('R$ 0,00');
      expect(formatBrlFromCents(200)).toBe('R$ 2,00');
      expect(formatBrlFromCents(1600)).toBe('R$ 16,00');
      expect(formatBrlFromCents(20000)).toBe('R$ 200,00');
      expect(formatBrlFromCents(100000)).toBe('R$ 1.000,00');
    });

    it('rejects non-integer or non-finite cent values', () => {
      expect(() => formatBrlFromCents(12.5)).toThrow(RangeError);
      expect(() => formatBrlFromCents(Number.NaN)).toThrow(RangeError);
    });
  });

  describe('formatTokensLabel', () => {
    it('uses the singular for exactly one token and the plural otherwise', () => {
      expect(formatTokensLabel(1)).toBe('1 ficha');
      expect(formatTokensLabel(0)).toBe('0 fichas');
      expect(formatTokensLabel(2)).toBe('2 fichas');
      expect(formatTokensLabel(8)).toBe('8 fichas');
      expect(formatTokensLabel(100)).toBe('100 fichas');
    });
  });

  describe('buildPixCopyPasteCode', () => {
    it('starts with the Pix header and includes the gateway id and the amount in reais', () => {
      const code = buildPixCopyPasteCode('mp-pix-123', 1600);

      expect(code.startsWith('00020126580014br.gov.bcb.pix')).toBe(true);
      expect(code).toContain('mp-pix-123');
      expect(code).toContain('16.00');
      expect(code.endsWith('6304SIM0')).toBe(true);
    });

    it('is deterministic: same input gives the same code, different input differs', () => {
      expect(buildPixCopyPasteCode('mp-pix-1', 1000)).toBe(buildPixCopyPasteCode('mp-pix-1', 1000));
      expect(buildPixCopyPasteCode('mp-pix-1', 1000)).not.toBe(buildPixCopyPasteCode('mp-pix-2', 1000));
      expect(buildPixCopyPasteCode('mp-pix-1', 1000)).not.toBe(buildPixCopyPasteCode('mp-pix-1', 1200));
    });

    it('formats cents with a decimal point (2.00, 0.50)', () => {
      expect(buildPixCopyPasteCode('x', 200)).toContain('2.00');
      expect(buildPixCopyPasteCode('x', 50)).toContain('0.50');
    });
  });

  describe('HTTP and environment configuration', () => {
    it('configures the Supabase REST URL and HttpClient in appConfig', () => {
      TestBed.configureTestingModule({
        providers: [...appConfig.providers],
      });

      const restUrl = TestBed.inject(SUPABASE_REST_URL);
      const httpClient = TestBed.inject(HttpClient);

      expect(restUrl).toBe(`${environment.supabaseUrl}/rest/v1`);
      expect(httpClient).toBeTruthy();
    });
  });
});
