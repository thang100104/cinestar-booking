'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Copy, MapPin, Ticket } from 'lucide-react';
import { toast } from 'sonner';
import { MovieCard } from '@/components/movie-card';
import { Button } from '@/components/ui/button';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { useResource } from '@/hooks/use-resource';
import type { MovieView, PromotionView } from '@/types/api';
import { dateTime, money } from '@/lib/utils';
export function Catalog() {
  const params = useSearchParams();
  const [q, setQ] = useState(params.get('q') || ''),
    [search, setSearch] = useState(q),
    [status, setStatus] = useState(params.get('status') || 'NOW_SHOWING'),
    [genre, setGenre] = useState(''),
    [sort, setSort] = useState('newest'),
    [page, setPage] = useState(1);
  const data = useResource<{ items: MovieView[]; total: number }>(
    `/api/movies?q=${encodeURIComponent(search)}&status=${status}&genre=${genre}&sort=${sort}&page=${page}&limit=12`,
  );
  const genres = useResource<Array<{ id: string; name: string }>>('/api/genres');
  return (
    <div className="container page">
      <div className="eyebrow">KHÁM PHÁ ĐIỆN ẢNH</div>
      <div className="page-heading">
        <div>
          <h1>Chọn một câu chuyện cho bạn.</h1>
          <p>Từ những thế giới kỳ vĩ đến các khoảnh khắc rất đỗi đời thường.</p>
        </div>
      </div>
      <div className="filters">
        {[
          ['NOW_SHOWING', 'Đang chiếu'],
          ['COMING_SOON', 'Sắp chiếu'],
          ['SPECIAL', 'Suất đặc biệt'],
          ['', 'Tất cả'],
        ].map(([v, label]) => (
          <button
            key={label}
            className={'chip ' + (status === v ? 'active' : '')}
            onClick={() => {
              setStatus(v);
              setPage(1);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q);
          setPage(1);
        }}
      >
        <input
          aria-label="Tìm tên phim"
          placeholder="Tìm phim theo tên..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Button size="sm">Tìm kiếm</Button>
        <select
          aria-label="Thể loại"
          value={genre}
          onChange={(e) => {
            setGenre(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Tất cả thể loại</option>
          {genres.data?.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Sắp xếp"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setPage(1);
          }}
        >
          <option value="newest">Mới nhất</option>
          <option value="oldest">Cũ nhất</option>
          <option value="title">Tên A–Z</option>
        </select>
      </form>
      {data.loading ? (
        <Loading />
      ) : data.error ? (
        <ErrorState message={data.error} retry={data.refresh} />
      ) : data.data?.items.length ? (
        <>
          <div className="movie-grid">
            {data.data.items.map((m) => (
              <MovieCard key={m.id} movie={m} />
            ))}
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
            <span>
              Trang {page} / {Math.ceil(data.data.total / 12)}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page * 12 >= data.data.total}
              onClick={() => setPage(page + 1)}
            >
              Sau
            </Button>
          </div>
        </>
      ) : (
        <Empty
          title="Chưa tìm thấy phim phù hợp"
          description="Thử một tên phim hoặc thể loại khác nhé."
        />
      )}
    </div>
  );
}
type Cinema = {
  id: string;
  name: string;
  city: string;
  address: string;
  image: string | null;
  rooms: Array<{ id: string; name: string; format: string; _count: { seats: number } }>;
};
export function Cinemas() {
  const params = useSearchParams();
  const [city, setCity] = useState(params.get('city') || '');
  const data = useResource<Cinema[]>('/api/cinemas');
  return (
    <div className="container page">
      <div className="eyebrow">THE CINEMA EXPERIENCE</div>
      <div className="page-heading">
        <div>
          <h1>Điểm hẹn của những cảm xúc.</h1>
          <p>Khám phá hệ thống rạp và không gian điện ảnh dành cho bạn.</p>
        </div>
      </div>
      <div className="filters">
        <button className={'chip ' + (!city ? 'active' : '')} onClick={() => setCity('')}>
          Tất cả
        </button>
        {Array.from(new Set(data.data?.map((c) => c.city))).map((c) => (
          <button
            className={'chip ' + (city === c ? 'active' : '')}
            key={c}
            onClick={() => setCity(c)}
          >
            {c}
          </button>
        ))}
      </div>
      {data.loading ? (
        <Loading count={2} />
      ) : data.error ? (
        <ErrorState message={data.error} />
      ) : (
        <div className="cinema-grid">
          {data.data
            ?.filter((c) => !city || city === c.city)
            .map((c) => (
              <article className="cinema-card" key={c.id}>
                <img src={c.image || '/assets/cinema.jpg'} alt={c.name} />
                <div>
                  <p className="eyebrow">{c.city}</p>
                  <h3>{c.name}</h3>
                  <p>
                    <MapPin size={13} style={{ display: 'inline' }} /> {c.address}
                  </p>
                  <div className="amenities">
                    <span>{c.rooms.length} phòng chiếu</span>
                    <span>{c.rooms.reduce((s, r) => s + r._count.seats, 0)} ghế</span>
                    {Array.from(new Set(c.rooms.map((r) => r.format))).map((f) => (
                      <span key={f}>{f}</span>
                    ))}
                  </div>
                  <Button asChild size="sm">
                    <Link href={'/showtimes?cinemaId=' + c.id}>
                      <Ticket size={14} />
                      Lịch chiếu tại rạp
                    </Link>
                  </Button>{' '}
                  <a
                    className="text-link"
                    href={
                      'https://www.google.com/maps/search/?api=1&query=' +
                      encodeURIComponent(c.address + ', ' + c.city)
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    Chỉ đường ↗
                  </a>
                </div>
              </article>
            ))}
        </div>
      )}
    </div>
  );
}
export function Promotions() {
  const data = useResource<PromotionView[]>('/api/promotions');
  return (
    <div className="container page">
      <div className="eyebrow">THÊM NIỀM VUI, THÊM ƯU ĐÃI</div>
      <div className="page-heading">
        <div>
          <h1>Ngày điện ảnh tuyệt vời hơn.</h1>
          <p>Sao chép mã và áp dụng ở bước thanh toán. Điều kiện được kiểm tra tại server.</p>
        </div>
      </div>
      {data.loading ? (
        <Loading count={2} />
      ) : data.error ? (
        <ErrorState message={data.error} />
      ) : data.data?.length ? (
        <div className="promotion-grid">
          {data.data.map((p) => (
            <article className="promotion-card" key={p.id}>
              <Ticket size={32} />
              <h3>{p.name}</h3>
              <p>
                Đơn tối thiểu {money(p.minSpend)} · Giảm tối đa {money(p.maxDiscount)}
              </p>
              <button
                className="promo-code"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(p.code);
                    toast.success('Đã sao chép mã ' + p.code);
                  } catch {
                    toast.info('Mã ưu đãi: ' + p.code);
                  }
                }}
              >
                {p.code}
                <Copy size={17} />
              </button>
              <p>
                Hiệu lực: {dateTime(p.startsAt, { hour: undefined, minute: undefined })} –{' '}
                {dateTime(p.endsAt, { hour: undefined, minute: undefined, year: 'numeric' })}
                <br />
                Tối đa {p.perUserLimit} lần / khách · {p.usageLimit} lượt cho chương trình.
              </p>
              <Button asChild variant="outline" size="sm">
                <Link href="/movies">Chọn phim và dùng mã</Link>
              </Button>
            </article>
          ))}
        </div>
      ) : (
        <Empty title="Chưa có ưu đãi đang diễn ra" />
      )}
    </div>
  );
}
