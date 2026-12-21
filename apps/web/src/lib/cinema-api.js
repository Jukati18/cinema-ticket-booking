import { referenceMetadata } from '@cinema/shared/movie-metadata';
import { ApiError, createRequester } from './http';
import { bookingSession } from './booking-session';
import { accountAccessToken, authenticatedRequest } from './account-api';
import { bookingShowtime } from './booking-dto';
export const isMock=import.meta.env.MODE==='test' && !import.meta.env.PROD;
const read=createRequester(isMock
 ? (...args) => import('../mocks/contract').then(({ mockTransport }) => mockTransport(...args))
 : undefined);
const enc=encodeURIComponent;
const query=params=>new URLSearchParams(Object.entries(params||{}).filter(([,v])=>v!==undefined&&v!==null&&v!=='')).toString();
const movieView=movie=>({
 // Older API deployments omit the reference catalog's credits.
 ...movie,
 ...Object.fromEntries(Object.entries(referenceMetadata(movie)).filter(([key]) =>
   ['trailerUrl', 'durationMinutes', 'synopsis'].includes(key) || movie[key] == null)),
 ageRating:movie.ageClassification??movie.ageRating,
 genres:(movie.cinestarGenres??referenceMetadata(movie).cinestarGenres??movie.genres??[]).map(genre=>typeof genre==='string'?genre:genre.name),
});
const showView=s=>({...s,movie:movieView(s.movie),movieId:s.movie.id,cinemaId:s.cinema.id,cinemaName:s.cinema.name,roomId:s.auditorium.id,roomName:s.auditorium.name,startsAt:s.startTime});
const comboView=c=>({...c,id:c.comboId||c.id,price:c.unitAmount??c.priceAmount,image:c.imageUrl});
const terminal=new Map();
const showsById=new Map();
const failedPayments=new Set();
function bookingView(b){
 const draft=bookingSession.draft(b.id)||{};
 const showtime=bookingShowtime(b.showtime,draft.showtime||showsById.get(b.showtime.id));
 const view={...b,reference:b.bookingCode,status:b.status==='pending_payment'?'pending':b.status,paymentStatus:b.payment?.status||'pending',seatIds:b.seats.map(s=>s.label),combos:b.combos.map(comboView),
  showtime,movie:showtime.movie,expiresAt:b.paymentDueAt,paymentMethod:draft.paymentMethod||b.demo?.paymentMethod||(b.payment?.method==='mock_wallet'?'momo':'card'),scenario:b.demo?.scenario||draft.scenario,
  discountAmount:b.demo?.discountAmount||0,promoCode:b.demo?.promoCode||'',subtotalAmount:b.demo?.subtotalAmount??b.totalAmount};
 if(view.paymentStatus==='failed')failedPayments.add(b.id);
 if(b.id&&isMock&&['confirmed','cancelled','expired'].includes(view.status)){terminal.set(b.id,view);bookingSession.forget(b.id);}
 return view;
}
function owned(path,id,options={}){
 const token=bookingSession.token(id);
 if(token)return read(path,{...options,headers:{...options.headers,'X-Booking-Token':token}});
 if(isMock)throw new ApiError('NOT_FOUND');
 return authenticatedRequest(read,path,options);
}
async function asVisitor(path,options){
 if(isMock||!await accountAccessToken({optional:true}))return read(path,options);
 return authenticatedRequest(read,path,options);
}
async function page(path,params,signal){return read(`${path}?${query(params)}`,{signal});}
async function all(path,params={},signal){
 const first=await page(path,{...params,page:1,pageSize:100},signal);
 if(!first.meta)throw new ApiError('INVALID_RESPONSE');
 const pages=await Promise.all(Array.from({length:Math.max(0,first.meta.totalPages-1)},(_,i)=>page(path,{...params,page:i+2,pageSize:100},signal)));
 return [...first.data,...pages.flatMap(p=>p.data)];
}
export const cinemaApi={
 async getMoviePage(params={},signal){const response=await page('/movies',params,signal);return {...response,data:response.data.map(movieView)};},
 async getShowtimePage(params={},signal){const response=await page('/showtimes',params,signal);return {...response,data:response.data.map(showView)};},
 async getMovies(){return (await all('/movies')).map(movieView);},
 async getMovie(id,signal){return movieView((await read(`/movies/${enc(id)}`,{signal})).data);},
 async getCinemas(){return all('/cinemas');},
 async getCombos(){return (await all('/combos')).map(comboView);},
 async getShowtimes(movieId,signal){return (await all('/showtimes',movieId?{movieId}:{},signal)).map(showView);},
 async getShowtime(id){const view=showView((await read(`/showtimes/${enc(id)}`)).data);showsById.set(id,view);return view;},
 async getSeats(id,signal){
  const {data}=await asVisitor(`/showtimes/${enc(id)}/seats`,{signal});
  const seats=data.seats.map(s=>({...s,id:s.label,row:s.rowLabel,number:s.seatNumber,apiId:s.id,status:s.status==='booked'?'sold':s.status,price:s.priceAmount}));
  seatMaps.set(id,seats);
  return {...data,seats};
 },
 async createHold({showtimeId,seatIds,comboItems=[],promoCode='',scenario='success'}){
  const map=seatMaps.get(showtimeId)||[];
  const ids=seatIds.map(id=>map.find(s=>s.id===id)?.apiId);if(!ids.length||ids.some(id=>!id))throw new ApiError('INVALID_SEATS');
  const showtime=await cinemaApi.getShowtime(showtimeId);
  const menu=comboItems.length?await cinemaApi.getCombos(showtime.cinemaId):[];
  const {data}=await asVisitor(`/showtimes/${enc(showtimeId)}/holds`,{method:'POST',headers:isMock?{'X-Demo-Scenario':scenario}:{},body:JSON.stringify({seatIds:ids})});
  const hold={id:data.id,showtimeId,showtime,seatIds:data.seats.map(s=>s.label),seats:data.seats,seatAmount:data.seatsAmount,expiresAt:data.expiresAt,comboItems,combos:[],promoCode,totalAmount:data.seatsAmount,subtotalAmount:data.seatsAmount,discountAmount:0};
  bookingSession.rememberHold(hold,data.bookingToken);
  hold.combos=comboItems.map(line=>({...menu.find(c=>c.id===line.comboId),quantity:line.quantity}));
  hold.subtotalAmount=hold.seatAmount+hold.combos.reduce((sum,c)=>sum+c.price*c.quantity,0);hold.discountAmount=isMock&&promoCode==='GIAM20K'?Math.min(20000,hold.subtotalAmount):0;hold.totalAmount=hold.subtotalAmount-hold.discountAmount;
  bookingSession.saveHold(hold);
  return hold;
 },
 async getHold(id){
  const hold=bookingSession.hold(id);
  if(hold){
   if(Date.parse(hold.expiresAt)>Date.now())return {...hold};
   bookingSession.forget(id);
   throw new ApiError('HOLD_EXPIRED');
  }
  if(!bookingSession.token(id)&&(isMock||!await accountAccessToken({optional:true})))throw new ApiError('HOLD_EXPIRED');
  let data;
  try {
   ({data}=await owned(`/holds/${enc(id)}`,id));
  } catch(error) {
   if(error.code==='HOLD_EXPIRED'||error.status===404)bookingSession.forget(id);
   throw error;
  }
  if(data.status!=='active'||!(Date.parse(data.expiresAt)>Date.now())){
   bookingSession.forget(id);
   throw new ApiError('HOLD_EXPIRED');
  }
  const showtimeId=data.showtime.id;
  const showtime=await cinemaApi.getShowtime(showtimeId);
  const {comboItems=[],promoCode=''}=bookingSession.selection(id);
  const menu=comboItems.length?await cinemaApi.getCombos():[];
  const combos=comboItems.flatMap(line=>{const item=menu.find(entry=>entry.id===line.comboId);return item?[{...item,quantity:line.quantity}]:[];});
  const subtotalAmount=data.seatsAmount+combos.reduce((sum,line)=>sum+line.price*line.quantity,0);
  const discountAmount=isMock&&promoCode==='GIAM20K'?Math.min(20000,subtotalAmount):0;
  const restored={id,showtimeId,showtime,seatIds:data.seats.map(s=>s.label),seats:data.seats,seatAmount:data.seatsAmount,expiresAt:data.expiresAt,comboItems:comboItems.filter(line=>combos.some(item=>item.id===line.comboId)),combos,promoCode,subtotalAmount,discountAmount,totalAmount:subtotalAmount-discountAmount};
  bookingSession.saveHold(restored);
  return {...restored};
 },
 async updateHoldPromo(id,promoCode){const hold=await cinemaApi.getHold(id);if(!isMock||promoCode&&promoCode!=='GIAM20K')throw new ApiError('INVALID_PROMO');hold.discountAmount=promoCode?Math.min(20000,hold.subtotalAmount):0;hold.promoCode=promoCode;hold.totalAmount=hold.subtotalAmount-hold.discountAmount;bookingSession.saveHold(hold);return hold;},
 async releaseHold(id){if(!isMock||bookingSession.token(id))await owned(`/holds/${enc(id)}`,id,{method:'DELETE'});bookingSession.forget(id);},
 async createBooking({holdId,contact,paymentMethod,scenario}){
  const hold=await cinemaApi.getHold(holdId);
  const {data}=await owned('/bookings',holdId,{method:'POST',headers:{'Idempotency-Key':bookingSession.bookingKey(holdId),...(isMock?{'X-Demo-Scenario':scenario,'X-Demo-Promo':hold.promoCode}:{})},body:JSON.stringify({holdId,contact,combos:hold.comboItems||[]})});
  bookingSession.linkBooking(holdId,data.id,{persist:!isMock});bookingSession.draft(data.id,{paymentMethod,scenario,showtime:hold.showtime});return bookingView(data);
 },
 async startPayment(id,method,{retry=false}={}){
  const apiMethod=['card','napas'].includes(method)?'mock_card':'mock_wallet';
  if(retry&&failedPayments.has(id)){bookingSession.retryPayment(id);failedPayments.delete(id);}
  return (await owned(`/bookings/${enc(id)}/payments`,id,{method:'POST',headers:{'Idempotency-Key':bookingSession.paymentKey(id)},body:JSON.stringify({method:apiMethod})})).data;
 },
 async getBooking(id,signal){if(terminal.has(id))return terminal.get(id);return bookingView((await owned(`/bookings/${enc(id)}`,id,{signal})).data);},
 async completePayment(id,succeeded){if(!isMock)throw new ApiError('FORBIDDEN');return (await owned(`/demo/bookings/${enc(id)}/outcome`,id,{method:'POST',body:JSON.stringify({succeeded})})).data;},
 async cancelGuestBooking({reference,email},key){
  const {data}=await read('/bookings/cancellation',{method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify({bookingCode:reference,email})});
  return data;
 },
 async lookupBooking({reference,email}){
  const {data}=await read('/bookings/lookup',{method:'POST',body:JSON.stringify({bookingCode:reference,email})});
  // Lookup displays a masked snapshot without granting a new owner token.
  return bookingView(data);
 },
};
const seatMaps=new Map();

