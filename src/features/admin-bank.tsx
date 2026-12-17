'use client';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { useResource } from '@/hooks/use-resource';
import { api, post } from '@/lib/client';
import { dateTime, money } from '@/lib/utils';
import type { BankPaymentData } from './bank-payment';

type Settings = {
  enabled: boolean;
  bankBin: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  qrMode: 'DYNAMIC' | 'STATIC';
  staticQrUrl: string | null;
  instructions: string;
  updatedAt?: string;
};
const empty: Settings = {
  enabled: false,
  bankBin: '',
  bankName: '',
  accountNumber: '',
  accountName: '',
  qrMode: 'DYNAMIC',
  staticQrUrl: null,
  instructions: '',
};
export function PaymentSettings() {
  const data = useResource<Settings | null>('/api/admin/payment-settings');
  if (data.loading) return <Loading />;
  if (data.error) return <ErrorState message={data.error} />;
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">CẤU HÌNH NGÂN HÀNG</p>
          <h1>Cài đặt thanh toán</h1>
          <p>Nhận tiền vào tài khoản ngân hàng cá nhân của bạn.</p>
        </div>
      </div>
      <SettingsForm initial={data.data || empty} />
    </>
  );
}
function SettingsForm({ initial }: { initial: Settings }) {
  const [values, setValues] = useState<Settings>(initial),
    [busy, setBusy] = useState(false);
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setValues((v) => ({ ...v, [key]: value }));
  return (
    <form
      className="panel bank-settings"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          const {
            enabled,
            bankBin,
            bankName,
            accountNumber,
            accountName,
            qrMode,
            staticQrUrl,
            instructions,
          } = values;
          await api('/api/admin/payment-settings', {
            method: 'PATCH',
            body: JSON.stringify({
              enabled,
              bankBin,
              bankName,
              accountNumber,
              accountName,
              qrMode,
              staticQrUrl,
              instructions,
            }),
          });
          toast.success('Đã lưu cài đặt thanh toán');
        } catch (err) {
          toast.error((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="checkbox-label">
        <input
          type="checkbox"
          checked={values.enabled}
          onChange={(e) => set('enabled', e.target.checked)}
        />{' '}
        Bật chuyển khoản VietQR
      </label>
      <div className="bank-form-grid">
        {(
          [
            ['bankName', 'Tên ngân hàng', 'Ví dụ: tên ngân hàng của bạn'],
            ['bankBin', 'Mã BIN ngân hàng (6 chữ số)', 'Tra cứu BIN NAPAS của ngân hàng'],
            ['accountName', 'Chủ tài khoản', 'Tên đăng ký tại ngân hàng'],
            ['accountNumber', 'Số tài khoản', 'Tối đa 19 chữ hoặc số'],
          ] as const
        ).map(([key, label, hint]) => (
          <label key={key}>
            {label}
            <input
              name={key}
              required
              maxLength={key === 'bankBin' ? 6 : key === 'accountNumber' ? 19 : 150}
              value={values[key]}
              placeholder={hint}
              onChange={(e) => set(key, e.target.value)}
            />
          </label>
        ))}
      </div>
      <p className="small-text">
        Kiểm tra đúng mã BIN và tài khoản với ngân hàng.{' '}
        <a
          href="https://www.vietqr.io/api-bank"
          className="text-link"
          target="_blank"
          rel="noreferrer"
        >
          Tra cứu mã ngân hàng
        </a>
        . Tên chủ tài khoản hiển thị theo cấu hình; ứng dụng ngân hàng sẽ tra cứu người nhận khi
        quét.
      </p>
      <label>
        Loại mã QR
        <select
          value={values.qrMode}
          onChange={(e) => set('qrMode', e.target.value as Settings['qrMode'])}
        >
          <option value="DYNAMIC">VietQR động theo từng đơn (khuyên dùng)</option>
          <option value="STATIC">Ảnh QR cá nhân cố định</option>
        </select>
      </label>
      <label>
        Ảnh QR cá nhân (tùy chọn)
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setBusy(true);
            try {
              const body = new FormData();
              body.append('file', file);
              const r = await api<{ url: string }>('/api/admin/payment-settings/qr', {
                method: 'POST',
                body,
              });
              set('staticQrUrl', r.url);
              toast.success('Đã tải ảnh. Bấm lưu để áp dụng.');
            } catch (err) {
              toast.error((err as Error).message);
            } finally {
              setBusy(false);
              e.target.value = '';
            }
          }}
        />
      </label>
      {values.staticQrUrl && (
        <div className="bank-static-preview">
          <img src={values.staticQrUrl} alt="Ảnh QR cá nhân xem trước" />
          <Button type="button" variant="ghost" onClick={() => set('staticQrUrl', null)}>
            Bỏ ảnh QR
          </Button>
        </div>
      )}
      {values.qrMode === 'STATIC' && (
        <p className="notice warning">
          Kiểm tra ảnh QR thuộc đúng tài khoản ở trên. QR cố định không tự điền số tiền và mã đơn;
          khách phải nhập thủ công.
        </p>
      )}
      <label>
        Hướng dẫn cho khách
        <textarea
          maxLength={1000}
          value={values.instructions}
          onChange={(e) => set('instructions', e.target.value)}
        />
      </label>
      <p className="notice">
        Xác nhận thủ công: chỉ duyệt khi đã kiểm tra tiền thực nhận trong ứng dụng/sao kê ngân hàng.
        Cài đặt mới áp dụng cho giao dịch tạo sau khi lưu; đơn đang chờ giữ nguyên thông tin cũ.
      </p>
      <Button type="submit" disabled={busy}>
        Lưu cài đặt thanh toán
      </Button>
    </form>
  );
}
const statuses: Record<string, string> = {
  PENDING: 'Chờ thanh toán',
  SUCCEEDED: 'Đã thanh toán',
  FAILED: 'Thất bại',
  EXPIRED: 'Hết hạn',
  REFUND_PENDING: 'Chờ hoàn tiền',
  REFUNDED: 'Đã hoàn tiền',
  ALL: 'Tất cả',
};
type ReviewPayment = BankPaymentData & {
  booking: BankPaymentData['booking'] & { user: { name: string; email: string } };
};
export function BankTransferReviews() {
  const [status, setStatus] = useState('PENDING'),
    [q, setQ] = useState(''),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState<ReviewPayment | null>(null);
  const data = useResource<{ items: ReviewPayment[]; total: number }>(
    `/api/admin/bank-transfers?status=${status}&q=${encodeURIComponent(q)}&page=${page}&limit=15`,
    10000,
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ĐỐI SOÁT NGÂN HÀNG</p>
          <h1>Duyệt chuyển khoản</h1>
          <p>Kiểm tra tiền thực nhận trước khi phát hành vé.</p>
        </div>
      </div>
      <div className="bank-filters">
        <input
          aria-label="Tìm giao dịch chuyển khoản"
          value={q}
          placeholder="Tìm mã đơn / giao dịch"
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        <select
          aria-label="Trạng thái chuyển khoản"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          {Object.entries(statuses).map(([key, label]) => (
            <option value={key} key={key}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {data.error ? (
        <ErrorState message={data.error} />
      ) : data.loading ? (
        <Loading />
      ) : !data.data?.items.length ? (
        <Empty title="Không có giao dịch chuyển khoản" />
      ) : (
        <div className="panel table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Đơn / khách hàng</th>
                <th>Số tiền</th>
                <th>Trạng thái</th>
                <th>Biên lai / yêu cầu</th>
                <th>Hạn giữ ghế</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.data.items.map((p) => (
                <tr key={p.id}>
                  <td>
                    <strong>{p.booking.code}</strong>
                    <br />
                    {p.booking.user.email}
                  </td>
                  <td>{money(p.amount)}</td>
                  <td>
                    <span className={'status ' + p.status}>{statuses[p.status]}</span>
                  </td>
                  <td>
                    {p.receipts.length} ảnh
                    <br />
                    {p.bankTransfer?.submittedAt ? 'Khách đã báo chuyển' : 'Chưa gửi yêu cầu'}
                  </td>
                  <td>{dateTime(p.booking.expiresAt)}</td>
                  <td>
                    <Button size="sm" variant="outline" onClick={() => setSelected(p)}>
                      Kiểm tra
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="stage-actions">
        <Button variant="outline" disabled={page <= 1} onClick={() => setPage((v) => v - 1)}>
          Trang trước
        </Button>
        <span>
          Trang {page} · {data.data?.total || 0} giao dịch
        </span>
        <Button
          variant="outline"
          disabled={page * 15 >= (data.data?.total || 0)}
          onClick={() => setPage((v) => v + 1)}
        >
          Trang sau
        </Button>
      </div>
      <Dialog
        open={!!selected}
        onOpenChange={(v) => {
          if (!v) setSelected(null);
        }}
        title="Kiểm tra chuyển khoản"
        wide
      >
        {selected && (
          <ReviewForm
            key={selected.id}
            payment={selected}
            done={async () => {
              setSelected(null);
              await data.refresh();
            }}
          />
        )}
      </Dialog>
    </>
  );
}
function ReviewForm({ payment: p, done }: { payment: ReviewPayment; done: () => Promise<void> }) {
  const [amount, setAmount] = useState(''),
    [reference, setReference] = useState(''),
    [note, setNote] = useState(''),
    [verified, setVerified] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const bank = p.bankTransfer!;
  const review = async (outcome: 'confirm' | 'reject') => {
    setBusy(true);
    setError('');
    try {
      const result = await post<{ payment: { status: string } }>(
        `/api/admin/bank-transfers/${p.id}/review`,
        outcome === 'confirm'
          ? { outcome, amount: Number(amount), bankReference: reference, note, verified }
          : { outcome, note },
      );
      toast.success(
        result.payment.status === 'REFUND_PENDING'
          ? 'Đơn không thể cấp vé: đã ghi nhận tiền để đối soát hoàn.'
          : outcome === 'confirm'
            ? 'Đã xác nhận thanh toán'
            : 'Đã từ chối giao dịch',
      );
      await done();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="bank-review">
      <p>
        <strong>{p.booking.code}</strong> · {p.booking.user.name} · {p.booking.user.email}
      </p>
      <div className="order-row">
        <span>Số tiền đơn</span>
        <strong>{money(p.amount)}</strong>
      </div>
      <div className="order-row">
        <span>Tài khoản nhận (lúc tạo giao dịch)</span>
        <strong>
          {bank.bankName} · {bank.accountNumber} · {bank.accountName}
        </strong>
      </div>
      <div className="order-row">
        <span>Nội dung phải khớp</span>
        <strong className="bank-content">{bank.transferContent}</strong>
      </div>
      <p>
        Hạn giữ ghế: {dateTime(p.booking.expiresAt)} · {statuses[p.status]}
      </p>
      <div className="bank-receipts">
        {p.receipts.map((r) => (
          <a key={r.id} href={'/api/payment-receipts/' + r.id} target="_blank" rel="noreferrer">
            <img src={'/api/payment-receipts/' + r.id} alt="Biên lai khách gửi" />
            <span>{dateTime(r.createdAt)}</span>
          </a>
        ))}
      </div>
      {!p.receipts.length && <p>Khách chưa gửi ảnh biên lai.</p>}
      {['PENDING', 'EXPIRED', 'FAILED'].includes(p.status) ? (
        <>
          <p className="notice warning">
            Đối chiếu sao kê ngân hàng độc lập với ảnh khách gửi. Nếu ghế đã hết hạn hoặc đơn đã
            hủy, xác nhận chỉ ghi nhận tiền và tạo yêu cầu hoàn, không cấp vé.
          </p>
          <div className="bank-form-grid">
            <label>
              Số tiền thực nhận (VNĐ)
              <input
                aria-label="Số tiền thực nhận"
                type="number"
                min="1"
                step="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <label>
              Mã giao dịch trên sao kê
              <input
                aria-label="Mã giao dịch trên sao kê"
                maxLength={80}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="Mã duy nhất từ ngân hàng"
              />
            </label>
          </div>
          <label>
            Ghi chú đối soát / lý do từ chối
            <textarea
              aria-label="Ghi chú đối soát"
              minLength={5}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={verified}
              onChange={(e) => setVerified(e.target.checked)}
            />{' '}
            Tôi đã kiểm tra tiền thực nhận, tài khoản nhận và nội dung trên sao kê.
          </label>
          {error && (
            <p role="alert" className="notice warning">
              {error}
            </p>
          )}
          <div className="stage-actions">
            <Button
              disabled={busy || !verified || !amount || !reference || note.trim().length < 5}
              onClick={() => review('confirm')}
            >
              Xác nhận đã nhận tiền
            </Button>
            <Button
              variant="outline"
              disabled={busy || p.status !== 'PENDING' || note.trim().length < 5}
              onClick={() => review('reject')}
            >
              Từ chối thanh toán
            </Button>
          </div>
        </>
      ) : (
        <p className="notice">Đã xử lý. {bank.reviewNote}</p>
      )}
    </div>
  );
}
