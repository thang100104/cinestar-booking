import Link from 'next/link';
import { Button } from '@/components/ui/button';
export default function Page() {
  return (
    <div className="container page empty-state">
      <p className="eyebrow">404 · CẢNH QUAY BỊ THẤT LẠC</p>
      <h1>Trang này chưa có trong kịch bản.</h1>
      <Button asChild>
        <Link href="/">Trở về trang chủ</Link>
      </Button>
    </div>
  );
}
