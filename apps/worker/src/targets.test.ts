import { describe, expect, it } from 'vitest';
import { assertSafeTargetUrl, isPrivateAddress } from './targets.js';

describe('delivery target guard', () => {
  it.each(['127.0.0.1', '10.0.0.8', '172.16.4.2', '192.168.1.20', '::1', 'fd00::1'])(
    'blocks private address %s',
    (address) => expect(isPrivateAddress(address)).toBe(true),
  );

  it.each(['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111'])('accepts public address %s', (address) =>
    expect(isPrivateAddress(address)).toBe(false),
  );

  it('rejects private hostnames', async () => {
    await expect(assertSafeTargetUrl('http://localhost:3001/receiver')).rejects.toThrow(
      'Private delivery targets are blocked.',
    );
  });

  it('allows local targets only through the explicit development override', async () => {
    await expect(
      assertSafeTargetUrl('http://localhost:3001/receiver', true),
    ).resolves.toBeInstanceOf(URL);
  });
});
