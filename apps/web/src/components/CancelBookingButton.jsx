import { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { accountApi } from '../lib/account-api';
import { errorText } from '../lib/api-errors';
import { Button } from './ui/button';

export default function CancelBookingButton({ bookingId, status, startsAt }) {
  const key = useRef(null);
  const client = useQueryClient();
  const cancellation = useMutation({
    mutationFn: () => {
      key.current ??= crypto.randomUUID();
      return accountApi.cancelBooking(bookingId, key.current);
    },
    async onSuccess(update) {
      client.setQueryData(['booking', bookingId], current => current && { ...current, ...update });
      await Promise.all([
        client.invalidateQueries({ queryKey: ['booking-history'] }),
        client.invalidateQueries({ queryKey: ['booking', bookingId] }),
      ]);
    },
  });
  if (status !== 'confirmed' || !(Date.parse(startsAt) - Date.now() > 120 * 60_000) || cancellation.isSuccess) return null;

  return <div>
    <Button type="button" variant="outline" disabled={cancellation.isPending} onClick={() => {
      if (window.confirm('Bạn xác nhận hủy vé này?')) cancellation.mutate();
    }}>
      {cancellation.isPending ? 'Đang hủy vé…' : 'Hủy vé'}
    </Button>
    {cancellation.isError && <p role="alert">{errorText(cancellation.error)}</p>}
  </div>;
}
