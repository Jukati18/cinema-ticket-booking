import { describe, expect, it } from 'vitest';
import { assertProductionServiceToken } from '../../src/config/require-service-token.js';

describe('production service token requirement', () => {
  it.each([undefined, '', '   '])('rejects a missing private key in production (%j)', (privateKey) => {
    expect(() => assertProductionServiceToken({ nodeEnv: 'production', privateKey })).toThrow(
      'SERVICE_TOKEN_PRIVATE_KEY is required',
    );
  });

  it('accepts a configured private key in production', () => {
    expect(() => assertProductionServiceToken({ nodeEnv: 'production', privateKey: 'pem-content' })).not.toThrow();
  });

  it.each(['development', 'test', undefined])('allows an empty private key when NODE_ENV is %s', (nodeEnv) => {
    expect(() => assertProductionServiceToken({ nodeEnv, privateKey: '' })).not.toThrow();
  });
});
