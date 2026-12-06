const DEFAULT_RETURN_URL = '/inicio';

/**
 * Sanitizes a post-authentication redirect URL to prevent open redirects.
 * Only relative internal paths starting with a single `/` are accepted.
 */
export function sanitizeReturnUrl(
  value: string | null | undefined,
  fallback = DEFAULT_RETURN_URL,
): string {
  if (typeof value !== 'string') {
    return fallback;
  }

  const trimmed = value.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    /[\r\n]/.test(trimmed)
  ) {
    return fallback;
  }

  return trimmed;
}
