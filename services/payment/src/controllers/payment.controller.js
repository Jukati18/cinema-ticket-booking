import { createPaymentSchema, createRefundSchema, idempotencyKeySchema } from '../schemas/payment.schemas.js';
import { parseWith } from '../utils/validate.js';

export function createPaymentController(paymentService) {
  const callOptions = (req) => ({
    idempotencyKey: parseWith(idempotencyKeySchema, req.get('idempotency-key'), 'header Idempotency-Key'),
    scenario: req.get('x-demo-scenario') ?? undefined,
    requestId: req.id,
  });

  return {
    async createPayment(req, res, next) {
      try {
        const input = parseWith(createPaymentSchema, req.body);
        res.status(202).json({ data: await paymentService.createPayment(input, callOptions(req)) });
      } catch (error) {
        next(error);
      }
    },
    async createRefund(req, res, next) {
      try {
        const input = parseWith(createRefundSchema, req.body);
        res.status(202).json({ data: await paymentService.createRefund(input, callOptions(req)) });
      } catch (error) {
        next(error);
      }
    },
  };
}
