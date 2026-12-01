import QRCode from 'qrcode';
import nodemailer from 'nodemailer';
import { db } from '@/lib/db';
import { assert } from '@/lib/errors';
import { bookingInclude } from './booking';
import { ticketPayload } from './payment';
export async function ticketData(bookingId: string, userId: string, role: string) {
  const booking = await db.booking.findUnique({
    where: { id: bookingId },
    include: bookingInclude,
  });
  assert(booking && (booking.userId === userId || role === 'ADMIN'), 'Không tìm thấy vé.', 404);
  assert(booking.ticket, 'Vé chưa được phát hành.', 404);
  const payload = ticketPayload(booking.ticket.code);
  return {
    ...booking,
    qrPayload: payload,
    qr: await QRCode.toDataURL(payload, { width: 360, margin: 2, errorCorrectionLevel: 'M' }),
  };
}
export async function sendTicketEmail(bookingId: string) {
  if (!process.env.SMTP_HOST || !process.env.SMTP_FROM) return;
  const b = await db.booking.findUniqueOrThrow({
    where: { id: bookingId },
    include: { ...bookingInclude, user: true },
  });
  if (!b.ticket) return;
  const qr = await QRCode.toBuffer(ticketPayload(b.ticket.code));
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
      : undefined,
  });
  await transport.sendMail({
    from: process.env.SMTP_FROM,
    to: b.user.email,
    subject: `CineStar • Vé ${b.code}`,
    text: `${b.showtime.movie.title}\n${b.showtime.room.cinema.name} • ${b.showtime.room.name}\n${b.showtime.startsAt.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}\nGhế: ${b.items.map((i) => i.seat.row + i.seat.number).join(', ')}\nTổng tiền: ${b.total} VNĐ\nVé: ${b.ticket.code}\nXem vé: ${process.env.APP_URL}/tickets/${b.id}`,
    attachments: [{ filename: 've-cinestar.png', content: qr, contentType: 'image/png' }],
  });
}
