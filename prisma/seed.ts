import { PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('--- Seeding Typhoon Solar Database (Admin Only) ---');

  const defaultPassword = await bcrypt.hash('Typhoon@123', 12);

  await prisma.user.upsert({
    where: { phone: '9898950959' },
    update: {
      employeeCode: 'ADM-001',
    },
    create: {
      employeeCode: 'ADM-001',
      phone: '9898950959',
      fullName: 'Altaf Pathan (Admin)',
      role: UserRole.ADMIN,
      passwordHash: defaultPassword,
      isActive: true,
    },
  });

  console.log('Seeded Admin account (9898950959, ADM-001).');
  console.log('--- Seeding Completed Successfully ---');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

