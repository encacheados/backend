import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import { PrismaClient } from '../src/generated/prisma/client';
import { createStorageService } from '../src/storage/storage.factory';
import { seedContent } from './seed/seed-content';
import { loadSeedData } from './seed/seed-data';
import { isLocalDatabase, readPassword, resolveTargetDatabase } from './seed/seed-guards';
import { SeedSummary, emptySummary, seedPlatform } from './seed/seed-platform';

const SALT_ROUNDS = 12;
const TRANSACTION_TIMEOUT_MS = 120_000;

function printSummary({ created, updated, unchanged }: SeedSummary): void {
  const section = (title: string, lines: string[]) =>
    lines.length > 0 && console.log(`\n${title} (${lines.length}):\n  ${lines.join('\n  ')}`);
  section('Creado', created);
  section('Actualizado', updated);
  section('Sin cambios', unchanged);
}

async function main(): Promise<void> {
  const url = resolveTargetDatabase();
  const data = loadSeedData();
  const adminPassword = readPassword('SEED_ADMIN_PASSWORD');
  const userPassword = data.users.length > 0 ? readPassword('SEED_USER_PASSWORD') : null;

  const storage = createStorageService(process.env);
  const driver = process.env.STORAGE_DRIVER || 'local';
  if (!isLocalDatabase(url) && driver !== 'gcs') {
    console.warn(
      `Aviso: la base es remota pero los PDF de ejemplo se guardan con el driver "${driver}". ` +
        'Si el backend que usa esta base lee de GCS, usa STORAGE_DRIVER=gcs y GCS_BUCKET.',
    );
  }

  const [adminPassHash, userPassHash] = await Promise.all([
    bcrypt.hash(adminPassword, SALT_ROUNDS),
    userPassword ? bcrypt.hash(userPassword, SALT_ROUNDS) : null,
  ]);

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  const summary = emptySummary();
  const uploadedKeys: string[] = [];
  try {
    await prisma.$transaction(
      async (tx) => {
        const ids = await seedPlatform(tx, data, adminPassHash, summary);
        await seedContent(tx, data, ids, { now: new Date(), userPassHash, storage, uploadedKeys }, summary);
      },
      { timeout: TRANSACTION_TIMEOUT_MS },
    );
    printSummary(summary);
  } catch (error) {
    await Promise.allSettled(uploadedKeys.map((key) => storage.delete(key)));
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: Error) => {
  console.error(`\nEl seed falló y no se guardó ningún cambio.\n${error.message}`);
  process.exitCode = 1;
});
