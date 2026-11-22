import { createHash, randomUUID } from 'node:crypto';
import {
  AssignmentStatus,
  EntityType,
  ResourceStatus,
  UserRole,
  UserStatus,
  VersionStatus,
} from '../../src/generated/prisma/client';
import { isCompletedOnTime } from '../../src/assignments/assignment-state';
import { isPastDue } from '../../src/assignments/due-dates';
import type { StorageService } from '../../src/storage/storage.service';
import { samplePdf } from './sample-pdf';
import {
  SeedAssignment,
  SeedAudit,
  SeedCourse,
  SeedMember,
  SeedProgress,
  SeedTeam,
} from './seed-content-data';
import { SeedData, SeedWorkspace } from './seed-data';
import {
  AuditEntry,
  PlatformIds,
  SeedConflictError,
  SeedSummary,
  Tx,
  firstActiveAdminId,
  recordAudits,
  upsertUser,
} from './seed-platform';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const AUDIT_SUFFIX = '(seed de contenido)';
const PDF_MIME_TYPE = 'application/pdf';
const LATEST_PUBLISHED_DAYS_AGO = 60;
const DAYS_BETWEEN_VERSIONS = 30;
const TEAM_JOINED_DAYS_AGO = 100;
const FORMER_JOINED_DAYS_AGO = 160;
const FORMER_LEFT_DAYS_AGO = 110;
const RECENT_JOINED_HOURS_AGO = 12;

export interface ContentContext {
  now: Date;
  userPassHash: string | null;
  storage: StorageService;
  // Archivos subidos en esta corrida, para borrarlos si la transacción falla.
  uploadedKeys: string[];
}

interface VersionInfo {
  id: string;
  number: number;
  courseId: string;
  status: VersionStatus;
  passingScore: number;
  moduleIds: string[];
}

interface WorkspaceScope {
  tx: Tx;
  workspaceId: string;
  workspaceName: string;
  authorId: string;
  userIds: Map<string, string>;
  ctx: ContentContext;
  summary: SeedSummary;
  audits: AuditEntry[];
}

// Crea instructores, colaboradores, equipos, cursos y asignaciones. Lo que ya existe no se
// modifica: un curso que alguien editó desde la app queda como está.
export async function seedContent(
  tx: Tx,
  data: SeedData,
  ids: PlatformIds,
  ctx: ContentContext,
  summary: SeedSummary,
): Promise<void> {
  const userIds = new Map(ids.userIds);
  if (data.users.length > 0 && !ctx.userPassHash) {
    throw new Error('Falta la contraseña de los usuarios (SEED_USER_PASSWORD)');
  }
  for (const user of data.users) {
    userIds.set(user.email, await upsertUser(tx, user, ctx.userPassHash!, summary));
  }

  for (const org of data.organizations) {
    for (const workspace of org.workspaces) {
      await seedWorkspaceContent(tx, workspace, ids.workspaceIds.get(workspace)!, userIds, ctx, summary);
    }
  }
}

async function seedWorkspaceContent(
  tx: Tx,
  workspace: SeedWorkspace,
  workspaceId: string,
  userIds: Map<string, string>,
  ctx: ContentContext,
  summary: SeedSummary,
): Promise<void> {
  const scope: WorkspaceScope = {
    tx,
    workspaceId,
    workspaceName: workspace.name,
    authorId: firstActiveAdminId(workspace, userIds),
    userIds,
    ctx,
    summary,
    audits: [],
  };

  for (const member of workspace.members) await ensureMember(scope, member);

  const teams = new Map<string, { id: string; spec: SeedTeam }>();
  for (const team of workspace.teams) teams.set(team.name, { id: await seedTeam(scope, team), spec: team });

  const versions = new Map<string, VersionInfo[]>();
  for (const course of workspace.courses) versions.set(course.title, await seedCourse(scope, course));

  for (const assignment of workspace.assignments) {
    await seedAssignment(scope, assignment, teams.get(assignment.team)!, versions.get(assignment.course)!);
  }

  for (const spec of workspace.audits) {
    const assignment = workspace.assignments.find((a) => a.course === spec.course && a.team === spec.team)!;
    const version = versions.get(spec.course)!.find((v) => v.number === assignment.version)!;
    await seedAudit(scope, spec, teams.get(spec.team)!.id, version);
  }

  await recordAudits(tx, workspaceId, scope.authorId, scope.audits);
}

function audit(scope: WorkspaceScope, entityType: EntityType, entityId: string, description: string) {
  scope.audits.push({ entityType, entityId, description: `${description} ${AUDIT_SUFFIX}` });
}

function daysFromNow(now: Date, days: number): Date {
  return new Date(now.getTime() + days * DAY);
}

async function ensureMember(scope: WorkspaceScope, member: SeedMember): Promise<void> {
  const { tx, workspaceId, ctx, summary } = scope;
  const userId = scope.userIds.get(member.email)!;
  const status = member.active ? UserStatus.active : UserStatus.inactive;
  const target = `${member.role} ${member.email} en "${scope.workspaceName}"`;

  const existing = await tx.userWorkspace.findUnique({
    where: { userId_workspaceId: { userId, workspaceId } },
    select: { role: true, status: true },
  });
  if (existing) {
    const same = existing.role === member.role && existing.status === status;
    summary.unchanged.push(same ? target : `${target} (se mantiene como ${existing.role} ${existing.status})`);
    return;
  }

  await tx.userWorkspace.create({
    data: {
      userId,
      workspaceId,
      role: UserRole[member.role],
      status,
      deactivatedAt: member.active ? null : ctx.now,
    },
  });
  summary.created.push(member.active ? target : `${target} (inactivo)`);
  audit(scope, EntityType.user, userId, `Usuario ${member.email} agregado como ${member.role}`);
}

async function seedTeam(scope: WorkspaceScope, team: SeedTeam): Promise<string> {
  const { tx, workspaceId, ctx, summary } = scope;
  const label = `Equipo "${team.name}" en "${scope.workspaceName}"`;

  let teamId = (
    await tx.team.findUnique({
      where: { workspaceId_name: { workspaceId, name: team.name } },
      select: { id: true },
    })
  )?.id;
  if (teamId) {
    summary.unchanged.push(label);
  } else {
    teamId = (await tx.team.create({ data: { workspaceId, name: team.name }, select: { id: true } })).id;
    summary.created.push(label);
    audit(scope, EntityType.team, teamId, `Equipo "${team.name}" creado`);
  }

  for (const email of team.formerMembers) {
    const userId = await collaboratorId(scope, email, team.name);
    if ((await tx.teamUser.count({ where: { teamId, userId } })) > 0) continue;
    await tx.teamUser.create({
      data: {
        teamId,
        userId,
        workspaceId,
        joinedAt: daysFromNow(ctx.now, -FORMER_JOINED_DAYS_AGO),
        leftAt: daysFromNow(ctx.now, -FORMER_LEFT_DAYS_AGO),
      },
    });
    summary.created.push(`${email} en el historial de "${team.name}" (ya salió)`);
  }

  const current = [
    ...team.members.map((email) => ({ email, joinedAt: daysFromNow(ctx.now, -TEAM_JOINED_DAYS_AGO) })),
    ...team.recentMembers.map((email) => ({
      email,
      joinedAt: new Date(ctx.now.getTime() - RECENT_JOINED_HOURS_AGO * HOUR),
    })),
  ];
  for (const { email, joinedAt } of current) {
    const userId = await collaboratorId(scope, email, team.name);
    if (await tx.teamUser.findFirst({ where: { teamId, userId, leftAt: null }, select: { userId: true } })) {
      continue;
    }
    await tx.teamUser.create({ data: { teamId, userId, workspaceId, joinedAt } });
    summary.created.push(`${email} en el equipo "${team.name}"`);
    audit(scope, EntityType.user, userId, `Usuario ${email} agregado al equipo "${team.name}"`);
  }
  return teamId;
}

// La membresía pudo existir antes del seed con otro rol: en ese caso no se agrega al equipo.
async function collaboratorId(scope: WorkspaceScope, email: string, teamName: string): Promise<string> {
  const userId = scope.userIds.get(email)!;
  const membership = await scope.tx.userWorkspace.findUnique({
    where: { userId_workspaceId: { userId, workspaceId: scope.workspaceId } },
    select: { role: true, status: true },
  });
  if (membership?.role !== UserRole.collaborator || membership.status !== UserStatus.active) {
    throw new SeedConflictError(
      `${email} no es colaborador activo de "${scope.workspaceName}", no puede estar en "${teamName}"`,
    );
  }
  return userId;
}

async function seedCourse(scope: WorkspaceScope, course: SeedCourse): Promise<VersionInfo[]> {
  const { tx, workspaceId, summary } = scope;
  const label = `Curso "${course.title}" en "${scope.workspaceName}"`;

  const existing = await tx.course.findUnique({
    where: { title_workspaceId: { title: course.title, workspaceId } },
    select: {
      id: true,
      versions: {
        select: {
          id: true,
          versionNumber: true,
          status: true,
          passingScore: true,
          modules: { select: { id: true }, orderBy: { position: 'asc' } },
        },
      },
    },
  });
  if (existing) {
    summary.unchanged.push(`${label} (no se modifica su contenido)`);
    return existing.versions.map((v) => ({
      id: v.id,
      number: v.versionNumber,
      courseId: existing.id,
      status: v.status,
      passingScore: Number(v.passingScore),
      moduleIds: v.modules.map((m) => m.id),
    }));
  }

  const instructorId = course.instructor ? scope.userIds.get(course.instructor)! : null;
  const { id: courseId } = await tx.course.create({
    data: { title: course.title, description: course.description ?? null, workspaceId, instructorId },
    select: { id: true },
  });
  audit(scope, EntityType.course, courseId, `Curso "${course.title}" creado`);

  const versions: VersionInfo[] = [];
  for (const [index, version] of course.versions.entries()) {
    const status = VersionStatus[version.status];
    const ageInVersions = course.versions.length - 1 - index;
    const publishedAt =
      status === VersionStatus.draft
        ? null
        : daysFromNow(scope.ctx.now, -(LATEST_PUBLISHED_DAYS_AGO + ageInVersions * DAYS_BETWEEN_VERSIONS));

    const created = await tx.courseVersion.create({
      data: {
        courseId,
        status,
        passingScore: course.passingScore,
        maxAttempts: course.maxAttempts ?? null,
        publishedAt,
      },
      select: { id: true, versionNumber: true },
    });
    const moduleIds: string[] = [];
    for (const [position, module] of version.modules.entries()) {
      const { id: moduleId } = await tx.module.create({
        data: {
          courseVersionId: created.id,
          title: module.title,
          instructions: module.instructions ?? null,
          position: position + 1,
        },
        select: { id: true },
      });
      if (module.withFile) await uploadSampleFile(scope, moduleId, module.title, instructorId);
      moduleIds.push(moduleId);
    }
    for (const [position, question] of version.questions.entries()) {
      await tx.question.create({
        data: {
          courseVersionId: created.id,
          prompt: question.prompt,
          position: position + 1,
          options: {
            create: question.options.map((option, i) => ({
              content: option.content,
              isCorrect: option.correct,
              position: i + 1,
            })),
          },
        },
      });
    }
    if (status === VersionStatus.published) {
      audit(scope, EntityType.course, courseId, `Curso "${course.title}" publicado: listo para asignar`);
    }
    versions.push({
      id: created.id,
      number: created.versionNumber,
      courseId,
      status,
      passingScore: course.passingScore,
      moduleIds,
    });
  }

  const statuses = course.versions.map((v, i) => `v${i + 1} ${v.status}`).join(', ');
  summary.created.push(`${label} (${statuses})`);
  return versions;
}

async function uploadSampleFile(
  scope: WorkspaceScope,
  moduleId: string,
  title: string,
  instructorId: string | null,
): Promise<void> {
  const id = randomUUID();
  const storagePath = `workspaces/${scope.workspaceId}/resources/${id}`;
  const data = samplePdf(title);

  await scope.ctx.storage.save(storagePath, data, PDF_MIME_TYPE);
  scope.ctx.uploadedKeys.push(storagePath);
  await scope.tx.resource.create({
    data: {
      id,
      moduleId,
      mimeType: PDF_MIME_TYPE,
      storagePath,
      contentHash: new Uint8Array(createHash('md5').update(data).digest()),
      originalName: `${title.replace(/[\\/:*?"<>|]/g, '-')}.pdf`,
      sizeBytes: data.length,
      uploadedBy: instructorId ?? scope.authorId,
      status: ResourceStatus.ready,
    },
  });
}

async function seedAssignment(
  scope: WorkspaceScope,
  assignment: SeedAssignment,
  { id: teamId, spec: team }: { id: string; spec: SeedTeam },
  versions: VersionInfo[],
): Promise<void> {
  const { tx, workspaceId, ctx, summary } = scope;
  const label = `Asignación de "${assignment.course}" v${assignment.version} al equipo "${assignment.team}"`;
  const version = versions.find((v) => v.number === assignment.version);
  if (!version || version.status === VersionStatus.draft) {
    throw new SeedConflictError(
      `${label}: el curso ya existía y no tiene una versión ${assignment.version} asignable`,
    );
  }

  // Igual que POST /api/assignments: solo los colaboradores activos que hoy están en el equipo.
  const members = await tx.teamUser.findMany({
    where: {
      teamId,
      leftAt: null,
      membership: { role: UserRole.collaborator, status: UserStatus.active },
    },
    select: { userId: true, membership: { select: { user: { select: { email: true } } } } },
  });

  const assignedAt = daysFromNow(ctx.now, -assignment.assignedDaysAgo);
  const dueAt = assignment.dueInDays === null ? null : daysFromNow(ctx.now, assignment.dueInDays);

  const teamCourseKey = { teamId_courseVersionId: { teamId, courseVersionId: version.id } };
  const teamCourseCreated = !(await tx.teamCourse.findUnique({ where: teamCourseKey, select: { teamId: true } }));
  if (teamCourseCreated) {
    await tx.teamCourse.create({
      data: { teamId, courseVersionId: version.id, workspaceId, assignedBy: scope.authorId, assignedAt, dueAt },
    });
  }

  const recent = new Set(team.recentMembers);
  let created = 0;
  let notAssigned = 0;
  for (const { userId, membership } of members) {
    if (recent.has(membership.user.email)) {
      notAssigned++;
      continue;
    }
    const exists = await tx.courseAssignment.findUnique({
      where: { userId_courseVersionId: { userId, courseVersionId: version.id } },
      select: { id: true },
    });
    if (exists) continue;

    const email = membership.user.email;
    const progress =
      assignment.progress.find((p) => p.email === email) ?? defaultProgress(email, version.status);
    const timeline = buildTimeline(progress, assignedAt, ctx.now, version);

    const { id: assignmentId } = await tx.courseAssignment.create({
      data: {
        workspaceId,
        userId,
        courseVersionId: version.id,
        assignedBy: scope.authorId,
        assignedAt,
        status: AssignmentStatus[progress.status],
        startedAt: timeline.startedAt,
        completedAt: timeline.completedAt,
      },
      select: { id: true },
    });
    if (timeline.modules.length > 0) {
      await tx.moduleProgress.createMany({
        data: timeline.modules.map((m) => ({ assignmentId, ...m })),
      });
    }
    // De a uno: el trigger numera los intentos en el orden en que se insertan.
    for (const attempt of timeline.attempts) {
      await tx.evaluationAttempt.create({ data: { assignmentId, ...attempt } });
    }
    created++;
  }

  const skipped = members.length - notAssigned - created;
  if (!teamCourseCreated && created === 0) {
    summary.unchanged.push(`${label} (${skipped} ya existían)`);
    return;
  }
  summary.created.push(`${label}: ${created} creada(s)${skipped > 0 ? `, ${skipped} ya existían` : ''}`);
  audit(scope, EntityType.course, version.courseId, `Curso "${assignment.course}" asignado al equipo "${assignment.team}"`);
}

async function seedAudit(
  scope: WorkspaceScope,
  spec: SeedAudit,
  teamId: string,
  version: VersionInfo,
): Promise<void> {
  const { tx, workspaceId, ctx, summary } = scope;
  const label = `Auditoría de "${spec.course}" en "${spec.team}" para ${spec.auditor}`;
  const auditorId = scope.userIds.get(spec.auditor)!;

  const membership = await tx.userWorkspace.findUnique({
    where: { userId_workspaceId: { userId: auditorId, workspaceId } },
    select: { role: true, status: true },
  });
  if (membership?.role !== UserRole.auditor || membership.status !== UserStatus.active) {
    throw new SeedConflictError(`${spec.auditor} no es auditor activo de "${scope.workspaceName}"`);
  }

  const existing = await tx.complianceAudit.count({
    where: { workspaceId, auditorId, targets: { some: { teamId, courseId: version.courseId } } },
  });
  if (existing > 0) {
    summary.unchanged.push(label);
    return;
  }

  const teamCourse = await tx.teamCourse.findUniqueOrThrow({
    where: { teamId_courseVersionId: { teamId, courseVersionId: version.id } },
    select: { dueAt: true },
  });
  const members = await tx.teamUser.findMany({
    where: {
      teamId,
      leftAt: null,
      membership: { role: UserRole.collaborator, status: UserStatus.active },
    },
    select: { userId: true },
  });
  const assignments = await tx.courseAssignment.findMany({
    where: {
      workspaceId,
      userId: { in: members.map(({ userId }) => userId) },
      courseVersion: { courseId: version.courseId },
    },
    select: { userId: true, status: true, completedAt: true },
  });

  const { dueAt } = teamCourse;
  const completed = assignments.filter(({ status }) => status === AssignmentStatus.completed);
  const completedOnTime = completed.filter((a) => isCompletedOnTime({ ...a, dueAt })).length;
  const pending = assignments.length - completed.length;
  const overdueIncomplete = isPastDue(dueAt, ctx.now) ? pending : 0;

  await tx.complianceAudit.create({
    data: {
      workspaceId,
      auditorId,
      capturedAt: ctx.now,
      uniqueMemberCount: new Set(assignments.map(({ userId }) => userId)).size,
      targets: {
        create: {
          teamId,
          teamName: spec.team,
          courseId: version.courseId,
          courseVersionId: version.id,
          courseTitle: spec.course,
          dueAt,
          assigned: assignments.length,
          completedOnTime,
          completedLate: completed.length - completedOnTime,
          overdueIncomplete,
          inProgress: pending - overdueIncomplete,
        },
      },
    },
  });
  summary.created.push(`${label}: ${assignments.length} asignación(es)`);
}

function defaultProgress(email: string, status: VersionStatus): SeedProgress {
  return {
    email,
    status: status === VersionStatus.retired ? 'expired' : 'pending',
    completedModules: 0,
    scores: [],
  };
}

export interface Timeline {
  startedAt: Date | null;
  completedAt: Date | null;
  modules: { moduleId: string; startedAt: Date; completedAt: Date | null }[];
  attempts: { startedAt: Date; submittedAt: Date; score: number; passed: boolean }[];
}

export function buildTimeline(
  progress: SeedProgress,
  assignedAt: Date,
  now: Date,
  { moduleIds, passingScore }: Pick<VersionInfo, 'moduleIds' | 'passingScore'>,
): Timeline {
  const { status, completedModules, scores } = progress;
  const started =
    status === 'in_progress' || status === 'completed' || completedModules > 0 || scores.length > 0;
  if (!started) return { startedAt: null, completedAt: null, modules: [], attempts: [] };

  const completed = status === 'completed';
  const end = completed ? daysFromNow(now, -progress.completedDaysAgo!) : now;
  const startedAt = new Date(assignedAt.getTime() + Math.min(DAY, (end.getTime() - assignedAt.getTime()) / 4));

  const events = completedModules + scores.length;
  const steps = completed ? events : events + 1;
  const step = (end.getTime() - startedAt.getTime()) / steps;
  const at = (k: number) => new Date(startedAt.getTime() + k * step);

  const modules: Timeline['modules'] = moduleIds.slice(0, completedModules).map((moduleId, i) => ({
    moduleId,
    startedAt: at(i),
    completedAt: at(i + 1),
  }));
  if (status === 'in_progress' && completedModules < moduleIds.length) {
    modules.push({ moduleId: moduleIds[completedModules], startedAt: at(completedModules), completedAt: null });
  }
  const attempts = scores.map((score, j) => ({
    startedAt: at(completedModules + j),
    submittedAt: at(completedModules + j + 1),
    score,
    passed: score >= passingScore,
  }));

  return { startedAt, completedAt: completed ? end : null, modules, attempts };
}
