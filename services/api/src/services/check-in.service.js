import { ApiError } from '../utils/api-error.js';

const CHECK_IN_LEAD_MS = 30 * 60 * 1000;

export function isCheckInOpen({ startsAt, endsAt }, now) {
  return now.getTime() >= new Date(startsAt).getTime() - CHECK_IN_LEAD_MS &&
    now.getTime() < new Date(endsAt).getTime();
}

function ticketNotFound() {
  return new ApiError(404, 'NOT_FOUND', 'Requested resource was not found');
}

function ticketAlreadyUsed() {
  return new ApiError(422, 'TICKET_ALREADY_USED', 'Ticket has already been used or cancelled');
}

export class CheckInService {
  constructor(repository, now = () => new Date()) {
    this.repository = repository;
    this.now = now;
  }

  findTicketScope(qrToken) {
    return this.repository.findTicketScope(qrToken);
  }

  async checkIn(scope, qrToken, auth) {
    const result = await this.repository.withLockedTicket({ ...scope, qrToken }, async (ticket, booking, markUsed) => {
      if (ticket.cinemaId !== auth.cinemaId) throw ticketNotFound();
      if (ticket.status !== 'issued') throw ticketAlreadyUsed();
      if (booking.status !== 'confirmed') {
        throw new ApiError(422, 'TICKET_NOT_ELIGIBLE', 'Booking has not been confirmed');
      }

      const now = this.now();
      if (!isCheckInOpen(ticket, now)) {
        throw new ApiError(422, 'CHECK_IN_WINDOW_CLOSED', 'Check-in is outside the allowed time');
      }
      if ((await markUsed(auth.userId, now)) !== 1) throw ticketAlreadyUsed();
      return {
        ticketId: ticket.ticketId,
        bookingCode: booking.booking_code,
        seatLabel: `${ticket.rowLabel}${ticket.seatNumber}`,
        status: 'used',
        checkedInAt: now.toISOString(),
      };
    });
    if (!result) throw ticketNotFound();
    return result;
  }
}
