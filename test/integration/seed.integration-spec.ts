import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { computeVerifierDigit } from '../../src/common/rut/rut';
import { AssignmentStatus } from '../../src/generated/prisma/client';
import { PrismaService } from '../../src/prisma/prisma.service';
import { StorageService } from '../../src/storage/storage.service';
import { seedContent } from '../../prisma/seed/seed-content';
import { DEFAULT_SEED_DATA_FILE, SeedData, parseSeedData } from '../../prisma/seed/seed-data';
import { SeedSummary, Tx, emptySummary, seedPlatform } from '../../prisma/seed/seed-platform';

class MemoryStorage implements Pick<StorageService, 'save' | 'delete'> {
  readonly files = new Map<string, Buffer>();
  async save(key: string, data: Buffer) {
    this.files.set(key, data);
  }
  async delete(key: string) {
    this.files.delete(key);
  }
}

class Rollback extends Error {}

// El seed real con emails, RUTs y organizaciones únicos, para no chocar con datos locales.
function uniqueSeedData(): SeedData {
  const suffix = randomUUID().slice(0, 8);
  const json = readFileSync(DEFAULT_SEED_DATA_FILE, 'utf8')
    .replace(/@example\.com/g, `.${suffix}@trace.test`)
    .replace(/"rut": "\d+-[\dK]"/g, () => {
      const body = String(10_000_000 + Math.floor(Math.random() * 89_999_999));
      return `"rut": "${body}-${computeVerifierDigit(body)}"`;
    })
    .replace(/Demo"/g, `Demo ${suffix}"`);
  return parseSeedData(JSON.parse(json));
}

// Requiere Postgres con las migraciones aplicadas. Todo se revierte al final.
describe('Seed de plataforma y contenido (integración con DB)', () => {
  let prisma: PrismaService;

  beforeAll(() => {
    prisma = new PrismaService();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function inRollback(callback: (tx: Tx) => Promise<void>) {
    await expect(
      prisma.$transaction(
        async (tx) => {
          await callback(tx);
          throw new Rollback();
        },
        { timeout: 120_000 },
      ),
    ).rejects.toBeInstanceOf(Rollback);
  }

  async function run(tx: Tx, data: SeedData, storage: MemoryStorage, now: Date): Promise<SeedSummary> {
    const summary = emptySummary();
    const ids = await seedPlatform(tx, data, 'hash-admin', summary);
    const ctx = { now, userPassHash: 'hash-user', storage: storage as unknown as StorageService, uploadedKeys: [] };
    await seedContent(tx, data, ids, ctx, summary);
    return summary;
  }

  it('crea todo el contenido y una segunda corrida no cambia nada', async () => {
    const data = uniqueSeedData();
    const storage = new MemoryStorage();
    const now = new Date();
    const emails = [...data.admins, ...data.users].map((u) => u.email);

    await inRollback(async (tx) => {
      const first = await run(tx, data, storage, now);
      expect(first.created.length).toBeGreaterThan(0);

      const userWhere = { user: { email: { in: emails } } };
      const [teams, courses, assignments, resources] = await Promise.all([
        tx.team.count({ where: { workspace: { members: { some: userWhere } } } }),
        tx.course.count({ where: { workspace: { members: { some: userWhere } } } }),
        tx.courseAssignment.findMany({
          where: { user: userWhere },
          select: { status: true },
        }),
        tx.resource.count({ where: { uploader: { email: { in: emails } } } }),
      ]);
      expect(teams).toBe(7);
      expect(courses).toBe(8);
      expect(assignments).toHaveLength(28);
      expect(resources).toBe(19);
      expect(storage.files.size).toBe(19);

      const statuses = new Set(assignments.map((a) => a.status));
      expect(statuses).toEqual(
        new Set([AssignmentStatus.pending, AssignmentStatus.in_progress, AssignmentStatus.completed]),
      );
      const teamCourses = await tx.teamCourse.findMany({
        where: { team: { workspace: { members: { some: userWhere } } } },
        select: {
          dueAt: true,
          team: { select: { members: { where: { leftAt: null }, select: { userId: true } } } },
          courseVersion: { select: { assignments: { select: { userId: true, completedAt: true } } } },
        },
      });
      expect(teamCourses).toHaveLength(10);
      expect(teamCourses.some(({ dueAt }) => dueAt && dueAt > now)).toBe(true);
      expect(teamCourses.some(({ dueAt }) => dueAt === null)).toBe(true);
      const completedBeforeTeamDue = teamCourses
        .filter(({ dueAt }) => dueAt && dueAt < now)
        .flatMap(({ dueAt, team, courseVersion }) => {
          const memberIds = new Set(team.members.map(({ userId }) => userId));
          return courseVersion.assignments
            .filter(({ userId, completedAt }) => memberIds.has(userId) && completedAt)
            .map(({ completedAt }) => completedAt! <= dueAt!);
        });
      expect(completedBeforeTeamDue).toContain(true);
      expect(completedBeforeTeamDue).toContain(false);

      const second = await run(tx, data, storage, now);
      expect(second.created).toEqual([]);
      expect(second.updated).toEqual([]);
      expect(storage.files.size).toBe(19);
      await expect(tx.courseAssignment.count({ where: { user: userWhere } })).resolves.toBe(28);
    });
  }, 120_000);
});
