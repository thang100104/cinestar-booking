'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { CheckCircle2, CreditCard, Download, Printer, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useResource } from '@/hooks/use-resource';
import type { BookingView } from '@/types/api';
import { post } from '@/lib/client';
import { dateTime, money } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { Progress } from './booking';
import { BankPayment, type BankPaymentData } from './bank-payment';
import { HoldCountdown } from '@/components/hold-countdown';
import { PaymentHistory } from './payment-history';
type Payment = {
  id: string;
  amount: number;
  status: string;
  provider: string;
  transactionId: string;
  bookingId: string;
  booking: BookingView;
};
export function PaymentPage({ id }: { id: string }) {
  const data = useResource<Payment & BankPaymentData>('/api/payments/' + id, 3000);
  const [busy, setBusy] = useState(false);
  const simulate = async (outcome: 'success' | 'failure') => {
    setBusy(true);
    try {
      const result = await post<{ bookingId: string; payment: { status: string } }>(
        '/api/payments/' + id + '/simulate',
        { outcome },
      );
      if (result.payment.status === 'SUCCEEDED') {
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- A fresh document avoids the observed stalled ticket transition after settlement.
        window.location.assign('/tickets/' + result.bookingId);
      } else {
        await data.refresh();
        toast.info(
          result.payment.status === 'REFUND_PENDING'
            ? 'Đơn không thể phát hành vé. Giao dịch chuyển đối soát hoàn tiền.'
            : 'Giao dịch thử nghiệm thất bại.',
        );
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="container page">
      <Progress step={4} />
      <div className="payment-page">
        {data.loading ? (
          <Loading count={1} />
        ) : data.error ? (
          <ErrorState message={data.error} />
        ) : data.data?.provider === 'vietqr' ? (
          <BankPayment payment={data.data} refresh={data.refresh} />
        ) : data.data ? (
          <div className="panel payment-box">
            <p className="eyebrow">
              {data.data.provider === 'mock'
                ? 'MOCK PAYMENT · DEVELOPMENT ONLY'
                : data.data.provider.toUpperCase() + ' SANDBOX'}
            </p>
            <h1>
              {data.data.provider === 'mock' ? 'Thanh toán thử nghiệm.' : 'Trạng thái thanh toán.'}
            </h1>
            <p className="small-text">
              {data.data.provider === 'mock'
                ? 'Đây là môi trường giả lập. Không có tiền thật được chuyển.'
                : 'Chỉ xác nhận kết quả từ thông báo có chữ ký của cổng thanh toán Sandbox.'}
            </p>
            <div className="order-row">
              <span>Mã giao dịch</span>
              <span style={{ fontSize: 9 }}>{data.data.transactionId}</span>
            </div>
            <div className="order-row">
              <span>Phim</span>
              <span>{data.data.booking.showtime.movie.title}</span>
            </div>
            <div className="order-row">
              <span>Mã đơn</span>
              <span>{data.data.booking.code}</span>
            </div>
            <div className="payment-total">{money(data.data.amount)}</div>
            <HoldCountdown
              expiresAt={data.data.booking.expiresAt}
              serverTime={data.data.serverTime}
              active={data.data.booking.status === 'PENDING'}
            />
            {data.data.status === 'REFUND_PENDING' && (
              <p className="notice warning">
                Đã ghi nhận xác nhận thanh toán nhưng đơn không thể phát hành vé. Vui lòng liên hệ
                hỗ trợ để đối soát hoàn tiền; không thanh toán lại đơn này.
              </p>
            )}
            <div className="notice">
              <ShieldCheck size={15} style={{ display: 'inline', marginRight: 7 }} />
              Số tiền lấy trực tiếp từ đơn trên backend.
            </div>
            <div className="stage-actions">
              {data.data.status === 'PENDING' && data.data.provider === 'mock' ? (
                <>
                  <Button disabled={busy} onClick={() => simulate('success')}>
                    <CreditCard size={16} />
                    Giả lập thành công
                  </Button>
                  <Button variant="outline" disabled={busy} onClick={() => simulate('failure')}>
                    Giả lập thất bại
                  </Button>
                </>
              ) : (
                <>
                  <span className={'status ' + data.data.status}>{data.data.status}</span>
                  <Button asChild>
                    <Link
                      href={
                        data.data.status === 'SUCCEEDED'
                          ? '/tickets/' + data.data.bookingId
                          : '/account?tab=bookings'
                      }
                    >
                      {data.data.status === 'SUCCEEDED' ? 'Xem vé' : 'Xem đơn hàng'}
                    </Link>
                  </Button>
                </>
              )}
            </div>
            <PaymentHistory entries={data.data.history} />
            <Link
              href="/account?tab=bookings"
              className="text-link"
              style={{ display: 'block', marginTop: 25 }}
            >
              Trở về đơn đặt vé →
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}
export function PaymentReturn() {
  const params = useSearchParams();
  const id = params.get('bookingId');
  const data = useResource<BookingView>(id ? '/api/bookings/' + id : null, 3000);
  return (
    <div className="container page">
      <div className="payment-page panel">
        <h1>Đang xác minh giao dịch.</h1>
        <p>Kết quả chỉ được xác nhận từ thông báo có chữ ký của cổng thanh toán.</p>
        {data.error ? (
          <ErrorState message={data.error} />
        ) : data.data?.status === 'PAID' ? (
          <Button asChild>
            <Link href={'/tickets/' + id}>Xem vé điện tử</Link>
          </Button>
        ) : (
          <>
            <p className="notice">
              Trạng thái: {data.data?.status || 'Đang kiểm tra...'}. Nếu bạn đã thanh toán, vui lòng
              chờ callback hoặc liên hệ hỗ trợ với mã đơn.
            </p>
            <Button asChild variant="outline">
              <Link href="/account?tab=bookings">Lịch sử đơn hàng</Link>
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
type TicketData = BookingView & { qr: string; qrPayload: string };
export function TicketPage({ id }: { id: string }) {
  const data = useResource<TicketData>('/api/tickets/' + id);
  if (data.loading)
    return (
      <div className="container page">
        <Loading count={1} />
      </div>
    );
  if (data.error)
    return (
      <div className="container page">
        <ErrorState message={data.error} />
      </div>
    );
  const b = data.data;
  if (!b) return <Empty />;
  return (
    <div className="container page">
      <Progress step={5} />
      <div className="success-heading">
        <CheckCircle2 />
        <h1>
          {b.ticket?.status === 'CANCELLED' ? 'Vé đã được hủy.' : 'Một buổi hẹn đang chờ bạn.'}
        </h1>
        <p>
          {b.ticket?.status === 'USED'
            ? 'Vé này đã được sử dụng. Cảm ơn bạn đã đến CineStar.'
            : 'Lưu vé và xuất trình mã QR khi đến rạp nhé.'}
        </p>
      </div>
      <article className="ticket-card">
        <div className="ticket-info">
          <div className="eyebrow">CINESTAR · E-TICKET</div>
          <h2>{b.showtime.movie.title}</h2>
          <div className="order-row">
            <span>Mã đơn</span>
            <span>{b.code}</span>
          </div>
          <div className="order-row">
            <span>Rạp</span>
            <span>{b.showtime.room.cinema.name}</span>
          </div>
          <div className="order-row">
            <span>Phòng / định dạng</span>
            <span>
              {b.showtime.room.name} · {b.showtime.room.format}
            </span>
          </div>
          <div className="order-row">
            <span>Suất chiếu</span>
            <span>{dateTime(b.showtime.startsAt, { year: 'numeric' })}</span>
          </div>
          <div className="order-row">
            <span>Ghế</span>
            <span>{b.items.map((i) => i.seat.row + i.seat.number).join(', ')}</span>
          </div>
          <div className="order-row">
            <span>Combo</span>
            <span>
              {b.combos.map((c) => c.combo.name + ' × ' + c.quantity).join(', ') || 'Không có'}
            </span>
          </div>
          <div className="order-row">
            <span>Trạng thái vé</span>
            <span className={'status ' + b.ticket?.status}>
              {
                { VALID: 'Chưa sử dụng', USED: 'Đã sử dụng', CANCELLED: 'Đã hủy' }[
                  b.ticket?.status || 'VALID'
                ]
              }
            </span>
          </div>
          <div className="order-total">
            <span>Tổng thanh toán</span>
            <strong>{money(b.total)}</strong>
          </div>
        </div>
        <div className="ticket-qr">
          <img src={b.qr} alt="Mã QR xác thực vé" />
          <code>{b.ticket?.code}</code>
          <p style={{ fontSize: 9, textAlign: 'center', marginTop: 15, marginBottom: 0 }}>
            Mỗi vé chỉ check-in một lần.
            <br />
            Vui lòng bảo mật mã QR.
          </p>
        </div>
      </article>
      <div className="ticket-actions">
        <Button asChild>
          <a href={'/api/tickets/' + id + '/download'} download>
            <Download size={15} />
            Tải vé điện tử
          </a>
        </Button>
        <Button variant="outline" onClick={() => window.print()}>
          <Printer size={15} />
          In vé
        </Button>
        <Button variant="ghost" asChild>
          <Link href="/account?tab=bookings">Vé của tôi →</Link>
        </Button>
      </div>
      <p style={{ fontSize: 10, textAlign: 'center' }}>
        Email xác nhận được gửi khi SMTP đã cấu hình. Bạn luôn có thể xem vé trong tài khoản.
      </p>
    </div>
  );
}
