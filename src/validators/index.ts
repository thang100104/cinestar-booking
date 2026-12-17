import { z } from 'zod';
import { AppError } from '@/lib/errors';
export const password = z
  .string()
  .min(10, 'Mật khẩu tối thiểu 10 ký tự')
  .max(72)
  .refine((v) => new TextEncoder().encode(v).length <= 72, 'Mật khẩu tối đa 72 byte UTF-8.');
export const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z
    .email()
    .max(191)
    .transform((v) => v.toLowerCase()),
  password,
});
export const loginSchema = z.object({
  email: z.email().transform((v) => v.toLowerCase()),
  password: z
    .string()
    .min(1)
    .max(72)
    .refine((v) => new TextEncoder().encode(v).length <= 72, 'Mật khẩu quá dài.'),
});
export const holdSchema = z.object({
  showtimeId: z.string().min(1),
  seatIds: z
    .array(z.string())
    .min(1)
    .max(8)
    .refine((v) => new Set(v).size === v.length, 'Ghế không được trùng'),
});
export const bookingSchema = z.object({
  holdId: z.string(),
  combos: z
    .array(z.object({ comboId: z.string(), quantity: z.number().int().min(1).max(10) }))
    .max(10)
    .default([])
    .refine((v) => new Set(v.map((x) => x.comboId)).size === v.length, 'Combo không được trùng'),
  promotionCode: z.string().trim().toUpperCase().max(30).optional(),
});
export const movieSchema = z.object({
  title: z.string().min(2).max(191),
  englishTitle: z.string().max(191),
  slug: z
    .string()
    .regex(/^[a-z0-9-]+$/)
    .max(191),
  description: z.string().min(10).max(10000),
  poster: z.string().startsWith('/').max(500),
  backdrop: z.string().startsWith('/').max(500),
  trailer: z
    .string()
    .regex(/^[A-Za-z0-9_-]{11}$/)
    .nullable()
    .optional(),
  duration: z.number().int().min(30).max(300),
  ageRating: z.enum(['P', 'K', 'T13', 'T16', 'T18']),
  country: z.string().min(1),
  releaseDate: z.coerce.date(),
  status: z.enum(['NOW_SHOWING', 'COMING_SOON', 'SPECIAL', 'ARCHIVED']),
  featured: z.boolean().default(false),
  genreIds: z.array(z.string()).max(10).optional(),
  actorIds: z.array(z.string()).max(30).optional(),
  directorIds: z.array(z.string()).max(5).optional(),
});
export const showtimeSchema = z.object({
  movieId: z.string(),
  roomId: z.string(),
  startsAt: z.coerce.date(),
  basePrice: z.number().int().min(1000).max(2000000),
});
export const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  content: z.string().trim().min(5).max(2000),
});
export const profileSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: z
    .string()
    .regex(/^[0-9+\s-]{8,20}$/)
    .or(z.literal(''))
    .optional(),
  avatar: z
    .string()
    .regex(/^\/uploads\/[a-f0-9-]+\.(png|jpg|webp)$/)
    .nullable()
    .optional(),
});
export const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().max(100).default(''),
  sort: z.enum(['newest', 'oldest', 'title']).default('newest'),
});
export const bookingHistoryQuerySchema = querySchema.extend({
  filter: z.enum(['all', 'upcoming', 'used', 'cancelled', 'pending']).default('all'),
});
export async function jsonBody(req: Request) {
  const reader = req.body?.getReader();
  if (!reader) return {};
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    length += part.value.byteLength;
    if (length > 100000) {
      await reader.cancel();
      throw new AppError(413, 'Nội dung yêu cầu quá lớn.');
    }
    chunks.push(part.value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new AppError(422, 'Nội dung JSON không hợp lệ.');
  }
}
