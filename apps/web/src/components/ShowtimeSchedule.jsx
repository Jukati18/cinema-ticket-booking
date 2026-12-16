import { CalendarDays, Clapperboard, MapPin } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams, Link } from 'react-router';
import { cinemaApi, isMock } from '../lib/cinema-api';
import { changeFilters, pageNumber, timeSlots, vietnamDate, vietnamTime } from '../lib/catalog-query';
import { QueryState } from './BookingParts';
import Pagination from './Pagination';
import QuickBookingSelect from './QuickBookingSelect';

function dateParts(value){
 const day=new Date(value+'T12:00:00+07:00');
 const offset=Math.round((Date.parse(value+'T00:00:00Z')-Date.parse(vietnamDate(Date.now())+'T00:00:00Z'))/86400000);
 const weekday=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',weekday:'long'}).format(day);
 return {label:offset===0?'Hôm nay':offset===1?'Ngày mai':value.endsWith('-12-25')?'Giáng sinh':['Thứ Bảy','Chủ Nhật'].includes(weekday)?'Cuối tuần':'Sắp tới',weekday,date:new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit'}).format(day)};
}
function groupSessions(sessions, key){
 const groups=new Map();
 for(const session of sessions){
  const id=session[key];
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push(session);
 }
 return [...groups.values()];
}

function ShowtimeButtons({sessions}){
 return groupSessions(sessions,'format').map(list=><div className="format-sessions" key={list[0].format}>
  <span className="badge" data-format={list[0].format}>{list[0].format}</span>
  <div className="showtime-row">{list.map(s=><Link key={s.id} className="showtime-button" to={`/booking/${s.id}/seats`} aria-label={`Chọn suất ${s.startTime}, ${s.cinemaName}, ${s.movie.title}`}><strong>{vietnamTime(s.startTime)}</strong></Link>)}</div>
 </div>);
}

function CinemaSelect({ cinemas, value, onChange }) {
 return <select aria-label="Lọc rạp" value={value} onChange={event=>onChange(event.target.value)}>
  <option value="">Tất cả rạp</option>
  {cinemas?.map(cinema=><option key={cinema.id} value={cinema.id}>{cinema.name}{cinema.city ? ' ('+cinema.city+')' : ''}</option>)}
 </select>;
}

export default function ShowtimeSchedule({movieId}){
 const [params,setParams]=useSearchParams();
 const all=useQuery({queryKey:['showtimes'],queryFn:({signal})=>cinemaApi.getShowtimes(undefined,signal)});
 const cinemas=useQuery({queryKey:['cinemas'],queryFn:cinemaApi.getCinemas});
 const cinemaId=params.get('cinemaId')||'';
 const selectedMovie = movieId || params.get('movieId') || '';
 const base=(all.data||[]).filter(s=>(!movieId||s.movieId===movieId)&&(!cinemaId||s.cinemaId===cinemaId));
 const dates=[...new Set(base.map(s=>vietnamDate(s.startsAt)))].sort();
 const date=dates.includes(params.get('date'))?params.get('date'):dates[0];
 const filmOptions = groupSessions(base.filter(s=>vietnamDate(s.startsAt)===date),'movieId').map(group=>group[0].movie);
 const formats=[...new Set(base.map(s=>s.format))];
 const format=formats.includes(params.get('format'))?params.get('format'):'';
 const timeSlot=timeSlots.find(([value])=>value===params.get('timeSlot'))?.[0] ?? '';
 const filters={movieId:selectedMovie || undefined,cinemaId,date,format,timeSlot,status:'on_sale',sort:'startTime',page:pageNumber(params.get('page')),pageSize:20};
 const result=useQuery({queryKey:['showtime-page',filters],queryFn:({signal})=>cinemaApi.getShowtimePage(filters,signal),enabled:all.isSuccess});
 function update(key,value){setParams(changeFilters(params,{[key]:value}),{preventScrollReset:true});}
 const sessions=result.data?.data||[];
 const byMovie=!movieId;
 const sections=groupSessions(sessions,byMovie?'movieId':'cinemaId');
 function cinemaHeading(session){
  const cinema=cinemas.data?.find(c=>c.id===session.cinemaId);
  return <>{cinema?.name ?? session.cinemaName}{cinema?.city&&' ('+cinema.city+')'}</>;
 }
 function cinemaAddress(session){
  const address=cinemas.data?.find(c=>c.id===session.cinemaId)?.address;
  return address&&<p className="muted text-sm">{address}{isMock&&' (địa chỉ minh họa)'}</p>;
 }
 return <section id="schedule" className={`new-schedule ${movieId?'schedule-detail':'schedule-overview'}`}>
  <QueryState query={all}>
  {!movieId && <div className="schedule-selectors">
   <div className="schedule-selector"><span>1. Ngày <CalendarDays size={21} aria-hidden="true" /></span>
    <QuickBookingSelect label={dates.length ? 'Chọn ngày' : 'Chưa có ngày chiếu'} value={date}
     options={dates.map(d=>{const parts=dateParts(d);return [d, parts.weekday+' '+parts.date];})}
     onChange={value=>setParams(changeFilters(params,{date:value,movieId:''}),{preventScrollReset:true})} />
   </div>
   <div className="schedule-selector"><span>2. Phim <Clapperboard size={21} aria-hidden="true" /></span>
    <QuickBookingSelect label="Chọn phim" value={selectedMovie} showEmptySelection
     options={[[ '', 'Tất cả phim' ],
      ...(selectedMovie && !filmOptions.some(movie=>movie.id===selectedMovie) ? [[selectedMovie, 'Phim đã chọn']] : []),
      ...filmOptions.map(movie=>[movie.id,movie.title])]}
     onChange={value=>update('movieId',value)} />
   </div>
   <div className="schedule-selector"><span>3. Rạp <MapPin size={21} aria-hidden="true" /></span>
    <QuickBookingSelect label="Chọn rạp" value={cinemaId} showEmptySelection
     options={[[ '', 'Tất cả rạp' ], ...(cinemas.data||[]).map(cinema=>[cinema.id,cinema.name+(cinema.city?' ('+cinema.city+')':'')])]}
     onChange={value=>update('cinemaId',value)} />
   </div>
  </div>}
  {movieId && <div className="catalog-heading"><h2>Lịch chiếu & đặt vé trực tuyến</h2></div>}
  <div className="schedule-filters">
  {movieId && <div className="date-strip" role="group" aria-label="Ngày chiếu">{dates.map(d=>{const parts=dateParts(d);return <button key={d} aria-label={parts.label+', '+parts.date+', '+parts.weekday} aria-pressed={date===d} onClick={()=>update('date',d)}><span className="date-caption">{parts.label}</span><span className="date-value">{parts.date}</span><span className="date-weekday">{parts.weekday}</span></button>;})}</div>}
  <div className="schedule-format-filters" role="group" aria-label="Định dạng chiếu"><strong>Định dạng</strong>{['',...formats].map(f=><button key={f} data-format={f} aria-pressed={f===format} onClick={()=>update('format',f)}>{f||'Tất cả'}</button>)}</div>
  <label className="schedule-cinema-filter"><span>Khung giờ</span>
   <select value={timeSlot} onChange={event=>update('timeSlot',event.target.value)}>
    {timeSlots.map(([value,label])=><option key={value} value={value}>{label}</option>)}
   </select>
  </label>
  {movieId && <label className="schedule-cinema-filter"><span>Rạp</span>
   <CinemaSelect cinemas={cinemas.data} value={cinemaId} onChange={value=>update('cinemaId',value)} />
  </label>}
  </div>
  <QueryState query={result}>{sections.map(list=>{
   const first=list[0];
   if (movieId) return <article className="movie-showtime-group" key={first.cinemaId}>
    <div><h3>{cinemaHeading(first)}</h3>{cinemaAddress(first)}</div>
    <div><ShowtimeButtons sessions={list}/></div>
   </article>;
   const movieUrl=`/movies/${first.movieId}`;
   return <article className="cinema-sessions schedule-film" key={first.movieId}>
    {first.movie.posterUrl&&<Link className="schedule-film-poster" to={movieUrl} tabIndex={-1} aria-label={first.movie.title}>
     <img src={first.movie.posterUrl} alt="" width="320" height="480" loading="lazy"/>
    </Link>}
    <h3><Link to={movieUrl}>{first.movie.title}</Link></h3>
    <div className="schedule-film-times">{groupSessions(list,'cinemaId').map(group=>{
     const session=group[0];
     return <section className="movie-showtime-group" key={session.cinemaId}>
      <div><h4>{cinemaHeading(session)}</h4>{cinemaAddress(session)}</div><div><ShowtimeButtons sessions={group}/></div>
     </section>;
    })}</div>
   </article>;
  })}
   {!sessions.length&&<p role="status">Chưa có lịch chiếu phù hợp. Hãy đổi bộ lọc.</p>}
   <Pagination meta={result.data?.meta} onPage={value=>update('page',value)}/>
  </QueryState></QueryState>
 </section>;
}
