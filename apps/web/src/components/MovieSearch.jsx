import { useEffect, useId, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router';
import { cinemaApi } from '../lib/cinema-api';
import { changeFilters } from '../lib/catalog-query';
import { errorText } from '../lib/api-errors';

export default function MovieSearch({ english = false }){
 const [params]=useSearchParams(),navigate=useNavigate(),id=useId();
 const input=useRef(null);
 const [value,setValue]=useState(params.get('q')||''),[debounced,setDebounced]=useState(''),[open,setOpen]=useState(false),[active,setActive]=useState(-1);
 useEffect(()=>{const timer=setTimeout(()=>setDebounced(value.trim()),300);return()=>clearTimeout(timer);},[value]);
 const query=useQuery({queryKey:['movie-suggestions',debounced],queryFn:({signal})=>cinemaApi.getMoviePage({q:debounced,page:1,pageSize:10},signal),enabled:open&&debounced.length>=2&&debounced===value.trim(),retry:false});
 const items=debounced===value.trim()?query.data?.data||[]:[];
 const visible=open&&value.trim().length>=2;
 function choose(movie){setOpen(false);navigate(`/movies/${movie.id}`);}
 function submit(e){e.preventDefault();setOpen(false);navigate(`/movies?${changeFilters(params,{q:value.trim()})}`);}
 return <form className="header-search movie-search" data-expanded={visible} role="search" onSubmit={submit} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}}>
  <input ref={input} name="q" aria-label={english ? "Search movies" : "Tìm kiếm phim"} placeholder={english ? "Search movies…" : "Tìm phim…"} value={value} onChange={e=>{setValue(e.target.value);setOpen(true);setActive(-1);}} onFocus={()=>setOpen(true)} role="combobox" aria-autocomplete="list" aria-expanded={visible} aria-controls={visible?id:undefined} aria-activedescendant={visible&&items[active]?`${id}-${active}`:undefined} autoComplete="off" onKeyDown={e=>{
   if(e.key==='Escape'){e.preventDefault();setOpen(false);setActive(-1);}
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();setOpen(true);setActive(current=>items.length?(current+(e.key==='ArrowDown'?1:-1)+items.length)%items.length:-1);}
   if(e.key==='Enter'&&visible&&items[active]){e.preventDefault();choose(items[active]);}
  }}/>
  {visible && <button className="movie-search-clear" type="button"
   aria-label={english ? 'Clear search' : 'Xóa từ khóa'} onClick={() => {
    setValue('');
    setActive(-1);
    input.current?.focus();
   }}><X size={16} aria-hidden="true" /></button>}
  <button className="movie-search-submit" type="submit" aria-label={english ? 'Search' : 'Tìm kiếm'}>
   <Search size={18} aria-hidden="true" />
  </button>
  {visible&&<div className="movie-suggestions"><ul id={id} role="listbox" aria-label="Gợi ý phim">{items.map((movie,index)=><li id={`${id}-${index}`} key={movie.id} role="option" aria-selected={active===index} onMouseEnter={()=>setActive(index)} onMouseDown={e=>e.preventDefault()} onClick={()=>choose(movie)}><img src={movie.posterUrl} alt="" width="32" height="46" loading="lazy"/><span className="movie-title">{movie.title}</span></li>)}</ul>{debounced!==value.trim()||query.isPending?<p role="status">Đang tìm phim…</p>:query.isError?<p role="alert">{errorText(query.error)} <button type="button" onClick={()=>query.refetch()}>Thử lại</button></p>:!items.length?<p role="status">Không tìm thấy phim phù hợp.</p>:null}</div>}
 </form>;
}
