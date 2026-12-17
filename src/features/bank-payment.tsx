'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Copy, Clock3, Upload, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { api, post } from '@/lib/client';
import { money, dateTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import type { BookingView } from '@/types/api';
import { remainingHoldSeconds } from '@/lib/booking-state';
import { PaymentHistory, type PaymentHistoryEntry } from './payment-history';
export type BankDetails = {
  bankBin: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  qrMode: string;
  staticQrUrl: string | null;
  transferContent: string;
  instructions: string;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
};
export type BankPaymentData = {
  id: string;
  amount: number;
  status: string;
  provider: string;
  transactionId: string;
  bookingId: string;
  booking: BookingView;
  bankTransfer: BankDetails | null;
  receipts: { id: string; createdAt: string; size: number }[];
  qrImage: string | null;
  serverTime: string;
  history: PaymentHistoryEntry[];
};
const names: Record<string, string> = {
  PENDING: 'Chờ thanh toán',
  SUCCEEDED: 'Đã thanh toán',
  FAILED: 'Thất bại',
  EXPIRED: 'Hết hạn',
  REFUND_PENDING: 'Chờ đối soát hoàn tiền',
  REFUNDED: 'Đã hoàn tiền',
};
export function BankPayment({
  payment: p,
  refresh,
}: {
  payment: BankPaymentData;
  refresh: () => Promise<void>;
}) {
  const [remaining, setRemaining] = useState(0),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const offset = Date.parse(p.serverTime) - Date.now();
    const tick = () =>
      setRemaining(
        p.booking.status === 'PENDING'
          ? remainingHoldSeconds(p.booking.expiresAt, Date.now() + offset)
          : 0,
      );
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [p.serverTime, p.booking.expiresAt, p.booking.status]);
  const bank = p.bankTransfer;
  if (!bank) return <p>Không tìm thấy thông tin chuyển khoản.</p>;
  const pending = p.status === 'PENDING' && p.booking.status === 'PENDING' && remaining > 0;
  const submit = async (file?: File) => {
    setBusy(true);
    try {
      if (file) {
        const body = new FormData();
        body.append('file', file);
        await api('/api/payments/' + p.id + '/receipts', { method: 'POST', body });
      } else await post('/api/payments/' + p.id + '/declare');
      await refresh();
      toast.success('Đã gửi yêu cầu kiểm tra. Vui lòng chờ Admin xác nhận.');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Đã sao chép');
    } catch {
      toast.error('Không thể sao chép. Vui lòng chọn nội dung để sao chép thủ công.');
    }
  };
  return (
    <div className="panel bank-payment">
      <div className="bank-heading">
        <div>
          <p className="eyebrow">CHUYỂN KHOẢN NGÂN HÀNG · VIETQR</p>
          <h1>Thanh toán đơn vé.</h1>
          <p>
            Đơn {p.booking.code} · {p.booking.showtime.movie.title}
          </p>
        </div>
        <span className={'status ' + p.status}>{names[p.status]}</span>
      </div>
      {p.status === 'SUCCEEDED' ? (
        <div className="notice">
          <ShieldCheck size={20} />
          <p>Thanh toán đã được xác nhận. Vé điện tử của bạn đã sẵn sàng.</p>
          <Button asChild>
            <Link href={'/tickets/' + p.bookingId}>Xem vé điện tử</Link>
          </Button>
        </div>
      ) : (
        <>
          <div className="bank-timer">
            <Clock3 size={20} />
            <span>
              Thời gian giữ ghế còn lại{' '}
              <strong data-testid="bank-countdown">
                {String(Math.floor(remaining / 60)).padStart(2, '0')}:
                {String(remaining % 60).padStart(2, '0')}
              </strong>
            </span>
            <small>10 phút tính từ lúc giữ ghế; gửi biên lai không gia hạn.</small>
          </div>
          {!pending && (
            <div className="notice warning">
              {p.status === 'REFUND_PENDING' || p.status === 'REFUNDED'
                ? 'Khoản tiền được đối soát hoàn tiền. Đơn này không phát hành vé.'
                : p.status === 'FAILED'
                  ? 'Giao dịch bị từ chối. Xem ghi chú bên dưới hoặc liên hệ hỗ trợ nếu bạn đã chuyển tiền.'
                  : 'Đã hết thời gian giữ ghế. Vui lòng không chuyển tiền. Nếu đã chuyển, hãy gửi biên lai để được đối soát hoàn tiền.'}
            </div>
          )}
          <div className="bank-grid">
            <div className="bank-qr-box">
              {pending && p.qrImage ? (
                <img
                  src={p.qrImage}
                  alt={
                    bank.qrMode === 'STATIC'
                      ? 'Mã QR ngân hàng cá nhân'
                      : 'Mã VietQR thanh toán đơn hàng'
                  }
                />
              ) : (
                <div className="bank-qr-closed">{names[p.status] || 'Đã hết hạn giữ ghế'}</div>
              )}
              <strong>
                {bank.qrMode === 'STATIC' ? 'QR cá nhân cố định' : 'VietQR theo đơn hàng'}
              </strong>
              <p>
                {bank.qrMode === 'STATIC'
                  ? 'Bạn cần tự nhập chính xác số tiền và nội dung của đơn này trong ứng dụng ngân hàng.'
                  : 'Mở ứng dụng ngân hàng, quét QR và kiểm tra thông tin người nhận trước khi xác nhận.'}
              </p>
              {pending && bank.qrMode === 'STATIC' && p.qrImage && (
                <Button asChild variant="outline" size="sm">
                  <a href={p.qrImage} target="_blank" rel="noreferrer">
                    Mở ảnh QR đầy đủ
                  </a>
                </Button>
              )}
            </div>
            <div className="bank-details">
              <div className="order-row">
                <span>Mã đơn hàng</span>
                <strong data-testid="bank-order-code">{p.booking.code}</strong>
              </div>
              <div className="order-row">
                <span>Ngân hàng</span>
                <strong>{bank.bankName}</strong>
              </div>
              <div className="order-row">
                <span>Chủ tài khoản</span>
                <strong>{bank.accountName}</strong>
              </div>
              <div className="order-row">
                <span>Số tài khoản</span>
                <strong>
                  {bank.accountNumber}{' '}
                  <button
                    className="bank-copy"
                    aria-label="Sao chép số tài khoản"
                    onClick={() => copy(bank.accountNumber)}
                  >
                    <Copy size={16} />
                  </button>
                </strong>
              </div>
              <div className="order-row">
                <span>Số tiền</span>
                <strong className="bank-amount">{money(p.amount)}</strong>
              </div>
              <div className="order-row">
                <span>Nội dung chuyển khoản</span>
                <strong className="bank-content">
                  {bank.transferContent}{' '}
                  <button
                    className="bank-copy"
                    aria-label="Sao chép nội dung chuyển khoản"
                    onClick={() => copy(bank.transferContent)}
                  >
                    <Copy size={16} />
                  </button>
                </strong>
              </div>
              {bank.instructions && <p className="notice">{bank.instructions}</p>}
              <p className="small-text">
                Số tiền được tính bởi hệ thống. Vui lòng chuyển đúng số tiền và giữ nguyên nội dung
                để đối soát.
              </p>
            </div>
          </div>
          <div className="bank-evidence">
            <h2>Gửi thông tin chuyển khoản</h2>
            <p>
              Ảnh biên lai và nút bên dưới chỉ gửi yêu cầu kiểm tra. Vé được cấp sau khi Admin kiểm
              tra tiền thực nhận và xác nhận.
            </p>
            {bank.submittedAt && (
              <p className="notice">
                Đã gửi lúc {dateTime(bank.submittedAt)}.{' '}
                {pending
                  ? 'Đang chờ kiểm tra; ghế vẫn chỉ giữ đến thời hạn trên.'
                  : 'Bộ phận hỗ trợ sẽ đối soát giao dịch.'}
              </p>
            )}
            <div className="stage-actions">
              <Button disabled={busy || !pending} onClick={() => submit()}>
                Tôi đã chuyển khoản
              </Button>
              <label className="btn btn-outline bank-upload">
                <Upload size={16} /> {busy ? 'Đang tải…' : 'Gửi ảnh biên lai'}
                <input
                  aria-label="Ảnh biên lai chuyển khoản"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={busy || p.receipts.length >= 5 || p.status === 'REFUNDED'}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void submit(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            <small>PNG, JPEG, WebP · tối đa 3 MB/ảnh, 5 ảnh. Chỉ bạn và Admin xem được.</small>
            <div className="bank-receipts">
              {p.receipts.map((r) => (
                <a
                  key={r.id}
                  href={'/api/payment-receipts/' + r.id}
                  target="_blank"
                  rel="noreferrer"
                >
                  <img src={'/api/payment-receipts/' + r.id} alt="Biên lai đã gửi" />
                  <span>{dateTime(r.createdAt)}</span>
                </a>
              ))}
            </div>
          </div>
        </>
      )}
      {bank.reviewNote && <p className="notice">Ghi chú đối soát: {bank.reviewNote}</p>}
      <PaymentHistory entries={p.history} />
      <Link href="/account?tab=bookings" className="text-link">
        Về lịch sử đơn hàng →
      </Link>
    </div>
  );
}
