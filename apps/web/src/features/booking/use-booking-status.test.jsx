import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { useBookingStatus } from './use-booking-status';
import { cinemaApi } from '../../lib/cinema-api';
vi.mock('../../lib/cinema-api',()=>({cinemaApi:{getBooking:vi.fn()}}));
afterEach(()=>{vi.useRealTimers();vi.clearAllMocks();});
function setup(){
 const client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}});
 return renderHook(()=>useBookingStatus('test-booking'),{wrapper:({children})=><QueryClientProvider client={client}>{children}</QueryClientProvider>});
}
it('stops real query polling after 30 seconds and starts a bounded explicit recheck',async()=>{
 vi.useFakeTimers();cinemaApi.getBooking.mockResolvedValue({id:'test-booking',status:'pending',paymentStatus:'processing'});
 const {result,unmount}=setup();await act(async()=>{await vi.advanceTimersByTimeAsync(1);});
 const first=cinemaApi.getBooking.mock.calls.length;expect(first).toBe(1);
 await act(async()=>{await vi.advanceTimersByTimeAsync(1999);});expect(cinemaApi.getBooking.mock.calls.length).toBeGreaterThan(first);
 for(let i=0;i<15;i++)await act(async()=>{await vi.advanceTimersByTimeAsync(2000);});
 expect(result.current.timedOut).toBe(true);const stopped=cinemaApi.getBooking.mock.calls.length;
 await act(async()=>{await vi.advanceTimersByTimeAsync(60000);});expect(cinemaApi.getBooking).toHaveBeenCalledTimes(stopped);
 await act(async()=>{await result.current.checkAgain();await vi.advanceTimersByTimeAsync(1);});expect(result.current.timedOut).toBe(false);
 for(let i=0;i<16;i++)await act(async()=>{await vi.advanceTimersByTimeAsync(2000);});expect(result.current.timedOut).toBe(true);unmount();
});
it('does not continue polling after a failed payment while the booking is still pending',async()=>{
 vi.useFakeTimers();cinemaApi.getBooking.mockResolvedValue({status:'pending',paymentStatus:'failed'});const {unmount}=setup();
 await act(async()=>{await vi.advanceTimersByTimeAsync(1);});await act(async()=>{await vi.advanceTimersByTimeAsync(10000);});expect(cinemaApi.getBooking).toHaveBeenCalledTimes(1);unmount();
});
