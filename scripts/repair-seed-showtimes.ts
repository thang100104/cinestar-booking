import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
const db = new PrismaClient();
async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Development only');
  const groups = await db.showtime.groupBy({
    by: ['roomId', 'startsAt'],
    where: { id: { startsWith: 'show-' }, active: true },
    _count: { id: true },
    having: { id: { _count: { gt: 1 } } },
  });
  let fixed = 0;
  for (const g of groups)
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${g.roomId} FOR UPDATE`;
      const rows = await tx.showtime.findMany({
        where: {
          roomId: g.roomId,
          startsAt: g.startsAt,
          id: { startsWith: 'show-' },
          active: true,
        },
        include: { _count: { select: { bookings: true, holds: true } } },
        orderBy: { createdAt: 'asc' },
      });
      const used = rows.filter((s) => s._count.bookings || s._count.holds);
      if (used.length > 1)
        throw new Error('Có nhiều suất trùng với lịch sử nghiệp vụ. Cần đối soát thủ công.');
      const keep = used[0] || rows[0];
      for (const row of rows.filter((s) => s.id !== keep.id)) {
        if (row._count.bookings || row._count.holds)
          throw new Error('Không tự sửa suất đã giao dịch.');
        await tx.showtime.update({ where: { id: row.id }, data: { active: false } });
        fixed++;
      }
    });
  console.log(`Đã tắt ${fixed} suất seed trùng không có giao dịch. Không xóa dữ liệu.`);
}
main()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
