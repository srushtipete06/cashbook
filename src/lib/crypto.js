// Password-encrypted backups with the Web Crypto API: PBKDF2 (SHA-256) -> AES-GCM 256.

export const ENCRYPTED_FORMAT = 'cashbook-encrypted-backup';
const ITERATIONS = 310000;

function toB64(bytes) {
  let bin = '';
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, arr.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function fromB64(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveKey(password, salt, iterations) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptText(plainText, password) {
  if (!globalThis.crypto?.subtle) throw new Error('Encryption needs a secure context (https or localhost).');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, ITERATIONS);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plainText));
  return JSON.stringify({
    format: ENCRYPTED_FORMAT,
    version: 1,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: ITERATIONS, salt: toB64(salt) },
    cipher: { name: 'AES-GCM', iv: toB64(iv) },
    data: toB64(cipher),
  });
}

export function isEncryptedEnvelope(obj) {
  return obj && typeof obj === 'object' && obj.format === ENCRYPTED_FORMAT;
}

export async function decryptEnvelope(envelope, password) {
  if (!globalThis.crypto?.subtle) throw new Error('Decryption needs a secure context (https or localhost).');
  const { kdf, cipher, data } = envelope;
  if (!kdf?.salt || !cipher?.iv || typeof data !== 'string' || !Number.isInteger(kdf.iterations)) {
    throw new Error('The encrypted file is damaged or incomplete.');
  }
  const key = await deriveKey(password, fromB64(kdf.salt), kdf.iterations);
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(cipher.iv) }, key, fromB64(data));
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error('Wrong password, or the file has been modified.');
  }
}
