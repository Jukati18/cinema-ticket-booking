import { describe, expect, it } from 'vitest';
import { createLogger } from '../../src/utils/logger.js';

describe('payment logger redaction', () => {
  it('does not emit service credentials or secrets', () => {
    const lines = [];
    const logger = createLogger({ write: (line) => lines.push(line) });

    logger.info({
      req: { headers: { 'x-api-key': 'fixture-header-key', authorization: 'Bearer fixture-bearer' } },
      webhookSecret: 'fixture-root-webhook',
      apiKey: 'fixture-root-api',
      token: 'fixture-root-token',
      config: { webhookSecret: 'fixture-nested-webhook', apiKey: 'fixture-nested-api', token: 'fixture-nested-token' },
    });

    const output = lines.join('');
    expect(output).not.toContain('fixture-');
    expect(output.match(/\[REDACTED\]/g)).toHaveLength(8);
  });

  it('keeps non-sensitive fields readable', () => {
    const lines = [];
    createLogger({ write: (line) => lines.push(line) }).info({ requestId: 'req-1', paymentId: 'pay-1' });
    expect(JSON.parse(lines[0])).toMatchObject({ requestId: 'req-1', paymentId: 'pay-1' });
  });
});
