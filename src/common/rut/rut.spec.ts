import { validate } from 'class-validator';
import { IsRut } from './is-rut.decorator';
import { computeVerifierDigit, isValidRut, normalizeRut } from './rut';

describe('normalizeRut', () => {
  it('quita puntos y deja el guión antes del dígito verificador', () => {
    expect(normalizeRut('12.345.678-5')).toBe('12345678-5');
  });

  it('agrega el guión si no viene', () => {
    expect(normalizeRut('123456785')).toBe('12345678-5');
  });

  it('pasa la K a mayúscula y quita espacios', () => {
    expect(normalizeRut(' 10.000.013-k ')).toBe('10000013-K');
  });

  it('quita ceros a la izquierda', () => {
    expect(normalizeRut('012345678-5')).toBe('12345678-5');
  });
});

describe('computeVerifierDigit', () => {
  it('calcula dígitos numéricos, K y 0', () => {
    expect(computeVerifierDigit('12345678')).toBe('5');
    expect(computeVerifierDigit('10000013')).toBe('K');
    expect(computeVerifierDigit('11111111')).toBe('1');
    expect(computeVerifierDigit('10000004')).toBe('0');
  });
});

describe('isValidRut', () => {
  it('acepta RUTs canónicos con dígito verificador correcto', () => {
    expect(isValidRut('12345678-5')).toBe(true);
    expect(isValidRut('10000013-K')).toBe(true);
    expect(isValidRut('10000004-0')).toBe(true);
  });

  it('rechaza dígito verificador incorrecto', () => {
    expect(isValidRut('12345678-9')).toBe(false);
  });

  it('rechaza formatos no canónicos', () => {
    expect(isValidRut('12.345.678-5')).toBe(false);
    expect(isValidRut('123456785')).toBe(false);
    expect(isValidRut('10000013-k')).toBe(false);
    expect(isValidRut('')).toBe(false);
  });

  it('rechaza ruts muy cortos o muy largos', () => {
    expect(isValidRut('1112.345.678-5')).toBe(false);
    expect(isValidRut('3456785')).toBe(false);
    expect(isValidRut('00013-k')).toBe(false);
  });
});

describe('@IsRut', () => {
  class Dto {
    @IsRut()
    rut!: unknown;
  }

  const validateRut = (rut: unknown) => validate(Object.assign(new Dto(), { rut }));

  it('no reporta errores con un RUT válido', async () => {
    expect(await validateRut('12345678-5')).toHaveLength(0);
  });

  it('reporta error con un RUT inválido o que no es string', async () => {
    expect(await validateRut('12345678-9')).toHaveLength(1);
    expect(await validateRut(12345678)).toHaveLength(1);
  });
});
