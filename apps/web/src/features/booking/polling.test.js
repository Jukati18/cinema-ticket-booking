import { expect, it } from 'vitest';
import { shouldPollBooking, BOOKING_POLL_INTERVAL } from './use-booking-status';
it('polls pending payments every two seconds only within the 30 second window',()=>{
 expect(BOOKING_POLL_INTERVAL).toBe(2000);
 expect(shouldPollBooking({status:'pending',paymentStatus:'processing'},29999)).toBe(true);
 expect(shouldPollBooking({status:'pending',paymentStatus:'processing'},30000)).toBe(false);
 for(const status of ['confirmed','cancelled','expired'])expect(shouldPollBooking({status},1000)).toBe(false);
 for(const paymentStatus of ['succeeded','failed'])expect(shouldPollBooking({status:'pending',paymentStatus},1000)).toBe(false);
});
