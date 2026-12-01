import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
const db = new PrismaClient();
async function main() {
  const input = z
    .object({
      ADMIN_EMAIL: z.email(),
      ADMIN_NAME: z.string().min(2),
      ADMIN_PASSWORD: z.string().min(14).max(72),
    })
    .parse(process.env);
  for (const code of ['CUSTOMER', 'STAFF', 'ADMIN'] as const)
    await db.role.upsert({ where: { code }, create: { code, name: code }, update: {} });
  await db.user.create({
    data: {
      name: input.ADMIN_NAME,
      email: input.ADMIN_EMAIL.toLowerCase(),
      passwordHash: await bcrypt.hash(input.ADMIN_PASSWORD, 12),
      role: 'ADMIN',
    },
  });
  console.log('Đã tạo quản trị viên. Xóa ADMIN_PASSWORD khỏi môi trường sau khi dùng.');
}
main()
  .catch(() => {
    console.error('Tạo admin thất bại. Kiểm tra biến môi trường và email chưa tồn tại.');
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
