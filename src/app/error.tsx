'use client';
import { ErrorState } from '@/components/ui/states';
export default function Page({ reset }: { reset: () => void }) {
  return (
    <div className="container page">
      <ErrorState
        message="Kết nối chưa sẵn sàng. Vui lòng kiểm tra MySQL và thử lại."
        retry={reset}
      />
    </div>
  );
}
