export const RECOVERY_HREF_KEY = 'ritme.recovery-href';
export const RESET_NOTICE = "Si el correu existeix, t'hem enviat un enllaç";
export const PAGES_BASE = '/app-entrenaments';

export type RecoveryLink =
  | { kind: 'tokens'; accessToken: string; refreshToken: string; expiresIn: number; type: string }
  | { kind: 'code'; code: string }
  | { kind: 'token_hash'; tokenHash: string; type: string }
  | { kind: 'none' };

/** Null si les dues contrasenyes es poden desar. El text és la clau de traducció. */
export function passwordError(password: string, confirmation: string): string | null {
  if (password.length < 6) return 'La contrasenya ha de tenir almenys 6 caràcters';
  if (password !== confirmation) return 'Les dues contrasenyes no coincideixen';
  return null;
}

export function appBasePath(pathname: string): string {
  if (pathname === PAGES_BASE || pathname.startsWith(`${PAGES_BASE}/`)) return PAGES_BASE;
  return '';
}

/** Enllaç on Supabase torna després del correu. A la web publicada és la ruta sota /app-entrenaments/. */
export function recoveryRedirectUrl(origin: string, pathname: string): string {
  return `${origin.replace(/\/$/, '')}${appBasePath(pathname)}/nova-contrasenya`;
}

export function homeForRole(role: 'client' | 'trainer' | 'admin' | null | undefined): '/entrenador' | '/' {
  if (role === 'trainer' || role === 'admin') return '/entrenador';
  return '/';
}

function first(hash: URLSearchParams, query: URLSearchParams, key: string): string | null {
  const value = hash.get(key) || query.get(key);
  return value && value.trim() ? value : null;
}

/** Llegeix el fragment (#access_token) o la query (?code= / token_hash) de l'enllaç del correu. */
export function readRecoveryLink(href: string): RecoveryLink {
  let url: URL;
  try {
    url = new URL(href, 'https://ritme.local');
  } catch {
    return { kind: 'none' };
  }
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
  const query = url.searchParams;
  const accessToken = first(hash, query, 'access_token');
  const refreshToken = first(hash, query, 'refresh_token');
  if (accessToken && refreshToken) {
    const expires = Number(first(hash, query, 'expires_in') ?? '3600');
    return {
      kind: 'tokens',
      accessToken,
      refreshToken,
      expiresIn: Number.isFinite(expires) && expires > 0 ? expires : 3600,
      type: first(hash, query, 'type') ?? 'recovery',
    };
  }
  const code = first(hash, query, 'code');
  if (code) return { kind: 'code', code };
  const tokenHash = first(hash, query, 'token_hash');
  if (tokenHash) return { kind: 'token_hash', tokenHash, type: first(hash, query, 'type') ?? 'recovery' };
  return { kind: 'none' };
}

/** La pàgina 404 de GitHub Pages desa l'adreça abans que el router la netegi. */
export function takeRecoveryHref(
  storage: { getItem(key: string): string | null; removeItem(key: string): void } | null,
  currentHref: string,
): string {
  const stashed = storage?.getItem(RECOVERY_HREF_KEY) ?? null;
  if (stashed) storage?.removeItem(RECOVERY_HREF_KEY);
  if (stashed && readRecoveryLink(stashed).kind !== 'none') return stashed;
  return currentHref;
}
