'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  Film,
  MapPin,
  Menu,
  Search,
  Star,
  Ticket,
  UserRound,
  X,
} from 'lucide-react';
import { useAuth } from './providers';
import { Button } from './ui/button';
import { useResource } from '@/hooks/use-resource';
export function Logo() {
  return (
    <Link href="/" className="logo" aria-label="CineStar trang chủ">
      <Star fill="currentColor" strokeWidth={1} />
      <span>
        Cine<span className="logo-star">Star</span>
        <small>CINEMA & MORE</small>
      </span>
    </Link>
  );
}
export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname(),
    router = useRouter(),
    { user } = useAuth();
  const [menu, setMenu] = useState(false),
    [search, setSearch] = useState('');
  const settings = useResource<Array<{ key: string; value: string }>>('/api/settings');
  const setting = (k: string, f: string) => settings.data?.find((v) => v.key === k)?.value || f;
  if (pathname.startsWith('/admin') || pathname.startsWith('/staff')) return <>{children}</>;
  const links = [
    ['Phim', '/movies'],
    ['Lịch chiếu', '/showtimes'],
    ['Rạp chiếu', '/cinemas'],
    ['Ưu đãi', '/promotions'],
  ];
  return (
    <>
      <div className="utility-bar">
        <div className="container utility-inner">
          <span>ĐIỆN ẢNH CHẠM MỌI CẢM XÚC</span>
          <div>
            <span className="demo-dot" />
            {process.env.NODE_ENV === 'production'
              ? 'Trải nghiệm điện ảnh'
              : 'Dữ liệu phát triển'}{' '}
            <span className="utility-divider">|</span>
            <MapPin size={12} /> Việt Nam <ChevronDown size={12} />
          </div>
        </div>
      </div>
      <header className="site-header">
        <div className="container header-inner">
          <Logo />
          <nav className={menu ? 'nav open' : 'nav'}>
            {links.map(([label, href]) => (
              <Link
                key={href}
                href={href}
                className={pathname === href ? 'active' : ''}
                onClick={() => setMenu(false)}
              >
                {label}
              </Link>
            ))}
          </nav>
          <form
            className="header-search"
            onSubmit={(e) => {
              e.preventDefault();
              router.push('/movies?q=' + encodeURIComponent(search));
              setMenu(false);
            }}
          >
            <Search size={17} />
            <input
              aria-label="Tìm kiếm phim"
              placeholder="Tìm phim bạn yêu thích..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </form>
          <div className="header-actions">
            {user ? (
              <Link className="user-link" href="/account">
                <UserRound size={18} />
                <span>{user.name.split(' ').slice(-2).join(' ')}</span>
              </Link>
            ) : (
              <Link className="user-link" href="/login">
                <UserRound size={17} />
                <span>Đăng nhập</span>
              </Link>
            )}
            <Button asChild size="sm">
              <Link href="/showtimes">
                <Ticket size={16} />
                Đặt vé ngay
              </Link>
            </Button>
            <button className="menu-toggle" aria-label="Mở menu" onClick={() => setMenu(!menu)}>
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <main>{children}</main>
      <footer className="site-footer">
        <div className="container footer-top">
          <div className="footer-brand">
            <Logo />
            <p>
              Mỗi thước phim, một thế giới.
              <br />
              Mỗi trải nghiệm, một dấu ấn.
            </p>
            <div className="footer-tag">
              <Film size={16} /> YOUR NEXT GREAT STORY STARTS HERE
            </div>
          </div>
          <div>
            <h4>Khám phá CineStar</h4>
            <Link href="/movies">Thế giới điện ảnh</Link>
            <Link href="/showtimes">Lịch chiếu & đặt vé</Link>
            <Link href="/cinemas">Hệ thống rạp</Link>
            <Link href="/promotions">Ưu đãi đang diễn ra</Link>
          </div>
          <div>
            <h4>Dành cho bạn</h4>
            <Link href="/account">Tài khoản thành viên</Link>
            <Link href="/account?tab=bookings">Vé của tôi</Link>
            <Link href="/policies">Chính sách & điều khoản</Link>
            <Link href="/register">
              Gia nhập CineStar <ArrowUpRight size={13} />
            </Link>
          </div>
          <div>
            <h4>Luôn sẵn sàng lắng nghe</h4>
            <a href={'mailto:' + setting('support_email', 'support@cinestar.local')}>
              {setting('support_email', 'support@cinestar.local')}
            </a>
            <a href={'tel:' + setting('support_phone', '19002006')}>
              {setting('support_phone', '1900 2006')}
            </a>
            <p>Thứ Hai – Chủ Nhật · 08:00 – 23:00</p>
            <Link href="/staff">
              Cổng nhân viên <ArrowUpRight size={13} />
            </Link>
            {user?.role === 'ADMIN' && <Link href="/admin">Quản trị hệ thống</Link>}
          </div>
        </div>
        <div className="container footer-bottom">
          <span>© {new Date().getFullYear()} CineStar. Dự án đặt vé điện ảnh.</span>
          <span>
            Được tạo cho những người yêu điện ảnh <Star size={12} />
          </span>
        </div>
      </footer>
    </>
  );
}
