import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import { PrismaClient } from '../src/generated/prisma/client';
import { loadSeedData } from './seed/seed-data';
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
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!password) throw new Error('Define SEED_ADMIN_PASSWORD con la contraseña inicial de los admins');

  const data = loadSeedData();
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL }),
  });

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
