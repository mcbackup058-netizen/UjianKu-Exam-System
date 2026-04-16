/**
 * Firebase RTDB REST API Client
 * 
 * Authenticates using Google OAuth2 service account JWT.
 * Supports GET, SET, PUSH, UPDATE, DELETE operations.
 */

const https = require('https');
const crypto = require('crypto');

let cachedToken = null;
let tokenExpiry = 0;

/**
 * Get Google OAuth2 access token from service account credentials.
 * Token is cached until 5 minutes before expiry.
 */
async function getAccessToken() {
  const now = Math.floor(Date.now() / 1000);

  if (cachedToken && now < tokenExpiry) {
    return cachedToken;
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  const projectId = process.env.FIREBASE_PROJECT_ID || 'all-xl-xxl';

  if (!clientEmail || !privateKey) {
    throw new Error('FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY must be set in .env');
  }

  // Build JWT for OAuth2 token exchange
  const header = { alg: 'RS256', typ: 'JWT' };
  const headerB64 = base64UrlEncode(JSON.stringify(header));

  const iat = now;
  const exp = now + 3600;
  const payload = {
    iss: clientEmail,
    scope: 'https://www.googleapis.com/auth/firebase.readonly https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat,
    exp,
    sub: clientEmail,
  };
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));

  const signingInput = `${headerB64}.${payloadB64}`;
  const signature = crypto.sign('RSA-SHA256', signingInput, privateKey);
  const signatureB64 = base64UrlEncode(signature);

  const jwt = `${signingInput}.${signatureB64}`;

  // Exchange JWT for access token
  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  if (!tokenResponse.ok) {
    const errorText = await tokenResponse.text();
    throw new Error(`Failed to get access token: ${tokenResponse.status} - ${errorText}`);
  }

  const tokenData = await tokenResponse.json();
  cachedToken = tokenData.access_token;
  tokenExpiry = now + (tokenData.expires_in || 3600) - 300;

  console.log(`[Firebase] New access token obtained, expires at ${new Date(tokenExpiry * 1000).toISOString()}`);
  return cachedToken;
}

/**
 * Build full Firebase RTDB URL for a path.
 */
function buildUrl(path) {
  const baseUrl = process.env.FIREBASE_DATABASE_URL;
  const cleanPath = path.replace(/^\/+|\/+$/g, '');
  return `${baseUrl}/${cleanPath}.json`;
}

/**
 * GET from Firebase RTDB.
 */
async function firebaseGet(path) {
  const token = await getAccessToken();
  const url = buildUrl(path);

  const response = await fetch(`${url}?auth=${token}`);
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Firebase GET error at ${path}: ${response.status} - ${errorText}`);
  }

  const data = await response.json();
  return data;
}

/**
 * PUT (overwrite) to Firebase RTDB.
 */
async function firebaseSet(path, data) {
  const token = await getAccessToken();
  const url = buildUrl(path);

  const response = await fetch(`${url}?auth=${token}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Firebase SET error at ${path}: ${response.status} - ${errorText}`);
  }

  return response.json();
}

/**
 * POST (push new child) to Firebase RTDB.
 */
async function firebasePush(path, data) {
  const token = await getAccessToken();
  const url = buildUrl(path);

  const response = await fetch(`${url}?auth=${token}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Firebase PUSH error at ${path}: ${response.status} - ${errorText}`);
  }

  return response.json();
}

/**
 * PATCH (partial update) to Firebase RTDB.
 */
async function firebaseUpdate(path, data) {
  const token = await getAccessToken();
  const url = buildUrl(path);

  const response = await fetch(`${url}?auth=${token}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Firebase UPDATE error at ${path}: ${response.status} - ${errorText}`);
  }

  return response.json();
}

/**
 * DELETE from Firebase RTDB.
 */
async function firebaseDelete(path) {
  const token = await getAccessToken();
  const url = buildUrl(path);

  const response = await fetch(`${url}?auth=${token}`, {
    method: 'DELETE',
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Firebase DELETE error at ${path}: ${response.status} - ${errorText}`);
  }

  return response.json();
}

// ─── Utility functions ────────────────────────────────────────────────────────

function base64UrlEncode(data) {
  const str = typeof data === 'string' ? data : Buffer.from(data).toString('base64');
  return Buffer.from(str, 'base64').toString('base64url');
}

module.exports = {
  getAccessToken,
  firebaseGet,
  firebaseSet,
  firebasePush,
  firebaseUpdate,
  firebaseDelete,
};
