'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ShowtimeView } from '@/types/api';
import { useResource } from '@/hooks/use-resource';
import { dateTime, localDay, money } from '@/lib/utils';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
export function Schedule({ movieId, compact = false }: { movieId?: string; compact?: boolean }) {
  const params = useSearchParams();
  const [now] = useState(() => Date.now());
  const [date, setDate] = useState(localDay(new Date())),
    [cinema, setCinema] = useState(params.get('cinemaId') || ''),
    [selectedMovie, setMovie] = useState(movieId || params.get('movieId') || '');
  const cinemas = useResource<Array<{ id: string; name: string }>>('/api/cinemas'),
    movies = useResource<{ items: Array<{ id: string; title: string }> }>('/api/movies?limit=100');
  const data = useResource<ShowtimeView[]>(
    `/api/showtimes?date=${date}&movieId=${selectedMovie}&cinemaId=${cinema}`,
  );
  const groups = Object.groupBy(data.data || [], (s) => s.room.cinema.id);
  return (
    <section id="showtimes" className={compact ? '' : 'container page'}>
      {!compact && (
        <>
          <div className="eyebrow">YOUR NEXT GREAT STORY</div>
          <div className="page-heading">
            <div>
              <h1>Hẹn bạn tại rạp.</h1>
              <p>Chọn ngày, chọn phim và tìm suất chiếu phù hợp.</p>
            </div>
          </div>
        </>
      )}
      {compact && <h2>Lịch chiếu & đặt vé</h2>}
      <div className="date-strip">
        {Array.from({ length: 14 }, (_, i) => {
          const d = new Date(now + i * 86400000),
            key = localDay(d);
          return (
            <button
              key={key}
              className={'date-button ' + (date === key ? 'active' : '')}
              onClick={() => setDate(key)}
            >
              {i === 0
                ? 'Hôm nay'
                : new Intl.DateTimeFormat('vi-VN', {
                    weekday: 'short',
                    timeZone: 'Asia/Ho_Chi_Minh',
                  }).format(d)}
              <b>{key.slice(8)}</b>Tháng {key.slice(5, 7)}
            </button>
          );
        })}
      </div>
      <div className="filters">
        <select aria-label="Chọn rạp" value={cinema} onChange={(e) => setCinema(e.target.value)}>
          <option value="">Tất cả rạp</option>
          {cinemas.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {!movieId && (
          <select
            aria-label="Chọn phim"
            value={selectedMovie}
            onChange={(e) => setMovie(e.target.value)}
          >
            <option value="">Tất cả phim</option>
            {movies.data?.items.map((m) => (
              <option value={m.id} key={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        )}
      </div>
      {data.loading ? (
        <Loading count={2} />
      ) : data.error ? (
        <ErrorState message={data.error} retry={data.refresh} />
      ) : !data.data?.length ? (
        <Empty
          title="Chưa có suất chiếu vào ngày này"
          description="Chọn một ngày hoặc rạp khác để khám phá thêm."
        />
      ) : (
        Object.entries(groups).map(([id, shows]) => (
          <div className="showtime-cinema" key={id}>
            <h3>{shows![0].room.cinema.name}</h3>
            <p>
              {shows![0].room.cinema.address} · {shows![0].room.cinema.city}
            </p>
            {Object.entries(Object.groupBy(shows!, (s) => s.movieId)).map(([mId, items]) => (
              <div key={mId} style={{ marginTop: 16 }}>
                {!movieId && (
                  <h4 style={{ fontSize: 13, marginBottom: 13 }}>
                    <Link href={'/movies/' + items![0].movie.slug}>{items![0].movie.title}</Link>{' '}
                    <span className="age" style={{ marginLeft: 8 }}>
                      {items![0].movie.ageRating}
                    </span>
                  </h4>
                )}
                <div className="time-list">
                  {items!.map((s) => (
                    <Link className="time-chip" key={s.id} href={'/booking/' + s.id}>
                      {dateTime(s.startsAt, { day: undefined, month: undefined })}
                      <small>
                        {s.room.format} · {money(s.basePrice)}
                      </small>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ))
      )}
    </section>
  );
}
