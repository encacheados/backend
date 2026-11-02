import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SeedWorkspaceContent, parseWorkspaceContent } from './seed-content-data';
import {
  Problems,
  asArray,
  asBoolean,
  asObject,
  asOptionalArray,
  asText,
  isDefined,
  parseEmail,
  parseRut,
} from './seed-parse';

export const DEFAULT_SEED_DATA_FILE = join(__dirname, '..', 'seed-data.json');

export interface SeedUser {
  name: string;
  email: string;
  rut: string;
}

export type SeedAdmin = SeedUser;

export interface SeedWorkspaceAdmin {
  email: string;
  active: boolean;
}

export interface SeedWorkspace extends SeedWorkspaceContent {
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
  // Instructores y colaboradores. Usan una contraseña distinta a la de los admins.
  users: SeedUser[];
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
  const problems: Problems = [];
  const root = asObject(raw, 'raíz', problems);
  const emails = new Set<string>();
  const ruts = new Set<string>();

  const admins = parsePeople(asArray(root?.admins, 'admins', problems), 'admins', emails, ruts, problems);
  const users = parsePeople(
    asOptionalArray(root?.users, 'users', problems),
    'users',
    emails,
    ruts,
    problems,
  );
  const adminEmails = new Set(admins.map((admin) => admin.email));
  const userEmails = new Set(users.map((user) => user.email));

  const organizations = asArray(root?.organizations, 'organizations', problems).map((org, i) =>
    parseOrganization(org, `organizations[${i}]`, adminEmails, userEmails, problems),
  );
  const orgKeys = new Set<string>();
  organizations.forEach((org, i) => {
    if (!org) return;
    const key = org.rut ?? org.name;
    if (orgKeys.has(key)) problems.push(`organizations[${i}]: organización repetida (${key})`);
    orgKeys.add(key);
  });

  if (problems.length > 0) throw new SeedDataError(problems);
  return { admins, users, organizations: organizations as SeedOrganization[] };
}

function parsePeople(
  list: unknown[],
  path: string,
  emails: Set<string>,
  ruts: Set<string>,
  problems: Problems,
): SeedUser[] {
  return list
    .map((raw, i) => {
      const person = parsePerson(raw, `${path}[${i}]`, problems);
      if (!person) return undefined;
      if (emails.has(person.email)) problems.push(`${path}[${i}]: email repetido ${person.email}`);
      if (ruts.has(person.rut)) problems.push(`${path}[${i}]: rut repetido ${person.rut}`);
      emails.add(person.email);
      ruts.add(person.rut);
      return person;
    })
    .filter(isDefined);
}

function parsePerson(raw: unknown, path: string, problems: Problems): SeedUser | undefined {
  const person = asObject(raw, path, problems);
  if (!person) return undefined;
  const name = asText(person.name, `${path}.name`, problems);
  const email = parseEmail(person.email, `${path}.email`, problems);
  const rut = parseRut(person.rut, `${path}.rut`, problems);
  return name && email && rut ? { name, email, rut } : undefined;
}

function parseOrganization(
  raw: unknown,
  path: string,
  adminEmails: Set<string>,
  userEmails: Set<string>,
  problems: Problems,
): SeedOrganization | undefined {
  const org = asObject(raw, path, problems);
  if (!org) return undefined;
  const name = asText(org.name, `${path}.name`, problems);
  const rut = org.rut === undefined ? undefined : parseRut(org.rut, `${path}.rut`, problems);

  const workspaceNames = new Set<string>();
  const workspaces = asArray(org.workspaces, `${path}.workspaces`, problems).map((ws, i) => {
    const wsPath = `${path}.workspaces[${i}]`;
    const workspace = parseWorkspace(ws, wsPath, adminEmails, userEmails, problems);
    if (workspace && workspaceNames.has(workspace.name)) {
      problems.push(`${wsPath}: workspace repetido "${workspace.name}"`);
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
  userEmails: Set<string>,
  problems: Problems,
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
      const active = asBoolean(admin.active, `${entryPath}.active`, true, problems);
      if (!email) return undefined;
      if (!adminEmails.has(email)) problems.push(`${entryPath}: ${email} no está en la lista admins`);
      if (seen.has(email)) problems.push(`${entryPath}: ${email} aparece dos veces`);
      seen.add(email);
      return { email, active };
    })
    .filter(isDefined);

  if (!admins.some((admin) => admin.active)) {
    problems.push(`${path}.admins: el workspace necesita al menos un admin activo`);
  }
  const content = parseWorkspaceContent(ws, path, userEmails, problems);
  return name ? { name, admins, ...content } : undefined;
}
