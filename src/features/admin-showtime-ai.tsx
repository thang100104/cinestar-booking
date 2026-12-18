'use client';
import { useState } from 'react';
import { toast } from 'sonner';
import { useResource } from '@/hooks/use-resource';
import { api, post } from '@/lib/client';
import { dateTime, money } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Loading, ErrorState, Empty } from '@/components/ui/states';
import type { AutomationConfig, ProposalItem } from '@/lib/showtime-automation';
type Proposal = {
  id: string;
  day: string;
  status: string;
  items: ProposalItem[];
  analysis: string;
  model: string;
  createdAt: string;
  reviewNote: string | null;
  demand: { sampledShows: number };
};
type Data = {
  settings: {
    enabled: boolean;
    config: AutomationConfig;
    revision: number;
    running: boolean;
    lastRunAt: string | null;
    lastFinishedAt: string | null;
    nextRunAt: string | null;
    lastCreated: number;
    lastSkipped: number;
    lastError: string | null;
  };
  ai: { configured: boolean; model: string | null };
  rooms: { id: string; name: string }[];
  movies: { id: string; title: string }[];
  proposals: Proposal[];
};
const names: Record<string, string> = {
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã công bố',
  REJECTED: 'Đã từ chối',
  STALE: 'Cần tạo lại',
};
export function ShowtimeAiAdmin() {
  const data = useResource<Data>('/api/admin/showtime-automation', 15000);
  const [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false),
    [note, setNote] = useState('');
  const [review, setReview] = useState<{
    kind: 'approve' | 'reject';
    proposals: Proposal[];
  } | null>(null);
  if (data.loading) return <Loading />;
  if (data.error) return <ErrorState message={data.error} retry={data.refresh} />;
  if (!data.data) return null;
  const a = data.data,
    pending = a.proposals.filter((p) => p.status === 'PENDING');
  const openReview = (kind: 'approve' | 'reject', proposals: Proposal[]) => {
    setNote('');
    setReview({ kind, proposals });
  };
  return (
    <div className="ai-showtime-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">PHÂN TÍCH NHU CẦU</p>
          <h1>AI đề xuất lịch chiếu</h1>
          <p>AI phân tích số ghế đã bán và sức chứa. Admin duyệt mới công bố suất chiếu.</p>
        </div>
      </div>
      {!a.ai.configured && (
        <p className="notice warning">
          Chưa cấu hình OpenAI. Điền OPENAI_API_KEY và OPENAI_SCHEDULE_MODEL trong .env trên server,
          rồi khởi động lại website. Không nhập key vào nội dung đề xuất.
        </p>
      )}
      <p className="small-text">
        Model: {a.ai.model || 'Chưa chọn'}. Tự động phân tích tối đa một lần mỗi 24 giờ khi server
        hoạt động. Số liệu gần nhất: tối đa 2.000 suất trong 60 ngày, không gửi thông tin cá nhân
        khách hàng.
      </p>
      <AutomationForm
        key={a.settings.revision}
        initial={a}
        onDirty={() => setDirty(true)}
        onSaved={async () => {
          setDirty(false);
          await data.refresh();
        }}
      />
      <div className="panel" style={{ margin: '20px 0' }}>
        <p>
          Lần phân tích: {a.settings.lastRunAt ? dateTime(a.settings.lastRunAt) : 'Chưa chạy'} · Đề
          xuất {a.settings.lastCreated} suất · Bỏ qua {a.settings.lastSkipped} khung không phù hợp.
        </p>
        {a.settings.lastError && <p className="notice warning">{a.settings.lastError}</p>}
        {a.settings.running && <p role="status">Đang phân tích. Có thể làm mới để xem kết quả.</p>}
        {dirty && <p className="notice">Lưu cấu hình trước khi tạo đề xuất mới.</p>}
        <div className="stage-actions" style={{ flexWrap: 'wrap' }}>
          <Button
            disabled={busy || dirty || !a.ai.configured || a.settings.running || pending.length > 0}
            onClick={async () => {
              setBusy(true);
              try {
                const r = await post<{ status: string; planned: number; proposals: number }>(
                  '/api/admin/showtime-automation/generate',
                  { revision: a.settings.revision },
                );
                toast.success(
                  r.status === 'proposed'
                    ? `Đã tạo ${r.proposals} nhóm, ${r.planned} suất chờ duyệt.`
                    : 'Đang có tác vụ hoặc đề xuất chờ duyệt.',
                );
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                await data.refresh();
                setBusy(false);
              }
            }}
          >
            Phân tích và tạo đề xuất AI
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => data.refresh()}>
            Làm mới đề xuất
          </Button>
          <Button
            variant="secondary"
            disabled={busy || pending.length === 0}
            onClick={() => openReview('approve', pending)}
          >
            Duyệt tất cả nhóm chờ
          </Button>
        </div>
      </div>
      <h2>Đề xuất gần nhất</h2>
      {!a.proposals.length && (
        <Empty
          title="Chưa có đề xuất"
          description="Lưu cấu hình rồi phân tích nhu cầu. Lịch hiện tại luôn được giữ nguyên."
        />
      )}
      {a.proposals.map((p) => (
        <article
          className="panel"
          style={{ marginBottom: 16 }}
          key={p.id}
          data-testid={'proposal-' + p.id}
        >
          <h3>
            {p.day} · {p.items.length} suất · {names[p.status] || p.status}
          </h3>
          <p>{p.analysis}</p>
          <p className="small-text">
            Model {p.model} · Mẫu {p.demand.sampledShows} suất · {dateTime(p.createdAt)}
          </p>
          {p.reviewNote && <p>Ghi chú: {p.reviewNote}</p>}
          <details>
            <summary>Xem phim, phòng, giờ và giá đề xuất</summary>
            <div style={{ overflowX: 'auto', maxHeight: 360 }}>
              <table>
                <thead>
                  <tr>
                    <th>Phim</th>
                    <th>Phòng</th>
                    <th>Giờ Việt Nam</th>
                    <th>Giá vé</th>
                    <th>Lý do</th>
                  </tr>
                </thead>
                <tbody>
                  {p.items.map((i, n) => (
                    <tr key={n}>
                      <td>{i.movieTitle}</td>
                      <td>{i.roomName}</td>
                      <td>{dateTime(i.startsAt)}</td>
                      <td>{money(i.basePrice)}</td>
                      <td>{i.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          {p.status === 'PENDING' && (
            <div className="stage-actions">
              <Button size="sm" disabled={busy} onClick={() => openReview('approve', [p])}>
                Duyệt nhóm lịch
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => openReview('reject', [p])}
              >
                Từ chối nhóm lịch
              </Button>
            </div>
          )}
        </article>
      ))}
      <Dialog
        open={!!review}
        onOpenChange={(v) => {
          if (!busy && !v) setReview(null);
        }}
        title={review?.kind === 'reject' ? 'Từ chối đề xuất lịch' : 'Xác nhận công bố lịch chiếu'}
      >
        <p>
          {review?.proposals.length} nhóm, tổng{' '}
          {review?.proposals.reduce((n, p) => n + p.items.length, 0)} suất.
        </p>
        {review?.kind === 'approve' ? (
          <p>
            Hãy kiểm tra danh sách phim, phòng, giờ và giá trước khi duyệt. Nếu một nhóm xung đột
            với lịch mới, quá trình dừng; các nhóm đã duyệt vẫn được công bố.
          </p>
        ) : (
          <label>
            Lý do từ chối
            <textarea
              aria-label="Lý do từ chối lịch"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              minLength={5}
              maxLength={500}
            />
          </label>
        )}
        <Button
          disabled={busy || (review?.kind === 'reject' && note.trim().length < 5)}
          onClick={async () => {
            if (!review) return;
            setBusy(true);
            try {
              for (const p of review.proposals)
                await post(
                  `/api/admin/showtime-proposals/${p.id}/${review.kind}`,
                  review.kind === 'reject' ? { note } : {},
                );
              toast.success(
                review.kind === 'approve'
                  ? 'Đã công bố các nhóm lịch đã duyệt.'
                  : 'Đã từ chối đề xuất.',
              );
              setReview(null);
            } catch (e) {
              toast.error((e as Error).message);
              setReview(null);
            } finally {
              await data.refresh();
              setBusy(false);
            }
          }}
        >
          {busy
            ? 'Đang xử lý…'
            : review?.kind === 'reject'
              ? 'Xác nhận từ chối lịch'
              : 'Xác nhận duyệt lịch'}
        </Button>
      </Dialog>
    </div>
  );
}
function AutomationForm({
  initial,
  onDirty,
  onSaved,
}: {
  initial: Data;
  onDirty: () => void;
  onSaved: () => Promise<void>;
}) {
  const [config, setConfig] = useState(initial.settings.config),
    [enabled, setEnabled] = useState(initial.settings.enabled),
    [busy, setBusy] = useState(false);
  const update = (patch: Partial<AutomationConfig>) => {
    setConfig((v) => ({ ...v, ...patch }));
    onDirty();
  };
  return (
    <form
      className="panel bank-settings"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await api('/api/admin/showtime-automation', {
            method: 'PATCH',
            body: JSON.stringify({ enabled, config }),
          });
          toast.success('Đã lưu cấu hình AI lịch chiếu.');
          await onSaved();
        } catch (e) {
          toast.error((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="checkbox-label">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => {
            setEnabled(e.target.checked);
            onDirty();
          }}
        />{' '}
        Tự động tạo đề xuất AI mỗi ngày (vẫn cần Admin duyệt)
      </label>
      <div className="bank-form-grid">
        <label>
          Số ngày duy trì lịch
          <input
            aria-label="Số ngày duy trì lịch"
            type="number"
            min={1}
            max={30}
            required
            value={config.horizonDays}
            onChange={(e) => update({ horizonDays: Number(e.target.value) })}
          />
        </label>
        <label>
          Đặt lịch trước tối thiểu (phút)
          <input
            aria-label="Đặt lịch trước tối thiểu"
            type="number"
            min={15}
            max={1440}
            required
            value={config.leadMinutes}
            onChange={(e) => update({ leadMinutes: Number(e.target.value) })}
          />
        </label>
        <label>
          Phòng áp dụng
          <select
            multiple
            size={6}
            aria-label="Phòng áp dụng AI"
            value={config.roomIds}
            onChange={(e) =>
              update({ roomIds: Array.from(e.target.selectedOptions, (o) => o.value) })
            }
          >
            {initial.rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <small>Bỏ chọn tất cả = mọi phòng đang hoạt động có sơ đồ ghế (tối đa 100).</small>
        </label>
        <label>
          Phim áp dụng
          <select
            multiple
            size={6}
            aria-label="Phim áp dụng AI"
            value={config.movieIds}
            onChange={(e) =>
              update({ movieIds: Array.from(e.target.selectedOptions, (o) => o.value) })
            }
          >
            {initial.movies.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
          <small>Bỏ chọn tất cả = phim đang chiếu/đặc biệt; chỉ xếp từ ngày khởi chiếu.</small>
        </label>
      </div>
      <h3>Khung giờ Việt Nam và giá ghế thường</h3>
      {config.slots.map((s, index) => (
        <div key={index} className="bank-form-grid" style={{ marginBottom: 10 }}>
          <label>
            Giờ {index + 1}
            <input
              aria-label={`Giờ AI ${index + 1}`}
              type="time"
              required
              value={s.time}
              onChange={(e) =>
                update({
                  slots: config.slots.map((v, i) =>
                    i === index ? { ...v, time: e.target.value } : v,
                  ),
                })
              }
            />
          </label>
          <label>
            Giá {index + 1} (VNĐ)
            <input
              aria-label={`Giá AI ${index + 1}`}
              type="number"
              min={1000}
              max={2000000}
              step={1}
              required
              value={s.price}
              onChange={(e) =>
                update({
                  slots: config.slots.map((v, i) =>
                    i === index ? { ...v, price: Number(e.target.value) } : v,
                  ),
                })
              }
            />
          </label>
          {config.slots.length > 1 && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => update({ slots: config.slots.filter((_, i) => i !== index) })}
            >
              Xóa khung {index + 1}
            </Button>
          )}
        </div>
      ))}
      <div className="stage-actions">
        <Button
          type="button"
          variant="outline"
          disabled={config.slots.length >= 6}
          onClick={() => update({ slots: [...config.slots, { time: '21:30', price: 95000 }] })}
        >
          Thêm khung giờ
        </Button>
        <Button type="submit" disabled={busy}>
          Lưu cấu hình AI lịch chiếu
        </Button>
      </div>
      <p className="small-text">
        Lưu cấu hình mới làm các đề xuất chưa duyệt hết hiệu lực. Giá cuối cùng cho khách vẫn tính
        tại server, gồm phụ thu loại ghế và ưu đãi.
      </p>
    </form>
  );
}
