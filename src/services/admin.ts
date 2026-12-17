/* eslint-disable @typescript-eslint/no-explicit-any -- Registry maps independently validated Prisma delegates. */
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';
import { assert } from '@/lib/errors';
import { audit, safeUser } from '@/lib/auth';
import { movieSchema, password, querySchema, showtimeSchema } from '@/validators';
import { saveShowtime } from './schedule';
import { transaction, lockShowtime, expireHolds } from './transactions';
import { bookingInclude } from './booking';
export type Field = {
  key: string;
  label: string;
  type?: string;
  options?: string[];
  source?: string;
  optional?: boolean;
};
type Module = {
  label: string;
  model: string;
  schema?: z.ZodType;
  fields: Field[];
  search?: string[];
  include?: any;
  select?: any;
  readOnly?: boolean;
  soft?: string;
  filter?: any;
};
const str = z.string().trim().min(1).max(191),
  price = z.number().int().min(0).max(10000000),
  image = z.string().regex(/^\/(assets|posters|uploads)\/[a-zA-Z0-9_.\/-]+$/);
const nameField: Field = { key: 'name', label: 'Tên' };
const activeField: Field = { key: 'active', label: 'Hoạt động', type: 'boolean' };
export const modules: Record<string, Module> = {
  movies: {
    label: 'Phim',
    model: 'movie',
    schema: movieSchema,
    fields: [
      { key: 'title', label: 'Tên phim' },
      { key: 'englishTitle', label: 'Tên tiếng Anh' },
      { key: 'slug', label: 'Đường dẫn' },
      { key: 'description', label: 'Nội dung', type: 'textarea' },
      { key: 'poster', label: 'Poster', type: 'image' },
      { key: 'backdrop', label: 'Ảnh nền', type: 'image' },
      { key: 'trailer', label: 'YouTube ID (11 ký tự)', optional: true },
      { key: 'duration', label: 'Thời lượng (phút)', type: 'number' },
      { key: 'ageRating', label: 'Độ tuổi', options: ['P', 'K', 'T13', 'T16', 'T18'] },
      { key: 'country', label: 'Quốc gia' },
      { key: 'releaseDate', label: 'Khởi chiếu', type: 'date' },
      {
        key: 'status',
        label: 'Trạng thái',
        options: ['NOW_SHOWING', 'COMING_SOON', 'SPECIAL', 'ARCHIVED'],
      },
      { key: 'featured', label: 'Nổi bật', type: 'boolean' },
      { key: 'genreIds', label: 'Thể loại', type: 'multiselect', source: 'genres' },
      { key: 'actorIds', label: 'Diễn viên', type: 'multiselect', source: 'actors' },
      { key: 'directorIds', label: 'Đạo diễn', type: 'multiselect', source: 'directors' },
    ],
    search: ['title', 'englishTitle'],
    include: { genres: true, actors: true, directors: true },
    soft: 'deletedAt',
  },
  genres: {
    label: 'Thể loại',
    model: 'genre',
    schema: z.object({ name: str }),
    fields: [nameField],
    search: ['name'],
  },
  actors: {
    label: 'Diễn viên',
    model: 'actor',
    schema: z.object({ name: str, bio: z.string().max(5000).optional() }),
    fields: [nameField, { key: 'bio', label: 'Tiểu sử', type: 'textarea', optional: true }],
    search: ['name'],
  },
  directors: {
    label: 'Đạo diễn',
    model: 'director',
    schema: z.object({ name: str, bio: z.string().max(5000).optional() }),
    fields: [nameField, { key: 'bio', label: 'Tiểu sử', type: 'textarea', optional: true }],
    search: ['name'],
  },
  cinemas: {
    label: 'Rạp chiếu',
    model: 'cinema',
    schema: z.object({
      name: str,
      city: str,
      address: str,
      image: image.optional().nullable(),
      active: z.boolean(),
    }),
    fields: [
      nameField,
      { key: 'city', label: 'Thành phố' },
      { key: 'address', label: 'Địa chỉ' },
      { key: 'image', label: 'Ảnh', type: 'image', optional: true },
      activeField,
    ],
    search: ['name', 'city'],
    soft: 'deletedAt',
  },
  rooms: {
    label: 'Phòng chiếu',
    model: 'room',
    schema: z.object({
      name: str,
      cinemaId: str,
      format: str,
      cleaningMinutes: z.number().int().min(10).max(120),
      active: z.boolean(),
    }),
    fields: [
      nameField,
      { key: 'cinemaId', label: 'Rạp', source: 'cinemas' },
      { key: 'format', label: 'Định dạng' },
      { key: 'cleaningMinutes', label: 'Dọn phòng (phút)', type: 'number' },
      activeField,
    ],
    search: ['name'],
    include: { cinema: true },
    soft: 'active',
  },
  'seat-types': {
    label: 'Loại ghế',
    model: 'seatType',
    schema: z.object({ name: str, surcharge: price }),
    fields: [nameField, { key: 'surcharge', label: 'Phụ thu (VNĐ)', type: 'number' }],
    search: ['name'],
  },
  seats: {
    label: 'Sơ đồ ghế',
    model: 'seat',
    schema: z.object({
      roomId: str,
      seatTypeId: str,
      row: z.string().regex(/^[A-Z]{1,2}$/),
      number: z.number().int().min(1).max(50),
      active: z.boolean(),
    }),
    fields: [
      { key: 'roomId', label: 'Phòng', source: 'rooms' },
      { key: 'seatTypeId', label: 'Loại ghế', source: 'seat-types' },
      { key: 'row', label: 'Hàng ghế' },
      { key: 'number', label: 'Số ghế', type: 'number' },
      activeField,
    ],
    search: ['row'],
    include: { room: { include: { cinema: true } }, seatType: true },
    soft: 'active',
  },
  showtimes: {
    label: 'Suất chiếu',
    model: 'showtime',
    schema: showtimeSchema,
    fields: [
      { key: 'movieId', label: 'Phim', source: 'movies' },
      { key: 'roomId', label: 'Phòng', source: 'rooms' },
      { key: 'startsAt', label: 'Bắt đầu (giờ Việt Nam)', type: 'datetime-local' },
      { key: 'basePrice', label: 'Giá ghế thường (VNĐ)', type: 'number' },
    ],
    include: { movie: true, room: { include: { cinema: true } } },
    soft: 'active',
  },
  prices: {
    label: 'Bảng giá vé',
    model: 'ticketPrice',
    schema: z.object({
      name: str,
      amount: price,
      dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
      active: z.boolean(),
    }),
    fields: [
      nameField,
      { key: 'amount', label: 'Giá cơ sở (VNĐ)', type: 'number' },
      { key: 'dayOfWeek', label: 'Thứ (0: CN, 1: T2)', type: 'number', optional: true },
      activeField,
    ],
    search: ['name'],
    soft: 'active',
  },
  bookings: {
    label: 'Đơn đặt vé',
    model: 'booking',
    fields: [],
    search: ['code'],
    include: { ...bookingInclude, user: { select: safeUser } },
    readOnly: true,
  },
  payments: {
    label: 'Giao dịch',
    model: 'payment',
    fields: [],
    search: ['transactionId'],
    include: {
      booking: { select: { code: true, user: { select: { name: true, email: true } } } },
      refunds: true,
    },
    readOnly: true,
  },
  refunds: {
    label: 'Đối soát hoàn tiền',
    model: 'refund',
    search: ['reason'],
    fields: [],
    include: { payment: true },
    readOnly: true,
  },
  users: {
    label: 'Người dùng',
    model: 'user',
    schema: z.object({
      name: str,
      email: z.email().transform((v) => v.toLowerCase()),
      phone: z.string().max(20).nullable().optional(),
      role: z.enum(['CUSTOMER', 'STAFF', 'ADMIN']),
      active: z.boolean(),
      password: password.optional(),
      cinemaId: str.optional(),
    }),
    fields: [
      nameField,
      { key: 'email', label: 'Email', type: 'email' },
      { key: 'phone', label: 'Điện thoại', optional: true },
      { key: 'role', label: 'Vai trò', options: ['CUSTOMER', 'STAFF', 'ADMIN'] },
      { key: 'password', label: 'Mật khẩu (để trống khi sửa)', type: 'password', optional: true },
      { key: 'cinemaId', label: 'Phân công rạp cho Staff', source: 'cinemas', optional: true },
      activeField,
    ],
    search: ['name', 'email'],
    select: { ...safeUser, active: true, staff: true },
    soft: 'active',
  },
  staff: {
    label: 'Nhân viên',
    model: 'user',
    fields: [],
    search: ['name', 'email'],
    select: { ...safeUser, active: true, staff: { include: { cinema: true } } },
    filter: { role: 'STAFF' },
    readOnly: true,
  },
  promotions: {
    label: 'Khuyến mãi',
    model: 'promotion',
    schema: z
      .object({
        code: z.string().regex(/^[A-Z0-9]{3,30}$/),
        name: str,
        type: z.enum(['PERCENT', 'FIXED']),
        value: price,
        minSpend: price,
        maxDiscount: price,
        usageLimit: z.number().int().min(1),
        perUserLimit: z.number().int().min(1),
        startsAt: z.coerce.date(),
        endsAt: z.coerce.date(),
        active: z.boolean(),
      })
      .refine((v) => v.endsAt > v.startsAt, 'Hạn dùng phải sau ngày bắt đầu')
      .refine((v) => v.type !== 'PERCENT' || v.value <= 100, 'Phần trăm không quá 100'),
    fields: [
      nameField,
      { key: 'code', label: 'Mã' },
      { key: 'type', label: 'Loại', options: ['PERCENT', 'FIXED'] },
      { key: 'value', label: 'Giá trị', type: 'number' },
      { key: 'minSpend', label: 'Đơn tối thiểu', type: 'number' },
      { key: 'maxDiscount', label: 'Giảm tối đa', type: 'number' },
      { key: 'usageLimit', label: 'Tổng lượt dùng', type: 'number' },
      { key: 'perUserLimit', label: 'Lượt mỗi khách', type: 'number' },
      { key: 'startsAt', label: 'Bắt đầu', type: 'datetime-local' },
      { key: 'endsAt', label: 'Kết thúc', type: 'datetime-local' },
      activeField,
    ],
    search: ['name', 'code'],
    soft: 'active',
  },
  combos: {
    label: 'Combo bắp nước',
    model: 'combo',
    schema: z.object({
      name: str,
      description: str,
      price,
      image: image.optional().nullable(),
      active: z.boolean(),
    }),
    fields: [
      nameField,
      { key: 'description', label: 'Mô tả' },
      { key: 'price', label: 'Giá (VNĐ)', type: 'number' },
      { key: 'image', label: 'Ảnh', type: 'image', optional: true },
      activeField,
    ],
    search: ['name'],
    soft: 'active',
  },
  banners: {
    label: 'Banner',
    model: 'banner',
    schema: z.object({
      title: str,
      subtitle: str,
      image,
      movieId: str.optional().nullable(),
      sortOrder: z.number().int(),
      active: z.boolean(),
    }),
    fields: [
      { key: 'title', label: 'Tiêu đề' },
      { key: 'subtitle', label: 'Phụ đề' },
      { key: 'image', label: 'Ảnh', type: 'image' },
      { key: 'movieId', label: 'Phim liên kết', source: 'movies', optional: true },
      { key: 'sortOrder', label: 'Thứ tự', type: 'number' },
      activeField,
    ],
    search: ['title'],
    soft: 'active',
  },
  reviews: {
    label: 'Đánh giá',
    model: 'review',
    schema: z.object({ visible: z.boolean() }),
    fields: [{ key: 'visible', label: 'Hiển thị', type: 'boolean' }],
    include: { user: { select: { name: true, email: true } }, movie: { select: { title: true } } },
    search: ['content'],
    soft: 'visible',
  },
  logs: {
    label: 'Nhật ký hệ thống',
    model: 'auditLog',
    fields: [],
    search: ['action', 'entity'],
    include: { user: { select: { name: true, email: true } } },
    readOnly: true,
  },
  settings: {
    label: 'Cấu hình website',
    model: 'setting',
    schema: z.object({
      key: z
        .string()
        .regex(/^(site_name|support_email|support_phone|footer_address|news_[a-z0-9_]+)$/),
      value: z.string().min(1).max(10000),
    }),
    fields: [
      { key: 'key', label: 'Khóa cấu hình' },
      { key: 'value', label: 'Giá trị', type: 'textarea' },
    ],
    search: ['key', 'value'],
  },
};
const delegate = (model: string) => (db as any)[model];
export function adminMeta() {
  return Object.entries(modules).map(([key, v]) => ({
    key,
    label: v.label,
    fields: v.fields,
    readOnly: !!v.readOnly,
  }));
}
export async function listAdmin(key: string, params: URLSearchParams, id?: string) {
  const mod = modules[key];
  assert(mod, 'Module không tồn tại.', 404);
  if (id) {
    const row = await delegate(mod.model).findUnique({
      where: { id },
      ...(mod.include ? { include: mod.include } : {}),
      ...(mod.select ? { select: mod.select } : {}),
    });
    assert(row, 'Không tìm thấy dữ liệu.', 404);
    return row;
  }
  const { page, limit, q, sort } = querySchema.parse(Object.fromEntries(params));
  const status = params.get('status');
  const statusEnum =
    key === 'payments'
      ? ['PENDING', 'SUCCEEDED', 'FAILED', 'EXPIRED', 'REFUND_PENDING', 'REFUNDED']
      : key === 'bookings'
        ? ['PENDING', 'PAID', 'CANCELLED', 'EXPIRED', 'REFUND_PENDING']
        : key === 'movies'
          ? ['NOW_SHOWING', 'COMING_SOON', 'SPECIAL', 'ARCHIVED']
          : [];
  const relationSearch =
    q && key === 'showtimes'
      ? { OR: [{ movie: { title: { contains: q } } }, { room: { name: { contains: q } } }] }
      : {};
  const where = {
    ...mod.filter,
    ...relationSearch,
    ...(mod.soft === 'deletedAt' ? { deletedAt: null } : {}),
    ...(q && mod.search?.length ? { OR: mod.search.map((k) => ({ [k]: { contains: q } })) } : {}),
    ...(status && statusEnum.includes(status) ? { status } : {}),
    ...(params.get('roomId') && ['seats', 'showtimes'].includes(key)
      ? { roomId: params.get('roomId') }
      : {}),
  };
  const [items, total] = await Promise.all([
    delegate(mod.model).findMany({
      where,
      ...(mod.include ? { include: mod.include } : {}),
      ...(mod.select ? { select: mod.select } : {}),
      orderBy: { createdAt: sort === 'oldest' ? 'asc' : 'desc' },
      take: limit,
      skip: (page - 1) * limit,
    }),
    delegate(mod.model).count({ where }),
  ]);
  return { items, total, page, limit };
}
export async function saveAdmin(key: string, body: unknown, actorId: string, id?: string) {
  const mod = modules[key];
  assert(mod?.schema && !mod.readOnly, 'Module không cho phép thay đổi.', 403);
  const data = mod.schema.parse(body) as any;
  if (key === 'reviews') assert(id, 'Không thể tạo đánh giá từ trang quản trị.');
  if (key === 'showtimes') {
    const row = await saveShowtime(data, id);
    await audit(actorId, id ? 'UPDATE' : 'CREATE', key, row.id);
    return row;
  }
  let row: any;
  if (key === 'movies') {
    const { genreIds, actorIds, directorIds, ...fields } = data;
    const relations = {
      ...(genreIds
        ? {
            genres: {
              ...(id ? { deleteMany: {} } : {}),
              create: genreIds.map((genreId: string) => ({ genreId })),
            },
          }
        : {}),
      ...(actorIds
        ? {
            actors: {
              ...(id ? { deleteMany: {} } : {}),
              create: actorIds.map((actorId: string) => ({ actorId })),
            },
          }
        : {}),
      ...(directorIds
        ? {
            directors: {
              ...(id ? { deleteMany: {} } : {}),
              create: directorIds.map((directorId: string) => ({ directorId })),
            },
          }
        : {}),
    };
    row = await transaction(async (tx) => {
      if (id) {
        await tx.$queryRaw`SELECT id FROM movies WHERE id = ${id} FOR UPDATE`;
        const old = await tx.movie.findUniqueOrThrow({ where: { id } });
        if (old.duration !== fields.duration)
          assert(
            (await tx.showtime.count({
              where: { movieId: id, active: true, startsAt: { gt: new Date() } },
            })) === 0,
            'Phim có suất chiếu sắp tới, không thể đổi thời lượng.',
          );
      }
      return id
        ? tx.movie.update({ where: { id }, data: { ...fields, ...relations } })
        : tx.movie.create({ data: { ...fields, ...relations } });
    });
  } else if (key === 'users') {
    const { password: plain, cinemaId, ...fields } = data;
    if (!id) assert(plain, 'Cần mật khẩu cho tài khoản mới.');
    if (fields.role === 'STAFF') assert(cinemaId, 'Cần phân công rạp cho nhân viên.');
    if (id === actorId)
      assert(
        fields.role === 'ADMIN' && fields.active,
        'Không thể tự khóa hoặc hạ quyền tài khoản.',
      );
    row = await transaction(async (tx) => {
      await tx.$queryRaw`SELECT code FROM roles WHERE code = 'ADMIN' FOR UPDATE`;
      if (id) {
        const old = await tx.user.findUnique({ where: { id } });
        if (old?.role === 'ADMIN' && (fields.role !== 'ADMIN' || !fields.active))
          assert(
            (await tx.user.count({ where: { role: 'ADMIN', active: true } })) > 1,
            'Cần giữ ít nhất một quản trị viên.',
          );
      }
      const user = id
        ? await tx.user.update({
            where: { id },
            data: { ...fields, ...(plain ? { passwordHash: await bcrypt.hash(plain, 12) } : {}) },
            select: safeUser,
          })
        : await tx.user.create({
            data: { ...fields, passwordHash: await bcrypt.hash(plain, 12) },
            select: safeUser,
          });
      if (id) await tx.session.deleteMany({ where: { userId: id } });
      await tx.cinemaStaff.deleteMany({ where: { userId: user.id } });
      if (fields.role === 'STAFF' && cinemaId)
        await tx.cinemaStaff.create({ data: { userId: user.id, cinemaId } });
      return user;
    });
  } else if (key === 'seats') {
    row = await transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${data.roomId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM showtimes WHERE roomId = ${data.roomId} ORDER BY id FOR UPDATE`;
      if (id) {
        assert(
          (await tx.showtimeSeat.count({
            where: { seatId: id, status: { in: ['HELD', 'BOOKED'] } },
          })) === 0,
          'Ghế đang được giữ hoặc đã bán, không thể thay đổi.',
        );
        const old = await tx.seat.findUniqueOrThrow({ where: { id } });
        assert(old.roomId === data.roomId, 'Không thể chuyển ghế giữa các phòng.');
        assert(
          (await tx.bookingItem.count({ where: { seatId: id } })) === 0,
          'Ghế có lịch sử giao dịch, chỉ có thể giữ nguyên cấu hình.',
        );
      }
      const seat = id
        ? await tx.seat.update({ where: { id }, data })
        : await tx.seat.create({ data });
      if (id)
        await tx.showtimeSeat.updateMany({
          where: { seatId: id, status: { in: ['AVAILABLE', 'DISABLED'] } },
          data: { status: data.active ? 'AVAILABLE' : 'DISABLED' },
        });
      else {
        const shows = await tx.showtime.findMany({
          where: { roomId: data.roomId, active: true, startsAt: { gt: new Date() } },
        });
        await tx.showtimeSeat.createMany({
          data: shows.map((s) => ({
            showtimeId: s.id,
            seatId: seat.id,
            status: data.active ? 'AVAILABLE' : 'DISABLED',
          })),
        });
      }
      return seat;
    });
  } else if (key === 'rooms' && id) {
    row = await transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${id} FOR UPDATE`;
      assert(
        (await tx.showtime.count({
          where: { roomId: id, startsAt: { gt: new Date() }, active: true },
        })) === 0,
        'Phòng có suất chiếu sắp tới, hãy xử lý lịch trước khi sửa.',
      );
      const old = await tx.room.findUniqueOrThrow({ where: { id } });
      assert(
        old.cinemaId === data.cinemaId,
        'Không chuyển phòng sang rạp khác để bảo toàn lịch sử.',
      );
      return tx.room.update({ where: { id }, data });
    });
  } else
    row = id
      ? await delegate(mod.model).update({ where: { id }, data })
      : await delegate(mod.model).create({ data });
  await audit(actorId, id ? 'UPDATE' : 'CREATE', key, row.id);
  return row;
}
export async function deleteAdmin(key: string, id: string, actorId: string) {
  const mod = modules[key];
  assert(mod && !mod.readOnly, 'Dữ liệu giao dịch và nhật ký chỉ được đọc.', 403);
  assert(key !== 'users' || id !== actorId, 'Không thể tự khóa tài khoản.');
  if (key === 'users') {
    const u = await db.user.findUnique({ where: { id } });
    assert(u?.role !== 'ADMIN', 'Hãy đổi vai trò quản trị viên trong biểu mẫu trước khi khóa.');
  }
  if (key === 'movies')
    assert(
      (await db.showtime.count({
        where: { movieId: id, active: true, startsAt: { gt: new Date() } },
      })) === 0,
      'Phim đang có suất chiếu sắp tới.',
    );
  if (key === 'cinemas')
    assert(
      (await db.showtime.count({
        where: { room: { cinemaId: id }, active: true, startsAt: { gt: new Date() } },
      })) === 0,
      'Rạp đang có suất chiếu sắp tới.',
    );
  if (key === 'rooms') {
    return transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${id} FOR UPDATE`;
      assert(
        (await tx.showtime.count({
          where: { roomId: id, startsAt: { gt: new Date() }, active: true },
        })) === 0,
        'Phòng đang có suất chiếu sắp tới.',
      );
      await tx.room.update({ where: { id }, data: { active: false } });
      await tx.auditLog.create({
        data: { userId: actorId, action: 'DELETE', entity: key, entityId: id },
      });
      return { deleted: true };
    });
  }
  if (key === 'seats')
    return saveAdmin(
      key,
      { ...(await db.seat.findUniqueOrThrow({ where: { id } })), active: false },
      actorId,
      id,
    );
  if (key === 'showtimes') {
    await transaction(async (tx) => {
      await lockShowtime(tx, id);
      await expireHolds(tx, id);
      assert(
        (await tx.showtimeSeat.count({
          where: { showtimeId: id, status: { in: ['HELD', 'BOOKED'] } },
        })) === 0,
        'Suất chiếu có ghế đang được giữ hoặc đã bán.',
      );
      await tx.showtime.update({ where: { id }, data: { active: false } });
    });
  } else if (mod.soft) {
    await delegate(mod.model).update({
      where: { id },
      data: { [mod.soft]: mod.soft === 'deletedAt' ? new Date() : false },
    });
    if (key === 'users') await db.session.deleteMany({ where: { userId: id } });
  } else await delegate(mod.model).delete({ where: { id } });
  await audit(actorId, 'DELETE', key, id);
  return { deleted: true };
}
export async function dashboard() {
  const today = new Date(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date()) + 'T00:00:00+07:00',
  );
  const monthKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
  }).format(new Date());
  const month = new Date(monthKey + '-01T00:00:00+07:00');
  const [
    monthRevenue,
    revenue,
    todayRevenue,
    customers,
    movieCount,
    cinemas,
    sold,
    capacity,
    recent,
    paymentStatuses,
    series,
    topMovies,
    topCinemas,
    tickets,
  ] = await Promise.all([
    db.payment.aggregate({
      where: { status: 'SUCCEEDED', paidAt: { gte: month } },
      _sum: { amount: true },
    }),
    db.payment.aggregate({ where: { status: 'SUCCEEDED' }, _sum: { amount: true } }),
    db.payment.aggregate({
      where: { status: 'SUCCEEDED', paidAt: { gte: today } },
      _sum: { amount: true },
    }),
    db.user.count({ where: { role: 'CUSTOMER', active: true } }),
    db.movie.count({ where: { deletedAt: null } }),
    db.cinema.count({ where: { active: true } }),
    db.showtimeSeat.count({ where: { status: 'BOOKED' } }),
    db.showtimeSeat.count({ where: { status: { not: 'DISABLED' } } }),
    db.booking.findMany({
      include: { ...bookingInclude, user: { select: { name: true, email: true } } },
      take: 8,
      orderBy: { createdAt: 'desc' },
    }),
    db.payment.groupBy({ by: ['status'], _count: true }),
    db.$queryRaw<
      Array<{ day: string; revenue: unknown; tickets: unknown }>
    >`SELECT DATE_FORMAT(DATE_ADD(p.paidAt, INTERVAL 7 HOUR), '%Y-%m-%d') day, SUM(p.amount) revenue, SUM((SELECT COUNT(*) FROM booking_items bi WHERE bi.bookingId=p.bookingId)) tickets FROM payments p WHERE p.status='SUCCEEDED' AND p.paidAt >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY) GROUP BY day ORDER BY day`,
    db.$queryRaw<
      Array<{ name: string; revenue: unknown; count: unknown }>
    >`SELECT m.title name, SUM(b.total) revenue, COUNT(b.id) count FROM bookings b JOIN showtimes s ON s.id=b.showtimeId JOIN movies m ON m.id=s.movieId WHERE b.status='PAID' GROUP BY m.id,m.title ORDER BY revenue DESC LIMIT 5`,
    db.$queryRaw<
      Array<{ name: string; revenue: unknown; count: unknown }>
    >`SELECT c.name, SUM(b.total) revenue, COUNT(b.id) count FROM bookings b JOIN showtimes s ON s.id=b.showtimeId JOIN rooms r ON r.id=s.roomId JOIN cinemas c ON c.id=r.cinemaId WHERE b.status='PAID' GROUP BY c.id,c.name ORDER BY revenue DESC LIMIT 5`,
    db.bookingItem.count({ where: { booking: { status: 'PAID' } } }),
  ]);
  return {
    monthRevenue: monthRevenue._sum.amount || 0,
    revenue: revenue._sum.amount || 0,
    todayRevenue: todayRevenue._sum.amount || 0,
    customers,
    movies: movieCount,
    cinemas,
    tickets,
    occupancy: capacity ? Math.round((sold / capacity) * 100) : 0,
    recent,
    paymentStatuses,
    series: series.map((v) => ({ ...v, revenue: Number(v.revenue), tickets: Number(v.tickets) })),
    topMovies: topMovies.map((v) => ({ ...v, revenue: Number(v.revenue), count: Number(v.count) })),
    topCinemas: topCinemas.map((v) => ({
      ...v,
      revenue: Number(v.revenue),
      count: Number(v.count),
    })),
  };
}
