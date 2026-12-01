import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = 'REQUEST_ERROR',
  ) {
    super(message);
  }
}
export function assert(condition: unknown, message: string, status = 400): asserts condition {
  if (!condition) throw new AppError(status, message);
}
export function handleError(error: unknown) {
  if (error instanceof AppError)
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  if (error instanceof ZodError)
    return NextResponse.json(
      {
        error: error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
        code: 'VALIDATION_ERROR',
      },
      { status: 422 },
    );
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002')
      return NextResponse.json(
        { error: 'Dữ liệu đã tồn tại hoặc ghế vừa được người khác chọn.' },
        { status: 409 },
      );
    if (error.code === 'P2025')
      return NextResponse.json({ error: 'Không tìm thấy dữ liệu.' }, { status: 404 });
    if (error.code === 'P2003')
      return NextResponse.json(
        { error: 'Dữ liệu đang được sử dụng, không thể xóa.' },
        { status: 409 },
      );
  }
  // Log only diagnostic codes; query text and metadata may contain customer information.
  console.error(
    '[API]',
    error instanceof Error ? error.name : 'UnknownError',
    error instanceof Prisma.PrismaClientKnownRequestError ? error.code : '',
  );
  return NextResponse.json(
    { error: 'Hệ thống tạm thời gặp sự cố. Vui lòng thử lại.', code: 'INTERNAL_ERROR' },
    { status: 500 },
  );
}
