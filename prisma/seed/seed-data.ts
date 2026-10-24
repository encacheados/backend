import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isEmail } from 'class-validator';
import { isValidRut, normalizeRut } from '../../src/common/rut/rut';

export const DEFAULT_SEED_DATA_FILE = join(__dirname, '..', 'seed-data.json');

export interface SeedAdmin {
  name: string;
  email: string;
  rut: string;
}

export interface SeedWorkspaceAdmin {
  email: string;
  active: boolean;
}

export interface SeedWorkspace {
  name: string;
  admins: SeedWorkspaceAdmin[];
}

export interface SeedOrganization {
  name: string;
  rut?: string;
  workspaces: SeedWorkspace[];
}

export interface SeedData {
  admins: SeedAdmin[];
  organizations: SeedOrganization[];
}

export class SeedDataError extends Error {
  constructor(readonly problems: string[]) {
    super(`El archivo de seed tiene ${problems.length} error(es):\n- ${problems.join('\n- ')}`);
    this.name = 'SeedDataError';
  }
}

export function loadSeedData(file = process.env.SEED_DATA_FILE || DEFAULT_SEED_DATA_FILE): SeedData {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new SeedDataError([`No se pudo leer ${file}: ${(error as Error).message}`]);
  }
  return parseSeedData(raw);
}

// Valida todo el archivo y reporta todos los errores juntos, antes de tocar la base.
export function parseSeedData(raw: unknown): SeedData {
  const problems: string[] = [];
  const root = asObject(raw, 'raíz', problems);
  const admins = asArray(root?.admins, 'admins', problems).map((admin, i) =>
    parseAdmin(admin, `admins[${i}]`, problems),
  );
  const adminEmails = new Set<string>();
  const adminRuts = new Set<string>();
  admins.forEach((admin, i) => {
    if (!admin) return;
    if (adminEmails.has(admin.email)) problems.push(`admins[${i}]: email repetido ${admin.email}`);
    if (adminRuts.has(admin.rut)) problems.push(`admins[${i}]: rut repetido ${admin.rut}`);
    adminEmails.add(admin.email);
    adminRuts.add(admin.rut);
  });

  const organizations = asArray(root?.organizations, 'organizations', problems).map((org, i) =>
    parseOrganization(org, `organizations[${i}]`, adminEmails, problems),
  );
  const orgKeys = new Set<string>();
  organizations.forEach((org, i) => {
    if (!org) return;
    const key = org.rut ?? org.name;
    if (orgKeys.has(key)) problems.push(`organizations[${i}]: organización repetida (${key})`);
    orgKeys.add(key);
  });

  if (problems.length > 0) throw new SeedDataError(problems);
  return {
    admins: admins as SeedAdmin[],
    organizations: organizations as SeedOrganization[],
  };
}

function parseAdmin(raw: unknown, path: string, problems: string[]): SeedAdmin | undefined {
  const admin = asObject(raw, path, problems);
  if (!admin) return undefined;
  const name = asText(admin.name, `${path}.name`, problems);
  const email = parseEmail(admin.email, `${path}.email`, problems);
  const rut = parseRut(admin.rut, `${path}.rut`, problems);
  return name && email && rut ? { name, email, rut } : undefined;
}

function parseOrganization(
  raw: unknown,
  path: string,
  adminEmails: Set<string>,
  problems: string[],
): SeedOrganization | undefined {
  const org = asObject(raw, path, problems);
  if (!org) return undefined;
  const name = asText(org.name, `${path}.name`, problems);
  const rut = org.rut === undefined ? undefined : parseRut(org.rut, `${path}.rut`, problems);

  const workspaceNames = new Set<string>();
  const workspaces = asArray(org.workspaces, `${path}.workspaces`, problems).map((ws, i) => {
    const workspace = parseWorkspace(ws, `${path}.workspaces[${i}]`, adminEmails, problems);
    if (workspace && workspaceNames.has(workspace.name)) {
      problems.push(`${path}.workspaces[${i}]: workspace repetido "${workspace.name}"`);
    }
    if (workspace) workspaceNames.add(workspace.name);
    return workspace;
  });

  return name ? { name, rut, workspaces: workspaces.filter(isDefined) } : undefined;
}

function parseWorkspace(
  raw: unknown,
  path: string,
  adminEmails: Set<string>,
  problems: string[],
): SeedWorkspace | undefined {
  const ws = asObject(raw, path, problems);
  if (!ws) return undefined;
  const name = asText(ws.name, `${path}.name`, problems);

  const seen = new Set<string>();
  const admins = asArray(ws.admins, `${path}.admins`, problems)
    .map((entry, i) => {
      const entryPath = `${path}.admins[${i}]`;
      const admin = asObject(entry, entryPath, problems);
      if (!admin) return undefined;
      const email = parseEmail(admin.email, `${entryPath}.email`, problems);
      if (admin.active !== undefined && typeof admin.active !== 'boolean') {
        problems.push(`${entryPath}.active: debe ser true o false`);
      }
      if (!email) return undefined;
      if (!adminEmails.has(email)) problems.push(`${entryPath}: ${email} no está en la lista admins`);
      if (seen.has(email)) problems.push(`${entryPath}: ${email} aparece dos veces`);
      seen.add(email);
      return { email, active: admin.active !== false };
    })
    .filter(isDefined);

  if (!admins.some((admin) => admin.active)) {
    problems.push(`${path}.admins: el workspace necesita al menos un admin activo`);
  }
  return name ? { name, admins } : undefined;
}

function parseEmail(value: unknown, path: string, problems: string[]): string | undefined {
  const text = asText(value, path, problems);
  if (!text) return undefined;
  if (text !== text.toLowerCase() || !isEmail(text)) {
    problems.push(`${path}: "${text}" no es un email válido en minúsculas`);
    return undefined;
  }
  return text;
}

function parseRut(value: unknown, path: string, problems: string[]): string | undefined {
  const text = asText(value, path, problems);
  if (!text) return undefined;
  const rut = normalizeRut(text);
  if (!isValidRut(rut)) {
    problems.push(`${path}: "${text}" no es un RUT válido`);
    return undefined;
  }
  return rut;
}

function asText(value: unknown, path: string, problems: string[]): string | undefined {
  if (typeof value !== 'string' || value.trim() === '') {
    problems.push(`${path}: debe ser un texto no vacío`);
    return undefined;
  }
  return value.trim();
}

function asObject(value: unknown, path: string, problems: string[]): Record<string, unknown> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    problems.push(`${path}: debe ser un objeto`);
    return undefined;
  }
  return value as Record<string, unknown>;
}

function asArray(value: unknown, path: string, problems: string[]): unknown[] {
  if (!Array.isArray(value) || value.length === 0) {
    problems.push(`${path}: debe ser una lista con al menos un elemento`);
    return [];
  }
  return value;
}

function isDefined<T>(value: T | undefined): value is T {
  return value !== undefined;
}
