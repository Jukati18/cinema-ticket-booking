import QuickBookingSelect from '../components/QuickBookingSelect';
import MovieSearch from "../components/MovieSearch";
import PosterInfoOverlay from '../components/PosterInfoOverlay';
import FeaturedCarousel from '../components/FeaturedCarousel';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { cinemaApi } from '../lib/cinema-api';
import { QueryState } from '../components/BookingParts';
import Pagination from '../components/Pagination';
import { changeFilters, pageNumber, vietnamDate, vietnamTime } from '../lib/catalog-query';
export function Component() {
 const [params,setParams]=useSearchParams();
 const search=params.get('q')||'';
 const tab=params.get('status')||(search?'':'now_showing');
 const setTab=value=>setParams(changeFilters(params,{status:value}),{preventScrollReset:true});
 const [movieId,setMovie]=useState('');const [day,setDay]=useState('');const [showId,setShow]=useState('');
 const query=useQuery({queryKey:['movies'],queryFn:cinemaApi.getMovies}); const shows=useQuery({queryKey:['showtimes',movieId],queryFn:({signal})=>cinemaApi.getShowtimes(movieId,signal),enabled:Boolean(movieId)});const cinemas=useQuery({queryKey:['cinemas'],queryFn:cinemaApi.getCinemas});
 const movies=query.data||[];const cinemaId=params.get('cinemaId')||'';
 const sessions=(shows.data||[]).filter(s=>s.movieId===movieId&&(!cinemaId||s.cinemaId===cinemaId));const dates=[...new Set(sessions.map(s=>vietnamDate(s.startsAt)))].sort();const available=sessions.filter(s=>vietnamDate(s.startsAt)===day).sort((a,b)=>a.startsAt.localeCompare(b.startsAt));
 const result=useQuery({queryKey:['movie-page',search,tab,params.get('page')],queryFn:({signal})=>cinemaApi.getMoviePage({q:search,releaseStatus:tab==='all'?'':tab,page:pageNumber(params.get('page')),pageSize:5},signal)});
 const visible=result.data?.data||[];
 function branch(id){const next=new URLSearchParams(params);id?next.set('cinemaId',id):next.delete('cinemaId');next.delete('page');setParams(next,{preventScrollReset:true});setShow('');}
 if (query.isPending) return <div className="catalog-loading" role="status">Đang tải phim…</div>;
 return <QueryState query={query}>{movies.length>0&&<><div className="catalog-mobile-search"><MovieSearch key={search}/></div><FeaturedCarousel movies={movies}/><section className="quick-booking quick-booking-bar">
 <h2>ĐẶT VÉ NHANH</h2>
 <div className="new-quick-grid">
  <QuickBookingSelect label="1. Chọn phim" value={movieId} options={movies.map(m=>[m.id,m.title])}
   onChange={value=>{setMovie(value);setDay('');setShow('');}} />
  <QuickBookingSelect label="2. Chọn rạp" value={cinemaId}
   options={ [['','Tất cả rạp'], ...(cinemas.data||[]).map(c=>[c.id,c.city?`${c.name} (${c.city})`:c.name])] } onChange={branch} />
  <QuickBookingSelect label="3. Chọn ngày" value={day} options={dates.map(date=>[date,date])}
   onChange={value=>{setDay(value);setShow('');}} />
  <QuickBookingSelect label="4. Chọn suất" value={showId}
   options={day?available.map(s=>[s.id,`${vietnamTime(s.startsAt)} — ${s.format}${cinemaId?'':` — ${s.cinemaName}`}`]):[]} onChange={setShow} />
  {available.some(s=>s.id===showId)?<Link className="hero-button" to={`/booking/${showId}/seats`}>Chọn ghế</Link>:<button className="hero-button" disabled>Chọn ghế</button>}
 </div>
</section><section id="films"><div className="film-tabs" role="group" aria-label="Trạng thái phim"><button aria-pressed={tab==='now_showing'} onClick={()=>setTab('now_showing')}>Phim đang chiếu</button><button aria-pressed={tab==='coming_soon'} onClick={()=>setTab('coming_soon')}>Phim sắp chiếu</button></div>{search&&<p>Kết quả cho “{search}” · {result.data?.meta?.totalItems ?? 0} phim <button onClick={()=>{const n=new URLSearchParams(params);n.delete('q');setParams(n);}}>Xóa tìm kiếm</button></p>}<QueryState query={result}><div className="poster-catalog">{visible.map(m=><article key={m.id}><Link to={`/movies/${m.id}`}><div className="movie-poster-frame"><img src={m.posterUrl} alt={m.title} width="300" height="450" loading="lazy"/><div className="poster-labels">{m.ageRating && <span className={`age-rating age-${m.ageRating.toLowerCase()}`} title={m.ageRating === 'P' ? 'Phù hợp mọi độ tuổi' : m.ageRating === 'K' ? 'Dưới 13 tuổi cần người giám hộ' : `Dành cho người từ ${m.ageRating.slice(1)} tuổi trở lên`} aria-label={`Phân loại tuổi ${m.ageRating}`}><strong>{m.ageRating}</strong></span>}</div><PosterInfoOverlay movie={m}/></div><h2>{m.title}</h2></Link><div><Link to={`/movies/${m.id}`}>Chi tiết</Link><Link to={`/movies/${m.id}#schedule`}>Đặt vé</Link></div></article>)}</div>{!visible.length&&<p>Không tìm thấy phim phù hợp.</p>}<Pagination meta={result.data?.meta} onPage={page=>setParams(changeFilters(params,{page}),{preventScrollReset:true})}/></QueryState></section></>}</QueryState>;
}
