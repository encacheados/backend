import { SeedGuardError, readPassword, resolveTargetDatabase } from './seed-guards';

const LOCAL = 'postgresql://trace:trace@localhost:5432/trace';
const REMOTE = 'postgresql://u:p@ep-prod-123.us-east-2.aws.neon.tech/trace_db';
const REMOTE_HOST = 'ep-prod-123.us-east-2.aws.neon.tech';

describe('readPassword', () => {
  it('devuelve la contraseña de la variable pedida', () => {
    expect(readPassword('SEED_USER_PASSWORD', { SEED_USER_PASSWORD: 'demo12345' })).toBe('demo12345');
  });

  it('falla si la variable no está definida', () => {
    expect(() => readPassword('SEED_USER_PASSWORD', {})).toThrow(
      'Define SEED_USER_PASSWORD con la contraseña inicial de los instructores y colaboradores',
    );
  });

  it.each(['corta', 'a'.repeat(73)])('rechaza largo inválido (%s)', (password) => {
    expect(() => readPassword('SEED_ADMIN_PASSWORD', { SEED_ADMIN_PASSWORD: password })).toThrow(
      /entre 8 y 72/,
    );
  });
});

describe('resolveTargetDatabase', () => {
  it('acepta una base local sin confirmación', () => {
    expect(resolveTargetDatabase({ DIRECT_URL: LOCAL })).toBe(LOCAL);
  });

  it('nunca corre con NODE_ENV=production', () => {
    expect(() => resolveTargetDatabase({ DIRECT_URL: LOCAL, NODE_ENV: 'production' })).toThrow(
      SeedGuardError,
    );
  });

  it('exige DIRECT_URL válida', () => {
    expect(() => resolveTargetDatabase({})).toThrow(/Define DIRECT_URL/);
    expect(() => resolveTargetDatabase({ DIRECT_URL: 'no es url' })).toThrow(/no es una URL/);
  });

  it('rechaza una base remota sin SEED_ALLOW_REMOTE', () => {
    expect(() => resolveTargetDatabase({ DIRECT_URL: REMOTE })).toThrow(
      `SEED_CONFIRM_HOST=${REMOTE_HOST}`,
    );
  });

  it('rechaza una base remota si SEED_CONFIRM_HOST no coincide', () => {
    expect(() =>
      resolveTargetDatabase({
        DIRECT_URL: REMOTE,
        SEED_ALLOW_REMOTE: 'true',
        SEED_CONFIRM_HOST: 'ep-dev-999.us-east-2.aws.neon.tech',
      }),
    ).toThrow(/SEED_CONFIRM_HOST tiene que ser/);
  });

  it('acepta una base remota con permiso y host confirmado', () => {
    expect(
      resolveTargetDatabase({
        DIRECT_URL: REMOTE,
        SEED_ALLOW_REMOTE: 'true',
        SEED_CONFIRM_HOST: REMOTE_HOST,
      }),
    ).toBe(REMOTE);
  });
});
