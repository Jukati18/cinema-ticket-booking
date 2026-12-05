import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { cinemaApi } from '../../lib/cinema-api';

export const BOOKING_POLL_INTERVAL=2000;
export const BOOKING_POLL_LIMIT=30000;
export function isAwaitingPayment(booking){return booking?.status==='pending'&&!['succeeded','failed'].includes(booking?.paymentStatus);}
export function shouldPollBooking(booking,elapsed){return (!booking||isAwaitingPayment(booking))&&elapsed<BOOKING_POLL_LIMIT;}

export function useBookingStatus(id,{enabled=true}={}){
 const started=useRef(Date.now());const [timedOut,setTimedOut]=useState(false);const [attempt,setAttempt]=useState(0);
 useEffect(()=>{started.current=Date.now();setTimedOut(false);const timer=setTimeout(()=>setTimedOut(true),BOOKING_POLL_LIMIT);return()=>clearTimeout(timer);},[id,attempt]);
 const query=useQuery({queryKey:['booking',id],enabled,queryFn:({signal})=>cinemaApi.getBooking(id,signal),retry:false,refetchOnWindowFocus:false,refetchOnReconnect:false,
  refetchInterval:q=>!timedOut&&!q.state.error&&shouldPollBooking(q.state.data,Date.now()-started.current)?BOOKING_POLL_INTERVAL:false});
 async function checkAgain(){started.current=Date.now();setTimedOut(false);setAttempt(value=>value+1);return query.refetch();}
 return {...query,timedOut:timedOut&&isAwaitingPayment(query.data),checkAgain};
}
