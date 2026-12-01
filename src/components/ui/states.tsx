'use client';
import { Film, RefreshCw } from 'lucide-react';
import { Button } from './button';
export function Loading({ count = 4 }: { count?: number }) {
  return (
    <div className="movie-grid" aria-label="Đang tải" role="status">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="skeleton" style={{ height: 330 }} />
      ))}
    </div>
  );
}
export function Empty({
  title = 'Chưa có dữ liệu',
  description = 'Hãy thử thay đổi bộ lọc hoặc quay lại sau.',
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="empty-state">
      <Film />
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}
export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="empty-state error-state">
      <h3>Chưa thể tải nội dung</h3>
      <p>{message}</p>
      {retry && (
        <Button variant="outline" onClick={retry}>
          <RefreshCw size={16} />
          Thử lại
        </Button>
      )}
    </div>
  );
}
