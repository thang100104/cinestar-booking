'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  Clock3,
  CreditCard,
  ShieldCheck,
  Ticket,
  Accessibility,
} from 'lucide-react';
import { toast } from 'sonner';
import type { BookingView, ComboView, SeatMap } from '@/types/api';
import { useResource } from '@/hooks/use-resource';
import { useAuth } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ErrorState, Loading } from '@/components/ui/states';
import { api, post } from '@/lib/client';
import { dateTime, money } from '@/lib/utils';
type Hold = { id: string; expiresAt: string };
export function Progress({ step }: { step: number }) {
  return (
    <div className="booking-progress">
      {['Chọn phim', 'Chọn suất', 'Chọn ghế', 'Bắp & nước', 'Thanh toán', 'Nhận vé'].map(
        (name, i) => (
          <div
            className={'progress-step ' + (i === step ? 'active' : i < step ? 'done' : '')}
            key={name}
          >
            <b>{i < step ? <Check size={13} /> : i + 1}</b>
            {name}
          </div>
        ),
      )}
    </div>
  );
}
export function Booking({ id }: { id: string }) {
  const { user, loading: authLoading } = useAuth(),
    router = useRouter();
  const data = useResource<SeatMap>('/api/showtimes/' + id + '/seats', 3000);
  const comboData = useResource<ComboView[]>('/api/combos');
  const methods = useResource<{ mock: boolean; vnpay: boolean; momo: boolean; vietqr: boolean }>(
    '/api/payment-methods',
  );
  const refreshSeats = data.refresh;
  const [selected, setSelected] = useState<string[]>([]),
    [hold, setHold] = useState<Hold | null>(null),
    [stage, setStage] = useState(2),
    [quantities, setQuantities] = useState<Record<string, number>>({}),
    [promo, setPromo] = useState(''),
    [booking, setBooking] = useState<BookingView | null>(null),
    [provider, setProvider] = useState(''),
    [busy, setBusy] = useState(false),
    [remaining, setRemaining] = useState(0),
    [reset, setReset] = useState(false),
    [restored, setRestored] = useState(false);
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('cinestar-booking-' + id);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved.hold && new Date(saved.hold.expiresAt) > new Date()) {
          setHold(saved.hold);
          setSelected(saved.selected || []);
          setStage(saved.stage || 2);
          setQuantities(saved.quantities || {});
          setPromo(saved.promo || '');
          setBooking(saved.booking || null);
        }
      }
    } catch {}
    setRestored(true);
  }, [id]);
  useEffect(() => {
    if (restored)
      sessionStorage.setItem(
        'cinestar-booking-' + id,
        JSON.stringify({ hold, selected, stage, quantities, promo, booking }),
      );
  }, [restored, id, hold, selected, stage, quantities, promo, booking]);
  useEffect(() => {
    if (!hold) return;
    const tick = () => {
      const left = Math.max(
        0,
        Math.floor((new Date(hold.expiresAt).getTime() - Date.now()) / 1000),
      );
      setRemaining(left);
      if (!left) {
        setHold(null);
        setBooking(null);
        setSelected([]);
        setStage(2);
        toast.warning('Đã hết thời gian giữ ghế. Vui lòng chọn lại.');
        void refreshSeats();
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [hold, refreshSeats]);
  useEffect(() => {
    if (!provider && methods.data) {
      if (methods.data.vietqr) setProvider('vietqr');
      else if (methods.data.mock) setProvider('mock');
      else if (methods.data.vnpay) setProvider('vnpay');
      else if (methods.data.momo) setProvider('momo');
    }
  }, [methods.data, provider]);
  if (data.loading && !data.data)
    return (
      <div className="container page">
        <Loading />
      </div>
    );
  if (data.error && !data.data)
    return (
      <div className="container page">
        <ErrorState message={data.error} retry={data.refresh} />
      </div>
    );
  if (!data.data) return null;
  const { showtime, seats } = data.data;
  const chosen = seats.filter((s) => selected.includes(s.seatId));
  const combos = (comboData.data || []).filter((c) => quantities[c.id] > 0);
  const seatTotal = chosen.reduce((s, x) => s + x.price, 0),
    comboTotal = combos.reduce((s, c) => s + c.price * quantities[c.id], 0);
  const total = booking?.total ?? seatTotal + comboTotal;
  const rows = Object.groupBy(seats, (s) => s.seat.row);
  const toggle = (seat: SeatMap['seats'][number]) => {
    if (stage !== 2) return;
    if (seat.status !== 'AVAILABLE' && !(seat.status === 'HELD' && seat.owned)) return;
    setSelected((s) =>
      s.includes(seat.seatId)
        ? s.filter((v) => v !== seat.seatId)
        : s.length < 8
          ? [...s, seat.seatId]
          : (toast.info('Tối đa 8 ghế mỗi lần đặt.'), s),
    );
  };
  const create = async () => {
    if (booking) return booking;
    const b = await post<BookingView>('/api/bookings', {
      holdId: hold?.id,
      combos: combos.map((c) => ({ comboId: c.id, quantity: quantities[c.id] })),
      promotionCode: promo || undefined,
    });
    setBooking(b);
    return b;
  };
  const next = async () => {
    if (!user) {
      router.push('/login?next=' + encodeURIComponent('/booking/' + id));
      return;
    }
    setBusy(true);
    try {
      if (stage === 2) {
        if (!selected.length) {
          toast.error('Vui lòng chọn ít nhất một ghế.');
          return;
        }
        const h = await post<Hold>('/api/seat-holds', { showtimeId: id, seatIds: selected });
        setHold(h);
        setBooking(null);
        setStage(3);
        await data.refresh();
      } else if (stage === 3) setStage(4);
      else {
        const b = await create();
        const result = await post<{ url: string }>('/api/payments', { bookingId: b.id, provider });
        // Start the server-created payment in a fresh document, like external gateways.
        window.location.assign(result.url);
      }
    } catch (e) {
      toast.error((e as Error).message);
      await data.refresh();
    } finally {
      setBusy(false);
    }
  };
  const restart = async () => {
    setBusy(true);
    try {
      if (hold) await api('/api/seat-holds/' + hold.id, { method: 'DELETE' });
      setHold(null);
      setBooking(null);
      setStage(2);
      setReset(false);
      await data.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="container page">
      <Progress step={stage} />
      <div className="booking-layout">
        <section className="booking-stage">
          {stage === 2 ? (
            <>
              <h1>Chỗ ngồi cho câu chuyện của bạn.</h1>
              <p className="muted">Chọn tối đa 8 ghế · Trạng thái cập nhật mỗi 3 giây.</p>
              {!user && !authLoading && (
                <div className="notice">
                  Bạn có thể xem sơ đồ ghế.{' '}
                  <Link
                    className="text-link"
                    href={'/login?next=' + encodeURIComponent('/booking/' + id)}
                  >
                    Đăng nhập
                  </Link>{' '}
                  để giữ ghế và đặt vé.
                </div>
              )}
              <div className="screen">MÀN HÌNH</div>
              <div className="seat-map">
                {Object.entries(rows).map(([row, items]) => (
                  <div className="seat-row" key={row}>
                    <span>{row}</span>
                    {items!.map((s) => {
                      const cls =
                        s.seat.seatType.name === 'VIP'
                          ? 'vip'
                          : s.seat.seatType.name === 'Ghế đôi'
                            ? 'couple'
                            : s.seat.seatType.name === 'Hỗ trợ tiếp cận'
                              ? 'accessible'
                              : '';
                      return (
                        <button
                          key={s.id}
                          title={`${row}${s.seat.number} · ${s.seat.seatType.name} · ${money(s.price)}`}
                          aria-label={`Ghế ${row}${s.seat.number}, ${s.seat.seatType.name}, ${money(s.price)}, ${s.status}`}
                          aria-pressed={selected.includes(s.seatId)}
                          disabled={s.status !== 'AVAILABLE' && !(s.status === 'HELD' && s.owned)}
                          className={`seat ${cls} ${s.status === 'BOOKED' ? 'booked' : s.status === 'HELD' && !s.owned ? 'held' : s.status === 'DISABLED' ? 'disabled' : ''} ${selected.includes(s.seatId) ? 'selected' : ''}`}
                          onClick={() => toggle(s)}
                        >
                          {cls === 'accessible' ? (
                            <Accessibility size={13} style={{ margin: 'auto' }} />
                          ) : s.status === 'BOOKED' ? (
                            '×'
                          ) : (
                            s.seat.number
                          )}
                        </button>
                      );
                    })}
                    <span>{row}</span>
                  </div>
                ))}
              </div>
              <div className="seat-legend">
                {[
                  ['', 'Thường'],
                  ['vip', 'VIP'],
                  ['selected', 'Đang chọn'],
                  ['held', 'Đang giữ'],
                  ['booked', 'Đã đặt'],
                ].map(([cls, label]) => (
                  <span key={label}>
                    <i className={'legend-box ' + cls} />
                    {label}
                  </span>
                ))}
                <span>Ghế đôi: hồng · Hỗ trợ tiếp cận: xanh</span>
              </div>
              <div className="notice">
                <ShieldCheck
                  size={15}
                  style={{ display: 'inline', verticalAlign: 'middle', marginRight: 7 }}
                />
                Ghế được giữ trong 10 phút sau khi bạn bấm tiếp tục. Giá đã gồm phụ thu theo loại
                ghế. Ghế đôi tính theo một đơn vị ghế trên sơ đồ.
              </div>
            </>
          ) : stage === 3 ? (
            <>
              <h1>Thêm chút ngon cho buổi phim.</h1>
              <p className="muted">Chọn combo yêu thích hoặc tiếp tục để bỏ qua.</p>
              {comboData.error ? (
                <ErrorState message={comboData.error} />
              ) : (
                <div className="combo-grid">
                  {comboData.data?.map((c) => (
                    <article key={c.id} className="combo-card">
                      <img src={c.image || '/assets/combo.svg'} alt={c.name} />
                      <div>
                        <h3>{c.name}</h3>
                        <p>{c.description}</p>
                        <div className="combo-price">
                          <strong>{money(c.price)}</strong>
                          <div className="quantity">
                            <button
                              aria-label={`Giảm ${c.name}`}
                              onClick={() =>
                                setQuantities((q) => ({
                                  ...q,
                                  [c.id]: Math.max(0, (q[c.id] || 0) - 1),
                                }))
                              }
                              disabled={!quantities[c.id]}
                            >
                              −
                            </button>
                            <span>{quantities[c.id] || 0}</span>
                            <button
                              aria-label={`Thêm ${c.name}`}
                              disabled={quantities[c.id] >= 10}
                              onClick={() =>
                                setQuantities((q) => ({
                                  ...q,
                                  [c.id]: Math.min(10, (q[c.id] || 0) + 1),
                                }))
                              }
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
              <div className="stage-actions">
                <Button variant="ghost" onClick={() => setReset(true)}>
                  <ArrowLeft size={15} />
                  Đổi ghế
                </Button>
              </div>
            </>
          ) : (
            <>
              <h1>Hoàn tất một buổi hẹn điện ảnh.</h1>
              <p className="muted">Kiểm tra ưu đãi và chọn phương thức thanh toán.</p>
              <label htmlFor="promotion" style={{ marginTop: 25 }}>
                Mã khuyến mãi
              </label>
              <div className="promo-input">
                <input
                  id="promotion"
                  placeholder="Nhập mã ưu đãi"
                  value={promo}
                  disabled={!!booking}
                  maxLength={30}
                  onChange={(e) => setPromo(e.target.value.toUpperCase())}
                />
                <Button
                  variant="outline"
                  disabled={busy || !!booking}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await create();
                      toast.success('Đã xác minh giá và khuyến mãi tại server.');
                    } catch (e) {
                      toast.error((e as Error).message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Áp dụng
                </Button>
              </div>
              {booking && (
                <div className="notice">
                  Đơn {booking.code} đã được xác nhận. Giảm {money(booking.discount)}. Đổi lựa chọn
                  sẽ cần tạo lại lượt giữ ghế.
                </div>
              )}
              <h3 style={{ fontSize: 16, marginTop: 28 }}>Phương thức thanh toán</h3>
              <div className="payment-options">
                {[
                  [
                    'vietqr',
                    'Chuyển khoản VietQR',
                    'Quét QR ngân hàng · Chờ xác nhận tiền thực nhận',
                  ],
                  ['mock', 'Giả lập thanh toán', 'Môi trường phát triển · Không thu tiền'],
                  ['vnpay', 'VNPay Sandbox', 'Thanh toán thử nghiệm qua VNPay'],
                  ['momo', 'MoMo Sandbox', 'Thanh toán thử nghiệm qua ví MoMo'],
                ].map(([key, label, desc]) => (
                  <button
                    key={key}
                    className={'payment-option ' + (provider === key ? 'selected' : '')}
                    disabled={!methods.data?.[key as 'mock' | 'momo' | 'vnpay' | 'vietqr']}
                    onClick={() => setProvider(key)}
                  >
                    <CreditCard size={24} />
                    <span>
                      {label}
                      <small>
                        {methods.data?.[key as 'mock' | 'momo' | 'vnpay' | 'vietqr']
                          ? desc
                          : 'Chưa cấu hình thông tin tích hợp'}
                      </small>
                    </span>
                    <i className="payment-circle" />
                  </button>
                ))}
              </div>
              <div className="notice warning" style={{ marginTop: 20 }}>
                Không nhập thông tin thẻ thật vào chế độ thử nghiệm. Vé chỉ được phát hành sau khi
                backend xác minh giao dịch thành công.
              </div>
              <div className="stage-actions">
                <Button variant="ghost" onClick={() => (booking ? setReset(true) : setStage(3))}>
                  <ArrowLeft size={15} />
                  Chỉnh sửa lựa chọn
                </Button>
                <Link className="text-link" href="/policies">
                  Chính sách hủy vé
                </Link>
              </div>
            </>
          )}
        </section>
        <aside className="order-summary">
          <div className="order-header">
            <img src={showtime.movie.poster} alt={showtime.movie.title} />
            <div>
              <h3>{showtime.movie.title}</h3>
              <span className="age">{showtime.movie.ageRating}</span>{' '}
              <span className="muted small-text">{showtime.room.format}</span>
            </div>
          </div>
          {hold && (
            <div className="hold-timer">
              <Clock3 size={13} style={{ display: 'inline', verticalAlign: 'middle' }} />
              Thời gian giữ ghế{' '}
              <b>
                {Math.floor(remaining / 60)
                  .toString()
                  .padStart(2, '0')}
                :{(remaining % 60).toString().padStart(2, '0')}
              </b>
            </div>
          )}
          <div className="order-body">
            <div className="order-row">
              <span>Rạp chiếu</span>
              <span>{showtime.room.cinema.name}</span>
            </div>
            <div className="order-row">
              <span>Phòng</span>
              <span>{showtime.room.name}</span>
            </div>
            <div className="order-row">
              <span>Suất chiếu</span>
              <span>{dateTime(showtime.startsAt)}</span>
            </div>
            <div className="order-row">
              <span>Ghế ({chosen.length})</span>
              <span>{chosen.map((s) => s.seat.row + s.seat.number).join(', ') || 'Chưa chọn'}</span>
            </div>
            <div className="order-row">
              <span>Tiền vé</span>
              <span>{money(seatTotal)}</span>
            </div>
            {combos.map((c) => (
              <div className="order-row" key={c.id}>
                <span>
                  {c.name} × {quantities[c.id]}
                </span>
                <span>{money(c.price * quantities[c.id])}</span>
              </div>
            ))}
            {booking?.discount ? (
              <div className="order-row">
                <span>Khuyến mãi</span>
                <span className="gold">−{money(booking.discount)}</span>
              </div>
            ) : null}
            <div className="order-total">
              <span>Tổng cộng</span>
              <strong>{money(total)}</strong>
            </div>
            <p style={{ fontSize: 9, marginTop: 7 }}>
              {booking
                ? 'Tổng tiền đã được server xác minh.'
                : 'Giá dự kiến. Server xác nhận lại khi tạo đơn.'}
            </p>
            <Button
              disabled={busy || (stage === 2 && !selected.length) || (stage === 4 && !provider)}
              onClick={next}
            >
              {busy
                ? 'Đang xử lý...'
                : stage === 2
                  ? 'Giữ ghế & tiếp tục'
                  : stage === 3
                    ? 'Tiếp tục thanh toán'
                    : 'Thanh toán ' + money(total)}
              <Ticket size={15} />
            </Button>
            {data.error && (
              <p className="form-error" style={{ marginTop: 12 }}>
                Kết nối cập nhật ghế đang gián đoạn.
              </p>
            )}
          </div>
        </aside>
      </div>
      <Dialog open={reset} onOpenChange={setReset} title="Chọn lại ghế?">
        <p className="small-text">
          Lượt giữ ghế hiện tại và đơn chưa thanh toán sẽ được giải phóng.
        </p>
        <div className="stage-actions">
          <Button variant="outline" onClick={() => setReset(false)}>
            Giữ lựa chọn
          </Button>
          <Button disabled={busy} onClick={restart}>
            Chọn lại
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
