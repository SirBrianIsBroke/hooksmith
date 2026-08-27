import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

const signaturePrefix = 'sha256=';

const encryptionKey = (encodedKey: string) => {
  const key = Buffer.from(encodedKey, 'base64');
  if (key.length !== 32) throw new Error('Encryption key must be 32 bytes.');
  return key;
};

export const hashPayload = (payload: Buffer | string) =>
  createHash('sha256').update(payload).digest('hex');

export const signPayload = (payload: Buffer | string, secret: string) =>
  `${signaturePrefix}${createHmac('sha256', secret).update(payload).digest('hex')}`;

export const verifySignature = (
  payload: Buffer | string,
  suppliedSignature: string,
  secret: string,
) => {
  const expected = Buffer.from(signPayload(payload, secret));
  const supplied = Buffer.from(suppliedSignature.trim().toLowerCase());
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
};

export const encryptSecret = (secret: string, encodedKey: string) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(encodedKey), iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [
    'v1',
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.');
};

export const decryptSecret = (value: string, encodedKey: string) => {
  const [version, iv, tag, encrypted] = value.split('.');
  if (version !== 'v1' || !iv || !tag || !encrypted) throw new Error('Invalid encrypted secret.');
  const decipher = createDecipheriv(
    'aes-256-gcm',
    encryptionKey(encodedKey),
    Buffer.from(iv, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(encrypted, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
};
