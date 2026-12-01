import { readFile } from 'node:fs/promises';
import path from 'node:path';
export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!/^[a-f0-9-]+\.(png|jpg|webp)$/.test(name)) return new Response('Not found', { status: 404 });
  try {
    const file = await readFile(
      path.join(path.resolve(process.env.UPLOAD_DIR || 'storage/uploads'), name),
    );
    return new Response(file, {
      headers: {
        'Content-Type': name.endsWith('png')
          ? 'image/png'
          : name.endsWith('jpg')
            ? 'image/jpeg'
            : 'image/webp',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}
