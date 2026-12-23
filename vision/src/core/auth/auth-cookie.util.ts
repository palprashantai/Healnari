export const HN_ACCESS_COOKIE = 'hn_access';
export const HN_REFRESH_COOKIE = 'hn_refresh';

export function parseCookieValue(
  cookieHeader: string | undefined,
  name: string,
): string | undefined {
  if (!cookieHeader || typeof cookieHeader !== 'string') return undefined;
  const pairs = cookieHeader.split(';');
  for (const part of pairs) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(eqIdx + 1).trim());
      } catch {
        return part.slice(eqIdx + 1).trim();
      }
    }
  }
  return undefined;
}

export function setAuthSessionCookies(
  res: any,
  accessToken?: string,
  refreshToken?: string,
): void {
  if (!res || typeof res.cookie !== 'function') return;
  const isProd = process.env.NODE_ENV === 'production';
  const baseOpts = {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
  };
  if (accessToken) {
    res.cookie(HN_ACCESS_COOKIE, accessToken, {
      ...baseOpts,
      path: '/',
      maxAge: 60 * 60 * 1000,
    });
  }
  if (refreshToken) {
    res.cookie(HN_REFRESH_COOKIE, refreshToken, {
      ...baseOpts,
      path: '/api/auth',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
  }
}

export function clearAuthSessionCookies(res: any): void {
  if (!res || typeof res.clearCookie !== 'function') return;
  const isProd = process.env.NODE_ENV === 'production';
  const baseOpts = {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
  };
  res.clearCookie(HN_ACCESS_COOKIE, { ...baseOpts, path: '/' });
  res.clearCookie(HN_REFRESH_COOKIE, { ...baseOpts, path: '/api/auth' });
}
