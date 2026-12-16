import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { loginSchema, registerSchema, updateProfileSchema } from '@cinema/shared/auth';
import { accountApi, refreshAccount } from '../lib/account-api';
import { useAccount } from '../features/auth/use-account';
import { errorText } from '../lib/api-errors';
import { QueryState } from '../components/BookingParts';
import CancelBookingButton from '../components/CancelBookingButton';
import Pagination from '../components/Pagination';
import { money, showtime } from '../lib/format';
import { ArrowLeft, ArrowUpRight, Eye, EyeOff, MailCheck, Ticket } from 'lucide-react';

function Field({ form, name, label, trailing, ...props }) {
  const error = form.formState.errors[name];
  if (trailing) return <div className="credentials-field">
    <label htmlFor={props.id}>{label}</label>
    <div className="credentials-password">
      <input {...props} {...form.register(name)} aria-invalid={Boolean(error)} />
      {trailing}
    </div>
    {error && <span role="alert">{error.message}</span>}
  </div>;
  return <label>{label}
    <input {...props} {...form.register(name)} aria-invalid={Boolean(error)} />
    {error && <span role="alert">{error.message}</span>}
  </label>;
}

function CredentialsForm({ isRegister }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const form = useForm({ resolver: zodResolver(isRegister ? registerSchema : loginSchema) });
  const submit = form.handleSubmit(async values => {
    setError('');
    try {
      if (isRegister) {
        await accountApi.register(values);
        navigate('/verify-email', { state: { email: values.email } });
      } else {
        const user = await accountApi.login(values);
        const from = location.state?.from;
        const target = from || (['admin', 'manager', 'staff'].includes(user?.role) ? '/admin' : '/profile');
        navigate(target, { replace: Boolean(from) });
      }
    } catch (reason) {
      setError(errorText(reason));
    }
  });
  return <>
    <h1 className="sr-only">{isRegister ? 'Tạo tài khoản' : 'Đăng nhập'}</h1>
    <form onSubmit={submit} noValidate>
      {isRegister && <Field form={form} name="fullName" label="Họ và tên" autoComplete="name" />}
      <Field form={form} name="email" label="Email" type="email" autoComplete="email" />
      <Field form={form} id="credentials-password" name="password" label="Mật khẩu"
        type={showPassword ? 'text' : 'password'} autoComplete={isRegister ? 'new-password' : 'current-password'}
        trailing={<button type="button" aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          onClick={() => setShowPassword(visible => !visible)}>
          {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>} />
      {error && <p role="alert">{error}</p>}
      <button className="hero-button" disabled={form.formState.isSubmitting}>{isRegister ? 'Đăng ký' : 'Đăng nhập'}</button>
    </form>
  </>;
}

function ProfileForm({ user }) {
  const client = useQueryClient();
  const [notice, setNotice] = useState(null);
  const form = useForm({ resolver: zodResolver(updateProfileSchema), defaultValues: { fullName: user.fullName, phone: user.phone ?? '' } });
  const submit = form.handleSubmit(async values => {
    setNotice(null);
    try {
      const updated = await accountApi.updateProfile({ ...values, phone: values.phone || null });
      client.setQueryData(['profile', user.id], updated);
      form.reset({ fullName: updated.fullName, phone: updated.phone ?? '' });
      setNotice({ text: 'Đã lưu hồ sơ.' });
    } catch (error) {
      setNotice({ text: errorText(error), error: true });
    }
  });
  return <form onSubmit={submit} noValidate>
    <dl className="profile-email"><dt>Email</dt><dd>{user.email}</dd></dl>
    <Field form={form} name="fullName" label="Họ và tên" autoComplete="name" />
    <Field form={form} name="phone" label="Số điện thoại" autoComplete="tel" type="tel" />
    {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
    <button className="hero-button" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? 'Đang lưu…' : 'Lưu hồ sơ'}</button>
  </form>;
}

const bookingStatuses = { pending_payment: 'Chờ thanh toán', confirmed: 'Đã xác nhận', cancelled: 'Đã hủy', expired: 'Hết hạn' };

function BookingHistory({ userId }) {
  const [page, setPage] = useState(1);
  const history = useQuery({
    queryKey: ['booking-history', userId, page],
    queryFn: ({ signal }) => accountApi.getHistory(page, signal),
    retry: false,
  });
  return <section className="panel profile-history" aria-label="Các vé đã đặt">
    {history.error?.status === 404 ? <p role="status">Máy chủ hiện chưa cung cấp lịch sử đặt vé.</p> : <QueryState query={history}>
      {history.data?.data.length ? <ul className="profile-ticket-list">{history.data.data.map(booking => <li key={booking.id} className="profile-ticket">
        <div className="profile-ticket-detail">
          <span className="profile-ticket-code"><Ticket size={16} strokeWidth={1.5} aria-hidden="true" />{booking.bookingCode}</span>
          <h3 className="movie-title">{booking.movieTitle}</h3>
          <p>{booking.cinemaName} · {showtime(booking.startTime)}</p>
          {booking.seatLabels?.length > 0 && <p>Ghế {booking.seatLabels.join(', ')}</p>}
        </div>
        <div className="profile-ticket-stub">
          <span className="profile-ticket-status" data-status={booking.status}>{bookingStatuses[booking.status] || booking.status}</span>
          <strong>{money(booking.totalAmount)}</strong>
          <CancelBookingButton bookingId={booking.id} status={booking.status} startsAt={booking.startTime} />
          <Link to={'/bookings/' + booking.id + '/result'} aria-label={'Xem vé ' + booking.bookingCode}>Xem vé <ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true" /></Link>
        </div>
      </li>)}</ul> : <p>Chưa có vé trong lịch sử.</p>}
      <Pagination meta={history.data?.meta} onPage={setPage} />
    </QueryState>}
  </section>;
}

function Profile() {
  const account = useAccount();
  const profile = useQuery({
    queryKey: ['profile', account?.user.id],
    queryFn: ({ signal }) => accountApi.getProfile(signal),
    enabled: account !== null,
    retry: false,
  });
  return <>
    <div className="profile-heading">
      <Link to="/movies"><ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" /> Tiếp tục xem phim</Link>
      <h1>Tài khoản của tôi</h1>
    </div>
    {account === null ? <p><Link to="/login">Đăng nhập để xem hồ sơ</Link></p> : <QueryState query={profile}>
      {profile.data && <section className="panel profile-contact">
          <h2>Thông tin tài khoản</h2>
          <ProfileForm key={profile.data.id} user={profile.data} />
      </section>}
    </QueryState>}
  </>;
}

function VerifyEmailPage({ email, token }) {
  const [status, setStatus] = useState('idle');
  async function verify() {
    setStatus('pending');
    try {
      await accountApi.verifyEmail(token);
      setStatus('success');
    } catch {
      setStatus('error');
    }
  }
  return <section className="account-page panel">
    <MailCheck size={32} className="cyan" aria-hidden="true" />
    <h1>{status === 'success' ? 'Đã xác thực email' : 'Xác thực email'}</h1>
    {email && <p>Email đăng ký <strong>{email}</strong></p>}
    <p role="status">
      {status === 'success' ? 'Bạn có thể đăng nhập ngay.'
        : status === 'error' ? 'Xác thực thất bại. Nếu link đã hết hạn, hãy đăng nhập để nhận link mới.'
        : token ? 'Bấm xác thực để kích hoạt tài khoản.'
        : 'Mở liên kết xác thực trong hộp thư để hoàn tất đăng ký.'}
    </p>
    <div className="actions">
      {token && status !== 'success' && <button type="button" className="hero-button" onClick={verify} disabled={status === 'pending'}>
        {status === 'pending' ? 'Đang xác thực…' : 'Xác thực email'}
      </button>}
      <Link to="/login" className="hero-button">Về trang đăng nhập</Link>
      <Link to="/movies">Tiếp tục xem phim</Link>
    </div>
  </section>;
}

export function Component() {
  const { pathname, hash, state } = useLocation();
  if (pathname === '/profile' && hash === '#booking-history') return <Navigate to="/booking-history" replace />;
  if (pathname === '/profile') return <section className="account-page profile-page profile-page--contact"><Profile /></section>;
  if (pathname === '/booking-history') return <HistoryPage />;
  if (pathname === '/verify-email') return <VerifyEmailPage email={state?.email} token={new URLSearchParams(hash.slice(1)).get('token')} />;
  return <section className="account-page credentials-page">
    <nav className="credentials-tabs" aria-label="Tài khoản CineVibe">
      <Link to="/login" aria-current={pathname === '/login' ? 'page' : undefined}>Đăng nhập</Link>
      <Link to="/register" aria-current={pathname === '/register' ? 'page' : undefined}>Đăng ký</Link>
    </nav>
    <div className="credentials-panel">
      <CredentialsForm key={pathname} isRegister={pathname === '/register'} />
      <Link to="/movies">Tiếp tục xem phim</Link>
    </div>
  </section>;
}

function HistoryPage() {
  const account = useAccount();
  const session = useQuery({
    queryKey: ['booking-history-session'],
    queryFn: refreshAccount,
    enabled: account === undefined,
    retry: false,
    gcTime: 0,
  });
  return <section className="account-page profile-page profile-page--history">
    <div className="profile-heading">
      <Link to="/movies"><ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" /> Tiếp tục xem phim</Link>
      <h1>Lịch sử đặt vé</h1>
    </div>
    {account === undefined ? <QueryState query={session}><p role="status">Đang kiểm tra phiên đăng nhập…</p></QueryState>
      : account === null ? <p><Link to="/login">Đăng nhập để xem lịch sử đặt vé</Link></p>
      : account.user.role === 'customer' ? <BookingHistory key={account.user.id} userId={account.user.id} />
      : <p>Lịch sử đặt vé dành cho tài khoản khách hàng.</p>}
  </section>;
}
