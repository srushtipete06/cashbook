// App lock: a 4–6 digit PIN, stored only as a salted PBKDF2-SHA256 hash on this device.
// The PIN is never part of a backup, and restoring or erasing data keeps it.
import { getState, setLockRecord } from './store.js';

const ITERATIONS = 150000;

function toHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function hashPin(pin, salt, iterations) {
  if (!globalThis.crypto?.subtle) throw new Error('The app lock needs a secure context (https, localhost or the Android app).');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, 256);
  return toHex(bits);
}

export function isValidPin(pin) {
  return /^\d{4,6}$/.test(pin);
}

export async function setPin(pin) {
  if (!isValidPin(pin)) throw new Error('Use 4 to 6 digits.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await hashPin(pin, salt, ITERATIONS);
  setLockRecord({ salt: toHex(salt), hash, iterations: ITERATIONS, length: pin.length });
}

export function removePin() {
  setLockRecord(null);
}

export async function checkPin(pin) {
  const lock = getState().lock;
  if (!lock) return true;
  const hash = await hashPin(pin, fromHex(lock.salt), lock.iterations);
  // Constant-time-ish comparison.
  let diff = hash.length ^ lock.hash.length;
  for (let i = 0; i < Math.min(hash.length, lock.hash.length); i++) diff |= hash.charCodeAt(i) ^ lock.hash.charCodeAt(i);
  return diff === 0;
}
