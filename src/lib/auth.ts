import { randomBytes, createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { Prisma, RoleCode } from '@prisma/client';
import { db } from './db';
import { AppError, assert } from './errors';
export const COOKIE = 'cinestar_session';
export const safeUser = {
  id: true,
  name: true,
  email: true,
  phone: true,
  avatar: true,
  role: true,
  points: true,
  createdAt: true,
} satisfies Prisma.UserSelect;
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export async function currentUser() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { select: { ...safeUser, active: true, deletedAt: true } } },
  });
  if (!session || session.expiresAt <= new Date() || !session.user.active || session.user.deletedAt)
    return null;
  return session.user;
}
export async function requireUser(roles?: RoleCode[]) {
  const user = await currentUser();
  if (!user) throw new AppError(401, 'Vui lòng đăng nhập để tiếp tục.');
  if (roles && !roles.includes(user.role))
    throw new AppError(403, 'Bạn không có quyền thực hiện thao tác này.');
  return user;
}
export async function createSession(userId: string) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 7 * 86400_000);
  await db.session.create({ data: { tokenHash: hashToken(token), userId, expiresAt } });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
}
export async function logout() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  jar.delete(COOKIE);
}
export function checkOrigin(req: Request) {
  const origin = req.headers.get('origin');
  const allowed = new URL(process.env.APP_URL || 'http://localhost:2006').origin;
  const aliases =
    process.env.NODE_ENV === 'production' ? [allowed] : [allowed, 'http://127.0.0.1:2006'];
  assert(origin && aliases.includes(origin), 'Nguồn yêu cầu không hợp lệ.', 403);
}
export async function rateLimit(key: string, limit = 30, windowMs = 60_000) {
  const now = new Date(),
    resetAt = new Date(+now + windowMs);
  const count = await db.$transaction(async (tx) => {
    await tx.$executeRaw`INSERT INTO rate_limits (\`key\`, \`count\`, resetAt, createdAt, updatedAt)
      VALUES (${key}, 1, ${resetAt}, ${now}, ${now})
      ON DUPLICATE KEY UPDATE \`count\`=IF(resetAt <= ${now}, 1, \`count\`+1),
      resetAt=IF(resetAt <= ${now}, ${resetAt}, resetAt), updatedAt=${now}`;
    return (await tx.rateLimit.findUniqueOrThrow({ where: { key } })).count;
  });
  if (count > limit) throw new AppError(429, 'Bạn thao tác quá nhanh. Vui lòng thử lại sau.');
}
export async function audit(
  userId: string | null,
  action: string,
  entity: string,
  entityId?: string,
  detail?: string,
) {
  await db.auditLog.create({ data: { userId, action, entity, entityId, detail } });
}

export function requestKey(req: Request) {
  return hashToken(
    process.env.TRUST_PROXY === 'true'
      ? req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'direct'
      : 'direct',
  );
}
