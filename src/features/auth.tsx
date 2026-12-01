'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/components/providers';
import { post } from '@/lib/client';
const schema = z.object({
  email: z.email('Email chưa đúng định dạng'),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu').max(72),
  name: z.string().optional(),
});
export function AuthForm({ register = false }: { register?: boolean }) {
  const router = useRouter(),
    params = useSearchParams(),
    { refresh } = useAuth();
  const [error, setError] = useState('');
  const {
    register: field,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  return (
    <div className="auth-page">
      <div className="auth-art">
        <img src="/assets/orbit.jpg" alt="Trái Đất nhìn từ không gian" />
        <div>
          <p className="eyebrow">WELCOME TO YOUR CINEMA</p>
          <h2>
            Những câu chuyện lớn.
            <br />
            Bắt đầu từ bạn.
          </h2>
          <p>Một tài khoản. Vô vàn trải nghiệm điện ảnh.</p>
        </div>
      </div>
      <div className="auth-form">
        <p className="eyebrow">CINESTAR MEMBERSHIP</p>
        <h1>{register ? 'Bắt đầu hành trình.' : 'Chào bạn trở lại.'}</h1>
        <p>
          {register
            ? 'Gia nhập cộng đồng yêu điện ảnh.'
            : 'Đăng nhập để tiếp tục câu chuyện của bạn.'}
        </p>
        <form
          className="form-stack"
          onSubmit={handleSubmit(async (data) => {
            setError('');
            if (
              register &&
              (!data.name || data.name.trim().length < 2 || data.password.length < 10)
            ) {
              setError('Tên tối thiểu 2 ký tự, mật khẩu tối thiểu 10 ký tự.');
              return;
            }
            try {
              await post(register ? '/api/auth/register' : '/api/auth/login', data);
              await refresh();
              toast.success(register ? 'Đăng ký thành công' : 'Đăng nhập thành công');
              const next = params.get('next');
              router.push(next?.startsWith('/') && !next.startsWith('//') ? next : '/account');
              router.refresh();
            } catch (e) {
              setError((e as Error).message);
            }
          })}
        >
          {register && (
            <div>
              <label htmlFor="name">Họ và tên</label>
              <input
                id="name"
                autoComplete="name"
                required
                minLength={2}
                maxLength={100}
                placeholder="Nguyễn Hoàng An"
                {...field('name')}
              />
            </div>
          )}
          <div>
            <label htmlFor="email">Địa chỉ email</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="ban@example.com"
              {...field('email')}
            />
            {errors.email && <p className="form-error">{errors.email.message}</p>}
          </div>
          <div>
            <label htmlFor="password">Mật khẩu</label>
            <input
              id="password"
              type="password"
              autoComplete={register ? 'new-password' : 'current-password'}
              placeholder={register ? 'Tối thiểu 10 ký tự' : 'Nhập mật khẩu'}
              {...field('password')}
            />
            {errors.password && <p className="form-error">{errors.password.message}</p>}
          </div>
          {register && (
            <label className="checkbox-label">
              <input type="checkbox" required />
              Tôi đồng ý với{' '}
              <Link href="/policies" className="text-link">
                điều khoản sử dụng
              </Link>
              .
            </label>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <Button disabled={isSubmitting}>
            {isSubmitting ? 'Đang xử lý...' : register ? 'Tạo tài khoản' : 'Đăng nhập'}
          </Button>
        </form>
        <p className="auth-switch">
          {register ? 'Đã có tài khoản? ' : 'Bạn mới đến CineStar? '}
          <Link
            href={
              (register ? '/login' : '/register') +
              (params.get('next') ? '?next=' + encodeURIComponent(params.get('next')!) : '')
            }
          >
            {register ? 'Đăng nhập' : 'Đăng ký ngay'}
          </Link>
        </p>
        {process.env.NODE_ENV !== 'production' && (
          <p className="auth-note">
            Môi trường phát triển · Tài khoản mẫu dùng mật khẩu trong biến SEED_PASSWORD của tệp
            .env cục bộ. Không dùng dữ liệu thanh toán thật.
          </p>
        )}
      </div>
    </div>
  );
}
