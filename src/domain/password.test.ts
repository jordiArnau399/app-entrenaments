import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  RECOVERY_HREF_KEY,
  RESET_NOTICE,
  homeForRole,
  passwordError,
  readRecoveryLink,
  recoveryRedirectUrl,
  takeRecoveryHref,
} from './password';

describe('contrasenya', () => {
  it('exigeix 6 caràcters i que les dues coincideixin', () => {
    expect(passwordError('curta', 'curta')).toMatch(/6 caràcters/);
    expect(passwordError('123456', '123457')).toMatch(/no coincideixen/);
    expect(passwordError('123456', '')).toMatch(/no coincideixen/);
    expect(passwordError('123456', '123456')).toBeNull();
  });

  it('el missatge de recuperació no diu si el correu existeix', () => {
    expect(RESET_NOTICE).toBe("Si el correu existeix, t'hem enviat un enllaç");
    expect(RESET_NOTICE.toLowerCase()).not.toContain('no existeix');
  });

  it('l’enllaç de retorn a la web publicada porta la ruta nova', () => {
    expect(recoveryRedirectUrl('https://jordiarnau399.github.io', '/app-entrenaments/entrenador')).toBe(
      'https://jordiarnau399.github.io/app-entrenaments/nova-contrasenya',
    );
    expect(recoveryRedirectUrl('http://localhost:8081', '/')).toBe('http://localhost:8081/nova-contrasenya');
  });

  it('llegeix els tokens del fragment, el codi PKCE i el token_hash', () => {
    const hash = readRecoveryLink(
      'https://jordiarnau399.github.io/app-entrenaments/nova-contrasenya#access_token=aaa&refresh_token=bbb&expires_in=3600&type=recovery',
    );
    expect(hash).toMatchObject({ kind: 'tokens', accessToken: 'aaa', refreshToken: 'bbb', type: 'recovery' });
    expect(readRecoveryLink('https://jordiarnau399.github.io/app-entrenaments/nova-contrasenya?code=el-codi')).toEqual({
      kind: 'code',
      code: 'el-codi',
    });
    expect(readRecoveryLink('https://ritme.local/nova-contrasenya?token_hash=abc&type=recovery')).toEqual({
      kind: 'token_hash',
      tokenHash: 'abc',
      type: 'recovery',
    });
    expect(readRecoveryLink('https://ritme.local/nova-contrasenya').kind).toBe('none');
  });

  it('recupera l’adreça que la pàgina 404 havia desat', () => {
    const kept = new Map<string, string>();
    const href = 'https://jordiarnau399.github.io/app-entrenaments/nova-contrasenya?code=el-codi';
    kept.set(RECOVERY_HREF_KEY, href);
    const storage = {
      getItem: (key: string) => kept.get(key) ?? null,
      removeItem: (key: string) => kept.delete(key),
    };
    expect(takeRecoveryHref(storage, 'https://jordiarnau399.github.io/app-entrenaments/')).toBe(href);
    expect(kept.has(RECOVERY_HREF_KEY)).toBe(false);
  });

  it('la pàgina 404 desa l’enllaç abans de carregar l’app', () => {
    const source = fs.readFileSync('tools/prepare-pages.mjs', 'utf8');
    expect(source).toContain(RECOVERY_HREF_KEY);
    expect(source).toContain('404.html');
  });

  it('un entrenador o administrador torna a la seva porta, i un client a l’arrel', () => {
    expect(homeForRole('trainer')).toBe('/entrenador');
    expect(homeForRole('admin')).toBe('/entrenador');
    expect(homeForRole('client')).toBe('/');
    expect(homeForRole(null)).toBe('/');
  });
});
