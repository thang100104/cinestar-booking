'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Clock3,
  MapPin,
  Play,
  Star,
  Ticket,
} from 'lucide-react';
import type { HomeData, ShowtimeView } from '@/types/api';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { MovieCard, Trailer } from '@/components/movie-card';
import { useResource } from '@/hooks/use-resource';
import { dateTime } from '@/lib/utils';
export function QuickBooking({ data }: { data: HomeData }) {
  const router = useRouter();
  const [movieId, setMovie] = useState(''),
    [cinemaId, setCinema] = useState(''),
    [showId, setShow] = useState('');
  const shows = useResource<ShowtimeView[]>(
    movieId ? `/api/showtimes?movieId=${movieId}${cinemaId ? '&cinemaId=' + cinemaId : ''}` : null,
  );
  return (
    <form
      className="quick-booking container"
      onSubmit={(e) => {
        e.preventDefault();
        if (showId) router.push('/booking/' + showId);
      }}
    >
      <div className="quick-title">
        <Ticket size={25} />
        <div>
          Đặt vé nhanh<small>Chạm là có vé</small>
        </div>
      </div>
      <div>
        <label htmlFor="quick-movie">01 · Chọn phim</label>
        <select
          id="quick-movie"
          value={movieId}
          onChange={(e) => {
            setMovie(e.target.value);
            setCinema('');
            setShow('');
          }}
          required
        >
          <option value="">Bạn muốn xem phim gì?</option>
          {data.movies
            .filter((m) => m.status !== 'COMING_SOON')
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
        </select>
      </div>
      <div>
        <label htmlFor="quick-cinema">02 · Chọn rạp</label>
        <select
          id="quick-cinema"
          value={cinemaId}
          onChange={(e) => {
            setCinema(e.target.value);
            setShow('');
          }}
          disabled={!movieId}
          required
        >
          <option value="">Rạp gần bạn</option>
          {data.cinemas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="quick-show">03 · Chọn suất</label>
        <select
          id="quick-show"
          value={showId}
          onChange={(e) => setShow(e.target.value)}
          disabled={!cinemaId}
          required
        >
          <option value="">{shows.loading && movieId ? 'Đang tải...' : 'Ngày & giờ chiếu'}</option>
          {shows.data?.map((s) => (
            <option key={s.id} value={s.id}>
              {dateTime(s.startsAt)} · {s.room.name}
            </option>
          ))}
        </select>
        {shows.error && <span className="form-error">{shows.error}</span>}
      </div>
      <Button disabled={!showId}>
        Đặt vé <ArrowRight size={15} />
      </Button>
    </form>
  );
}
export function Home({ data }: { data: HomeData }) {
  const [index, setIndex] = useState(0),
    [trailer, setTrailer] = useState(false),
    [tab, setTab] = useState('NOW_SHOWING'),
    [news, setNews] = useState<{ title: string; content: string; image: string } | null>(null);
  const banners = data.banners.filter((b) => b.movie);
  const banner = banners[index % banners.length];
  const movie = data.movies.find((m) => m.id === banner?.movieId) || data.movies[0];
  const articles = useResource<Array<{ key: string; value: string }>>('/api/settings');
  const newsItems =
    articles.data
      ?.filter((v) => v.key.startsWith('news_'))
      .flatMap((v) => {
        try {
          return [
            JSON.parse(v.value) as {
              title: string;
              category: string;
              image: string;
              content: string;
            },
          ];
        } catch {
          return [];
        }
      }) || [];
  useEffect(() => {
    if (trailer || banners.length < 2) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % banners.length), 8500);
    return () => clearInterval(t);
  }, [banners.length, trailer]);
  if (!movie) return null;
  const rating = movie.reviews.length
    ? ((movie.reviews.reduce((s, r) => s + r.rating, 0) / movie.reviews.length) * 2).toFixed(1)
    : 'Mới';
  return (
    <>
      <section className="hero">
        <AnimatePresence mode="wait">
          <motion.img
            key={banner?.image || movie.backdrop}
            className="hero-img"
            src={banner?.image || movie.backdrop}
            alt=""
            initial={{ opacity: 0, scale: 1.04 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.8 }}
          />
        </AnimatePresence>
        <div className="container hero-content">
          <motion.div
            key={movie.id}
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
            <div className="hero-kicker">
              <span />
              ĐANG CHIẾU TẠI CINESTAR · {movie.ageRating}
            </div>
            <h1>{movie.id === 'movie-0' ? 'VƯỢT QUA\nTINH HÀ' : movie.title}</h1>
            <div className="hero-english">{movie.englishTitle.toUpperCase()}</div>
            <div className="metadata">
              <span className="rating">
                <Star size={13} fill="currentColor" />
                {rating}
                <small>/10</small>
              </span>
              <span className="age">{movie.ageRating}</span>
              <span>
                <Clock3 size={13} />
                {movie.duration} phút
              </span>
              <span>{movie.genres.map((g) => g.genre.name).join(' · ')}</span>
            </div>
            <p className="hero-summary">{movie.description}</p>
            <div className="hero-actions">
              <Button asChild>
                <Link href={`/movies/${movie.slug}#showtimes`}>
                  <Ticket size={17} />
                  Đặt vé ngay
                </Link>
              </Button>
              <Button variant="outline" onClick={() => setTrailer(true)}>
                <Play size={16} />
                Xem trailer
              </Button>
            </div>
          </motion.div>
          <div className="hero-bottom">
            <span className="hero-count">
              0{index + 1} <span className="muted">/ 0{banners.length}</span>
            </span>
            <div className="hero-dots">
              {banners.map((b, i) => (
                <button
                  key={b.id}
                  aria-label={`Banner ${i + 1}`}
                  className={i === index ? 'active' : ''}
                  onClick={() => setIndex(i)}
                />
              ))}
            </div>
            <button
              className="hero-arrow"
              aria-label="Phim trước"
              onClick={() => setIndex((index + banners.length - 1) % banners.length)}
            >
              <ChevronLeft size={15} />
            </button>
            <button
              className="hero-arrow"
              aria-label="Phim tiếp theo"
              onClick={() => setIndex((index + 1) % banners.length)}
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
        <div className="hero-side">IMMERSE YOURSELF IN ANOTHER WORLD</div>
      </section>
      <QuickBooking data={data} />
      <div className="container">
        <section className="section movie-section">
          <div className="section-heading tabs-heading">
            <div className="movie-tabs">
              {[
                ['NOW_SHOWING', 'Đang chiếu'],
                ['COMING_SOON', 'Sắp chiếu'],
                ['SPECIAL', 'Suất đặc biệt'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  className={key === tab ? 'active' : ''}
                  onClick={() => setTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <Link href={'/movies?status=' + tab} className="section-link">
              Tất cả phim <ArrowUpRight size={15} />
            </Link>
          </div>
          <div className="movie-grid">
            {data.movies
              .filter((m) => m.status === tab)
              .slice(0, 8)
              .map((m) => (
                <MovieCard key={m.id} movie={m} />
              ))}
          </div>
        </section>
        <section className="section">
          <div className="experience">
            <div className="experience-main">
              <img src="/assets/cinema.jpg" alt="Không gian rạp chiếu phim" loading="lazy" />
              <div className="experience-content">
                <div className="experience-badge">THE CINEMA EXPERIENCE</div>
                <h2>
                  Không chỉ xem phim.
                  <br />
                  Sống trong từng khoảnh khắc.
                </h2>
                <p>
                  Hình ảnh sắc nét. Âm thanh bao trùm. Một thế giới vượt ngoài màn hình đang chờ
                  bạn.
                </p>
                <Button variant="outline" asChild size="sm">
                  <Link href="/cinemas">
                    Khám phá hệ thống rạp <ArrowRight size={14} />
                  </Link>
                </Button>
              </div>
            </div>
            <div className="member-card">
              <Star strokeWidth={0.5} />
              <div className="eyebrow">CINESTAR MEMBERSHIP</div>
              <h2>
                Đam mê điện ảnh.
                <br />
                Đặc quyền của bạn.
              </h2>
              <p>
                Tích điểm mỗi lần đặt vé. Nhận ưu đãi riêng và mở khóa những trải nghiệm đáng nhớ.
              </p>
              <Button asChild size="sm">
                <Link href="/register">
                  Trở thành thành viên <ArrowRight size={14} />
                </Link>
              </Button>
            </div>
          </div>
        </section>
        <section className="section">
          <div className="section-heading">
            <h2>Được yêu thích</h2>
            <Link href="/movies" className="section-link">
              Khám phá thêm <ArrowUpRight size={15} />
            </Link>
          </div>
          <div className="movie-grid">
            {[...data.movies]
              .filter((m) => m.reviews.length || m._count.favorites)
              .sort(
                (a, b) =>
                  b._count.favorites - a._count.favorites || b.reviews.length - a.reviews.length,
              )
              .slice(0, 4)
              .map((m) => (
                <MovieCard key={m.id} movie={m} />
              ))}
          </div>
        </section>
        <section className="section">
          <div className="section-heading">
            <h2>Ưu đãi cho ngày điện ảnh</h2>
            <Link className="section-link" href="/promotions">
              Xem ưu đãi <ArrowUpRight size={15} />
            </Link>
          </div>
          <div className="promotion-grid">
            {data.promotions.slice(0, 2).map((p) => (
              <Link href="/promotions" className="promotion-card" key={p.id}>
                <div className="eyebrow">DÀNH RIÊNG CHO BẠN</div>
                <h3>{p.name}</h3>
                <p>
                  Áp dụng đến{' '}
                  {dateTime(p.endsAt, { hour: undefined, minute: undefined, year: 'numeric' })} · Mã{' '}
                  {p.code}
                </p>
                <span className="text-link">
                  Khám phá ưu đãi <ArrowRight size={13} style={{ display: 'inline' }} />
                </span>
              </Link>
            ))}
          </div>
        </section>
        <section className="section" style={{ paddingBottom: 60 }}>
          <div className="section-heading">
            <h2>Chuyện điện ảnh</h2>
            <span className="muted small-text">Cảm hứng từ màn ảnh rộng</span>
          </div>
          <div className="news-grid">
            {newsItems.map((n, i) => (
              <button className="news-card" key={i} onClick={() => setNews(n)}>
                <div className="news-image">
                  <img src={n.image} alt="" loading="lazy" />
                </div>
                <small>{n.category}</small>
                <h3>{n.title}</h3>
                <span>
                  Đọc câu chuyện <ArrowUpRight size={10} style={{ display: 'inline' }} />
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
      <section className="cinema-strip">
        <div className="container cinema-strip-inner">
          <div>
            <h3>Một điểm hẹn. Ngàn cảm xúc.</h3>
            <p>Tìm không gian điện ảnh gần bạn nhất.</p>
          </div>
          <div className="cinema-locations">
            {Array.from(new Set(data.cinemas.map((c) => c.city))).map((city) => (
              <Link href={'/cinemas?city=' + encodeURIComponent(city)} key={city}>
                <MapPin size={13} />
                {city}
              </Link>
            ))}
          </div>
          <Link href="/cinemas" className="section-link">
            Tất cả rạp <ArrowRight size={15} />
          </Link>
        </div>
      </section>
      <Trailer movie={movie} open={trailer} onOpenChange={setTrailer} />
      <Dialog open={!!news} onOpenChange={() => setNews(null)} title={news?.title || ''} wide>
        {news && (
          <article className="news-article">
            <img src={news.image} alt="" />
            <p>{news.content}</p>
            <Link className="text-link" href="/movies" onClick={() => setNews(null)}>
              Khám phá phim đang chiếu →
            </Link>
          </article>
        )}
      </Dialog>
    </>
  );
}
