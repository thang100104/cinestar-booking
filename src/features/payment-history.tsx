import { dateTime } from '@/lib/utils';
import { paymentEventLabels } from '@/lib/booking-state';

export type PaymentHistoryEntry = { id: string; action: string; createdAt: string };
export function PaymentHistory({ entries }: { entries: PaymentHistoryEntry[] }) {
  return (
    <section aria-label="Lịch sử giao dịch" style={{ marginTop: 24 }}>
      <h2>Lịch sử giao dịch</h2>
      {entries.map((entry) => (
        <div className="list-line" key={entry.id}>
          <span>{paymentEventLabels[entry.action] || 'Đã cập nhật giao dịch'}</span>
          <small>{dateTime(entry.createdAt, { year: 'numeric' })}</small>
        </div>
      ))}
    </section>
  );
}
