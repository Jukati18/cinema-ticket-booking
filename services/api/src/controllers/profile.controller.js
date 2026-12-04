import { updateProfileSchema } from '@cinema/shared/auth';
import { ApiError } from '../utils/api-error.js';

function parseProfileUpdate(body) {
  const result = updateProfileSchema.safeParse(body);
  if (result.success) return result.data;
  const details = result.error.issues.map((issue) => ({
    field: issue.path.join('.') || 'body',
    code: issue.code,
    message: issue.message,
  }));
  throw new ApiError(400, 'VALIDATION_ERROR', 'Request body is invalid', details);
}

export function createProfileController(authService) {
  return {
    getProfile: async (req, res, next) => {
      try {
        const user = await authService.getProfile(req.auth.userId);
        res.json({ data: { user } });
      } catch (error) {
        next(error);
      }
    },

    updateProfile: async (req, res, next) => {
      try {
        const user = await authService.updateProfile(req.auth.userId, parseProfileUpdate(req.body));
        res.json({ data: { user } });
      } catch (error) {
        next(error);
      }
    },
  };
}
