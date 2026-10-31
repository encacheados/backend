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

export function readAdminPassword(env: Env = process.env): string {
  const password = env.SEED_ADMIN_PASSWORD;
  if (!password) {
    throw new SeedGuardError('Define SEED_ADMIN_PASSWORD con la contraseña inicial de los admins');
  }
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw new SeedGuardError(
      `SEED_ADMIN_PASSWORD debe tener entre ${MIN_PASSWORD_LENGTH} y ${MAX_PASSWORD_LENGTH} caracteres`,
    );
  }
  return password;
}

// Devuelve la URL de la base solo si es seguro escribir en ella.
export function resolveTargetDatabase(env: Env = process.env): string {
  if (env.NODE_ENV === 'production') {
    throw new SeedGuardError('El seed no se corre con NODE_ENV=production');
  }

  const url = env.DIRECT_URL;
  if (!url) throw new SeedGuardError('Define DIRECT_URL con la base donde correr el seed');

  const host = hostOf(url);
  if (!LOCAL_HOSTS.has(host) && env.SEED_ALLOW_REMOTE !== 'true') {
    throw new SeedGuardError(
      `DIRECT_URL apunta a ${host}, que no es una base local. ` +
        'Si es la rama development de Neon, vuelve a correrlo con SEED_ALLOW_REMOTE=true. ' +
        'Nunca lo corras contra production.',
    );
  }
  return url;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    throw new SeedGuardError('DIRECT_URL no es una URL de conexión válida');
  }
}
