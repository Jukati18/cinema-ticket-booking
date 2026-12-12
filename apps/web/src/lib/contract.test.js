import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequester, ApiError } from './http';
import { mockTransport, fixtureId } from '../mocks/contract';
import { cinemaApi } from './cinema-api';
import { bookingSession } from './booking-session';
import { showtimes } from '../mocks/cinema';
import { bookingShowtime } from './booking-dto';

const raw=createRequester(mockTransport);
const showId=fixtureId(showtimes[0].id);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
beforeEach(()=>{sessionStorage.clear();bookingSession.clear();});

it('restores the guest booking token after an API checkout page reload', () => {
  bookingSession.rememberHold({ id: 'hold' }, 'guest-token');
  bookingSession.linkBooking('hold', 'booking', { persist: true });

  bookingSession.clear();

  expect(bookingSession.token('booking')).toBe('guest-token');
});
it('renders the flat booking snapshot from conventions without nested movie/cinema objects',()=>{
 const view=bookingShowtime({id:'id',movieTitle:'Phim mẫu',cinemaName:'Rạp mẫu',screenName:'Phòng 1',format:'IMAX',startTime:'2026-12-20T12:30:00.000Z'});
 expect(view).toMatchObject({movie:{title:'Phim mẫu'},cinemaName:'Rạp mẫu',roomName:'Phòng 1',startsAt:'2026-12-20T12:30:00.000Z'});
});
describe('catalog v1 contract',()=>{
 it('returns the cinema address and city in the showtime detail',async()=>{
  const {data:show}=await raw('/showtimes/'+showId);
  const {data:cinemas}=await raw('/cinemas');
  const cinema=cinemas.find(item=>item.id===show.cinema.id);
  expect(show.cinema).toMatchObject({name:cinema.name,address:cinema.address,city:cinema.city});
  expect(show.cinema.address).toEqual(expect.any(String));
  expect(show.cinema.city).toEqual(expect.any(String));
 });
 it('returns UUID DTOs, UTC timestamps and metadata rather than legacy arrays',async()=>{
  const movies=await raw('/movies?page=1&pageSize=5');expect(movies.data).toHaveLength(5);expect(movies.meta).toMatchObject({page:1,pageSize:5,totalItems:10,totalPages:2});expect(movies.data[0].id).toMatch(uuid);
  const shows=await raw('/showtimes?pageSize=3');expect(shows.data[0]).toMatchObject({startTime:expect.stringMatching(/Z$/),movie:{id:expect.stringMatching(uuid)},cinema:{id:expect.stringMatching(uuid)},auditorium:{id:expect.stringMatching(uuid)}});expect(shows.data[0]).not.toHaveProperty('startsAt');
 });
 it('applies a Vietnamese date, format and time slot together before pagination',async()=>{
  const first=(await raw('/showtimes?pageSize=1')).data[0];const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(first.startTime));
  const result=await raw(`/showtimes?cinemaId=${first.cinema.id}&date=${date}&format=2D&timeSlot=evening&pageSize=3`);
  expect(result.meta.totalItems).toBeGreaterThan(3);expect(result.data).toHaveLength(3);
  for(const s of result.data){expect(s.cinema.id).toBe(first.cinema.id);expect(s.format).toBe('2D');const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',hourCycle:'h23'}).format(new Date(s.startTime)));expect(hour).toBeGreaterThanOrEqual(17);expect(hour).toBeLessThan(22);}
 });
 it('filters by release status and keeps catalog visibility separate', async()=>{
  const response=await raw('/movies?releaseStatus=coming_soon&pageSize=1');
  expect(response.data).toHaveLength(1);
  const [movie]=response.data;
  expect(movie.releaseStatus).toBe('coming_soon');
  expect((await raw('/movies/'+movie.id)).data).toMatchObject({status:'active',releaseStatus:'coming_soon'});
  await expect(raw('/movies?releaseStatus=inactive')).rejects.toMatchObject({code:'INVALID_QUERY'});
 });
 it('rejects invalid filter and page size values with contract errors',async()=>{
  await expect(raw('/showtimes?timeSlot=invalid')).rejects.toMatchObject({code:'INVALID_QUERY'});
  await expect(raw('/movies?pageSize=101')).rejects.toMatchObject({code:'VALIDATION_ERROR'});
  await expect(raw('/movies?q=a')).rejects.toMatchObject({code:'VALIDATION_ERROR'});
  await expect(raw('/showtimes?status=invalid')).rejects.toMatchObject({code:'INVALID_QUERY'});
 });
});
describe('HTTP and owner credentials',()=>{
 it('uses /api/v1 once, retains meta and handles 204',async()=>{
  const transport=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({data:[],meta:{page:1}}))).mockResolvedValueOnce(new Response(null,{status:204}));
  const request=createRequester(transport,'http://api.test/api/v1/');expect(await request('/movies')).toEqual({data:[],meta:{page:1}});expect(transport.mock.calls[0][0]).toBe('http://api.test/api/v1/movies');expect(await request('/holds/x',{method:'DELETE'})).toBeNull();
 });
 it('never renders server or validation detail messages and retains requestId',async()=>{
  const request=createRequester(async()=>new Response(JSON.stringify({error:{code:'VALIDATION_ERROR',message:'SQL secret',details:[{field:'contact.email',message:'<secret>',code:'invalid'}],requestId:'trace-id'}}),{status:400}));
  try{await request('/bookings');throw new Error('expected rejection');}catch(error){expect(error).toBeInstanceOf(ApiError);expect(error.message).not.toContain('SQL');expect(error.fieldErrors.email).not.toContain('secret');expect(error.requestId).toBe('trace-id');}
 });
 it('rejects missing/wrong guest tokens without revealing the resource',async()=>{
  await expect(raw('/bookings/unknown')).rejects.toMatchObject({code:'NOT_FOUND',status:404});
 });
 it('uses the same request path and enforces ownership/idempotent payment retries',async()=>{
  const map=await cinemaApi.getSeats(showId);expect(map.seats[0].apiId).toMatch(uuid);
  const hold=await cinemaApi.createHold({showtimeId:showId,seatIds:['A1']});
  const token=bookingSession.token(hold.id);expect(token).toMatch(/^bk_/);expect(JSON.stringify(hold)).not.toContain(token);expect(sessionStorage.getItem('cinema-demo-db-v2')).not.toContain(token);
  const booking=await cinemaApi.createBooking({holdId:hold.id,contact:{fullName:'Test User',email:'test@example.com',phone:'09012345678'},paymentMethod:'card'});
  expect(booking.paymentMethod).toBe('card');
  expect(booking.reference).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
  expect(bookingSession.token(booking.id)).toBe(token);
  await expect(raw(`/bookings/${booking.id}`,{headers:{'X-Booking-Token':'wrong'}})).rejects.toMatchObject({code:'NOT_FOUND'});
  const first=await cinemaApi.startPayment(booking.id,'card');const repeated=await cinemaApi.startPayment(booking.id,'card');expect(repeated.paymentId).toBe(first.paymentId);expect(first).toMatchObject({status:'pending',method:'mock_card',totalAmount:75000});
  await cinemaApi.completePayment(booking.id,false);expect(await cinemaApi.getBooking(booking.id)).toMatchObject({status:'pending',paymentStatus:'failed'});
  const retry=await cinemaApi.startPayment(booking.id,'card',{retry:true});expect(retry.paymentId).not.toBe(first.paymentId);
  await cinemaApi.completePayment(booking.id,true);expect(await cinemaApi.getBooking(booking.id)).toMatchObject({status:'confirmed',paymentStatus:'succeeded'});
  expect(bookingSession.token(booking.id)).toBeUndefined();
  const owner=await raw(`/bookings/${booking.id}`,{headers:{'X-Booking-Token':token}});
  expect(owner.data.tickets[0]).toMatchObject({status:'issued',qrToken:expect.any(String)});
  const lookup={reference:booking.reference,email:'test@example.com'};
  expect((await cinemaApi.lookupBooking(lookup)).tickets[0]).not.toHaveProperty('qrToken');
  const key=crypto.randomUUID();
  const cancelled=await cinemaApi.cancelGuestBooking(lookup,key);
  expect(cancelled).toMatchObject({status:'cancelled',refundStatus:'succeeded',refundedAmount:75000});
  expect(await cinemaApi.cancelGuestBooking(lookup,key)).toEqual(cancelled);
 }, 10000);
 it('sends one UUID per couple seat and enforces the eight-person capacity', async()=>{
  const map=await cinemaApi.getSeats(showId);
  const pairs=map.seats.filter(seat=>seat.type==='couple');
  await expect(cinemaApi.createHold({showtimeId:showId,seatIds:pairs.slice(0,5).map(seat=>seat.id)})).rejects.toMatchObject({code:'SEAT_LIMIT_EXCEEDED',status:422});
  const [pair]=pairs;
  const hold=await cinemaApi.createHold({showtimeId:showId,seatIds:[pair.id]});
  expect(hold.seats).toMatchObject([{id:pair.apiId,capacity:2,priceAmount:220000}]);
  expect(hold.seats).toHaveLength(1);
  const response=await raw(`/holds/${hold.id}`,{headers:{'X-Booking-Token':bookingSession.token(hold.id)}});
  expect(response.data.totalCapacity).toBe(2);
 });
 it('recovers an active hold after losing in-memory state',async()=>{
  await cinemaApi.getSeats(showId);const hold=await cinemaApi.createHold({showtimeId:showId,seatIds:['A2']});bookingSession.clear();await expect(cinemaApi.getHold(hold.id)).resolves.toMatchObject({id:hold.id,seatIds:['A2']});
 });
 it('clears the tab token when the API rejects recovery of an expired hold',async()=>{
  await cinemaApi.getSeats(showId);
  const hold=await cinemaApi.createHold({showtimeId:showId,seatIds:['A2']});
  bookingSession.clear();
  expect(bookingSession.token(hold.id)).toBeTruthy();
  const clock=vi.spyOn(Date,'now').mockReturnValue(Date.parse(hold.expiresAt)+1);
  try {
   await expect(cinemaApi.getHold(hold.id)).rejects.toMatchObject({code:'HOLD_EXPIRED',status:409});
   expect(bookingSession.token(hold.id)).toBeUndefined();
  } finally {
   clock.mockRestore();
  }
 });
});
