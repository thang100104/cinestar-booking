'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Play, Star, Ticket } from 'lucide-react';
import type { MovieView } from '@/types/api';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';
export function Trailer({
  movie,
  open,
  onOpenChange,
}: {
  movie: { title: string; trailer: string | null };
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={`Trailer · ${movie.title}`} wide>
      {movie.trailer ? (
        <>
          <iframe
            className="trailer-frame"
            src={`https://www.youtube-nocookie.com/embed/${movie.trailer}?autoplay=1`}
            title={`Trailer ${movie.title}`}
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
          />
          <p className="trailer-note">
            Phim seed sử dụng trailer minh họa Big Buck Bunny (Blender Foundation, CC BY 3.0).
          </p>
        </>
      ) : (
        <p>Trailer chưa được cập nhật.</p>
      )}
    </Dialog>
  );
}
export function MovieCard({ movie }: { movie: MovieView }) {
  const [trailer, setTrailer] = useState(false);
  const score = movie.reviews.length
    ? ((movie.reviews.reduce((s, r) => s + r.rating, 0) / movie.reviews.length) * 2).toFixed(1)
    : null;
  return (
    <article className="movie-card">
      <div className="poster-wrap">
        <img src={movie.poster} alt={`Poster ${movie.title}`} loading="lazy" />
        <div className="poster-top">
          <span className="age">{movie.ageRating}</span>
          {score && (
            <span className="poster-rating">
              <Star size={12} fill="currentColor" />
              {score}
            </span>
          )}
        </div>
        <div className="poster-hover">
          <Button asChild>
            <Link href={`/movies/${movie.slug}#showtimes`}>
              <Ticket size={16} />
              {movie.status === 'COMING_SOON' ? 'Xem chi tiết' : 'Đặt vé ngay'}
            </Link>
          </Button>
          <Button variant="outline" onClick={() => setTrailer(true)}>
            <Play size={14} />
            Xem trailer
          </Button>
        </div>
      </div>
      <h3>
        <Link href={`/movies/${movie.slug}`}>{movie.title}</Link>
      </h3>
      <div className="movie-meta">
        <span>
          {movie.genres
            .map((g) => g.genre.name)
            .slice(0, 2)
            .join(' · ')}
        </span>
        <span>{movie.duration} phút</span>
      </div>
      <Button className="card-book" variant="outline" asChild>
        <Link href={`/movies/${movie.slug}#showtimes`}>
          {movie.status === 'COMING_SOON' ? 'Khám phá phim' : 'Đặt vé'}
          <Ticket size={13} />
        </Link>
      </Button>
      <Trailer movie={movie} open={trailer} onOpenChange={setTrailer} />
    </article>
  );
}
