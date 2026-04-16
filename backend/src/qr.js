/**
 * QR Code Token Management
 * 
 * Generates and verifies HMAC-SHA256 signed QR tokens for user login.
 */

const crypto = require('crypto');

// ─── ID Generators ────────────────────────────────────────────────────────────

function nanoId(size = 12) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from(crypto.randomBytes(size), b => alphabet[b % alphabet.length]).join('');
}

function generateUserId(role) {
  return `usr_${nanoId(12)}`;
}

function generateExamId() {
  return `exam_${nanoId(12)}`;
}

function generateSessionId() {
  return `ses_${nanoId(12)}`;
}

// ─── HMAC Signing ─────────────────────────────────────────────────────────────

function hmacSign(keyHex, message) {
  const key = Buffer.from(keyHex, 'hex');
  return crypto.createHmac('sha256', key).update(message).digest('hex');
}

function hmacVerify(keyHex, message, expectedSig) {
  const actualSig = hmacSign(keyHex, message);
  if (actualSig.length !== expectedSig.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(actualSig), Buffer.from(expectedSig));
  } catch {
    return false;
  }
}

// ─── QR Token ────────────────────────────────────────────────────────────────

/**
 * Generate a signed QR token, returned as base64 string.
 */
function generateQRToken({ uid, role, name, school, kelas }) {
  const qrSecret = process.env.QR_SECRET;
  if (!qrSecret) {
    throw new Error('QR_SECRET not set in environment');
  }

  const payload = {
    v: 1,
    uid,
    role,
    name,
    ...(school && { school }),
    ...(kelas && { kelas }),
    iat: Math.floor(Date.now() / 1000),
  };

  const payloadJson = JSON.stringify(payload);
  const sig = hmacSign(qrSecret, payloadJson);

  const token = { ...payload, sig };
  return Buffer.from(JSON.stringify(token)).toString('base64');
}

/**
 * Verify and decode a QR token.
 * Returns decoded payload if valid, null otherwise.
 */
function verifyQRToken(qrData) {
  try {
    const qrSecret = process.env.QR_SECRET;
    if (!qrSecret) return null;

    const jsonStr = Buffer.from(qrData, 'base64').toString('utf8');
    const token = JSON.parse(jsonStr);

    if (!token.v || !token.uid || !token.role || !token.name || !token.sig) {
      return null;
    }

    if (token.v !== 1) return null;

    // Verify signature
    const { sig, ...payloadWithoutSig } = token;
    const payloadJson = JSON.stringify(payloadWithoutSig);

    if (!hmacVerify(qrSecret, payloadJson, sig)) {
      return null;
    }

    // Check age (24 hours max)
    const age = Math.floor(Date.now() / 1000) - token.iat;
    if (age > 86400) {
      return null;
    }

    return token;
  } catch {
    return null;
  }
}

module.exports = {
  generateUserId,
  generateExamId,
  generateSessionId,
  generateQRToken,
  verifyQRToken,
  nanoId,
};
