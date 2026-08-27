import { describe, expect, it } from 'vitest';
import {
  decryptSecret,
  encryptSecret,
  hashPayload,
  signPayload,
  verifySignature,
} from './security.js';

const key = Buffer.alloc(32, 7).toString('base64');

describe('security contracts', () => {
  it('signs and verifies the exact payload bytes', () => {
    const payload = Buffer.from('{"currency":"USD","amount":42}');
    const signature = signPayload(payload, 'provider-secret');

    expect(verifySignature(payload, signature, 'provider-secret')).toBe(true);
    expect(verifySignature(Buffer.from('{}'), signature, 'provider-secret')).toBe(false);
  });

  it('encrypts secrets with authenticated encryption', () => {
    const encrypted = encryptSecret('private-value', key);

    expect(encrypted).not.toContain('private-value');
    expect(decryptSecret(encrypted, key)).toBe('private-value');
  });

  it('produces stable payload hashes', () => {
    expect(hashPayload('same-event')).toBe(hashPayload('same-event'));
    expect(hashPayload('same-event')).not.toBe(hashPayload('different-event'));
  });
});
