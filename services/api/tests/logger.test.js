import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../src/utils/logger.js';

describe('Pino redaction', () => {
  it('does not log credentials or tokens', () => {
    let output = '';
    const destination = new Writable({ write(chunk, _encoding, callback) { output += chunk.toString(); callback(); } });
    const logger = createLogger(destination);
    logger.info({
      req: {
        headers: {
          authorization: 'Bearer secret-access',
          cookie: 'cinema_refresh=secret-refresh',
          'x-api-key': 'secret-service-key',
          'x-booking-token': 'secret-booking-token',
        },
        body: { password: 'secret-password' },
      },
      accessToken: 'secret-access',
      refreshToken: 'secret-refresh',
    }, 'redaction check');

    expect(output).not.toContain('secret-password');
    expect(output).not.toContain('secret-access');
    expect(output).not.toContain('secret-refresh');
    expect(output).not.toContain('secret-service-key');
    expect(output).not.toContain('secret-booking-token');
    expect(output).toContain('[REDACTED]');
  });
});
