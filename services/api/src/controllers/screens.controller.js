import {
  createScreenSchema,
  ensureValidScreenParam,
  parseListScreensQuery,
  updateScreenSchema,
  updateScreenSeatsSchema,
} from '../schemas/screens.schema.js';
import { parseBody } from '../utils/query.js';

function isAdminOrManager(req) {
  return ['admin', 'manager'].includes(req.auth?.role);
}

export function createScreensController(screensService) {
  return {
    listScreens: async (req, res, next) => {
      try {
        const query = parseListScreensQuery(req.query);
        const payload = await screensService.listScreens({
          ...query,
          includeInactive: query.includeInactive && isAdminOrManager(req),
        });
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    getScreenById: async (req, res, next) => {
      try {
        const screenId = ensureValidScreenParam(req.params.screenId);
        const payload = await screensService.getScreenById(screenId, {
          includeInactive: isAdminOrManager(req),
        });
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    createScreen: async (req, res, next) => {
      try {
        const body = parseBody(createScreenSchema, req.body);
        const payload = await screensService.createScreen(body, req.auth);
        res.location(`/api/v1/screens/${payload.data.id}`).status(201).json(payload);
      } catch (error) {
        next(error);
      }
    },

    updateScreen: async (req, res, next) => {
      try {
        const screenId = ensureValidScreenParam(req.params.screenId);
        const body = parseBody(updateScreenSchema, req.body);
        const payload = await screensService.updateScreen(screenId, body);
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    updateScreenSeats: async (req, res, next) => {
      try {
        const screenId = ensureValidScreenParam(req.params.screenId);
        const body = parseBody(updateScreenSeatsSchema, req.body);
        const payload = await screensService.updateScreenSeats(screenId, body);
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    deleteScreen: async (req, res, next) => {
      try {
        const screenId = ensureValidScreenParam(req.params.screenId);
        await screensService.deleteScreen(screenId);
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    },
  };
}
