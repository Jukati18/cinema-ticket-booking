import { describe, expect, it } from 'vitest';
import { createLogger } from '../src/utils/logger.js';

describe('notification logger redaction', () => {
  it('does not emit API keys or recipient email addresses', () => {
    const lines = [];
    const logger = createLogger({ write: (line) => lines.push(line) });

    logger.info({
      req: {
        headers: { 'x-api-key': 'super-secret-api-key' },
        body: { recipient: { email: 'private@example.test' }, tickets: [{ qrToken: 'private-qr-fixture' }] },
      },
      recipient: { email: 'private@example.test' },
    });

    const output = lines.join('');
    expect(output).not.toContain('super-secret-api-key');
    expect(output).not.toContain('private@example.test');
    expect(output).not.toContain('private-qr-fixture');
    expect(output).toContain('[REDACTED]');
  });
});
