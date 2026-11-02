// Límites iguales a los de CreateUserDto: bcrypt solo considera los primeros 72 bytes.
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 72;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

type Env = Record<string, string | undefined>;

export class SeedGuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SeedGuardError';
  }
}

const PASSWORD_OWNERS: Record<string, string> = {
  SEED_ADMIN_PASSWORD: 'los admins',
  SEED_USER_PASSWORD: 'los instructores y colaboradores',
};

export function readPassword(variable: string, env: Env = process.env): string {
  const password = env[variable];
  if (!password) {
    const owner = PASSWORD_OWNERS[variable] ?? 'esos usuarios';
    throw new SeedGuardError(`Define ${variable} con la contraseña inicial de ${owner}`);
  }
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw new SeedGuardError(
      `${variable} debe tener entre ${MIN_PASSWORD_LENGTH} y ${MAX_PASSWORD_LENGTH} caracteres`,
    );
  }
  return password;
}

// Devuelve la URL de la base solo si es seguro escribir en ella. Una base remota exige
// SEED_ALLOW_REMOTE=true y repetir su host en SEED_CONFIRM_HOST.
export function resolveTargetDatabase(env: Env = process.env): string {
  if (env.NODE_ENV === 'production') {
    throw new SeedGuardError('El seed no se corre con NODE_ENV=production');
  }

  const url = env.DIRECT_URL;
  if (!url) throw new SeedGuardError('Define DIRECT_URL con la base donde correr el seed');

  const host = hostOf(url);
  if (LOCAL_HOSTS.has(host)) return url;

  if (env.SEED_ALLOW_REMOTE !== 'true') {
    throw new SeedGuardError(
      `DIRECT_URL apunta a ${host}, que no es una base local. ` +
        `Para escribir en ella usa SEED_ALLOW_REMOTE=true y SEED_CONFIRM_HOST=${host}.`,
    );
  }
  if (env.SEED_CONFIRM_HOST !== host) {
    throw new SeedGuardError(
      `SEED_CONFIRM_HOST tiene que ser ${host}, el host de DIRECT_URL. ` +
        'Revisa que sea la base que quieres modificar.',
    );
  }
  return url;
}

export function isLocalDatabase(url: string): boolean {
  return LOCAL_HOSTS.has(hostOf(url));
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    throw new SeedGuardError('DIRECT_URL no es una URL de conexión válida');
  }
}
