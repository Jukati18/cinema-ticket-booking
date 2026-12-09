import { bookingConfirmationSchema } from '../schemas/notification.schema.js';
import { ApiError } from '../utils/api-error.js';
import { z } from 'zod';

const verificationSchema = z.object({
  email: z.string().email().max(254),
  url: z.string().max(4096).url().refine(url => /^https?:\/\//i.test(url)),
});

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
    sendEmailVerification: async (req, res, next) => {
      try {
        const result = verificationSchema.safeParse(req.body);
        if (!result.success) throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid verification email');
        await notificationService.sendEmailVerification(result.data);
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    },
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
