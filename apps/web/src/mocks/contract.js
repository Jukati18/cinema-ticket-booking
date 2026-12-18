import { mockApi, movies, cinemas, showtimes } from './cinema';
import { combos } from './menu';
import { vietnamDate, vietnamTime } from '../lib/catalog-query';

import { fixtureId, fixtureLabel as internal } from './fixture-ids';
export { fixtureId } from './fixture-ids';
movies.forEach(m=>fixtureId(m.id));cinemas.forEach(c=>fixtureId(c.id));showtimes.forEach(s=>fixtureId(s.id));combos.forEach(c=>fixtureId(c.id));
const movieDTO=m=>({...m,id:fixtureId(m.id),ageClassification:m.ageRating??'P',releaseStatus:m.status,status:'active'});
const cinemaDTO=c=>({...c,id:fixtureId(c.id),formats:[...new Set(c.formats.map(formatDTO))]});
const formatDTO=f=>f.includes('IMAX')?'IMAX':f==='3D'?'3D':'2D';
const auditorium=s=>({id:fixtureId(s.roomId),name:s.roomName});
const seatDTO=(seat,showId)=>({id:fixtureId(`${showId}:seat:${seat.id}`),rowLabel:seat.row,seatNumber:seat.number,rowPosition:seat.rowPosition,columnPosition:seat.columnPosition,capacity:seat.capacity,heldByMe:false,label:seat.id,type:seat.type,priceAmount:seat.price,status:seat.status==='sold'?'booked':seat.status});
const comboDTO=c=>({id:fixtureId(c.id),name:c.name,description:c.description,priceAmount:c.price,imageUrl:c.image});
const cinemasById=new Map(cinemas.map(cinema=>[cinema.id,cinema]));
function showtimeCinema(s,detail){
 const cinema=cinemasById.get(s.cinemaId);
 const ref={id:fixtureId(cinema.id),name:cinema.name};
 return detail?{...ref,address:cinema.address,city:cinema.city}:ref;
}
const showDTO=(s,detail=false)=>({id:fixtureId(s.id),movie:movieDTO(movies.find(m=>m.id===s.movieId)),cinema:showtimeCinema(s,detail),auditorium:auditorium(s),format:formatDTO(s.format),startTime:new Date(s.startsAt).toISOString(),endTime:new Date(Date.parse(s.startsAt)+movies.find(m=>m.id===s.movieId).durationMinutes*60000).toISOString(),status:s.status,priceFromAmount:75000,availableSeats:null});
const cancellations=new Map(), ownerReadUntil=new Map(), bookingRequests=new Map();
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const serverTokens=new Map(),paymentRequests=new Map(),bookingByHold=new Map(),currentPaymentIds=new Map();
function json(data,status=200,requestId=crypto.randomUUID()){return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','X-Request-Id':requestId}});}
function fail(code,status=400,details=[]){const requestId=crypto.randomUUID();return json({error:{code,message:'Mock service rejected request',details,requestId}},status,requestId);}
function holdToken(id) { try { return sessionStorage.getItem(`cinevibe.mock-hold.${id}`); } catch { return null; } }
function authorize(id,headers){const token=serverTokens.get(id)||holdToken(id);return Boolean(token)&&headers.get('X-Booking-Token')===token;}
function saveHoldToken(id,token) { try { if(token)sessionStorage.setItem(`cinevibe.mock-hold.${id}`,token);else sessionStorage.removeItem(`cinevibe.mock-hold.${id}`); } catch { /* Demo can use memory. */ } }
function paginated(items,params){
 const page=Number(params.get('page')||1),pageSize=Number(params.get('pageSize')||20);
 if(!Number.isInteger(page)||page<1||!Number.isInteger(pageSize)||pageSize<1||pageSize>100)return fail('VALIDATION_ERROR');
 return json({data:items.slice((page-1)*pageSize,page*pageSize),meta:{page,pageSize,totalItems:items.length,totalPages:Math.ceil(items.length/pageSize)}});
}
async function bookingDTO(id,masked=false){
 const b=await mockApi.getBooking(id),s=showtimes.find(s=>s.id===b.showtimeId),map=await mockApi.getSeats(b.showtimeId);
 const contact=masked?{fullName:'Khách ***',email:b.contact.email.replace(/^(.).+(@.*)$/,'$1***$2'),phone:b.contact.phone.slice(0,3)+'****'+b.contact.phone.slice(-3)}:b.contact;
 return {id:b.id,bookingCode:b.reference,status:b.status==='pending'?'pending_payment':b.status,showtime:{id:fixtureId(s.id),movieTitle:movies.find(m=>m.id===s.movieId).title,cinemaName:s.cinemaName,auditoriumName:s.roomName,format:formatDTO(s.format),startTime:new Date(s.startsAt).toISOString()},
  seats:b.seatIds.map(id=>seatDTO(map.seats.find(s=>s.id===id),b.showtimeId)),combos:(b.combos||[]).map(c=>({comboId:fixtureId(c.id),name:c.name,quantity:c.quantity,unitAmount:c.price,lineAmount:c.price*c.quantity})),
  seatsAmount:b.totalAmount-(b.combos||[]).reduce((sum,c)=>sum+c.price*c.quantity,0)+(b.discountAmount||0),combosAmount:(b.combos||[]).reduce((sum,c)=>sum+c.price*c.quantity,0),totalAmount:b.totalAmount,
  contact,payment:b.paymentStatus==='pending'?null:{id:currentPaymentIds.get(b.id),method:b.paymentMethod==='card'?'mock_card':'mock_wallet',status:b.paymentStatus==='processing'?'pending':b.paymentStatus,failureCode:b.paymentStatus==='failed'?'PAYMENT_FAILED':null},paymentDueAt:b.expiresAt,createdAt:b.createdAt,paidAt:b.paidAt??null,cancelledAt:b.cancelledAt??null,refundStatus:b.refundStatus??'none',refundedAmount:b.refundedAmount??0,
  tickets:['confirmed','cancelled'].includes(b.status)?b.seatIds.map(label=>({id:fixtureId(`ticket:${b.id}:${label}`),ticketCode:`TK-${b.id.slice(0,8)}-${label}`,seatLabel:label,...(masked?{}:{qrToken:fixtureId(`qr:${b.id}:${label}`),issuedAt:b.paidAt??b.createdAt,checkedInAt:null}),status:b.status==='cancelled'?'cancelled':'issued'})):[],
  // Explicit demo extensions, outside the current v1 proposal.
  demo:{paymentMethod:b.paymentMethod,scenario:b.scenario,discountAmount:b.discountAmount,promoCode:b.promoCode,subtotalAmount:b.subtotalAmount}};
}

export async function mockTransport(url,options={}){
 const u=new URL(url,'http://localhost'),path=u.pathname.replace(/^\/api\/v1/,'');const method=options.method||'GET';const headers=new Headers(options.headers);const body=options.body?JSON.parse(options.body):{};const params=u.searchParams;
 if(!u.pathname.startsWith('/api/v1/'))return fail('NOT_FOUND',404);
 options.signal?.throwIfAborted();
 try{
  let match;
  if(method==='GET'&&path==='/movies'){
   const q=(params.get('q')||'').toLocaleLowerCase('vi');let list=movies.filter(m=>m.title.toLocaleLowerCase('vi').includes(q));
   if(q&&q.length<2)return fail('VALIDATION_ERROR');
   if(params.get('releaseStatus')&&!['now_showing','coming_soon'].includes(params.get('releaseStatus')))return fail('INVALID_QUERY');
   if(params.get('releaseStatus'))list=list.filter(m=>m.status===params.get('releaseStatus'));
   return paginated(list.map(movieDTO),params);
  }
  if(method==='GET'&&(match=path.match(/^\/movies\/([^/]+)$/))){const m=movies.find(m=>m.id===internal(match[1]));return m?json({data:movieDTO(m)}):fail('NOT_FOUND',404);}
  if(method==='GET'&&path==='/cinemas')return paginated(cinemas.map(cinemaDTO),params);
  if(method==='GET'&&path==='/showtimes'){
   const slot=params.get('timeSlot')||'',formats=(params.get('format')||'').split(',').filter(Boolean);
   const date=params.get('date');if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(`${date}T00:00:00Z`))||new Date(`${date}T00:00:00Z`).toISOString().slice(0,10)!==date))return fail('VALIDATION_ERROR');
   if(params.get('status')&&!['on_sale','started','completed'].includes(params.get('status')))return fail('INVALID_QUERY');
   if(slot&&!['morning','afternoon','evening','night'].includes(slot)||formats.some(f=>!['2D','3D','IMAX'].includes(f)))return fail('INVALID_QUERY');
   const sort=params.get('sort')||'startTime';if(sort.split(',').some(s=>!['startTime','priceFrom'].includes(s.replace(/^-/,''))))return fail('INVALID_QUERY');
   let list=showtimes.filter(s=>(!params.get('movieId')||s.movieId===internal(params.get('movieId')))&&(!params.get('cinemaId')||s.cinemaId===internal(params.get('cinemaId')))&&(!params.get('date')||vietnamDate(s.startsAt)===params.get('date'))&&(!formats.length||formats.includes(formatDTO(s.format)))&&s.status===(params.get('status')||'on_sale'));
   if(slot)list=list.filter(s=>{const h=Number(vietnamTime(s.startsAt).slice(0,2));return (h<12?'morning':h<17?'afternoon':h<22?'evening':'night')===slot;});
   list=list.map(s=>showDTO(s));for(const key of sort.split(',').reverse()){const desc=key.startsWith('-'),field=key.replace(/^-/,'')==='priceFrom'?'priceFromAmount':'startTime';list.sort((a,b)=>(a[field]<b[field]?-1:a[field]>b[field]?1:0)*(desc?-1:1));}
   return paginated(list,params);
  }
  if(method==='GET'&&(match=path.match(/^\/showtimes\/([^/]+)$/))){const s=showtimes.find(s=>s.id===internal(match[1]));if(!s)return fail('NOT_FOUND',404);const map=await mockApi.getSeats(s.id);const seatPrices=[...new Map(map.seats.map(seat=>[seat.type,{seatType:seat.type,priceAmount:seat.price}])).values()];return json({data:{...showDTO(s,true),seatPrices,totalSeats:map.seats.length,availableSeats:map.seats.filter(seat=>seat.status==='available').length}});}
  if(method==='GET'&&(match=path.match(/^\/showtimes\/([^/]+)\/seats$/))){
   const id=internal(match[1]),map=await mockApi.getSeats(id);return json({data:{showtimeId:fixtureId(id),showtimeStatus:showtimes.find(s=>s.id===id).status,auditorium:auditorium(showtimes.find(s=>s.id===id)),rows:map.layout.rows,columns:map.layout.columns,seats:map.seats.map(s=>seatDTO(s,id)),layout:map.layout}});
  }
  if(method==='GET'&&path==='/combos')return paginated(combos.map(comboDTO),params);
  if(method==='POST'&&(match=path.match(/^\/showtimes\/([^/]+)\/holds$/))){
   if(!Array.isArray(body.seatIds)||!body.seatIds.length)return fail('VALIDATION_ERROR');
   if(body.seatIds.length>8)return fail('SEAT_LIMIT_EXCEEDED',422);
   const showId=internal(match[1]);const map=await mockApi.getSeats(showId);map.seats.forEach(s=>fixtureId(`${showId}:seat:${s.id}`));
   const ids=[...new Set(body.seatIds)].map(id=>map.seats.find(seat=>fixtureId(`${showId}:seat:${seat.id}`)===id)?.id);
   if(ids.some(id=>!id))return fail('SEAT_NOT_SELECTABLE',422);
   const hold=await mockApi.createHold({showtimeId:showId,seatIds:ids,scenario:headers.get('X-Demo-Scenario')||'success'});
   const token='bk_'+crypto.randomUUID()+crypto.randomUUID();serverTokens.set(hold.id,token);saveHoldToken(hold.id,token);
   return json({data:{id:hold.id,showtimeId:match[1],status:'active',totalCapacity:hold.totalCapacity,bookingToken:token,seats:ids.map(id=>seatDTO(map.seats.find(s=>s.id===id),showId)),seatsAmount:hold.seatAmount,createdAt:new Date().toISOString(),expiresAt:hold.expiresAt}},201);
  }
  if(method==='GET'&&(match=path.match(/^\/holds\/([^/]+)$/))){
   const id=match[1];if(!authorize(id,headers))return fail('NOT_FOUND',404);
   const hold=await mockApi.getHold(id),show=showtimes.find(s=>s.id===hold.showtimeId),map=await mockApi.getSeats(hold.showtimeId);
   return json({data:{id,status:'active',showtime:{id:fixtureId(show.id),movieTitle:movies.find(m=>m.id===show.movieId).title,cinemaName:show.cinemaName,auditoriumName:show.roomName,format:formatDTO(show.format),startTime:new Date(show.startsAt).toISOString()},totalCapacity:hold.totalCapacity,seats:hold.seatIds.map(label=>seatDTO(map.seats.find(s=>s.id===label),hold.showtimeId)),seatsAmount:hold.seatAmount,createdAt:hold.createdAt,expiresAt:hold.expiresAt}});
  }
  if(method==='DELETE'&&(match=path.match(/^\/holds\/([^/]+)$/))){if(!authorize(match[1],headers))return fail('NOT_FOUND',404);await mockApi.releaseHold(match[1]);serverTokens.delete(match[1]);saveHoldToken(match[1]);return new Response(null,{status:204});}
  if(method==='POST'&&path==='/bookings'){
   if(!authorize(bookingByHold.get(body.holdId)||body.holdId,headers))return fail('NOT_FOUND',404);
   const key=headers.get('Idempotency-Key');
   if(!uuid.test(key||''))return fail('VALIDATION_ERROR');
   const previous=bookingRequests.get(body.holdId);
   if(previous&&previous.key!==key)return fail('HOLD_ALREADY_USED',409);
   if(previous&&previous.payload!==JSON.stringify(body))return fail('IDEMPOTENCY_KEY_CONFLICT',422);
   const errors=[];for(const field of ['fullName','email','phone'])if(!body.contact?.[field]||field==='phone'&&!/^0[0-9]{9,10}$/.test(body.contact[field])||field==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.contact[field]))errors.push({field:`contact.${field}`,code:'invalid',message:'Invalid contact value'});
   if(errors.length)return fail('VALIDATION_ERROR',400,errors);
   let id=bookingByHold.get(body.holdId);
   if(!id){
    await mockApi.setHoldCombos(body.holdId,(body.combos||[]).map(c=>({comboId:internal(c.comboId),quantity:c.quantity})),headers.get('X-Demo-Promo')||'');
    const b=await mockApi.createBooking({holdId:body.holdId,contact:body.contact,idempotencyKey:body.holdId,manualPayment:true,scenario:headers.get('X-Demo-Scenario')||'success'});id=b.id;bookingRequests.set(body.holdId,{key,payload:JSON.stringify(body)});bookingByHold.set(body.holdId,id);serverTokens.set(id,headers.get('X-Booking-Token'));ownerReadUntil.set(id,Date.parse((await mockApi.getHold(body.holdId)).createdAt)+30*60_000);saveHoldToken(body.holdId);serverTokens.delete(body.holdId);
   }
   return json({data:await bookingDTO(id)},201);
  }
  if(method==='POST'&&path==='/bookings/cancellation'){
   const key=headers.get('Idempotency-Key');
   if(!key||!/^\w{8}(-\w{4}){3}-\w{12}$/.test(key))return fail('VALIDATION_ERROR');
   const previous=cancellations.get(key);
   if(previous)return previous.bookingCode===body.bookingCode&&previous.email===body.email?json({data:previous.result}):fail('IDEMPOTENCY_KEY_CONFLICT',422);
   const result=await mockApi.cancelGuestBooking(body);
   cancellations.set(key,{bookingCode:body.bookingCode,email:body.email,result});
   return json({data:result});
  }
  if(method==='POST'&&path==='/bookings/lookup'){
   const found=await mockApi.lookupBookingByEmail(body);const dto=await bookingDTO(found.id,true);
   if(!['confirmed','cancelled'].includes(dto.status))return fail('NOT_FOUND',404);
   const {bookingCode,status,showtime,seats,combos,totalAmount,contact,refundStatus,refundedAmount,tickets,paidAt,cancelledAt}=dto;
   return json({data:{bookingCode,status,showtime,seats,combos,totalAmount,contact,refundStatus,refundedAmount,tickets,paidAt,cancelledAt,canCancel:status==='confirmed'&&Date.parse(showtime.startTime)-Date.now()>=7200000}});
  }
  if(method==='POST'&&(match=path.match(/^\/bookings\/([^/]+)\/payments$/))){
   const id=match[1];if(!authorize(id,headers))return fail('NOT_FOUND',404);
   const key=headers.get('Idempotency-Key');if(!key||!/^\w{8}(-\w{4}){3}-\w{12}$/.test(key))return fail('VALIDATION_ERROR');
   const old=paymentRequests.get(`${id}:${key}`);if(old){if(old.method!==body.method)return fail('IDEMPOTENCY_KEY_CONFLICT',422);return json({data:old.result},202);}
   const b=await mockApi.getBooking(id);if(b.status==='confirmed')return fail('BOOKING_ALREADY_PAID',409);if(b.status==='expired')return fail('HOLD_EXPIRED',409);if(b.paymentStatus==='processing')return fail('PAYMENT_IN_PROGRESS',409);
   const methodMap={mock_card:'card',mock_wallet:'wallet'};
   if(!methodMap[body.method])return fail('INVALID_PAYMENT_METHOD',422);
   await mockApi.startPayment(id,methodMap[body.method]);
   const result={paymentId:crypto.randomUUID(),bookingId:id,method:body.method,status:'pending',totalAmount:b.totalAmount,expiresAt:b.expiresAt,instructions:null};currentPaymentIds.set(id,result.paymentId);paymentRequests.set(`${id}:${key}`,{method:body.method,result});return json({data:result},202);
  }
  if(method==='GET'&&(match=path.match(/^\/bookings\/([^/]+)$/))){
   const id=match[1];if(!authorize(id,headers))return fail('NOT_FOUND',404);const data=await bookingDTO(id);
   if(['confirmed','cancelled','expired'].includes(data.status)&&Date.now()>=ownerReadUntil.get(id)){serverTokens.delete(id);return fail('NOT_FOUND',404);}
   return json({data});
  }
  if(method==='POST'&&(match=path.match(/^\/demo\/bookings\/([^/]+)\/outcome$/))){if(!authorize(match[1],headers))return fail('NOT_FOUND',404);if((await mockApi.getBooking(match[1])).status!=='pending')return fail('BOOKING_ALREADY_PAID',409);await mockApi.completePayment(match[1],body.succeeded);return json({data:{id:match[1]}});}
  return fail('NOT_FOUND',404);
 }catch(error){return fail(error.code||'INTERNAL_ERROR',['HOLD_EXPIRED','SEAT_ALREADY_HELD'].includes(error.code)?409:error.code==='NOT_FOUND'?404:422);}
}