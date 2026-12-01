'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Clock3, Heart, Play, Star, Ticket } from 'lucide-react';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';
import type { MovieDetail, MovieView } from '@/types/api';
import { Button } from '@/components/ui/button';
import { MovieCard, Trailer } from '@/components/movie-card';
import { useAuth } from '@/components/providers';
import { useResource } from '@/hooks/use-resource';
import { api, post } from '@/lib/client';
import { dateTime } from '@/lib/utils';
import { Schedule } from './showtimes';
export function MoviePage({ movie: initial }: { movie: MovieDetail }) {
  const [movie, setMovie] = useState(initial),
    [trailer, setTrailer] = useState(false),
    [rating, setRating] = useState(5),
    [content, setContent] = useState(''),
    [busy, setBusy] = useState(false);
  const { user } = useAuth(),
    router = useRouter();
  const favorites = useResource<Array<{ movieId: string }>>(user ? '/api/favorites' : null);
  const related = useResource<{ items: MovieView[] }>(
    '/api/movies?limit=4&genre=' + movie.genres[0]?.genreId,
  );
  const liked = favorites.data?.some((f) => f.movieId === movie.id);
  const score = movie.reviews.length
    ? ((movie.reviews.reduce((s, r) => s + r.rating, 0) / movie.reviews.length) * 2).toFixed(1)
    : 'Chưa có';
  const like = async () => {
    if (!user) {
      router.push('/login?next=' + encodeURIComponent('/movies/' + movie.slug));
      return;
    }
    try {
      await api('/api/favorites/' + movie.id, { method: liked ? 'DELETE' : 'POST' });
      await favorites.refresh();
      toast.success(liked ? 'Đã bỏ lưu phim' : 'Đã lưu vào phim yêu thích');
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <>
      <section className="detail-hero">
        <img className="detail-backdrop" src={movie.backdrop} alt="" />
        <div className="container">
          <div className="breadcrumbs">
            <Link href="/">Trang chủ</Link> / <Link href="/movies">Phim</Link> / {movie.title}
          </div>
          <div className="detail-inner">
            <img className="detail-poster" src={movie.poster} alt={movie.title} />
            <div className="detail-copy">
              <h1>{movie.title}</h1>
              <p className="english-title">{movie.englishTitle.toUpperCase()}</p>
              <div className="metadata">
                <span className="rating">
                  <Star size={15} fill="currentColor" />
                  {score} / 10
                </span>
                <span className="age">{movie.ageRating}</span>
                <span>
                  <Clock3 size={13} />
                  {movie.duration} phút
                </span>
                <span>{movie.country}</span>
              </div>
              <p className="synopsis">{movie.description}</p>
              <div className="detail-facts">
                <div>
                  <span>Đạo diễn</span>
                  {movie.directors.map((d) => d.director.name).join(', ') || 'Đang cập nhật'}
                </div>
                <div>
                  <span>Thể loại</span>
                  {movie.genres.map((g) => g.genre.name).join(', ')}
                </div>
                <div>
                  <span>Diễn viên</span>
                  {movie.actors.map((a) => a.actor.name).join(', ') || 'Đang cập nhật'}
                </div>
                <div>
                  <span>Khởi chiếu</span>
                  {dateTime(movie.releaseDate, {
                    hour: undefined,
                    minute: undefined,
                    year: 'numeric',
                  })}
                </div>
              </div>
              <div className="detail-actions">
                <Button asChild>
                  <a href="#showtimes">
                    <Ticket size={16} />
                    Chọn suất chiếu
                  </a>
                </Button>
                <Button variant="outline" onClick={() => setTrailer(true)}>
                  <Play size={15} />
                  Xem trailer
                </Button>
                <Button variant="ghost" onClick={like}>
                  <Heart
                    size={18}
                    fill={liked ? '#e50914' : 'none'}
                    color={liked ? '#e50914' : undefined}
                  />
                  {liked ? 'Đã yêu thích' : 'Yêu thích'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>
      <div className="container">
        <div className="section">
          <Schedule movieId={movie.id} compact />
        </div>
        <section className="section">
          <h2>
            Góc nhìn từ khán giả{' '}
            <span className="muted" style={{ fontSize: 16 }}>
              ({movie.reviews.length})
            </span>
          </h2>
          <p className="small-text">
            Đánh giá dành cho khách đã mua vé của phim đã chiếu. Mỗi tài khoản có một đánh giá, có
            thể cập nhật.
          </p>
          {user ? (
            <form
              className="review-form"
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  await post('/api/movies/' + movie.id + '/reviews', { rating, content });
                  setMovie(await api<MovieDetail>('/api/movies/' + movie.id));
                  setContent('');
                  toast.success('Đã lưu đánh giá');
                } catch (e) {
                  toast.error((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <div>
                <label htmlFor="rating">Điểm đánh giá</label>
                <select
                  id="rating"
                  value={rating}
                  onChange={(e) => setRating(Number(e.target.value))}
                  style={{ width: 180 }}
                >
                  {[5, 4, 3, 2, 1].map((v) => (
                    <option key={v} value={v}>
                      {'★'.repeat(v)} · {v}/5
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                aria-label="Nội dung đánh giá"
                placeholder="Chia sẻ cảm nhận của bạn..."
                required
                minLength={5}
                maxLength={2000}
                value={content}
                onChange={(e) => setContent(e.target.value)}
              />
              <Button disabled={busy} style={{ justifySelf: 'start' }}>
                {busy ? 'Đang lưu...' : 'Gửi đánh giá'}
              </Button>
            </form>
          ) : (
            <Link
              className="text-link"
              href={'/login?next=' + encodeURIComponent('/movies/' + movie.slug)}
            >
              Đăng nhập để chia sẻ cảm nhận →
            </Link>
          )}
          {movie.reviews.map((r) => (
            <div className="review" key={r.id}>
              <div className="review-head">
                <strong>{r.user.name}</strong>
                <span className="gold">
                  {'★'.repeat(r.rating)}{' '}
                  <span className="muted">
                    · {dateTime(r.createdAt, { hour: undefined, minute: undefined })}
                  </span>
                </span>
              </div>
              <p>{r.content}</p>
            </div>
          ))}
        </section>
        <section className="section">
          <div className="section-heading">
            <h2>Có thể bạn cũng thích</h2>
          </div>
          <div className="movie-grid">
            {related.data?.items
              .filter((m) => m.id !== movie.id)
              .map((m) => (
                <MovieCard key={m.id} movie={m} />
              ))}
          </div>
        </section>
      </div>
      <Trailer movie={movie} open={trailer} onOpenChange={setTrailer} />
    </>
  );
}
