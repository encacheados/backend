import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import { PrismaClient, UserRole } from '../src/generated/prisma/client';

const ADMIN = {
  name: 'Admin',
  email: 'admin@trace.cl',
  rut: '11111111-1',
  password: 'admin12345',
};

async function main(): Promise<void> {
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL }),
  });

  await prisma.user.upsert({
    where: { email: ADMIN.email },
    update: {},
    create: {
      name: ADMIN.name,
      email: ADMIN.email,
      rut: ADMIN.rut,
      passHash: await bcrypt.hash(ADMIN.password, 12),
      memberships: {
        create: {
          role: UserRole.admin,
          workspace: {
            create: {
              name: 'Workspace inicial',
              organization: { create: { name: 'Organización inicial' } },
            },
          },
        },
      },
    },
  });

  await prisma.$disconnect();
}

void main();
