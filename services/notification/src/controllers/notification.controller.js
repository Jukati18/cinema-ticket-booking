import { bookingConfirmationSchema } from '../schemas/notification.schema.js';
import { ApiError } from '../utils/api-error.js';

function parseBody(body) {
  const result = bookingConfirmationSchema.safeParse(body);
  if (result.success) return result.data;
  const details = result.error.issues.map((issue) => ({
    field: issue.path.join('.') || 'body',
    code: issue.code,
    message: issue.message,
  }));
  throw new ApiError(400, 'VALIDATION_ERROR', 'Request body is invalid', details);
}

export function createNotificationController(notificationService) {
  return {
    sendBookingConfirmation: async (req, res, next) => {
      try {
        const payload = parseBody(req.body);
        const delivery = await notificationService.sendBookingConfirmation(payload, req.id);
        res.status(202).json({ data: delivery });
      } catch (error) {
        next(error);
      }
    },
  };
}
