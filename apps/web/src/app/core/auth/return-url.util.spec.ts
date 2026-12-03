import { describe, expect, it } from 'vitest';

import { sanitizeReturnUrl } from './return-url.util';

describe('sanitizeReturnUrl', () => {
  it('accepts valid internal relative paths starting with a single slash', () => {
    expect(sanitizeReturnUrl('/cofrinho')).toBe('/cofrinho');
    expect(sanitizeReturnUrl('/pontos-de-encontro/1?tab=info#top')).toBe(
      '/pontos-de-encontro/1?tab=info#top',
    );
    expect(sanitizeReturnUrl('/')).toBe('/');
    expect(sanitizeReturnUrl('  /inicio  ')).toBe('/inicio');
  });

  it('rejects external URLs and protocol-relative URLs by falling back to /inicio', () => {
    expect(sanitizeReturnUrl('https://evil.com')).toBe('/inicio');
    expect(sanitizeReturnUrl('http://evil.com/cofrinho')).toBe('/inicio');
    expect(sanitizeReturnUrl('//evil.com')).toBe('/inicio');
    expect(sanitizeReturnUrl('///evil.com')).toBe('/inicio');
    expect(sanitizeReturnUrl('/\\evil.com')).toBe('/inicio');
    expect(sanitizeReturnUrl('javascript:alert(1)')).toBe('/inicio');
  });

  it('falls back to /inicio for missing, empty, or non-leading-slash values', () => {
    expect(sanitizeReturnUrl(null)).toBe('/inicio');
    expect(sanitizeReturnUrl(undefined)).toBe('/inicio');
    expect(sanitizeReturnUrl('')).toBe('/inicio');
    expect(sanitizeReturnUrl('   ')).toBe('/inicio');
    expect(sanitizeReturnUrl('cofrinho')).toBe('/inicio');
    expect(sanitizeReturnUrl('/cofrinho\nhttps://evil.com')).toBe('/inicio');
  });
});
