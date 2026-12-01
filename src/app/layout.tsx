import type { Metadata } from 'next';
import { Providers } from '@/components/providers';
import { Shell } from '@/components/shell';
import './globals.css';
export const metadata: Metadata = {
  title: { default: 'CineStar — Điện ảnh chạm mọi cảm xúc', template: '%s | CineStar' },
  description: 'Khám phá phim, chọn ghế yêu thích và đặt vé trực tuyến cùng CineStar.',
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" data-scroll-behavior="smooth">
      <body>
        <Providers>
          <Shell>{children}</Shell>
        </Providers>
      </body>
    </html>
  );
}
