import { Link, NavLink, Outlet, useNavigation, useLocation, useSearchParams, useNavigate } from 'react-router';
import { useEffect, useState } from 'react';
import { Clapperboard, Ticket, UserRound, House, CalendarDays, ShieldCheck, MapPin, ChevronDown } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { cinemaApi, isMock } from '../lib/cinema-api';
import { useAccount } from '../features/auth/use-account';
import MovieSearch from './MovieSearch';
import AccountMenu from './AccountMenu';
export function Brand() { return <span className="brand"><span className="brand-mark"><Clapperboard size={22} /></span><span><span className="brand-name">Cine<b>Vibe</b></span><span className="brand-caption">CINEMA & BEYOND</span></span></span>; }
function LanguageFlag({ language }) {
 if (language === 'vi') return <svg viewBox="0 0 24 24" className="cinema-language-flag" aria-hidden="true">
  <path fill="#da251d" d="M0 0h24v24H0z" />
  <path fill="#ffeb45" d="m12 5 1.65 4.9h5.15l-4.16 3.05 1.59 4.95L12 14.85l-4.23 3.05 1.59-4.95L5.2 9.9h5.15z" />
 </svg>;
 return <svg viewBox="0 0 24 24" className="cinema-language-flag" aria-hidden="true">
  <path fill="#18376b" d="M0 0h24v24H0z" />
  <path stroke="#fff" strokeWidth="5" d="m0 0 24 24M24 0 0 24" />
  <path stroke="#c72036" strokeWidth="2" d="m0 0 24 24M24 0 0 24" />
  <path stroke="#fff" strokeWidth="8" d="M12 0v24M0 12h24" />
  <path stroke="#c72036" strokeWidth="4" d="M12 0v24M0 12h24" />
 </svg>;
}

export default function CustomerLayout() {
 const [language, setLanguage] = useState(() => localStorage.getItem('cinevibe.header-language') === 'en' ? 'en' : 'vi');
 const english = language === 'en';
 const navigation = useNavigation();
 const account = useAccount({ restore: !isMock });
 const accountPath = account ? '/profile' : '/login';
 const [params] = useSearchParams();
 const navigate = useNavigate();
 const cinemas = useQuery({ queryKey: ['cinemas'], queryFn: cinemaApi.getCinemas });
 const cinemaId = cinemas.data?.some((c) => c.id === params.get('cinemaId')) ? params.get('cinemaId') : '';
 function chooseCinema(id) { const next = new URLSearchParams(params); next.set('cinemaId', id); navigate(`/movies?${next}`); }

 const { pathname } = useLocation();
 const showId = pathname.match(/^\/booking\/([^/]+)/)?.[1];
 const currentShow = useQuery({ queryKey: ['showtime', showId], queryFn: () => cinemaApi.getShowtime(showId), enabled: Boolean(showId) });
 useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
 return <><a className="skip-link" href="#content">Bỏ qua điều hướng</a><header className="site-header cinema-header" lang={language}>
  <div className="shell cinema-header-main">
    <Link to="/movies" aria-label={english ? 'CineVibe home' : 'Trang chủ CineVibe'}><Brand /></Link>
    <nav className="cinema-header-links" aria-label={english ? 'Main navigation' : 'Điều hướng chính'}>
      <NavLink to="/movies">{english ? 'Movies' : 'Phim'}</NavLink>
      <NavLink to="/schedule">{english ? 'Showtimes' : 'Lịch chiếu'}</NavLink>
      <NavLink to="/lookup">{english ? 'Find tickets' : 'Tra cứu vé'}</NavLink>
    </nav>
    <div className="cinema-header-tools">
      <MovieSearch key={params.get('q') || ''} english={english} />
      <AccountMenu account={account} english={english} />
      <details className="cinema-header-language" onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }} onKeyDown={event => {
        if (event.key !== 'Escape') return;
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary').focus();
      }}>
        <summary aria-label={english ? 'Header language: English' : 'Ngôn ngữ điều hướng: Tiếng Việt'}>
          <LanguageFlag language={language} />{english ? 'EN' : 'VI'}<ChevronDown size={14} aria-hidden="true" />
        </summary>
        <div className="cinema-language-options">
          {[['vi', 'Tiếng Việt'], ['en', 'English']].map(([value, label]) =>
            <button key={value} type="button" lang={value} aria-pressed={value === language} onClick={event => {
              const dropdown = event.currentTarget.closest('details');
              dropdown.open = false;
              dropdown.querySelector('summary').focus();
              setLanguage(value);
              localStorage.setItem('cinevibe.header-language', value);
            }}><LanguageFlag language={value} />{label}</button>
          )}
        </div>
      </details>
    </div>
  </div>
  <div className="shell cinema-header-nav">
    <details className="cinema-picker" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
    }} onKeyDown={event => {
      if (event.key !== 'Escape' || !event.currentTarget.open) return;
      event.currentTarget.open = false;
      event.currentTarget.querySelector('summary').focus();
    }}>
      <summary><MapPin size={17} aria-hidden="true" />
        {cinemas.data?.find(cinema => cinema.id === (currentShow.data?.cinemaId || cinemaId))?.name || (english ? 'Choose cinema' : 'Chọn rạp')}
        <ChevronDown size={14} aria-hidden="true" />
      </summary>
      <div className="cinema-picker-panel">
        {cinemas.isPending && <p role="status">{english ? 'Loading cinemas…' : 'Đang tải danh sách rạp…'}</p>}
        {cinemas.isError && <button type="button" onClick={() => cinemas.refetch()}>{english ? 'Try again' : 'Thử tải lại danh sách rạp'}</button>}
        {[{ id: '', name: english ? 'All cinemas' : 'Tất cả rạp' }, ...(cinemas.data || [])].map(cinema =>
          <button key={cinema.id} type="button" aria-pressed={cinema.id === (currentShow.data?.cinemaId || cinemaId)} onClick={event => {
            const picker = event.currentTarget.closest('details');
            picker.open = false;
            picker.querySelector('summary').focus();
            chooseCinema(cinema.id);
          }}>{cinema.name}{cinema.city ? ' (' + cinema.city + ')' : ''}</button>
        )}
      </div>
    </details>

  </div>
</header>{navigation.state !== 'idle' && <p role="status" className="shell mt-4">Đang mở trang…</p>}<main id="content" className="shell" tabIndex={-1}><Outlet /></main><footer><div className="shell"><div className="footer-grid"><div><Brand /><p>Trải nghiệm điện ảnh cùng CineVibe. Chọn phim, tìm suất chiếu và đặt chỗ trực tuyến.</p><p className="cyan">Cinema Ticket Booking System · Đồ án Web</p></div><div><h3>Khám phá CineVibe</h3><div className="footer-links"><Link to="/movies">Phim & lịch chiếu</Link><Link to="/lookup">Tra cứu vé</Link><Link to={accountPath}>Tài khoản thành viên</Link></div></div><div><h3>Đặt vé trực tuyến</h3><p>Thanh toán giả lập trong bản chạy thử. Không nhập thông tin thẻ hoặc dữ liệu cá nhân thật.</p><p className="cyan flex items-center gap-2"><ShieldCheck size={16} />Guest checkout · Không cần đăng nhập</p></div></div><div className="footer-bottom"><span>© 2026 CineVibe · Giao diện đồ án, không phải dịch vụ rạp đang kinh doanh</span><span>Tiếng Việt · Asia/Ho_Chi_Minh · VND</span></div></div></footer><nav className="mobile-nav" aria-label="Điều hướng di động"><NavLink to="/movies"><House size={18} />Phim</NavLink><Link to="/movies#schedule"><CalendarDays size={18} />Lịch chiếu</Link><NavLink to="/lookup"><Ticket size={18} />Tra cứu vé</NavLink><NavLink to={accountPath}><UserRound size={18} />Tài khoản</NavLink></nav></>;
}
