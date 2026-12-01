import type { Prisma } from '@prisma/client';
import type { movieInclude, homeData, movieDetail } from '@/services/catalog';
import type { bookingInclude, getSeats } from '@/services/booking';
export type Json<T> = T extends Date
  ? string
  : T extends Array<infer U>
    ? Json<U>[]
    : T extends object
      ? { [K in keyof T]: Json<T[K]> }
      : T;
export type MovieView = Json<Prisma.MovieGetPayload<{ include: typeof movieInclude }>>;
export type MovieDetail = Json<Awaited<ReturnType<typeof movieDetail>>>;
export type HomeData = Json<Awaited<ReturnType<typeof homeData>>>;
export type BookingView = Json<Prisma.BookingGetPayload<{ include: typeof bookingInclude }>>;
export type SeatMap = Json<Awaited<ReturnType<typeof getSeats>>>;
export type ShowtimeView = Json<
  Prisma.ShowtimeGetPayload<{ include: { movie: true; room: { include: { cinema: true } } } }>
>;
export type ComboView = Json<Prisma.ComboGetPayload<Record<string, never>>>;
export type PromotionView = Json<Prisma.PromotionGetPayload<Record<string, never>>>;
export type UserView = {
  id: string;
  name: string;
  email: string;
  role: 'CUSTOMER' | 'STAFF' | 'ADMIN';
  phone: string | null;
  avatar: string | null;
  points: number;
  createdAt: string;
};
