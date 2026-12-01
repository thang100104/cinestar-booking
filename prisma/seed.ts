import 'dotenv/config';
import { PrismaClient, RoleCode, type User, type Room, type Seat } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { createHmac } from 'node:crypto';
const db = new PrismaClient();
const dayMs = 86400000;
async function main() {
  if (process.env.NODE_ENV === 'production')
    throw new Error('Không tạo tài khoản thử nghiệm trong production.');
  if (!process.env.SEED_PASSWORD || process.env.SEED_PASSWORD.length < 10)
    throw new Error('Cần SEED_PASSWORD tối thiểu 10 ký tự.');
  const passwordHash = await bcrypt.hash(process.env.SEED_PASSWORD, 12);
  for (const code of ['CUSTOMER', 'STAFF', 'ADMIN'] as RoleCode[])
    await db.role.upsert({ where: { code }, create: { code, name: code }, update: {} });
  for (const code of [
    'catalog.read',
    'booking.own',
    'ticket.checkin',
    'cinema.manage',
    'system.manage',
  ]) {
    const p = await db.permission.upsert({
      where: { code },
      create: { code, name: code },
      update: {},
    });
    for (const roleCode of (code === 'system.manage'
      ? ['ADMIN']
      : code === 'ticket.checkin' || code === 'cinema.manage'
        ? ['ADMIN', 'STAFF']
        : ['CUSTOMER', 'STAFF', 'ADMIN']) as RoleCode[])
      await db.rolePermission.upsert({
        where: { roleCode_permissionId: { roleCode, permissionId: p.id } },
        create: { roleCode, permissionId: p.id },
        update: {},
      });
  }
  const users: User[] = [];
  for (let i = 0; i < 22; i++) {
    const email =
      i === 0
        ? 'admin@cinestar.local'
        : i === 1
          ? 'staff@cinestar.local'
          : i === 2
            ? 'customer@cinestar.local'
            : `customer${i - 1}@cinestar.local`;
    const user = await db.user.upsert({
      where: { email },
      create: {
        id: `seed-user-${i}`,
        email,
        name:
          i === 0
            ? 'Quản trị CineStar'
            : i === 1
              ? 'Minh Anh · Nhân viên'
              : i === 2
                ? 'Nguyễn Hoàng An'
                : `Khách hàng ${i - 1}`,
        role: i === 0 ? 'ADMIN' : i === 1 ? 'STAFF' : 'CUSTOMER',
        passwordHash,
      },
      update: {},
    });
    users.push(user);
    await db.account.upsert({
      where: {
        provider_providerAccountId: { provider: 'credentials', providerAccountId: user.id },
      },
      create: { userId: user.id, provider: 'credentials', providerAccountId: user.id },
      update: {},
    });
  }
  const genres = [];
  for (const [i, name] of [
    'Khoa học viễn tưởng',
    'Phiêu lưu',
    'Hành động',
    'Tình cảm',
    'Hoạt hình',
    'Tâm lý',
    'Kỳ ảo',
    'Hài',
    'Bí ẩn',
    'Gia đình',
  ].entries())
    genres.push(
      await db.genre.upsert({ where: { name }, create: { id: `genre-${i}`, name }, update: {} }),
    );
  const titles = [
    ['Vượt Qua Tinh Hà', 'BEYOND THE STARS', 'sci'],
    ['Đại Dương Thức Giấc', 'THE OCEAN AWAKENS', 'ocean'],
    ['Sài Gòn Mùa Nhớ', 'SAIGON, IN OUR MEMORIES', 'city'],
    ['Khu Rừng Kỳ Diệu', 'THE ENCHANTED FOREST', 'forest'],
    ['Mật Mã Bóng Đêm', 'THE NIGHT CODE', 'city'],
    ['Chuyến Tàu Cuối Cùng', 'THE LAST TRAIN', 'night'],
    ['Hành Tinh Số 9', 'PLANET NINE', 'sci'],
    ['Mùa Hè Rực Rỡ', 'OUR GOLDEN SUMMER', 'sun'],
    ['Người Giữ Bình Minh', 'GUARDIAN OF THE DAWN', 'sun'],
    ['Thành Phố Ngủ Quên', 'THE SLEEPING CITY', 'city'],
    ['Hành Trình Của Mây', 'CLOUDS ON A JOURNEY', 'forest'],
    ['Giữa Hai Thế Giới', 'BETWEEN TWO WORLDS', 'sci'],
    ['Bản Giao Hưởng Mưa', 'SYMPHONY OF RAIN', 'ocean'],
    ['Đảo Của Những Giấc Mơ', 'ISLAND OF DREAMS', 'sun'],
    ['Đường Đến Chân Trời', 'ROAD TO THE HORIZON', 'night'],
    ['Những Người Bạn Nhỏ', 'THE LITTLE COMPANIONS', 'forest'],
    ['Bức Thư Từ Tương Lai', 'A LETTER FROM TOMORROW', 'sci'],
    ['Cánh Cửa Thời Gian', 'THE DOOR OF TIME', 'night'],
    ['Mùa Trăng Xanh', 'THE BLUE MOON', 'ocean'],
    ['Ánh Sáng Cuối Đường Hầm', 'LIGHT AT THE END', 'sun'],
  ];
  const movies = [];
  for (let i = 0; i < 20; i++) {
    const [title, englishTitle] = titles[i];
    const m = await db.movie.upsert({
      where: { id: `movie-${i}` },
      create: {
        id: `movie-${i}`,
        slug: `${['vuot-qua-tinh-ha', 'dai-duong-thuc-giac', 'sai-gon-mua-nho', 'khu-rung-ky-dieu', 'mat-ma-bong-dem', 'chuyen-tau-cuoi-cung'][i] || 'hanh-trinh-' + i}`,
        title,
        englishTitle,
        description:
          i === 0
            ? 'Khi một tín hiệu bí ẩn xuất hiện từ phía bên kia thiên hà, phi hành gia An cùng đội thám hiểm bắt đầu chuyến đi không có đường trở lại. Giữa vũ trụ vô tận, họ khám phá ra rằng điều kỳ diệu nhất luôn là sợi dây kết nối con người. Một bản hùng ca về lòng dũng cảm, tình yêu và khát vọng vượt qua mọi giới hạn.'
            : `${title} đưa khán giả bước vào một hành trình đầy bất ngờ, nơi những con người bình thường tìm thấy sức mạnh phi thường. Những lựa chọn, tình bạn và niềm hy vọng sẽ thay đổi cuộc đời họ mãi mãi. Tác phẩm minh họa được sáng tạo riêng cho dữ liệu thử nghiệm CineStar.`,
        poster: `/posters/movie-${i}.svg`,
        backdrop:
          i === 0
            ? '/assets/orbit.jpg'
            : `/assets/${['nebula', 'ocean', 'night', 'mountain', 'night', 'cinema'][i % 6]}.jpg`,
        trailer: 'aqz-KE-bpKQ',
        duration: 105 + ((i * 7) % 55),
        ageRating: i % 4 === 0 ? 'T16' : i % 3 === 0 ? 'P' : 'T13',
        country: i % 3 === 0 ? 'Việt Nam' : 'Quốc tế',
        releaseDate: new Date(Date.now() + (i >= 14 ? 10 : -7) * dayMs),
        status: i >= 14 ? 'COMING_SOON' : i >= 11 ? 'SPECIAL' : 'NOW_SHOWING',
        featured: i < 3,
        genres: { create: [{ genreId: genres[i % 10].id }, { genreId: genres[(i + 1) % 10].id }] },
      },
      update: {},
    });
    movies.push(m);
    const actor = await db.actor.upsert({
      where: { id: `actor-${i}` },
      create: {
        id: `actor-${i}`,
        name: ['Minh Anh', 'Hoàng Nam', 'Thanh Hà', 'Trung Kiên', 'Ngọc Linh'][i % 5] + ` ${i + 1}`,
        bio: 'Nhân vật minh họa trong dữ liệu phát triển.',
      },
      update: {},
    });
    const director = await db.director.upsert({
      where: { id: `director-${i % 5}` },
      create: {
        id: `director-${i % 5}`,
        name: ['Trần Minh', 'Lê Hoàng', 'Nguyễn An', 'Phạm Hải', 'Vũ Quang'][i % 5],
      },
      update: {},
    });
    await db.movieActor.upsert({
      where: { movieId_actorId: { movieId: m.id, actorId: actor.id } },
      create: { movieId: m.id, actorId: actor.id },
      update: {},
    });
    await db.movieDirector.upsert({
      where: { movieId_directorId: { movieId: m.id, directorId: director.id } },
      create: { movieId: m.id, directorId: director.id },
      update: {},
    });
  }
  const types = [];
  for (const [i, name] of ['Thường', 'VIP', 'Ghế đôi', 'Hỗ trợ tiếp cận'].entries())
    types.push(
      await db.seatType.upsert({
        where: { name },
        create: { id: `seat-type-${i}`, name, surcharge: [0, 25000, 60000, 0][i] },
        update: {},
      }),
    );
  const names = [
    'CineStar Landmark',
    'CineStar Thảo Điền',
    'CineStar Hà Nội',
    'CineStar Đà Nẵng',
    'CineStar Đà Lạt',
  ];
  const cities = ['TP. Hồ Chí Minh', 'TP. Hồ Chí Minh', 'Hà Nội', 'Đà Nẵng', 'Đà Lạt'];
  const addresses = [
    'Tầng 5, 208 Nguyễn Hữu Cảnh, Bình Thạnh',
    'Tầng 3, 12 Quốc Hương, Thảo Điền',
    '54 Nguyễn Chí Thanh, Đống Đa',
    '250 Phan Châu Trinh, Hải Châu',
    '18 Phan Đình Phùng, Phường 2',
  ];
  const rooms: Array<Room & { seats: Seat[] }> = [];
  for (let i = 0; i < 5; i++) {
    const c = await db.cinema.upsert({
      where: { id: `cinema-${i}` },
      create: {
        id: `cinema-${i}`,
        name: names[i],
        city: cities[i],
        address: addresses[i],
        image: '/assets/cinema.jpg',
      },
      update: {},
    });
    if (i === 0)
      await db.cinemaStaff.upsert({
        where: { cinemaId_userId: { cinemaId: c.id, userId: users[1].id } },
        create: { cinemaId: c.id, userId: users[1].id },
        update: {},
      });
    for (let j = 0; j < 3; j++) {
      const r = await db.room.upsert({
        where: { cinemaId_name: { cinemaId: c.id, name: `Phòng ${j + 1}` } },
        create: {
          id: `room-${i}-${j}`,
          cinemaId: c.id,
          name: `Phòng ${j + 1}`,
          format: j === 0 ? '2D Dolby Atmos' : j === 1 ? 'IMAX Laser' : '2D Digital',
        },
        update: {},
      });
      const seatData = [];
      for (let row = 0; row < 8; row++)
        for (let n = 1; n <= 8; n++)
          seatData.push({
            id: `seat-${i}-${j}-${row}-${n}`,
            roomId: r.id,
            seatTypeId:
              types[row === 7 ? 2 : row >= 3 && row <= 5 ? 1 : row === 0 && n === 1 ? 3 : 0].id,
            row: String.fromCharCode(65 + row),
            number: n,
          });
      await db.seat.createMany({ data: seatData, skipDuplicates: true });
      rooms.push({ ...r, seats: await db.seat.findMany({ where: { roomId: r.id } }) });
    }
  }
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const midnight = new Date(today + 'T00:00:00+07:00');
  let showCount = 0;
  for (let d = 0; d < 14; d++)
    for (let r = 0; r < rooms.length; r++)
      for (let slot = 0; slot < 3; slot++) {
        const startsAt = new Date(+midnight + d * dayMs + [9.5, 14, 19][slot] * 3600000);
        const movie = movies[(r + slot + d) % 14];
        const id = `show-${startsAt.toISOString().slice(0, 10)}-${r}-${slot}`;
        const show = await db.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${rooms[r].id} FOR UPDATE`;
          const found = await tx.showtime.findFirst({
            where: {
              roomId: rooms[r].id,
              active: true,
              startsAt: { lt: new Date(+startsAt + (movie.duration + 20) * 60000) },
              endsAt: { gt: new Date(+startsAt - 20 * 60000) },
            },
          });
          if (found) return found;
          return tx.showtime.create({
            data: {
              id,
              movieId: movie.id,
              roomId: rooms[r].id,
              startsAt,
              endsAt: new Date(+startsAt + movie.duration * 60000),
              basePrice: slot === 2 ? 95000 : 75000,
            },
          });
        });
        await db.showtimeSeat.createMany({
          data: rooms[r].seats.map((s) => ({ showtimeId: show.id, seatId: s.id })),
          skipDuplicates: true,
        });
        showCount++;
      }
  for (let i = 0; i < 10; i++)
    await db.combo.upsert({
      where: { id: `combo-${i}` },
      create: {
        id: `combo-${i}`,
        name: [
          'Solo Cinema',
          'Sweet Date',
          'Friends Night',
          'Family Time',
          'Bắp Phô Mai',
          'Bắp Caramel',
          'Coca-Cola Lớn',
          'Trà Đào',
          'Nachos Phô Mai',
          'Choco Pop',
        ][i],
        description: [
          '1 bắp vừa + 1 nước lớn',
          '1 bắp lớn + 2 nước lớn',
          '2 bắp lớn + 3 nước lớn',
          '2 bắp lớn + 4 nước lớn',
          'Bắp rang thơm vị phô mai',
          'Bắp rang phủ caramel giòn',
          'Coca-Cola 700ml',
          'Trà đào tươi mát 500ml',
          'Nachos giòn cùng sốt phô mai',
          'Bắp rang vị chocolate',
        ][i],
        price: [79000, 129000, 189000, 229000, 59000, 59000, 35000, 39000, 65000, 65000][i],
        image: '/assets/combo.svg',
      },
      update: {},
    });
  for (let i = 0; i < 5; i++)
    await db.promotion.upsert({
      where: { code: ['CINE20', 'HELLO50', 'WEEKEND', 'MEMBER10', 'FAMILY'][i] },
      create: {
        id: `promo-${i}`,
        code: ['CINE20', 'HELLO50', 'WEEKEND', 'MEMBER10', 'FAMILY'][i],
        name: [
          'Mở màn cảm xúc · Giảm 20%',
          'Chào bạn mới · Giảm 50K',
          'Cuối tuần rực rỡ · Giảm 15%',
          'Đặc quyền thành viên · Giảm 10%',
          'Cả nhà cùng vui · Giảm 80K',
        ][i],
        type: i === 1 || i === 4 ? 'FIXED' : 'PERCENT',
        value: [20, 50000, 15, 10, 80000][i],
        minSpend: [100000, 200000, 150000, 100000, 400000][i],
        maxDiscount: [60000, 50000, 50000, 40000, 80000][i],
        usageLimit: 1000,
        perUserLimit: 3,
        startsAt: new Date(+midnight - dayMs),
        endsAt: new Date(+midnight + 60 * dayMs),
      },
      update: {},
    });
  for (let i = 0; i < 3; i++)
    await db.banner.upsert({
      where: { id: `banner-${i}` },
      create: {
        id: `banner-${i}`,
        movieId: movies[i].id,
        title: movies[i].title,
        subtitle: [
          'Một hành trình. Vô vàn giới hạn.',
          'Lắng nghe tiếng gọi từ đại dương.',
          'Có những thành phố ở lại trong tim.',
        ][i],
        image: movies[i].backdrop,
        sortOrder: i,
      },
      update: {},
    });
  for (const [key, value] of Object.entries({
    site_name: 'CineStar',
    support_email: 'support@cinestar.local',
    support_phone: '1900 2006',
    footer_address: 'CineStar · Không gian điện ảnh của bạn',
    news_1: JSON.stringify({
      title: 'Dolby Atmos: Khi âm thanh trở thành một phần câu chuyện',
      category: 'CÔNG NGHỆ',
      image: '/assets/cinema.jpg',
      content:
        'Âm thanh đa chiều giúp bạn cảm nhận từng bước chân, cơn mưa và chuyển động trong không gian phim. Hãy chọn suất chiếu Dolby Atmos trong lịch chiếu để trải nghiệm.',
    }),
    news_2: JSON.stringify({
      title: 'Một chuyến đi qua những miền tưởng tượng',
      category: 'GÓC ĐIỆN ẢNH',
      image: '/assets/nebula.jpg',
      content:
        'Thể loại khoa học viễn tưởng mở ra những câu hỏi về tương lai và kết nối con người. Khám phá bộ sưu tập phim của CineStar và lưu những tác phẩm bạn muốn xem.',
    }),
    news_3: JSON.stringify({
      title: 'Cuối tuần này, dành một buổi tối cho chính mình',
      category: 'CẢM HỨNG',
      image: '/assets/mountain.jpg',
      content:
        'Chọn một bộ phim, ghế ngồi yêu thích và combo vừa đủ. Một buổi tối điện ảnh có thể là khoảng nghỉ tuyệt vời giữa những ngày bận rộn.',
    }),
  }))
    await db.setting.upsert({ where: { key }, create: { key, value }, update: {} });
  for (let i = 0; i < 45; i++) {
    const bookingId = `seed-booking-${i}`;
    if (await db.booking.findUnique({ where: { id: bookingId } })) continue;
    const r = rooms[i % 15],
      m = movies[i % 14],
      user = users[2 + (i % 20)];
    const startsAt = new Date(+midnight - (1 + Math.floor(i / 3)) * dayMs + 19 * 3600000);
    const showId = `seed-history-${i}`;
    const show = await db.showtime.upsert({
      where: { id: showId },
      create: {
        id: showId,
        movieId: m.id,
        roomId: r.id,
        startsAt,
        endsAt: new Date(+startsAt + m.duration * 60000),
        basePrice: 95000,
      },
      update: {},
    });
    const chosen = r.seats.slice(10, 12);
    const total = 190000 + (i % 3) * 79000;
    const createdAt = new Date(+startsAt - 3 * 3600000);
    await db.$transaction(async (tx) => {
      const hold = await tx.seatHold.create({
        data: {
          id: `seed-hold-${i}`,
          userId: user.id,
          showtimeId: show.id,
          expiresAt: createdAt,
          status: 'CONSUMED',
          createdAt,
        },
      });
      const b = await tx.booking.create({
        data: {
          id: bookingId,
          code: `CS-SEED-${String(i).padStart(4, '0')}`,
          userId: user.id,
          showtimeId: show.id,
          holdId: hold.id,
          status: 'PAID',
          subtotal: total,
          total,
          expiresAt: createdAt,
          createdAt,
          items: { create: chosen.map((s) => ({ seatId: s.id, price: 95000 })) },
          ...(i % 3
            ? { combos: { create: { comboId: 'combo-0', price: 79000, quantity: i % 3 } } }
            : {}),
        },
      });
      await tx.showtimeSeat.createMany({
        data: r.seats.map((s) => ({
          showtimeId: show.id,
          seatId: s.id,
          status: chosen.some((c) => c.id === s.id) ? 'BOOKED' : 'AVAILABLE',
          ...(chosen.some((c) => c.id === s.id) ? { bookingId: b.id } : {}),
          createdAt,
        })),
      });
      await tx.payment.create({
        data: {
          transactionId: `PAY-SEED-${i}`,
          bookingId: b.id,
          provider: 'mock',
          amount: total,
          status: 'SUCCEEDED',
          paidAt: createdAt,
          providerReference: `mock:seed-${i}`,
          createdAt,
        },
      });
      await tx.ticket.create({
        data: {
          code: `TKT-SEED-${i}`,
          bookingId: b.id,
          status: 'USED',
          checkedInAt: startsAt,
          checkedInBy: users[1].id,
          createdAt,
        },
      });
      await tx.user.update({
        where: { id: user.id },
        data: { points: { increment: Math.floor(total / 1000) } },
      });
      await tx.loyaltyTransaction.create({
        data: {
          userId: user.id,
          bookingId: b.id,
          points: Math.floor(total / 1000),
          reason: 'Tích điểm mua vé (seed)',
          createdAt,
        },
      });
      await tx.review.upsert({
        where: { movieId_userId: { movieId: m.id, userId: user.id } },
        create: {
          movieId: m.id,
          userId: user.id,
          rating: 4 + (i % 2),
          content: [
            'Một hành trình rất đáng trải nghiệm trên màn ảnh rộng.',
            'Hình ảnh ấn tượng, âm nhạc và câu chuyện giàu cảm xúc.',
            'Một buổi tối điện ảnh tuyệt vời cùng bạn bè.',
          ][i % 3],
        },
        update: {},
      });
    });
  }
  await db.notification.createMany({
    data: users.slice(2).map((u) => ({
      id: `welcome-${u.id}`,
      userId: u.id,
      title: 'Chào mừng đến CineStar!',
      content: 'Khám phá điện ảnh, lưu phim yêu thích và nhận điểm sau mỗi lần đặt vé.',
    })),
    skipDuplicates: true,
  });
  await db.ticketPrice.upsert({
    where: { id: 'price-weekday' },
    create: { id: 'price-weekday', name: 'Ghế thường · Ban ngày', amount: 75000 },
    update: {},
  });
  await db.ticketPrice.upsert({
    where: { id: 'price-evening' },
    create: { id: 'price-evening', name: 'Ghế thường · Buổi tối', amount: 95000 },
    update: {},
  });
  await db.auditLog.create({
    data: {
      userId: users[0].id,
      action: 'SEED_DATABASE',
      entity: 'system',
      detail: `20 phim, 5 rạp, 15 phòng, ${showCount} suất chiếu tương lai; dữ liệu minh họa.`,
    },
  });
  // Không in mật khẩu hoặc bí mật ra terminal.
  console.log(
    'Seed thành công: 20 phim, 10 thể loại, 5 rạp, 15 phòng, 960 ghế, 630 suất/14 ngày, 10 combo, 5 ưu đãi, 22 tài khoản và 45 đơn mẫu.',
  );
  void createHmac;
}
main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : 'Seed failed');
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
