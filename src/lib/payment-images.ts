import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { AppError, assert } from './errors';
export const receiptDirectory = () => path.resolve(process.env.RECEIPT_DIR || 'storage/receipts');
export async function storePaymentImage(req: Request, privateReceipt: boolean) {
  assert(
    Number(req.headers.get('content-length') || 0) <= 4 * 1024 * 1024,
    'Ảnh tối đa 3 MB.',
    413,
  );
  // Bound streamed/chunked requests too; Content-Length can be absent or untrusted.
  const reader = req.body?.getReader();
  assert(reader, 'Thiếu ảnh tải lên.');
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > 4 * 1024 * 1024) {
      await reader.cancel();
      assert(false, 'Ảnh tối đa 3 MB.', 413);
    }
    chunks.push(value);
  }
  const form = await new Response(Buffer.concat(chunks), {
    headers: { 'Content-Type': req.headers.get('content-type') || '' },
  })
    .formData()
    .catch(() => {
      throw new AppError(400, 'Dữ liệu ảnh tải lên không hợp lệ.');
    });
  const file = form.get('file');
  assert(file instanceof File && file.size > 0 && file.size <= 3 * 1024 * 1024, 'Ảnh tối đa 3 MB.');
  const bytes = Buffer.from(await file.arrayBuffer());
  let ext = '';
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ext = 'png';
  else if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) ext = 'jpg';
  else if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP')
    ext = 'webp';
  assert(ext, 'Chỉ hỗ trợ ảnh PNG, JPEG hoặc WebP.');
  const dir = privateReceipt
    ? receiptDirectory()
    : path.resolve(process.env.UPLOAD_DIR || 'storage/uploads');
  await mkdir(dir, { recursive: true });
  const filename = `${randomUUID()}.${ext}`;
  await writeFile(path.join(dir, filename), bytes, { flag: 'wx', mode: 0o600 });
  return {
    filename,
    mimeType: ext === 'jpg' ? 'image/jpeg' : `image/${ext}`,
    size: bytes.length,
    cleanup: () => unlink(path.join(dir, filename)).catch(() => {}),
  };
}
