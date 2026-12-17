'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import {
  Bell,
  Heart,
  LayoutDashboard,
  LogOut,
  Shield,
  Star,
  Ticket,
  Upload,
  UserRound,
} from 'lucide-react';
import { toast } from 'sonner';
import type { BookingView, MovieView, UserView } from '@/types/api';
import { useResource } from '@/hooks/use-resource';
import { useAuth } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { MovieCard } from '@/components/movie-card';
import { api, post } from '@/lib/client';
import { dateTime, membership, money } from '@/lib/utils';
type AccountData = {
  user: UserView;
  bookings: BookingView[];
  favorites: Array<{ movie: MovieView }>;
  notifications: Array<{
    id: string;
    title: string;
    content: string;
    readAt: string | null;
    createdAt: string;
  }>;
  loyalty: Array<{ id: string; points: number; reason: string; createdAt: string }>;
};
export function Account() {
  const params = useSearchParams(),
    router = useRouter(),
    auth = useAuth();
  const [now] = useState(() => Date.now());
  const [tab, setTab] = useState(params.get('tab') || 'profile'),
    [filter, setFilter] = useState('all'),
    [bookingPage, setBookingPage] = useState(1),
    [cancel, setCancel] = useState<BookingView | null>(null),
    [busy, setBusy] = useState(false);
  const data = useResource<AccountData>('/api/account');
  const history = useResource<{ items: BookingView[]; total: number }>(
    tab === 'bookings' ? `/api/bookings?page=${bookingPage}&limit=10&filter=${filter}` : null,
  );
  const methods = useResource<{ mock: boolean; vnpay: boolean; momo: boolean; vietqr: boolean }>(
    '/api/payment-methods',
  );
  if (data.loading)
    return (
      <div className="container page">
        <Loading />
      </div>
    );
  if (data.error)
    return (
      <div className="container page">
        <ErrorState message={data.error} />
      </div>
    );
  const a = data.data;
  if (!a) return null;
  const refresh = async () => {
    await data.refresh();
    await history.refresh();
    await auth.refresh();
  };
  return (
    <div className="container page">
      <div className="eyebrow">YOUR CINESTAR</div>
      <div className="page-heading">
        <div>
          <h1>Góc điện ảnh của bạn.</h1>
          <p>Mọi hành trình và đặc quyền, trong một nơi.</p>
        </div>
      </div>
      <div className="account-layout">
        <aside className="account-sidebar panel">
          <div className="avatar">
            {a.user.avatar ? <img src={a.user.avatar} alt="Ảnh đại diện" /> : a.user.name[0]}
          </div>
          <h3 className="account-name">{a.user.name}</h3>
          <span className="member-tier">
            ★ {membership(a.user.points)} Member · {a.user.points} điểm
          </span>
          <div className="account-menu">
            {[
              ['profile', 'Thông tin cá nhân', UserRound],
              ['bookings', 'Vé của tôi', Ticket],
              ['favorites', 'Phim yêu thích', Heart],
              ['points', 'Điểm & đặc quyền', Star],
              ['notifications', 'Thông báo', Bell],
              ['password', 'Đổi mật khẩu', Shield],
            ].map(([key, label, Icon]) => (
              <button
                key={String(key)}
                className={tab === key ? 'active' : ''}
                onClick={() => setTab(String(key))}
              >
                {typeof Icon !== 'string' && <Icon size={16} />} {String(label)}
              </button>
            ))}
            {a.user.role === 'ADMIN' && (
              <Link href="/admin">
                <LayoutDashboard size={16} />
                Quản trị hệ thống
              </Link>
            )}
            {['ADMIN', 'STAFF'].includes(a.user.role) && (
              <Link href="/staff">
                <Ticket size={16} />
                Cổng nhân viên
              </Link>
            )}
            <button
              onClick={async () => {
                await post('/api/auth/logout');
                await auth.refresh();
                router.push('/');
                router.refresh();
              }}
            >
              <LogOut size={16} />
              Đăng xuất
            </button>
          </div>
        </aside>
        <section>
          {tab === 'profile' ? (
            <Profile key={a.user.id} user={a.user} onSave={refresh} />
          ) : tab === 'password' ? (
            <PasswordForm />
          ) : tab === 'favorites' ? (
            <>
              <h2>Phim bạn đã lưu</h2>
              {a.favorites.length ? (
                <div
                  className="movie-grid"
                  style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}
                >
                  {a.favorites.map((f) => (
                    <MovieCard key={f.movie.id} movie={f.movie} />
                  ))}
                </div>
              ) : (
                <Empty
                  title="Danh sách yêu thích đang chờ bạn"
                  description="Nhấn trái tim trong trang chi tiết để lưu một bộ phim."
                />
              )}
            </>
          ) : tab === 'points' ? (
            <>
              <div className="points-card">
                <div className="eyebrow">CINESTAR {membership(a.user.points).toUpperCase()}</div>
                <h2>Đam mê được ghi nhận.</h2>
                <strong>
                  {a.user.points.toLocaleString('vi-VN')} <span style={{ fontSize: 14 }}>điểm</span>
                </strong>
                <p className="small-text">
                  Silver · Gold từ 500 điểm · Platinum từ 2.000 điểm.
                  <br />
                  Mỗi 1.000 VNĐ thanh toán thành công nhận 1 điểm.
                </p>
              </div>
              <h3>Lịch sử tích điểm</h3>
              {a.loyalty.map((l) => (
                <div className="list-line" key={l.id}>
                  <div>
                    {l.reason}
                    <p>{dateTime(l.createdAt, { year: 'numeric' })}</p>
                  </div>
                  <strong className={l.points > 0 ? 'gold' : 'red'}>
                    {l.points > 0 ? '+' : ''}
                    {l.points}
                  </strong>
                </div>
              ))}
            </>
          ) : tab === 'notifications' ? (
            <>
              <div className="section-heading">
                <h2>Thông báo của bạn</h2>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    try {
                      await post('/api/notifications/read');
                      await data.refresh();
                    } catch (e) {
                      toast.error((e as Error).message);
                    }
                  }}
                >
                  Đánh dấu đã đọc
                </Button>
              </div>
              {a.notifications.length ? (
                a.notifications.map((n) => (
                  <div
                    className={'list-line ' + (!n.readAt ? 'notification-unread' : '')}
                    key={n.id}
                  >
                    <div>
                      <strong>{n.title}</strong>
                      <p>{n.content}</p>
                      <p>{dateTime(n.createdAt)}</p>
                    </div>
                  </div>
                ))
              ) : (
                <Empty title="Chưa có thông báo" />
              )}
            </>
          ) : (
            <>
              <h2>Vé & những buổi hẹn</h2>
              <div className="filters">
                {[
                  ['all', 'Tất cả'],
                  ['upcoming', 'Sắp sử dụng'],
                  ['used', 'Đã sử dụng'],
                  ['cancelled', 'Đã hủy'],
                  ['pending', 'Chờ thanh toán'],
                ].map(([v, label]) => (
                  <button
                    className={'chip ' + (filter === v ? 'active' : '')}
                    key={v}
                    onClick={() => {
                      setFilter(v);
                      setBookingPage(1);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {history.loading && <Loading count={1} />}
              {history.error && <ErrorState message={history.error} retry={history.refresh} />}
              {(!history.loading && !history.error ? history.data?.items : [])?.map((b) => (
                <article className="booking-list-card" key={b.id}>
                  <img src={b.showtime.movie.poster} alt="" />
                  <div className="booking-list-content">
                    <h3>{b.showtime.movie.title}</h3>
                    <p>
                      {b.showtime.room.cinema.name} · {b.showtime.room.name}
                    </p>
                    <p>
                      {dateTime(b.showtime.startsAt, { year: 'numeric' })} · Ghế{' '}
                      {b.items.map((i) => i.seat.row + i.seat.number).join(', ')}
                    </p>
                    <p style={{ fontSize: 9 }}>{b.code}</p>
                    <span className={'status ' + b.status}>
                      {
                        {
                          PENDING: 'Chờ thanh toán',
                          PAID: 'Đã thanh toán',
                          CANCELLED: 'Đã hủy',
                          EXPIRED: 'Hết hạn',
                          REFUND_PENDING: 'Chờ hoàn tiền',
                        }[b.status]
                      }
                    </span>
                  </div>
                  <div className="booking-list-actions" style={{ flexWrap: 'wrap' }}>
                    <strong>{money(b.total)}</strong>
                    {b.payments.map((p) => (
                      <Button asChild size="sm" variant="ghost" key={p.id}>
                        <Link href={'/payment/' + p.id}>
                          {p.provider === 'vietqr'
                            ? 'Thông tin chuyển khoản'
                            : 'Trạng thái giao dịch'}
                          {b.payments.length > 1 ? ' · ' + p.transactionId.slice(-6) : ''}
                        </Link>
                      </Button>
                    ))}
                    {b.ticket && (
                      <Button asChild size="sm">
                        <Link href={'/tickets/' + b.id}>Xem vé</Link>
                      </Button>
                    )}
                    {b.status === 'PENDING' && new Date(b.expiresAt) > new Date() && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          try {
                            const existing = b.payments.find((p) => p.status === 'PENDING');
                            if (existing && ['mock', 'vietqr'].includes(existing.provider)) {
                              router.push('/payment/' + existing.id);
                              return;
                            }
                            const provider =
                              existing?.provider ||
                              (methods.data?.vietqr
                                ? 'vietqr'
                                : methods.data?.mock
                                  ? 'mock'
                                  : methods.data?.vnpay
                                    ? 'vnpay'
                                    : 'momo');
                            const r = await post<{ url: string }>('/api/payments', {
                              bookingId: b.id,
                              provider,
                            });
                            window.location.assign(r.url);
                          } catch (e) {
                            toast.error((e as Error).message);
                          }
                        }}
                      >
                        Thanh toán
                      </Button>
                    )}
                    {['PAID', 'PENDING'].includes(b.status) &&
                      new Date(b.showtime.startsAt).getTime() > now + 7200000 &&
                      b.ticket?.status !== 'USED' && (
                        <button
                          className="text-link"
                          style={{ background: 'none', border: 0, fontSize: 10 }}
                          onClick={() => setCancel(b)}
                        >
                          Yêu cầu hủy
                        </button>
                      )}
                  </div>
                </article>
              ))}
              {!history.loading && !history.error && history.data?.total === 0 && (
                <Empty
                  title="Chưa có buổi hẹn nào"
                  description="Khám phá phim đang chiếu và đặt vé đầu tiên của bạn."
                />
              )}
              {!!history.data?.total && (
                <div
                  className="pagination"
                  style={{ flexWrap: 'wrap' }}
                  data-testid="booking-pagination"
                >
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={history.loading || bookingPage === 1}
                    onClick={() => setBookingPage((p) => p - 1)}
                  >
                    Trang đơn trước
                  </Button>
                  <span>
                    Trang {bookingPage} / {Math.max(1, Math.ceil(history.data.total / 10))} ·{' '}
                    {history.data.total} đơn
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={history.loading || bookingPage * 10 >= history.data.total}
                    onClick={() => setBookingPage((p) => p + 1)}
                  >
                    Trang đơn sau
                  </Button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
      <Dialog open={!!cancel} onOpenChange={() => setCancel(null)} title="Xác nhận hủy vé">
        <p className="small-text">
          Hủy đơn {cancel?.code}? Ghế sẽ được giải phóng. Nếu đã thanh toán, đơn được chuyển sang
          đối soát hoàn tiền theo chính sách.
        </p>
        <div className="stage-actions">
          <Button variant="outline" onClick={() => setCancel(null)}>
            Giữ vé
          </Button>
          <Button
            disabled={busy}
            onClick={async () => {
              if (!cancel) return;
              setBusy(true);
              try {
                await post('/api/bookings/' + cancel.id + '/cancel');
                setCancel(null);
                await refresh();
                toast.success('Đã tiếp nhận yêu cầu hủy.');
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Xác nhận hủy
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
function Profile({ user, onSave }: { user: UserView; onSave: () => Promise<void> }) {
  const [name, setName] = useState(user.name),
    [phone, setPhone] = useState(user.phone || ''),
    [avatar, setAvatar] = useState(user.avatar),
    [busy, setBusy] = useState(false);
  return (
    <div className="panel">
      <h2>Thông tin cá nhân</h2>
      <form
        className="form-stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api('/api/account', {
              method: 'PATCH',
              body: JSON.stringify({ name, phone, avatar }),
            });
            await onSave();
            toast.success('Đã cập nhật thông tin');
          } catch (e) {
            toast.error((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div>
          <label>Ảnh đại diện · PNG, JPEG, WebP tối đa 3 MB</label>
          <label
            className="btn btn-outline btn-sm"
            style={{ width: 'fit-content', cursor: 'pointer' }}
          >
            <Upload size={14} />
            Tải ảnh
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const f = new FormData();
                f.append('file', file);
                setBusy(true);
                try {
                  const r = await api<{ url: string }>('/api/uploads', { method: 'POST', body: f });
                  setAvatar(r.url);
                  toast.success('Ảnh đã tải lên. Bấm lưu để cập nhật.');
                } catch (e) {
                  toast.error((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            />
          </label>
          {avatar && (
            <img
              src={avatar}
              alt="Ảnh vừa chọn"
              style={{
                width: 70,
                height: 70,
                objectFit: 'cover',
                borderRadius: '50%',
                marginTop: 12,
              }}
            />
          )}
        </div>
        <div>
          <label htmlFor="profile-name">Họ và tên</label>
          <input
            id="profile-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            minLength={2}
            maxLength={100}
          />
        </div>
        <div>
          <label htmlFor="profile-email">Email</label>
          <input id="profile-email" value={user.email} disabled />
        </div>
        <div>
          <label htmlFor="profile-phone">Số điện thoại</label>
          <input
            id="profile-phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="090..."
          />
        </div>
        <Button disabled={busy} style={{ justifySelf: 'start' }}>
          {busy ? 'Đang lưu...' : 'Lưu thay đổi'}
        </Button>
      </form>
    </div>
  );
}
function PasswordForm() {
  const [busy, setBusy] = useState(false),
    auth = useAuth(),
    router = useRouter();
  return (
    <div className="panel">
      <h2>Đổi mật khẩu</h2>
      <p className="small-text">Sau khi đổi mật khẩu, tất cả phiên đăng nhập sẽ kết thúc.</p>
      <form
        className="form-stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          if (f.get('password') !== f.get('confirm')) {
            toast.error('Mật khẩu xác nhận chưa khớp.');
            return;
          }
          setBusy(true);
          try {
            await post('/api/account/password', {
              currentPassword: f.get('currentPassword'),
              password: f.get('password'),
            });
            await auth.refresh();
            router.push('/login');
            toast.success('Đã đổi mật khẩu. Vui lòng đăng nhập lại.');
          } catch (e) {
            toast.error((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div>
          <label htmlFor="current-password">Mật khẩu hiện tại</label>
          <input
            id="current-password"
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>
        <div>
          <label htmlFor="new-password">Mật khẩu mới</label>
          <input
            id="new-password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
            maxLength={72}
          />
        </div>
        <div>
          <label htmlFor="confirm-password">Xác nhận mật khẩu</label>
          <input
            id="confirm-password"
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
            maxLength={72}
          />
        </div>
        <Button disabled={busy} style={{ justifySelf: 'start' }}>
          Đổi mật khẩu
        </Button>
      </form>
    </div>
  );
}
