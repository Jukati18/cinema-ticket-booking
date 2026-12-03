import { useQuery } from '@tanstack/react-query';
import { useSearchParams, Link } from 'react-router';
import { cinemaApi, isMock } from '../lib/cinema-api';
import { changeFilters, pageNumber, timeSlots, vietnamDate, vietnamTime } from '../lib/catalog-query';
import { QueryState } from './BookingParts';
import Pagination from './Pagination';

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
  <span className="badge blue">{list[0].format}</span>
  <div className="showtime-row">{list.map(s=><Link key={s.id} className="showtime-button" to={`/booking/${s.id}/seats`} aria-label={`Chọn suất ${s.startTime}, ${s.cinemaName}, ${s.movie.title}`}><strong>{vietnamTime(s.startTime)}</strong></Link>)}</div>
 </div>);
}

export default function ShowtimeSchedule({movieId}){
 const [params,setParams]=useSearchParams();
 const all=useQuery({queryKey:['showtimes'],queryFn:({signal})=>cinemaApi.getShowtimes(undefined,signal)});
 const cinemas=useQuery({queryKey:['cinemas'],queryFn:cinemaApi.getCinemas});
 const cinemaId=params.get('cinemaId')||'';
 const base=(all.data||[]).filter(s=>(!movieId||s.movieId===movieId)&&(!cinemaId||s.cinemaId===cinemaId));
 const dates=[...new Set(base.map(s=>vietnamDate(s.startsAt)))].sort();
 const date=dates.includes(params.get('date'))?params.get('date'):dates[0];
 const formats=[...new Set(base.map(s=>s.format))];
 const format=formats.includes(params.get('format'))?params.get('format'):'';
 const timeSlot=timeSlots.some(([key])=>key===params.get('timeSlot'))?params.get('timeSlot')||'':'';
 const filters={movieId,cinemaId,date,format,timeSlot,status:'on_sale',sort:'startTime',page:pageNumber(params.get('page')),pageSize:20};
 const result=useQuery({queryKey:['showtime-page',filters],queryFn:({signal})=>cinemaApi.getShowtimePage(filters,signal),enabled:all.isSuccess});
 function update(key,value){setParams(changeFilters(params,{[key]:value}),{preventScrollReset:true});}
 const sessions=result.data?.data||[];
 const byMovie=!movieId&&params.get('view')==='movie';
 const sections=groupSessions(sessions,byMovie?'movieId':'cinemaId');
 function cinemaHeading(session){
  const cinema=cinemas.data?.find(c=>c.id===session.cinemaId);
  return <>{cinema?.name ?? session.cinemaName}{cinema?.city&&' ('+cinema.city+')'}</>;
 }
 function cinemaAddress(session){
  const address=cinemas.data?.find(c=>c.id===session.cinemaId)?.address;
  return address&&<p className="muted text-sm">{address}{isMock&&' (địa chỉ minh họa)'}</p>;
 }
 return <section id="schedule" className={`new-schedule ${!movieId?'schedule-overview':''}`}>
  <div className="catalog-heading"><div><span className="booking-caption">CineVibe Booking Engine</span><h2>Lịch chiếu & đặt vé trực tuyến</h2></div><select aria-label="Lọc rạp" value={cinemaId} onChange={e=>update('cinemaId',e.target.value)}><option value="">Tất cả rạp</option>{cinemas.data?.map(c=><option key={c.id} value={c.id}>{c.name} ({c.city})</option>)}</select></div>
  {!movieId&&<div className="film-tabs" role="group" aria-label="Cách xem lịch chiếu">
   <button type="button" aria-pressed={byMovie} onClick={()=>update('view','movie')}>Theo phim</button>
   <button type="button" aria-pressed={!byMovie} onClick={()=>update('view','')}>Theo rạp</button>
  </div>}
  <QueryState query={all}><div className="schedule-filters"><div className="date-strip" role="group" aria-label="Ngày chiếu">{dates.map(d=>{const parts=dateParts(d);return <button key={d} aria-label={parts.label+', '+parts.date+', '+parts.weekday} aria-pressed={date===d} onClick={()=>update('date',d)}><span className="date-caption">{parts.label}</span><span className="date-value">{parts.date}</span><span className="date-weekday">{parts.weekday}</span></button>;})}</div>
  <div role="group" aria-label="Định dạng chiếu"><strong>Định dạng</strong>{['',...formats].map(f=><button key={f} aria-pressed={f===format} onClick={()=>update('format',f)}>{f||'Tất cả'}</button>)}</div>
  <div className="time-slot-filter"><label htmlFor={`time-slot-${movieId||'all'}`}>Khung giờ</label><select id={`time-slot-${movieId||'all'}`} value={timeSlot} onChange={e=>update('timeSlot',e.target.value)}>{timeSlots.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></div></div>
  <QueryState query={result}>{sections.map(list=>{
   const first=list[0];
   return <article className="cinema-sessions" key={byMovie?first.movieId:first.cinemaId}>
    <h3>{byMovie?first.movie.title:cinemaHeading(first)}</h3>
    {!byMovie&&cinemaAddress(first)}
    {movieId?<ShowtimeButtons sessions={list}/>:groupSessions(list,byMovie?'cinemaId':'movieId').map(group=>{
     const session=group[0];
     return <section className="movie-showtime-group" key={byMovie?session.cinemaId:session.movieId}>
      <h4>{byMovie?cinemaHeading(session):session.movie.title}</h4>
      {byMovie&&cinemaAddress(session)}
      <ShowtimeButtons sessions={group}/>
     </section>;
    })}
   </article>;
  })}
   {!sessions.length&&<p role="status">Chưa có lịch chiếu phù hợp. Hãy đổi bộ lọc.</p>}
   <Pagination meta={result.data?.meta} onPage={value=>update('page',value)}/>
  </QueryState></QueryState>
 </section>;
}
