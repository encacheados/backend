import { isEmail } from 'class-validator';
import { isValidRut, normalizeRut } from '../../src/common/rut/rut';

export type Problems = string[];

export function parseEmail(value: unknown, path: string, problems: Problems): string | undefined {
  const text = asText(value, path, problems);
  if (!text) return undefined;
  if (text !== text.toLowerCase() || !isEmail(text)) {
    problems.push(`${path}: "${text}" no es un email válido en minúsculas`);
    return undefined;
  }
  return text;
}

export function parseRut(value: unknown, path: string, problems: Problems): string | undefined {
  const text = asText(value, path, problems);
  if (!text) return undefined;
  const rut = normalizeRut(text);
  if (!isValidRut(rut)) {
    problems.push(`${path}: "${text}" no es un RUT válido`);
    return undefined;
  }
  return rut;
}

export function asText(value: unknown, path: string, problems: Problems): string | undefined {
  if (typeof value !== 'string' || value.trim() === '') {
    problems.push(`${path}: debe ser un texto no vacío`);
    return undefined;
  }
  return value.trim();
}

export function asOptionalText(value: unknown, path: string, problems: Problems): string | undefined {
  return value === undefined ? undefined : asText(value, path, problems);
}

export function asObject(
  value: unknown,
  path: string,
  problems: Problems,
): Record<string, unknown> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    problems.push(`${path}: debe ser un objeto`);
    return undefined;
  }
  return value as Record<string, unknown>;
}

export function asArray(value: unknown, path: string, problems: Problems): unknown[] {
  if (!Array.isArray(value) || value.length === 0) {
    problems.push(`${path}: debe ser una lista con al menos un elemento`);
    return [];
  }
  return value;
}

export function asOptionalArray(value: unknown, path: string, problems: Problems): unknown[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    problems.push(`${path}: debe ser una lista`);
    return [];
  }
  return value;
}

export function asBoolean(
  value: unknown,
  path: string,
  fallback: boolean,
  problems: Problems,
): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') {
    problems.push(`${path}: debe ser true o false`);
    return fallback;
  }
  return value;
}

export function asInteger(
  value: unknown,
  path: string,
  problems: Problems,
  { min, max }: { min?: number; max?: number } = {},
): number | undefined {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    problems.push(`${path}: debe ser un número entero`);
    return undefined;
  }
  if ((min !== undefined && value < min) || (max !== undefined && value > max)) {
    problems.push(`${path}: debe estar entre ${min ?? '-∞'} y ${max ?? '∞'}`);
    return undefined;
  }
  return value;
}

export function asScore(value: unknown, path: string, problems: Problems): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
    problems.push(`${path}: debe ser un número entre 0 y 100`);
    return undefined;
  }
  if (Math.round(value * 100) !== value * 100) {
    problems.push(`${path}: admite como máximo 2 decimales`);
    return undefined;
  }
  return value;
}

export function asEnum<T extends string>(
  value: unknown,
  path: string,
  allowed: readonly T[],
  problems: Problems,
): T | undefined {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    problems.push(`${path}: debe ser uno de ${allowed.join(', ')}`);
    return undefined;
  }
  return value as T;
}

export function isDefined<T>(value: T | undefined): value is T {
  return value !== undefined;
}
