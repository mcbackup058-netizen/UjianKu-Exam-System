/**
 * Authentication Module
 * 
 * Handles admin login (username/password + optional TOTP 2FA),
 * QR login for pengawas/guru/siswa, session JWT creation & verification.
 */

const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { firebaseGet, firebaseUpdate } = require('./firebase');
const { generateTOTPSecret, verifyTOTP, getTOTPURL } = require('./totp');
const { verifyQRToken } = require('./qr');

const JWT_SECRET = () => process.env.JWT_SECRET;

// ─── Password Hashing (SHA-256) ─────────────────────────────────────────────

function hashPassword(password) {
  return crypto.createHash('sha256').update(password).digest('hex');
}

function verifyPassword(password, hash) {
  const inputHash = hashPassword(password);
  return crypto.timingSafeEqual(Buffer.from(inputHash), Buffer.from(hash));
}

// ─── Session JWT ─────────────────────────────────────────────────────────────

function createSessionJWT({ uid, role, name }, expiresInHours = 24) {
  const payload = {
    uid,
    role,
    name,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + expiresInHours * 3600,
    type: 'session',
  };
  return jwt.sign(payload, JWT_SECRET(), { algorithm: 'HS256' });
}

function signTempJWT({ uid, role, name }, expiresInSeconds = 300) {
  const payload = {
    uid,
    role,
    name,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
    type: 'temp-2fa',
  };
  return jwt.sign(payload, JWT_SECRET(), { algorithm: 'HS256' });
}

function verifyJWT(token) {
  try {
    return jwt.verify(token, JWT_SECRET(), { algorithms: ['HS256'] });
  } catch {
    return null;
  }
}

// ─── Admin Login ─────────────────────────────────────────────────────────────

async function adminLogin(username, password) {
  const admin = await firebaseGet(`/admins/${username}`);

  if (!admin) {
    throw new Error('Invalid credentials');
  }

  try {
    const valid = verifyPassword(password, admin.passwordHash);
    if (!valid) {
      throw new Error('Invalid credentials');
    }
  } catch (e) {
    if (e.message === 'Invalid credentials') throw e;
    throw new Error('Invalid credentials');
  }

  // Check 2FA
  if (admin.totpSecret) {
    const tempToken = signTempJWT({
      uid: username,
      role: 'admin',
      name: admin.name || username,
    });
    console.log(`[Auth] Admin login 2FA required: ${username}`);
    return { requires2FA: true, tempToken };
  }

  // No 2FA - issue session directly
  const token = createSessionJWT({
    uid: username,
    role: 'admin',
    name: admin.name || username,
  });

  console.log(`[Auth] Admin login success: ${username}`);
  return {
    token,
    user: {
      username,
      name: admin.name || username,
      role: 'admin',
      twoFactorEnabled: false,
    },
  };
}

// ─── 2FA Setup ───────────────────────────────────────────────────────────────

async function setup2FA(tempToken) {
  const payload = verifyJWT(tempToken);
  if (!payload || payload.type !== 'temp-2fa') {
    throw new Error('Invalid or expired temporary token');
  }

  const username = payload.uid;
  const secret = generateTOTPSecret();

  await firebaseUpdate(`/admins/${username}`, { totpSecret: secret });
  const otpauthUrl = getTOTPURL(secret, `${username}@ujianku`, 'UjianKu');

  console.log(`[Auth] 2FA setup for admin: ${username}`);
  return { otpauth_url: otpauthUrl, secret };
}

// ─── 2FA Verify ──────────────────────────────────────────────────────────────

async function verify2FA(tempToken, code) {
  const payload = verifyJWT(tempToken);
  if (!payload || payload.type !== 'temp-2fa') {
    throw new Error('Invalid or expired temporary token');
  }

  const username = payload.uid;
  const admin = await firebaseGet(`/admins/${username}`);

  if (!admin || !admin.totpSecret) {
    throw new Error('2FA not configured');
  }

  const valid = verifyTOTP(admin.totpSecret, code);
  if (!valid) {
    throw new Error('Invalid verification code');
  }

  const token = createSessionJWT({
    uid: username,
    role: 'admin',
    name: admin.name || username,
  });

  console.log(`[Auth] Admin 2FA verified: ${username}`);
  return {
    token,
    user: {
      username,
      name: admin.name || username,
      role: 'admin',
      twoFactorEnabled: true,
    },
  };
}

// ─── QR Login ────────────────────────────────────────────────────────────────

async function verifyQRLogin(qrData) {
  const decoded = verifyQRToken(qrData);
  if (!decoded) {
    throw new Error('Invalid QR code');
  }

  const { uid, role, name } = decoded;
  const user = await firebaseGet(`/users/${uid}`);

  if (!user) {
    throw new Error('User not found');
  }

  if (user.role !== role) {
    throw new Error('Role mismatch');
  }

  if (user.status === 'inactive' || user.status === 'banned') {
    throw new Error('User account is not active');
  }

  const token = createSessionJWT({ uid, role, name });

  console.log(`[Auth] QR login success: ${uid} (${role}) - ${name}`);
  return {
    token,
    user: {
      uid,
      role,
      name,
      ...(user.school && { school: user.school }),
      ...(user.kelas && { kelas: user.kelas }),
    },
  };
}

// ─── Auth Middleware ─────────────────────────────────────────────────────────

function authenticateRequest(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { valid: false, error: 'Missing or invalid Authorization header' };
  }

  const token = authHeader.substring(7);
  const payload = verifyJWT(token);
  if (!payload) {
    return { valid: false, error: 'Invalid or expired token' };
  }

  if (payload.type !== 'session') {
    return { valid: false, error: 'Invalid token type' };
  }

  return {
    valid: true,
    user: {
      uid: payload.uid,
      role: payload.role,
      name: payload.name,
    },
  };
}

function requireAdmin(authResult) {
  if (!authResult.valid) {
    return { allowed: false, error: authResult.error, status: 401 };
  }
  if (authResult.user.role !== 'admin') {
    return { allowed: false, error: 'Admin access required', status: 403 };
  }
  return { allowed: true, user: authResult.user };
}

function requireRoles(authResult, roles) {
  if (!authResult.valid) {
    return { allowed: false, error: authResult.error, status: 401 };
  }
  if (!roles.includes(authResult.user.role)) {
    return { allowed: false, error: 'Insufficient permissions', status: 403 };
  }
  return { allowed: true, user: authResult.user };
}

// ─── Initialize Default Admin ────────────────────────────────────────────────

async function initDefaultAdmin() {
  try {
    const admin = await firebaseGet('/admins/admin');
    if (admin) {
      console.log('[Auth] Default admin already exists');
      return;
    }

    const defaultPassword = process.env.ADMIN_DEFAULT_PASSWORD || 'admin123';
    const passwordHash = hashPassword(defaultPassword);

    await firebaseSet('/admins/admin', {
      name: 'Administrator',
      passwordHash,
      createdAt: new Date().toISOString(),
    });

    console.log('[Auth] Default admin created (username: admin, password: admin123) - CHANGE THIS IMMEDIATELY!');
  } catch (err) {
    console.error('[Auth] Failed to initialize default admin:', err.message);
  }
}

module.exports = {
  adminLogin,
  setup2FA,
  verify2FA,
  verifyQRLogin,
  createSessionJWT,
  authenticateRequest,
  requireAdmin,
  requireRoles,
  initDefaultAdmin,
  verifyJWT,
  hashPassword,
};
