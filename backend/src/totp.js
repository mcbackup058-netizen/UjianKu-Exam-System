/**
 * TOTP (Time-based One-Time Password) - RFC 6238
 * 
 * Uses Node.js crypto module. 
 * Defaults: SHA-1 algorithm, 30-second time step, 6 digits.
 */

const crypto = require('crypto');

const TIME_STEP = 30;
const DIGITS = 10 ** 6; // 6 digits
const BASE32_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * Generate a random 20-byte TOTP secret, base32 encoded.
 */
function generateTOTPSecret() {
  const bytes = crypto.randomBytes(20);
  return base32Encode(bytes);
}

/**
 * Generate a TOTP code for the given secret and time.
 */
function generateTOTP(secret, time) {
  if (time === undefined) {
    time = Math.floor(Date.now() / 1000);
  }

  const counter = Math.floor(time / TIME_STEP);
  const keyBytes = base32Decode(secret);

  // HMAC-SHA1
  const hmac = crypto.createHmac('sha1', Buffer.from(keyBytes));
  hmac.update(Buffer.alloc(8, 0)); // 8-byte counter
  hmac.writeBigUInt64BE(BigInt(counter), 0);
  const hmacResult = hmac.digest();

  // Dynamic truncation
  const offset = hmacResult[hmacResult.length - 1] & 0x0f;
  const binary =
    ((hmacResult[offset] & 0x7f) << 24) |
    ((hmacResult[offset + 1] & 0xff) << 16) |
    ((hmacResult[offset + 2] & 0xff) << 8) |
    (hmacResult[offset + 3] & 0xff);

  const otp = binary % DIGITS;
  return otp.toString().padStart(6, '0');
}

/**
 * Verify a TOTP code (checks current, -1, and +1 time steps = 90s window).
 */
function verifyTOTP(secret, code) {
  const now = Math.floor(Date.now() / 1000);

  for (const offset of [-1, 0, 1]) {
    const generated = generateTOTP(secret, now + offset * TIME_STEP);
    if (generated === code) {
      return true;
    }
  }
  return false;
}

/**
 * Generate otpauth:// URL for authenticator apps.
 */
function getTOTPURL(secret, accountName, issuer) {
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: TIME_STEP.toString(),
  });
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(accountName)}?${params.toString()}`;
}

// ─── Base32 encode/decode ────────────────────────────────────────────────────

function base32Encode(bytes) {
  let bits = '';
  for (const b of bytes) {
    bits += b.toString(2).padStart(8, '0');
  }

  let result = '';
  for (let i = 0; i + 5 <= bits.length; i += 5) {
    const chunk = bits.substring(i, i + 5);
    result += BASE32_CHARS[parseInt(chunk, 2)];
  }

  while (result.length % 8 !== 0) {
    result += '=';
  }

  return result;
}

function base32Decode(str) {
  str = str.replace(/=+$/, '');
  let bits = '';

  for (const ch of str) {
    const val = BASE32_CHARS.indexOf(ch.toUpperCase());
    if (val === -1) continue;
    bits += val.toString(2).padStart(5, '0');
  }

  const bytes = Buffer.alloc(Math.floor(bits.length / 8));
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(bits.substring(i * 8, i * 8 + 8), 2);
  }

  return bytes;
}

module.exports = {
  generateTOTPSecret,
  generateTOTP,
  verifyTOTP,
  getTOTPURL,
};
