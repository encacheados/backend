// Deja el RUT en formato canónico. No valida el dígito verificador.
export function normalizeRut(value: string): string {
  const clean = value.replace(/[.\s-]/g, '').toUpperCase();
  if (clean.length < 2) return clean;

  const body = clean.slice(0, -1).replace(/^0+/, '');
  return `${body}-${clean.slice(-1)}`;
}

// Algoritmo módulo 11: multiplica los dígitos de derecha a izquierda por 2..7.
export function computeVerifierDigit(body: string): string {
  let sum = 0;
  let factor = 2;
  for (let i = body.length - 1; i >= 0; i--) {
    sum += Number(body[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }

  const digit = 11 - (sum % 11);
  if (digit === 11) return '0';
  if (digit === 10) return 'K';
  return String(digit);
}

// Formato canónico: cuerpo sin puntos, guión y dígito verificador en mayúscula (12345678-K).
// Ojo, admite 7 u 8 digitos, por las personas de rut de menos de 10 MM. Poco probable pero la idea
// es que no se rompa con eso.
const CANONICAL_RUT = /^(\d{7,8})-([\dK])$/;

// Espera el RUT ya normalizado.
export function isValidRut(value: string): boolean {
  const match = CANONICAL_RUT.exec(value);
  if (!match) return false;

  const [, body, verifier] = match;
  return computeVerifierDigit(body) === verifier;
}
