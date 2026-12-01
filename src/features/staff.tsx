/* eslint-disable @typescript-eslint/no-explicit-any -- Staff booking records contain nested server DTOs. */
'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Camera, CheckCircle2, MapPin, Search, Send, ShieldCheck, X } from 'lucide-react';
import { toast } from 'sonner';
import { Html5Qrcode } from 'html5-qrcode';
import { Logo } from '@/components/shell';
import { useAuth } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { useResource } from '@/hooks/use-resource';
import { post } from '@/lib/client';
import { dateTime, money } from '@/lib/utils';
import { Status } from './admin';
export function Staff() {
  const auth = useAuth();
  const [q, setQ] = useState(''),
    [search, setSearch] = useState(''),
    [page, setPage] = useState(1),
    [payload, setPayload] = useState(''),
    [busy, setBusy] = useState(false),
    [scanning, setScanning] = useState(false),
    [preview, setPreview] = useState<any>(null),
    [support, setSupport] = useState<any>(null),
    [message, setMessage] = useState('');
  const bookings = useResource<{ items: any[]; total: number }>(
      `/api/staff/bookings?q=${encodeURIComponent(search)}&page=${page}&limit=12`,
    ),
    cinemas = useResource<any[]>('/api/staff/cinemas');
  const scanner = useRef<Html5Qrcode | null>(null),
    scanBusy = useRef(false);
  useEffect(
    () => () => {
      if (scanner.current?.isScanning) void scanner.current.stop().catch(() => {});
    },
    [],
  );
  const stop = async () => {
    if (scanner.current?.isScanning) await scanner.current.stop();
    scanner.current = null;
    setScanning(false);
  };
  const checkin = async (value: string) => {
    if (scanBusy.current) return;
    scanBusy.current = true;
    setBusy(true);
    try {
      const result = await post('/api/staff/check-in', { payload: value });
      setPreview(result);
      setPayload('');
      toast.success('Check-in thành công');
      await bookings.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      scanBusy.current = false;
    }
  };
  const start = async () => {
    setScanning(true);
    try {
      const reader = new Html5Qrcode('cinestar-scanner');
      scanner.current = reader;
      await reader.start(
        { facingMode: 'environment' },
        { fps: 8, qrbox: { width: 230, height: 230 } },
        async (text) => {
          if (scanBusy.current) return;
          await stop();
          setPayload(text);
        },
        () => {},
      );
    } catch {
      setScanning(false);
      toast.error('Chưa thể mở camera. Hãy cấp quyền camera hoặc nhập mã QR.');
    }
  };
  return (
    <div style={{ minHeight: '100vh', background: '#0d1119' }}>
      <header className="admin-top">
        <Logo />
        <div>
          <ShieldCheck size={16} />
          <span>
            {auth.user?.name} · {auth.user?.role}
          </span>
          <Link href="/account">Tài khoản</Link>
          {auth.user?.role === 'ADMIN' && <Link href="/admin">Quản trị</Link>}
          <Link href="/">Website ↗</Link>
        </div>
      </header>
      <main className="staff-main">
        <div className="eyebrow">CINESTAR OPERATIONS</div>
        <h1>Chào đón những người yêu phim.</h1>
        <p className="small-text">
          Xác thực vé tại rạp được phân công. Check-in từ 2 giờ trước đến 30 phút sau giờ chiếu.
        </p>
        <div className="staff-scan">
          <section className="panel">
            <h3>Quét mã QR</h3>
            <p className="small-text">
              Camera chỉ đọc mã. Xem mã đã quét rồi bấm xác thực để check-in.
            </p>
            <div className="scanner-wrap">
              <div id="cinestar-scanner" className="scanner-box" />
              {!scanning && (
                <div className="camera-placeholder">
                  <Camera />
                  <p>Đưa mã QR của vé vào khung hình</p>
                </div>
              )}
            </div>
            <div style={{ marginTop: 15 }}>
              <Button variant="outline" size="sm" onClick={scanning ? stop : start}>
                {scanning ? (
                  <>
                    <X size={14} />
                    Tắt camera
                  </>
                ) : (
                  <>
                    <Camera size={14} />
                    Mở camera
                  </>
                )}
              </Button>
            </div>
          </section>
          <section className="panel">
            <h3>Xác thực vé</h3>
            <p className="small-text">
              Dán toàn bộ nội dung QR từ vé điện tử. Backend kiểm tra chữ ký, rạp, thời gian và
              trạng thái sử dụng.
            </p>
            <form
              className="form-stack"
              onSubmit={(e) => {
                e.preventDefault();
                void checkin(payload);
              }}
            >
              <textarea
                aria-label="Nội dung QR"
                placeholder="TKT-...chữ ký xác thực..."
                required
                minLength={20}
                maxLength={300}
                value={payload}
                onChange={(e) => setPayload(e.target.value)}
              />
              <Button disabled={busy || !payload}>
                <ShieldCheck size={16} />
                {busy ? 'Đang xác thực...' : 'Xác thực & check-in'}
              </Button>
            </form>
            <div className="notice" style={{ marginTop: 20 }}>
              Mỗi QR chỉ được dùng một lần. Không chấp nhận ảnh chụp xác nhận chuyển khoản thay cho
              vé hợp lệ.
            </div>
          </section>
        </div>
        <div className="section-heading">
          <h2 style={{ fontSize: 23 }}>Hoạt động tại rạp</h2>
        </div>
        <div
          className="stat-grid"
          style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(210px,1fr))' }}
        >
          {cinemas.data?.map((c) => (
            <div className="stat-card" key={c.id}>
              <div>
                <span>{c.city}</span>
                <MapPin size={16} />
              </div>
              <strong style={{ fontSize: 18 }}>{c.name}</strong>
              <small>
                {c.rooms.length} phòng ·{' '}
                {c.rooms.reduce((n: number, r: any) => n + r._count.seats, 0)} ghế
              </small>
            </div>
          ))}
        </div>
        <div className="section-heading">
          <h2 style={{ fontSize: 23 }}>Tra cứu & hỗ trợ khách hàng</h2>
        </div>
        <form
          className="admin-toolbar"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(q);
            setPage(1);
          }}
        >
          <div>
            <input
              aria-label="Tra cứu đơn đặt vé"
              placeholder="Mã đơn, mã vé hoặc email..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <Button size="sm" variant="outline">
              <Search size={16} />
              Tra cứu
            </Button>
          </div>
        </form>
        {bookings.loading ? (
          <Loading count={2} />
        ) : bookings.error ? (
          <ErrorState message={bookings.error} />
        ) : bookings.data?.items.length ? (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Mã đơn / khách hàng</th>
                    <th>Phim / suất chiếu</th>
                    <th>Ghế</th>
                    <th>Trạng thái</th>
                    <th>Hỗ trợ</th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.data.items.map((b) => (
                    <tr key={b.id}>
                      <td>
                        {b.code}
                        <br />
                        <small className="muted">
                          {b.user.name} · {b.user.email}
                        </small>
                      </td>
                      <td>
                        {b.showtime.movie.title}
                        <br />
                        <small>
                          {b.showtime.room.cinema.name} · {dateTime(b.showtime.startsAt)}
                        </small>
                      </td>
                      <td>
                        {b.items.map((i: any) => i.seat.row + i.seat.number).join(', ')}
                        <br />
                        {money(b.total)}
                      </td>
                      <td>
                        <Status value={b.ticket?.status || b.status} />
                      </td>
                      <td>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSupport(b);
                            setMessage('');
                          }}
                        >
                          <Send size={12} />
                          Hỗ trợ
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pagination">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                Trước
              </Button>
              Trang {page}
              <Button
                variant="outline"
                size="sm"
                disabled={page * 12 >= bookings.data.total}
                onClick={() => setPage(page + 1)}
              >
                Sau
              </Button>
            </div>
          </>
        ) : (
          <Empty title="Không tìm thấy đơn đặt vé" />
        )}
        <Dialog open={!!preview} onOpenChange={() => setPreview(null)} title="Check-in thành công">
          {preview && (
            <div style={{ textAlign: 'center' }}>
              <CheckCircle2 size={55} color="#64c89d" style={{ margin: '0 auto 20px' }} />
              <h3>{preview.booking.showtime.movie.title}</h3>
              <p>
                {preview.booking.showtime.room.cinema.name} · {preview.booking.showtime.room.name}
              </p>
              <p>
                Ghế: {preview.booking.items.map((i: any) => i.seat.row + i.seat.number).join(', ')}
              </p>
              <p className="small-text">
                Combo:{' '}
                {preview.booking.combos
                  .map((c: any) => c.combo.name + ' × ' + c.quantity)
                  .join(', ') || 'Không có'}
              </p>
              <p className="small-text">{preview.code}</p>
              <Status value="USED" />
            </div>
          )}
        </Dialog>
        <Dialog open={!!support} onOpenChange={() => setSupport(null)} title="Hỗ trợ khách hàng">
          <p className="small-text">
            Gửi thông báo đến tài khoản khách hàng của đơn {support?.code}.
          </p>
          <form
            className="form-stack"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await post('/api/staff/support', { bookingId: support.id, message });
                setSupport(null);
                toast.success('Đã gửi thông báo hỗ trợ');
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <textarea
              aria-label="Nội dung hỗ trợ"
              required
              minLength={5}
              maxLength={2000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Thông tin hỗ trợ dành cho khách..."
            />
            <Button disabled={busy}>
              <Send size={14} />
              Gửi thông báo
            </Button>
          </form>
        </Dialog>
      </main>
    </div>
  );
}
