import {
  createComboSchema,
  parseListCombosQuery,
  parseListTicketPricesQuery,
  updateComboSchema,
  updateTicketPriceSchema,
  upsertTicketPricesSchema,
} from '../schemas/pricing.schema.js';
import { parseBody, parseUuidParam } from '../utils/query.js';

function isAdminOrManager(req) {
  return ['admin', 'manager'].includes(req.auth?.role);
}

export function createPricingController(pricingService) {
  return {
    listCombos: async (req, res, next) => {
      try {
        const query = parseListCombosQuery(req.query);
        const payload = await pricingService.listCombos({
          ...query,
          includeInactive: query.includeInactive && isAdminOrManager(req),
        });
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    getComboById: async (req, res, next) => {
      try {
        const comboId = parseUuidParam(req.params.comboId, 'comboId');
        const payload = await pricingService.getComboById(comboId, {
          includeInactive: isAdminOrManager(req),
        });
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    createCombo: async (req, res, next) => {
      try {
        const body = parseBody(createComboSchema, req.body);
        const payload = await pricingService.createCombo(body);
        res.location(`/api/v1/combos/${payload.data.id}`).status(201).json(payload);
      } catch (error) {
        next(error);
      }
    },

    updateCombo: async (req, res, next) => {
      try {
        const comboId = parseUuidParam(req.params.comboId, 'comboId');
        const body = parseBody(updateComboSchema, req.body);
        const payload = await pricingService.updateCombo(comboId, body);
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    deleteCombo: async (req, res, next) => {
      try {
        const comboId = parseUuidParam(req.params.comboId, 'comboId');
        await pricingService.deleteCombo(comboId);
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    },

    listTicketPrices: async (req, res, next) => {
      try {
        const query = parseListTicketPricesQuery(req.query);
        const payload = await pricingService.listTicketPrices(query);
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    upsertTicketPrices: async (req, res, next) => {
      try {
        const body = parseBody(upsertTicketPricesSchema, req.body);
        const payload = await pricingService.upsertTicketPrices(body);
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    updateTicketPrice: async (req, res, next) => {
      try {
        const priceId = parseUuidParam(req.params.priceId, 'priceId');
        const body = parseBody(updateTicketPriceSchema, req.body);
        const payload = await pricingService.updateTicketPrice(priceId, body);
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },
  };
}
