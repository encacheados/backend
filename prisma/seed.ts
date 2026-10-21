import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import { PrismaClient } from '../src/generated/prisma/client';
import { loadSeedData } from './seed/seed-data';
import { readAdminPassword, resolveTargetDatabase } from './seed/seed-guards';
import { SeedSummary, seedPlatform } from './seed/seed-platform';

const SALT_ROUNDS = 12;

function printSummary({ created, updated, unchanged }: SeedSummary): void {
  const section = (title: string, lines: string[]) =>
    lines.length > 0 && console.log(`\n${title} (${lines.length}):\n  ${lines.join('\n  ')}`);
  section('Creado', created);
  section('Actualizado', updated);
  section('Sin cambios', unchanged);
}

async function main(): Promise<void> {
  const password = readAdminPassword();
  const connectionString = resolveTargetDatabase();
  const data = loadSeedData();
  console.log(`Corriendo el seed en ${new URL(connectionString).hostname}...`);

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    const summary = await seedPlatform(prisma, data, await bcrypt.hash(password, SALT_ROUNDS));
    printSummary(summary);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: Error) => {
  console.error(`\nEl seed falló y no se guardó ningún cambio.\n${error.message}`);
  process.exitCode = 1;
});
