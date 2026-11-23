import { MAX_OPTIONS, MIN_OPTIONS } from '../../src/courses/access/course-readiness';
import {
  Problems,
  asArray,
  asBoolean,
  asEnum,
  asInteger,
  asObject,
  asOptionalArray,
  asOptionalText,
  asScore,
  asText,
  isDefined,
  parseEmail,
} from './seed-parse';

const MEMBER_ROLES = ['instructor', 'collaborator', 'auditor'] as const;
const VERSION_STATUSES = ['draft', 'published', 'retired'] as const;
const PROGRESS_STATUSES = ['pending', 'in_progress', 'completed', 'expired'] as const;
const DEFAULT_PASSING_SCORE = 70;
const DEFAULT_ASSIGNED_DAYS_AGO = 20;
const MAX_DAYS = 365;

export type SeedMemberRole = (typeof MEMBER_ROLES)[number];
export type SeedVersionStatus = (typeof VERSION_STATUSES)[number];
export type SeedProgressStatus = (typeof PROGRESS_STATUSES)[number];

export interface SeedMember {
  email: string;
  role: SeedMemberRole;
  active: boolean;
}

export interface SeedTeam {
  name: string;
  members: string[];
  formerMembers: string[];
  // Se unen después de las asignaciones del equipo, así que quedan sin el curso.
  recentMembers: string[];
}

export interface SeedModule {
  title: string;
  instructions?: string;
  // El seed sube un PDF de ejemplo. Solo un borrador puede tener módulos sin archivo.
  withFile: boolean;
}

export interface SeedOption {
  content: string;
  correct: boolean;
}

export interface SeedQuestion {
  prompt: string;
  options: SeedOption[];
}

export interface SeedVersion {
  status: SeedVersionStatus;
  modules: SeedModule[];
  questions: SeedQuestion[];
}

export interface SeedCourse {
  title: string;
  description?: string;
  instructor?: string;
  passingScore: number;
  maxAttempts?: number;
  versions: SeedVersion[];
}

export interface SeedProgress {
  email: string;
  status: SeedProgressStatus;
  completedModules: number;
  completedDaysAgo?: number;
  scores: number[];
}

export interface SeedAssignment {
  course: string;
  team: string;
  version: number;
  assignedDaysAgo: number;
  dueInDays: number | null;
  // Los colaboradores del equipo que no aparecen quedan pending (o expired en una versión retirada).
  progress: SeedProgress[];
}

export interface SeedAudit {
  auditor: string;
  course: string;
  team: string;
}

export interface SeedWorkspaceContent {
  members: SeedMember[];
  teams: SeedTeam[];
  courses: SeedCourse[];
  assignments: SeedAssignment[];
  audits: SeedAudit[];
}

export function parseWorkspaceContent(
  ws: Record<string, unknown>,
  path: string,
  userEmails: Set<string>,
  problems: Problems,
): SeedWorkspaceContent {
  const members = parseMembers(ws.members, `${path}.members`, userEmails, problems);
  const collaborators = new Set(
    members.filter((m) => m.role === 'collaborator' && m.active).map((m) => m.email),
  );
  const instructors = new Set(
    members.filter((m) => m.role === 'instructor' && m.active).map((m) => m.email),
  );

  const teams = parseUnique(ws.teams, `${path}.teams`, 'name', problems, (raw, p) =>
    parseTeam(raw, p, collaborators, problems),
  );
  const courses = parseUnique(ws.courses, `${path}.courses`, 'title', problems, (raw, p) =>
    parseCourse(raw, p, instructors, problems),
  );
  const assignments = parseAssignments(ws.assignments, `${path}.assignments`, teams, courses, problems);
  const auditors = new Set(
    members.filter((m) => m.role === 'auditor' && m.active).map((m) => m.email),
  );
  const audits = parseAudits(ws.audits, `${path}.audits`, auditors, assignments, problems);
  return { members, teams, courses, assignments, audits };
}

function parseAudits(
  value: unknown,
  path: string,
  auditors: Set<string>,
  assignments: SeedAssignment[],
  problems: Problems,
): SeedAudit[] {
  return asOptionalArray(value, path, problems)
    .map((raw, i) => {
      const p = `${path}[${i}]`;
      const entry = asObject(raw, p, problems);
      if (!entry) return undefined;
      const auditor = parseEmail(entry.auditor, `${p}.auditor`, problems);
      const course = asText(entry.course, `${p}.course`, problems);
      const team = asText(entry.team, `${p}.team`, problems);
      if (!auditor || !course || !team) return undefined;
      if (!auditors.has(auditor)) problems.push(`${p}.auditor: ${auditor} no es un auditor activo del workspace`);
      if (!assignments.some((a) => a.course === course && a.team === team)) {
        problems.push(`${p}: "${course}" no está asignado al equipo "${team}"`);
      }
      return { auditor, course, team };
    })
    .filter(isDefined);
}

function parseMembers(
  value: unknown,
  path: string,
  userEmails: Set<string>,
  problems: Problems,
): SeedMember[] {
  const seen = new Set<string>();
  return asOptionalArray(value, path, problems)
    .map((raw, i) => {
      const p = `${path}[${i}]`;
      const member = asObject(raw, p, problems);
      if (!member) return undefined;
      const email = parseEmail(member.email, `${p}.email`, problems);
      const role = asEnum(member.role, `${p}.role`, MEMBER_ROLES, problems);
      const active = asBoolean(member.active, `${p}.active`, true, problems);
      if (!email || !role) return undefined;
      if (!userEmails.has(email)) problems.push(`${p}: ${email} no está en la lista users`);
      if (seen.has(email)) problems.push(`${p}: ${email} aparece dos veces`);
      seen.add(email);
      return { email, role, active };
    })
    .filter(isDefined);
}

function parseUnique<T>(
  value: unknown,
  path: string,
  key: 'name' | 'title',
  problems: Problems,
  parse: (raw: unknown, path: string) => T | undefined,
): T[] {
  const seen = new Set<string>();
  return asOptionalArray(value, path, problems)
    .map((raw, i) => {
      const item = parse(raw, `${path}[${i}]`);
      if (!item) return undefined;
      const value = (item as Record<string, string>)[key];
      if (seen.has(value)) problems.push(`${path}[${i}]: ${key} repetido "${value}"`);
      seen.add(value);
      return item;
    })
    .filter(isDefined);
}

function parseTeam(
  raw: unknown,
  path: string,
  collaborators: Set<string>,
  problems: Problems,
): SeedTeam | undefined {
  const team = asObject(raw, path, problems);
  if (!team) return undefined;
  const name = asText(team.name, `${path}.name`, problems);
  const emailList = (field: 'members' | 'formerMembers' | 'recentMembers') => {
    const seen = new Set<string>();
    return asOptionalArray(team[field], `${path}.${field}`, problems)
      .map((value, i) => {
        const p = `${path}.${field}[${i}]`;
        const email = parseEmail(value, p, problems);
        if (!email) return undefined;
        if (!collaborators.has(email)) {
          problems.push(`${p}: ${email} no es un colaborador activo del workspace`);
        }
        if (seen.has(email)) problems.push(`${p}: ${email} aparece dos veces`);
        seen.add(email);
        return email;
      })
      .filter(isDefined);
  };
  const members = emailList('members');
  const formerMembers = emailList('formerMembers');
  const recentMembers = emailList('recentMembers');
  for (const email of recentMembers.filter((e) => members.includes(e))) {
    problems.push(`${path}.recentMembers: ${email} ya está en members`);
  }
  return name ? { name, members, formerMembers, recentMembers } : undefined;
}

function parseCourse(
  raw: unknown,
  path: string,
  instructors: Set<string>,
  problems: Problems,
): SeedCourse | undefined {
  const course = asObject(raw, path, problems);
  if (!course) return undefined;
  const title = asText(course.title, `${path}.title`, problems);
  const description = asOptionalText(course.description, `${path}.description`, problems);

  let instructor: string | undefined;
  if (course.instructor !== undefined) {
    instructor = parseEmail(course.instructor, `${path}.instructor`, problems);
    if (instructor && !instructors.has(instructor)) {
      problems.push(`${path}.instructor: ${instructor} no es un instructor activo del workspace`);
    }
  }

  const passingScore =
    course.passingScore === undefined
      ? DEFAULT_PASSING_SCORE
      : (asScore(course.passingScore, `${path}.passingScore`, problems) ?? DEFAULT_PASSING_SCORE);
  const maxAttempts =
    course.maxAttempts === undefined
      ? undefined
      : asInteger(course.maxAttempts, `${path}.maxAttempts`, problems, { min: 1 });

  const versions = asArray(course.versions, `${path}.versions`, problems)
    .map((v, i) => parseVersion(v, `${path}.versions[${i}]`, instructor !== undefined, problems))
    .filter(isDefined);
  for (const status of ['draft', 'published'] as const) {
    if (versions.filter((v) => v.status === status).length > 1) {
      problems.push(`${path}.versions: solo puede haber una versión ${status}`);
    }
  }

  return title ? { title, description, instructor, passingScore, maxAttempts, versions } : undefined;
}

// Una versión publicada o retirada pasó por POST /publish, así que cumple sus requisitos.
function parseVersion(
  raw: unknown,
  path: string,
  hasInstructor: boolean,
  problems: Problems,
): SeedVersion | undefined {
  const version = asObject(raw, path, problems);
  if (!version) return undefined;
  const status = asEnum(version.status, `${path}.status`, VERSION_STATUSES, problems);
  const modules = asOptionalArray(version.modules, `${path}.modules`, problems)
    .map((m, i) => parseModule(m, `${path}.modules[${i}]`, problems))
    .filter(isDefined);
  const questions = asOptionalArray(version.questions, `${path}.questions`, problems)
    .map((q, i) => parseQuestion(q, `${path}.questions[${i}]`, problems))
    .filter(isDefined);
  if (!status) return undefined;

  if (status !== 'draft') {
    if (!hasInstructor) problems.push(`${path}: una versión ${status} necesita que el curso tenga instructor`);
    if (modules.length === 0) problems.push(`${path}: una versión ${status} necesita al menos un módulo`);
    if (questions.length === 0) problems.push(`${path}: una versión ${status} necesita al menos una pregunta`);
    modules.forEach((m, i) => {
      if (!m.withFile) problems.push(`${path}.modules[${i}]: solo un borrador puede tener módulos sin archivo`);
    });
  }
  return { status, modules, questions };
}

function parseModule(raw: unknown, path: string, problems: Problems): SeedModule | undefined {
  const module = asObject(raw, path, problems);
  if (!module) return undefined;
  const title = asText(module.title, `${path}.title`, problems);
  const instructions = asOptionalText(module.instructions, `${path}.instructions`, problems);
  const withFile = asBoolean(module.withFile, `${path}.withFile`, true, problems);
  return title ? { title, instructions, withFile } : undefined;
}

function parseQuestion(raw: unknown, path: string, problems: Problems): SeedQuestion | undefined {
  const question = asObject(raw, path, problems);
  if (!question) return undefined;
  const prompt = asText(question.prompt, `${path}.prompt`, problems);
  const options = asArray(question.options, `${path}.options`, problems)
    .map((raw, i) => {
      const p = `${path}.options[${i}]`;
      const option = asObject(raw, p, problems);
      if (!option) return undefined;
      const content = asText(option.content, `${p}.content`, problems);
      const correct = asBoolean(option.correct, `${p}.correct`, false, problems);
      return content ? { content, correct } : undefined;
    })
    .filter(isDefined);
  if (options.length < MIN_OPTIONS || options.length > MAX_OPTIONS) {
    problems.push(`${path}.options: debe tener entre ${MIN_OPTIONS} y ${MAX_OPTIONS} opciones`);
  }
  if (options.filter((o) => o.correct).length !== 1) {
    problems.push(`${path}.options: debe tener exactamente una opción correcta`);
  }
  return prompt ? { prompt, options } : undefined;
}

function parseAssignments(
  value: unknown,
  path: string,
  teams: SeedTeam[],
  courses: SeedCourse[],
  problems: Problems,
): SeedAssignment[] {
  const teamCourses = new Set<string>();
  const assigned = new Set<string>();
  return asOptionalArray(value, path, problems)
    .map((raw, i) => {
      const p = `${path}[${i}]`;
      const assignment = parseAssignment(raw, p, teams, courses, problems);
      if (!assignment) return undefined;
      const version = `la versión ${assignment.version} de "${assignment.course}"`;
      const teamKey = `${assignment.team}|${assignment.course}|${assignment.version}`;
      if (teamCourses.has(teamKey)) {
        problems.push(`${p}: el equipo "${assignment.team}" ya tiene asignada ${version}`);
      }
      teamCourses.add(teamKey);
      // Una persona tiene una sola asignación por curso: la del primer equipo que se lo asigna.
      const keyOf = (email: string) => `${email}|${assignment.course}`;
      for (const { email } of assignment.progress) {
        if (assigned.has(keyOf(email))) {
          problems.push(`${p}: ${email} ya recibió "${assignment.course}" por otro equipo; su progreso va en esa asignación`);
        }
      }
      const team = teams.find((t) => t.name === assignment.team)!;
      for (const email of team.members) assigned.add(keyOf(email));
      return assignment;
    })
    .filter(isDefined);
}

function parseAssignment(
  raw: unknown,
  path: string,
  teams: SeedTeam[],
  courses: SeedCourse[],
  problems: Problems,
): SeedAssignment | undefined {
  const entry = asObject(raw, path, problems);
  if (!entry) return undefined;
  const courseTitle = asText(entry.course, `${path}.course`, problems);
  const teamName = asText(entry.team, `${path}.team`, problems);
  const course = courses.find((c) => c.title === courseTitle);
  const team = teams.find((t) => t.name === teamName);
  if (courseTitle && !course) problems.push(`${path}.course: no existe el curso "${courseTitle}" en el workspace`);
  if (teamName && !team) problems.push(`${path}.team: no existe el equipo "${teamName}" en el workspace`);

  const assignedDaysAgo =
    entry.assignedDaysAgo === undefined
      ? DEFAULT_ASSIGNED_DAYS_AGO
      : asInteger(entry.assignedDaysAgo, `${path}.assignedDaysAgo`, problems, { min: 1, max: MAX_DAYS });
  // El CHECK de la base exige due_at >= assigned_at.
  const dueInDays =
    entry.dueInDays === undefined || entry.dueInDays === null
      ? null
      : asInteger(entry.dueInDays, `${path}.dueInDays`, problems, {
          min: -(assignedDaysAgo ?? DEFAULT_ASSIGNED_DAYS_AGO),
          max: MAX_DAYS,
        });
  if (!course || !team || assignedDaysAgo === undefined || dueInDays === undefined) return undefined;

  const version = defaultVersion(entry.version, `${path}.version`, course, problems);
  if (version === undefined) return undefined;
  const { status, modules } = course.versions[version - 1];
  if (status === 'draft') {
    problems.push(`${path}.version: no se puede asignar una versión en borrador`);
    return undefined;
  }
  if (team.members.length === 0) {
    problems.push(`${path}.team: el equipo "${team.name}" no tiene colaboradores activos`);
  }

  const seen = new Set<string>();
  const progress = asOptionalArray(entry.progress, `${path}.progress`, problems)
    .map((raw, i) => {
      const p = `${path}.progress[${i}]`;
      const item = parseProgress(raw, p, {
        moduleCount: modules.length,
        passingScore: course.passingScore,
        maxAttempts: course.maxAttempts,
        assignedDaysAgo,
        retired: status === 'retired',
      }, problems);
      if (!item) return undefined;
      if (!team.members.includes(item.email)) {
        problems.push(`${p}: ${item.email} no es miembro actual del equipo "${team.name}"`);
      }
      if (seen.has(item.email)) problems.push(`${p}: ${item.email} aparece dos veces`);
      seen.add(item.email);
      return item;
    })
    .filter(isDefined);

  return { course: course.title, team: team.name, version, assignedDaysAgo, dueInDays, progress };
}

function defaultVersion(
  value: unknown,
  path: string,
  course: SeedCourse,
  problems: Problems,
): number | undefined {
  if (value !== undefined) {
    return asInteger(value, path, problems, { min: 1, max: course.versions.length });
  }
  const index = course.versions.findIndex((v) => v.status === 'published');
  if (index === -1) {
    problems.push(`${path}: el curso "${course.title}" no tiene versión publicada; indica version`);
    return undefined;
  }
  return index + 1;
}

interface ProgressRules {
  moduleCount: number;
  passingScore: number;
  maxAttempts?: number;
  assignedDaysAgo: number;
  retired: boolean;
}

function parseProgress(
  raw: unknown,
  path: string,
  rules: ProgressRules,
  problems: Problems,
): SeedProgress | undefined {
  const item = asObject(raw, path, problems);
  if (!item) return undefined;
  const email = parseEmail(item.email, `${path}.email`, problems);
  const status = asEnum(item.status, `${path}.status`, PROGRESS_STATUSES, problems);
  if (!email || !status) return undefined;

  if (status === 'expired' && !rules.retired) {
    problems.push(`${path}.status: expired solo aplica a versiones retiradas`);
  }
  if ((status === 'pending' || status === 'in_progress') && rules.retired) {
    problems.push(`${path}.status: en una versión retirada la asignación está completed o expired`);
  }

  const completedModules =
    status === 'completed'
      ? rules.moduleCount
      : status === 'pending'
        ? 0
        : (asInteger(item.completedModules ?? 0, `${path}.completedModules`, problems, {
            min: 0,
            max: rules.moduleCount,
          }) ?? 0);

  const scores = asOptionalArray(item.scores, `${path}.scores`, problems)
    .map((s, i) => asScore(s, `${path}.scores[${i}]`, problems))
    .filter(isDefined);
  if (status === 'completed' && scores.length === 0) scores.push(100);
  checkScores(scores, status, completedModules, path, rules, problems);

  let completedDaysAgo: number | undefined;
  if (status === 'completed') {
    completedDaysAgo = asInteger(item.completedDaysAgo, `${path}.completedDaysAgo`, problems, {
      min: 0,
      max: rules.assignedDaysAgo - 1,
    });
    if (completedDaysAgo === undefined) return undefined;
  } else if (item.completedDaysAgo !== undefined) {
    problems.push(`${path}.completedDaysAgo: solo aplica a status completed`);
  }

  return { email, status, completedModules, completedDaysAgo, scores };
}

function checkScores(
  scores: number[],
  status: SeedProgressStatus,
  completedModules: number,
  path: string,
  { moduleCount, passingScore, maxAttempts }: ProgressRules,
  problems: Problems,
): void {
  if (scores.length === 0) return;
  if (status === 'pending') {
    problems.push(`${path}.scores: una asignación pending no tiene intentos`);
    return;
  }
  if (completedModules < moduleCount) {
    problems.push(`${path}.scores: solo se rinde la evaluación tras completar todos los módulos`);
  }
  if (maxAttempts !== undefined && scores.length > maxAttempts) {
    problems.push(`${path}.scores: el curso permite como máximo ${maxAttempts} intento(s)`);
  }
  const failed = status === 'completed' ? scores.slice(0, -1) : scores;
  if (failed.some((s) => s >= passingScore)) {
    problems.push(`${path}.scores: solo el último intento de una asignación completada puede aprobar (${passingScore})`);
  }
  if (status === 'completed' && scores[scores.length - 1] < passingScore) {
    problems.push(`${path}.scores: el último intento debe aprobar (${passingScore}) para estar completed`);
  }
}
