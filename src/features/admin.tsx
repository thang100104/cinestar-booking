/* eslint-disable @typescript-eslint/no-explicit-any -- Module forms are driven by server validated field metadata. */
'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeft,
  ArrowUpRight,
  ChartNoAxesCombined,
  Check,
  ChevronRight,
  Download,
  Eye,
  Film,
  LayoutDashboard,
  MapPin,
  Pencil,
  Plus,
  Search,
  Settings,
  Shield,
  Ticket,
  Trash2,
  Upload,
  Users,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers';
import { Logo } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { useResource } from '@/hooks/use-resource';
import { api, post } from '@/lib/client';
import { dateTime, money } from '@/lib/utils';
import type { Field } from '@/services/admin';
import { PaymentSettings, BankTransferReviews } from './admin-bank';
import { ShowtimeAiAdmin } from './admin-showtime-ai';
type Meta = { key: string; label: string; fields: Field[]; readOnly: boolean };
type Row = Record<string, any>;
const icons: Record<string, typeof Film> = {
  movies: Film,
  cinemas: MapPin,
  users: Users,
  staff: Users,
  bookings: Ticket,
  payments: Wallet,
  settings: Settings,
  logs: Shield,
};
const statusNames: Record<string, string> = {
  PAID: 'Đã thanh toán',
  PENDING: 'Đang chờ',
  SUCCEEDED: 'Thành công',
  FAILED: 'Thất bại',
  EXPIRED: 'Hết hạn',
  CANCELLED: 'Đã hủy',
  REFUND_PENDING: 'Chờ hoàn tiền',
  REFUNDED: 'Đã hoàn tiền',
  USED: 'Đã sử dụng',
  VALID: 'Có hiệu lực',
  NOW_SHOWING: 'Đang chiếu',
  COMING_SOON: 'Sắp chiếu',
  SPECIAL: 'Đặc biệt',
  ARCHIVED: 'Lưu trữ',
  COMPLETED: 'Hoàn tất',
};
export function Status({ value }: { value: string }) {
  return <span className={'status ' + value}>{statusNames[value] || value}</span>;
}
export function Admin({ module = 'dashboard' }: { module?: string }) {
  const meta = useResource<Meta[]>('/api/admin/meta'),
    auth = useAuth(),
    router = useRouter();
  const current = meta.data?.find((m) => m.key === module);
  return (
    <div className="admin-layout">
      <aside className="admin-sidebar">
        <Logo />
        <div className="admin-nav">
          <Link className={module === 'dashboard' ? 'active' : ''} href="/admin">
            <LayoutDashboard size={16} />
            Tổng quan
          </Link>
          <p className="admin-nav-label">QUẢN LÝ HỆ THỐNG</p>
          <Link
            className={module === 'showtime-automation' ? 'active' : ''}
            href="/admin/showtime-automation"
          >
            <Settings size={15} />
            AI đề xuất lịch chiếu
          </Link>
          <Link
            className={module === 'payment-settings' ? 'active' : ''}
            href="/admin/payment-settings"
          >
            <Settings size={15} />
            Cài đặt thanh toán
          </Link>
          <Link
            className={module === 'bank-transfers' ? 'active' : ''}
            href="/admin/bank-transfers"
          >
            <Wallet size={15} />
            Duyệt chuyển khoản
          </Link>
          {meta.data?.map((m) => {
            const Icon = icons[m.key] || ChevronRight;
            return (
              <Link
                className={module === m.key ? 'active' : ''}
                href={'/admin/' + m.key}
                key={m.key}
              >
                <Icon size={15} />
                {m.label}
              </Link>
            );
          })}
          <p className="admin-nav-label">CINESTAR WORKSPACE</p>
          <Link href="/staff">
            <Ticket size={15} />
            Cổng nhân viên
          </Link>
          <Link href="/">
            <ArrowLeft size={15} />
            Về website
          </Link>
        </div>
      </aside>
      <header className="admin-top">
        <div>
          <Shield size={16} />
          <span>
            CineStar <span className="muted">/</span> Quản trị hệ thống
          </span>
        </div>
        <div>
          <span>{auth.user?.name}</span>
          <span className="age">ADMIN</span>
          <Link href="/">
            Website <ArrowUpRight size={12} style={{ display: 'inline' }} />
          </Link>
        </div>
      </header>
      <main className="admin-main">
        <div className="admin-mobile-select" style={{ marginBottom: 20 }}>
          <select
            aria-label="Chọn module quản trị"
            value={module}
            onChange={(e) =>
              router.push(e.target.value === 'dashboard' ? '/admin' : '/admin/' + e.target.value)
            }
          >
            <option value="dashboard">Tổng quan</option>
            <option value="showtime-automation">AI đề xuất lịch chiếu</option>
            <option value="payment-settings">Cài đặt thanh toán</option>
            <option value="bank-transfers">Duyệt chuyển khoản</option>
            {meta.data?.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
        {meta.error ? (
          <ErrorState message={meta.error} />
        ) : module === 'dashboard' ? (
          <Dashboard />
        ) : module === 'payment-settings' ? (
          <PaymentSettings />
        ) : module === 'showtime-automation' ? (
          <ShowtimeAiAdmin />
        ) : module === 'bank-transfers' ? (
          <BankTransferReviews />
        ) : current ? (
          <AdminModule key={module} meta={current} />
        ) : meta.loading ? (
          <Loading />
        ) : (
          <Empty title="Module không tồn tại" />
        )}
      </main>
    </div>
  );
}
function Dashboard() {
  const data = useResource<Row>('/api/admin/dashboard', 30000);
  const [from, setFrom] = useState(''),
    [to, setTo] = useState('');
  if (data.loading) return <Loading />;
  if (data.error) return <ErrorState message={data.error} retry={data.refresh} />;
  const d = data.data!;
  const stats = [
    ['Tổng doanh thu', money(d.revenue), Wallet, 'Giao dịch thành công'],
    ['Doanh thu hôm nay', money(d.todayRevenue), ChartNoAxesCombined, 'Theo giờ Việt Nam'],
    ['Vé đã bán', String(d.tickets), Ticket, 'Tổng số ghế trong đơn đã trả tiền'],
    ['Khách hàng', String(d.customers), Users, 'Tài khoản đang hoạt động'],
    ['Phim trong thư viện', String(d.movies), Film, 'Danh mục phim hiện tại'],
    ['Hệ thống rạp', String(d.cinemas), MapPin, 'Rạp đang hoạt động'],
    ['Tỷ lệ lấp đầy', d.occupancy + '%', LayoutDashboard, 'Ghế đã bán / ghế khả dụng'],
    ['Doanh thu tháng', money(d.monthRevenue || 0), ChartNoAxesCombined, 'Tháng hiện tại'],
  ];
  const colors = ['#e50914', '#f5c518', '#6497cf', '#66bfa6', '#8e749e', '#b2b6bf'];
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">CINESTAR ANALYTICS</p>
          <h1>Mọi câu chuyện, qua những con số.</h1>
          <p>Dữ liệu trực tiếp từ MySQL · Cập nhật mỗi 30 giây.</p>
        </div>
        <Button variant="outline" asChild size="sm">
          <a href="/api/admin/reports" download>
            <Download size={14} />
            Xuất CSV
          </a>
        </Button>
      </div>
      <div className="stat-grid">
        {stats.map(([label, value, Icon, note]) => (
          <div className="stat-card" key={String(label)}>
            <div>
              <span>{String(label)}</span>
              {typeof Icon !== 'string' && <Icon size={18} />}
            </div>
            <strong>{String(value)}</strong>
            <small>{String(note)}</small>
          </div>
        ))}
      </div>
      <div className="chart-grid">
        <div className="chart-panel">
          <h3>Doanh thu 30 ngày gần nhất</h3>
          <div className="chart-wrap">
            <ResponsiveContainer>
              <AreaChart data={d.series}>
                <defs>
                  <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#e50914" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#e50914" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#283245" vertical={false} />
                <XAxis
                  dataKey="day"
                  tick={{ fill: '#7e8aa1', fontSize: 9 }}
                  tickFormatter={(v) => v.slice(5)}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#7e8aa1', fontSize: 9 }}
                  tickFormatter={(v) => (v / 1000000).toFixed(1) + 'tr'}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    background: '#131a28',
                    border: '1px solid #344158',
                    fontSize: 11,
                  }}
                  formatter={(v) => money(Number(v))}
                />
                <Area
                  dataKey="revenue"
                  name="Doanh thu"
                  stroke="#ee2635"
                  strokeWidth={2.5}
                  fill="url(#revFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="chart-panel">
          <h3>Trạng thái giao dịch</h3>
          <div className="chart-wrap">
            <ResponsiveContainer>
              <PieChart>
                <Pie
                  data={d.paymentStatuses.map((p: Row) => ({
                    name: statusNames[p.status] || p.status,
                    value: p._count,
                  }))}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={65}
                  outerRadius={95}
                  paddingAngle={5}
                >
                  {d.paymentStatuses.map((p: Row, i: number) => (
                    <Cell key={p.status} fill={colors[i % colors.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    background: '#131a28',
                    border: '1px solid #344158',
                    fontSize: 11,
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            {d.paymentStatuses.map((p: Row, i: number) => (
              <small key={p.status} style={{ fontSize: 9, color: colors[i % colors.length] }}>
                ● {statusNames[p.status] || p.status}: {p._count}
              </small>
            ))}
          </div>
        </div>
      </div>
      <div className="chart-grid">
        <div className="chart-panel">
          <h3>Số vé đã bán theo ngày</h3>
          <div className="chart-wrap">
            <ResponsiveContainer>
              <BarChart data={d.series}>
                <CartesianGrid stroke="#283245" vertical={false} />
                <XAxis
                  dataKey="day"
                  tickFormatter={(v) => v.slice(5)}
                  tick={{ fill: '#7e8aa1', fontSize: 9 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis tick={{ fill: '#7e8aa1', fontSize: 9 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ background: '#131a28', border: '1px solid #344158' }} />
                <Bar dataKey="tickets" name="Vé" fill="#ed3748" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="chart-panel">
          <h3>Phim có doanh thu cao</h3>
          {d.topMovies.map((m: Row, i: number) => (
            <div className="list-line" key={m.name}>
              <span>
                <span className="red" style={{ marginRight: 10 }}>
                  0{i + 1}
                </span>
                {m.name}
              </span>
              <strong>{money(m.revenue)}</strong>
            </div>
          ))}
        </div>
      </div>
      <div className="chart-panel" style={{ marginBottom: 25 }}>
        <h3>Top rạp theo doanh thu</h3>
        {d.topCinemas.map((c: Row) => (
          <div className="list-line" key={c.name}>
            <span>{c.name}</span>
            <strong>{money(c.revenue)}</strong>
          </div>
        ))}
      </div>
      <div className="section-heading">
        <h3 style={{ margin: 0 }}>Đơn đặt vé gần đây</h3>
        <Link href="/admin/bookings" className="text-link">
          Tất cả đơn →
        </Link>
      </div>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Mã đơn</th>
              <th>Khách hàng</th>
              <th>Phim</th>
              <th>Tổng tiền</th>
              <th>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {d.recent.map((b: Row) => (
              <tr key={b.id}>
                <td>{b.code}</td>
                <td>{b.user.name}</td>
                <td>{b.showtime.movie.title}</td>
                <td>{money(b.total)}</td>
                <td>
                  <Status value={b.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="chart-panel" style={{ marginTop: 25 }}>
        <h3>Xuất báo cáo giao dịch</h3>
        <div className="filters" style={{ marginBottom: 0 }}>
          <div>
            <label>Từ ngày</label>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <label>Đến ngày</label>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <Button asChild size="sm">
            <a href={`/api/admin/reports?from=${from}&to=${to}`}>
              <Download size={14} />
              Tải CSV
            </a>
          </Button>
        </div>
      </div>
    </>
  );
}
function rowTitle(row: Row) {
  return (
    row.title ||
    row.name ||
    row.code ||
    row.transactionId ||
    row.key ||
    row.action ||
    row.reason ||
    row.id
  );
}
function summary(row: Row) {
  return (
    row.showtime?.movie?.title ||
    row.movie?.title ||
    row.cinema?.name ||
    row.room?.cinema?.name ||
    row.description ||
    row.email ||
    row.content ||
    row.entity ||
    row.subtitle ||
    row.bio ||
    row.value ||
    ''
  );
}
function AdminModule({ meta }: { meta: Meta }) {
  const [q, setQ] = useState(''),
    [search, setSearch] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(1),
    [sort, setSort] = useState('newest'),
    [editing, setEditing] = useState<Row | null>(null),
    [detail, setDetail] = useState<Row | null>(null),
    [deleting, setDeleting] = useState<Row | null>(null),
    [busy, setBusy] = useState(false),
    [reconcile, setReconcile] = useState<Row | null>(null),
    [reference, setReference] = useState('');
  const data = useResource<{ items: Row[]; total: number }>(
    `/api/admin/${meta.key}?q=${encodeURIComponent(search)}&status=${status}&page=${page}&limit=15&sort=${sort}`,
  );
  const statuses =
    meta.key === 'movies'
      ? ['NOW_SHOWING', 'COMING_SOON', 'SPECIAL', 'ARCHIVED']
      : meta.key === 'bookings'
        ? ['PENDING', 'PAID', 'CANCELLED', 'EXPIRED', 'REFUND_PENDING']
        : meta.key === 'payments'
          ? ['PENDING', 'SUCCEEDED', 'FAILED', 'EXPIRED', 'REFUND_PENDING', 'REFUNDED']
          : [];
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">QUẢN LÝ CINESTAR</p>
          <h1>{meta.label}</h1>
          <p>
            {data.data?.total ?? '…'} bản ghi ·{' '}
            {meta.readOnly
              ? 'Dữ liệu nghiệp vụ được bảo toàn.'
              : 'Thêm mới, cập nhật và quản lý dữ liệu.'}
          </p>
        </div>
        {!meta.readOnly && meta.key !== 'reviews' && (
          <Button size="sm" onClick={() => setEditing({})}>
            <Plus size={15} />
            Thêm mới
          </Button>
        )}
      </div>
      {meta.key === 'staff' && (
        <div className="notice">
          Thêm hoặc sửa nhân viên tại{' '}
          <Link href="/admin/users" className="text-link">
            Người dùng
          </Link>
          , chọn vai trò STAFF và phân công rạp.
        </div>
      )}
      {meta.key === 'prices' && (
        <div className="notice">
          Bảng giá dùng tham chiếu khi thiết lập giá cơ sở của suất chiếu. Giá đã chốt của suất
          chiếu và đơn hàng được bảo toàn.
        </div>
      )}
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
            aria-label="Tìm kiếm dữ liệu"
            value={q}
            placeholder="Tìm kiếm..."
            onChange={(e) => setQ(e.target.value)}
          />
          <Button variant="outline" size="sm">
            <Search size={15} />
          </Button>
        </div>
        <div>
          {statuses.length > 0 && (
            <select
              aria-label="Lọc trạng thái"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Mọi trạng thái</option>
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {statusNames[s] || s}
                </option>
              ))}
            </select>
          )}
          <select aria-label="Sắp xếp" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="newest">Mới nhất</option>
            <option value="oldest">Cũ nhất</option>
          </select>
        </div>
      </form>
      {data.loading ? (
        <Loading count={2} />
      ) : data.error ? (
        <ErrorState message={data.error} retry={data.refresh} />
      ) : data.data?.items.length ? (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{meta.key === 'seats' ? 'Ghế' : 'Thông tin'}</th>
                  <th>Chi tiết</th>
                  <th>Giá trị / thời gian</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {data.data.items.map((row) => (
                  <tr key={row.id} data-testid={'admin-row-' + row.id}>
                    <td>
                      <div className="table-title">
                        {row.poster && <img src={row.poster} alt="" />}
                        <span>
                          {meta.key === 'seats'
                            ? `${row.row}${row.number} · ${row.room?.name}`
                            : rowTitle(row)}
                        </span>
                      </div>
                    </td>
                    <td title={String(summary(row))}>{String(summary(row)).slice(0, 85)}</td>
                    <td>
                      {row.total !== undefined
                        ? money(row.total)
                        : row.amount !== undefined
                          ? money(row.amount)
                          : row.price !== undefined
                            ? money(row.price)
                            : row.startsAt
                              ? dateTime(row.startsAt)
                              : row.basePrice
                                ? money(row.basePrice)
                                : row.createdAt
                                  ? dateTime(row.createdAt)
                                  : '—'}
                    </td>
                    <td>
                      {row.status ? (
                        <Status value={row.status} />
                      ) : row.role ? (
                        <span className="status">{row.role}</span>
                      ) : row.active !== undefined ? (
                        <span className="status">{row.active ? 'Hoạt động' : 'Đã tắt'}</span>
                      ) : row.visible !== undefined ? (
                        <span className="status">{row.visible ? 'Hiển thị' : 'Đã ẩn'}</span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          title="Xem chi tiết"
                          aria-label="Xem chi tiết"
                          onClick={() => setDetail(row)}
                        >
                          <Eye size={14} />
                        </button>
                        {!meta.readOnly && (
                          <>
                            <button
                              title="Chỉnh sửa"
                              aria-label="Chỉnh sửa"
                              onClick={() => setEditing(row)}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              title="Xóa / ngừng sử dụng"
                              aria-label="Xóa hoặc ngừng sử dụng"
                              onClick={() => setDeleting(row)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                        {meta.key === 'refunds' && row.status === 'PENDING' && (
                          <button
                            title="Xác nhận đối soát"
                            onClick={() => {
                              setReconcile(row);
                              setReference('');
                            }}
                          >
                            <Check size={14} />
                          </button>
                        )}
                      </div>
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
            Trang {page} / {Math.ceil(data.data.total / 15)}
            <Button
              variant="outline"
              size="sm"
              disabled={page * 15 >= data.data.total}
              onClick={() => setPage(page + 1)}
            >
              Sau
            </Button>
          </div>
        </>
      ) : (
        <Empty title="Chưa có dữ liệu phù hợp" />
      )}
      <Dialog
        open={!!editing}
        onOpenChange={() => setEditing(null)}
        title={`${editing?.id ? 'Cập nhật' : 'Thêm mới'} ${meta.label.toLowerCase()}`}
        wide
      >
        {editing && (
          <EntityForm
            key={editing.id || 'new'}
            meta={meta}
            initial={editing}
            onClose={() => setEditing(null)}
            onSave={async () => {
              setEditing(null);
              await data.refresh();
            }}
          />
        )}
      </Dialog>
      <Dialog
        open={!!detail}
        onOpenChange={() => setDetail(null)}
        title={`Chi tiết ${meta.label.toLowerCase()}`}
        wide
      >
        {detail && <DetailView row={detail} meta={meta} />}
      </Dialog>
      <Dialog open={!!deleting} onOpenChange={() => setDeleting(null)} title="Xác nhận thay đổi">
        <p className="small-text">
          Xóa hoặc ngừng sử dụng “{deleting && rowTitle(deleting)}”? Hệ thống sẽ kiểm tra các ràng
          buộc nghiệp vụ trước khi thực hiện.
        </p>
        <div className="stage-actions">
          <Button variant="outline" onClick={() => setDeleting(null)}>
            Quay lại
          </Button>
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api('/api/admin/' + meta.key + '/' + deleting?.id, { method: 'DELETE' });
                setDeleting(null);
                await data.refresh();
                toast.success('Đã cập nhật dữ liệu');
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Xác nhận
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={!!reconcile}
        onOpenChange={() => setReconcile(null)}
        title="Xác nhận hoàn tiền đã đối soát"
      >
        <p className="small-text">
          Chỉ xác nhận sau khi đã hoàn tiền ngoài hệ thống. Ghi lại mã giao dịch đối soát để lưu
          vết.
        </p>
        <form
          className="form-stack"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await post('/api/admin/refunds/' + reconcile?.id + '/reconcile', { reference });
              setReconcile(null);
              await data.refresh();
              toast.success('Đã lưu kết quả đối soát');
            } catch (e) {
              toast.error((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <input
            aria-label="Mã đối soát"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            minLength={5}
            maxLength={100}
            required
          />
          <Button disabled={busy}>Xác nhận đã hoàn tiền</Button>
        </form>
      </Dialog>
    </>
  );
}
function EntityForm({
  meta,
  initial,
  onClose,
  onSave,
}: {
  meta: Meta;
  initial: Row;
  onClose: () => void;
  onSave: () => Promise<void>;
}) {
  const [values, setValues] = useState<Row>(() => {
    const v: Row = { ...initial };
    for (const f of meta.fields) {
      if (f.type === 'multiselect')
        v[f.key] =
          initial[f.key] ||
          initial[f.key.replace('Ids', 's')]?.map((r: Row) => r[f.key.replace('Ids', 'Id')]) ||
          [];
      else if (f.key === 'cinemaId' && meta.key === 'users')
        v[f.key] = initial.staff?.[0]?.cinemaId || '';
      else if ((f.type === 'date' || f.type === 'datetime-local') && initial[f.key]) {
        const d = new Date(new Date(initial[f.key]).getTime() + 7 * 3600000);
        v[f.key] = d.toISOString().slice(0, f.type === 'date' ? 10 : 16);
      } else if (v[f.key] === undefined || v[f.key] === null)
        v[f.key] =
          f.type === 'boolean'
            ? f.key === 'active'
            : f.type === 'number'
              ? {
                  duration: 120,
                  cleaningMinutes: 20,
                  basePrice: 75000,
                  amount: 75000,
                  usageLimit: 100,
                  perUserLimit: 1,
                  maxDiscount: 50000,
                }[f.key] || 0
              : f.options?.[0] || '';
    }
    return v;
  });
  const [options, setOptions] = useState<Record<string, Row[]>>({}),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    Promise.all(
      meta.fields
        .filter((f) => f.source)
        .map(async (f) => {
          const r = await api<{ items: Row[] }>('/api/admin/' + f.source + '?limit=100');
          return [f.key, r.items] as const;
        }),
    )
      .then((entries) => {
        if (active) setOptions(Object.fromEntries(entries));
      })
      .catch((e) => setError(e.message));
    return () => {
      active = false;
    };
  }, [meta]);
  const set = (key: string, value: any) => setValues((v) => ({ ...v, [key]: value }));
  return (
    <form
      className="admin-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setError('');
        setBusy(true);
        try {
          const body: Row = {};
          for (const f of meta.fields) {
            let value = values[f.key];
            if (f.optional && (value === '' || value === undefined)) {
              continue;
            }
            if (f.type === 'number') value = Number(value);
            if (f.type === 'date') value = new Date(value + 'T00:00:00+07:00').toISOString();
            if (f.type === 'datetime-local') value = new Date(value + ':00+07:00').toISOString();
            body[f.key] = value;
          }
          await api('/api/admin/' + meta.key + (initial.id ? '/' + initial.id : ''), {
            method: initial.id ? 'PATCH' : 'POST',
            body: JSON.stringify(body),
          });
          toast.success('Đã lưu dữ liệu');
          await onSave();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {meta.fields.map((f) => (
        <div
          key={f.key}
          className={f.type === 'textarea' || f.type === 'multiselect' ? 'full' : ''}
        >
          {f.type === 'boolean' ? (
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={!!values[f.key]}
                onChange={(e) => set(f.key, e.target.checked)}
              />
              {f.label}
            </label>
          ) : (
            <>
              <label htmlFor={'field-' + f.key}>
                {f.label}
                {!f.optional && ' *'}
              </label>
              {f.type === 'multiselect' ? (
                <div className="multi-options">
                  {options[f.key]?.map((o) => (
                    <label key={o.id}>
                      <input
                        type="checkbox"
                        checked={values[f.key]?.includes(o.id)}
                        onChange={(e) =>
                          set(
                            f.key,
                            e.target.checked
                              ? [...values[f.key], o.id]
                              : values[f.key].filter((id: string) => id !== o.id),
                          )
                        }
                      />
                      {o.name || o.title}
                    </label>
                  ))}
                </div>
              ) : f.source ? (
                <select
                  id={'field-' + f.key}
                  value={values[f.key] || ''}
                  onChange={(e) => set(f.key, e.target.value)}
                  required={!f.optional}
                >
                  <option value="">Chọn {f.label.toLowerCase()}</option>
                  {options[f.key]?.map((o) => (
                    <option value={o.id} key={o.id}>
                      {o.cinema?.name ? o.cinema.name + ' · ' : ''}
                      {o.name || o.title}
                    </option>
                  ))}
                </select>
              ) : f.options ? (
                <select
                  id={'field-' + f.key}
                  value={values[f.key]}
                  onChange={(e) => set(f.key, e.target.value)}
                >
                  {f.options.map((o) => (
                    <option value={o} key={o}>
                      {statusNames[o] || o}
                    </option>
                  ))}
                </select>
              ) : f.type === 'textarea' ? (
                <textarea
                  id={'field-' + f.key}
                  value={values[f.key] || ''}
                  required={!f.optional}
                  onChange={(e) => set(f.key, e.target.value)}
                />
              ) : (
                <input
                  id={'field-' + f.key}
                  type={f.type === 'image' ? 'text' : f.type || 'text'}
                  value={values[f.key] ?? ''}
                  required={!f.optional}
                  onChange={(e) => set(f.key, e.target.value)}
                  placeholder={
                    f.type === 'image' ? '/posters/movie-0.svg hoặc tải ảnh lên' : undefined
                  }
                />
              )}{' '}
              {f.type === 'image' && (
                <label
                  className="btn btn-outline btn-sm"
                  style={{ marginTop: 9, width: 'fit-content', cursor: 'pointer' }}
                >
                  <Upload size={12} />
                  Tải ảnh
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const form = new FormData();
                      form.append('file', file);
                      try {
                        const r = await api<{ url: string }>('/api/uploads', {
                          method: 'POST',
                          body: form,
                        });
                        set(f.key, r.url);
                      } catch (e) {
                        setError((e as Error).message);
                      }
                    }}
                  />
                </label>
              )}
            </>
          )}
        </div>
      ))}
      {error && (
        <p role="alert" className="form-error full">
          {error}
        </p>
      )}
      <div className="admin-form-footer">
        <Button type="button" variant="outline" onClick={onClose}>
          Hủy
        </Button>
        <Button disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu dữ liệu'}</Button>
      </div>
    </form>
  );
}
function DetailView({ row, meta }: { row: Row; meta: Meta }) {
  const fields = [
    ...meta.fields.map((f) => [f.key, f.label]),
    ['code', 'Mã'],
    ['transactionId', 'Mã giao dịch'],
    ['status', 'Trạng thái'],
    ['total', 'Tổng tiền'],
    ['subtotal', 'Tạm tính'],
    ['discount', 'Giảm giá'],
    ['amount', 'Số tiền'],
    ['reason', 'Lý do'],
    ['content', 'Nội dung'],
    ['rating', 'Điểm đánh giá'],
    ['action', 'Thao tác'],
    ['entity', 'Loại dữ liệu'],
    ['detail', 'Chi tiết'],
    ['createdAt', 'Ngày tạo'],
    ['updatedAt', 'Cập nhật'],
  ];
  const seen = new Set<string>();
  return (
    <div>
      {row.poster && (
        <img src={row.poster} alt="" style={{ width: 100, borderRadius: 6, marginBottom: 20 }} />
      )}
      {row.showtime && (
        <div className="notice" style={{ marginBottom: 15 }}>
          {row.showtime.movie?.title} · {row.showtime.room?.cinema?.name}
          <br />
          {dateTime(row.showtime.startsAt)} · {row.showtime.room?.name}
          <br />
          Ghế: {row.items?.map((i: Row) => i.seat.row + i.seat.number).join(', ')}
        </div>
      )}
      {row.user && (
        <p className="small-text">
          Khách hàng: {row.user.name} · {row.user.email}
        </p>
      )}
      {row.staff?.length > 0 && (
        <p className="small-text">
          Rạp được phân công: {row.staff.map((s: Row) => s.cinema?.name || s.cinemaId).join(', ')}
        </p>
      )}
      {fields.map(([key, label]) => {
        if (
          seen.has(key) ||
          row[key] === undefined ||
          row[key] === null ||
          key === 'password' ||
          key.endsWith('Ids')
        )
          return null;
        seen.add(key);
        const value = row[key];
        if (typeof value === 'object') return null;
        return (
          <div className="list-line" key={key}>
            <span className="muted">{label}</span>
            <span
              style={{
                maxWidth: '65%',
                textAlign: 'right',
                overflowWrap: 'anywhere',
                whiteSpace: 'pre-wrap',
              }}
            >
              {key === 'status' ? (
                <Status value={value} />
              ) : key.endsWith('At') || key === 'releaseDate' ? (
                dateTime(value, { year: 'numeric' })
              ) : typeof value === 'boolean' ? (
                value ? (
                  'Có'
                ) : (
                  'Không'
                )
              ) : [
                  'amount',
                  'total',
                  'subtotal',
                  'discount',
                  'price',
                  'basePrice',
                  'surcharge',
                ].includes(key) ? (
                money(value)
              ) : (
                String(value)
              )}
            </span>
          </div>
        );
      })}
      {row.combos?.length > 0 && (
        <p className="small-text" style={{ marginTop: 15 }}>
          Combo: {row.combos.map((c: Row) => c.combo.name + ' × ' + c.quantity).join(', ')}
        </p>
      )}
      {row.ticket && (
        <p className="small-text">
          Vé: {row.ticket.code} · {statusNames[row.ticket.status]}
        </p>
      )}
    </div>
  );
}
