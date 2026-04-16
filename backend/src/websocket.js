/**
 * WebSocket Real-time Monitoring Module
 * 
 * Enables live monitoring of active exam sessions.
 * Broadcasts: student join/leave, violations, submissions, location updates.
 */

const { WebSocketServer } = require('ws');

let wss = null;
const connectedClients = new Map(); // clientId -> { ws, user, subscribedSessions }
const sessionSubscribers = new Map(); // sessionId -> Set of clientIds

function initializeWebSocket(server) {
  wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const clientId = `client_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    connectedClients.set(clientId, { ws, user: null, subscribedSessions: new Set() });

    console.log(`[WS] Client connected: ${clientId} (${connectedClients.size} total)`);

    ws.on('message', (data) => {
      try {
        const message = JSON.parse(data.toString());
        handleWSMessage(clientId, message);
      } catch (err) {
        console.error(`[WS] Invalid message from ${clientId}:`, err.message);
      }
    });

    ws.on('close', () => {
      cleanupClient(clientId);
      console.log(`[WS] Client disconnected: ${clientId} (${connectedClients.size} total)`);
    });

    ws.on('error', (err) => {
      console.error(`[WS] Error from ${clientId}:`, err.message);
      cleanupClient(clientId);
    });

    // Send welcome message
    ws.send(JSON.stringify({ type: 'connected', clientId }));
  });

  console.log('[WS] WebSocket server initialized on /ws');
  return wss;
}

function handleWSMessage(clientId, message) {
  const client = connectedClients.get(clientId);
  if (!client) return;

  switch (message.type) {
    case 'authenticate':
      // Verify JWT token
      const jwt = require('jsonwebtoken');
      try {
        const payload = jwt.verify(message.token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
        if (payload.type === 'session') {
          client.user = { uid: payload.uid, role: payload.role, name: payload.name };
          client.ws.send(JSON.stringify({ type: 'authenticated', user: client.user }));
          console.log(`[WS] ${clientId} authenticated as ${client.user.role}: ${client.user.name}`);
        }
      } catch {
        client.ws.send(JSON.stringify({ type: 'auth_failed', error: 'Invalid token' }));
      }
      break;

    case 'subscribe_session':
      if (!client.user || !['admin', 'pengawas', 'guru'].includes(client.user.role)) {
        client.ws.send(JSON.stringify({ type: 'error', error: 'Not authorized' }));
        return;
      }
      const sessionId = message.sessionId;
      client.subscribedSessions.add(sessionId);
      if (!sessionSubscribers.has(sessionId)) {
        sessionSubscribers.set(sessionId, new Set());
      }
      sessionSubscribers.get(sessionId).add(clientId);
      client.ws.send(JSON.stringify({ type: 'subscribed', sessionId }));
      console.log(`[WS] ${clientId} subscribed to session ${sessionId}`);
      break;

    case 'unsubscribe_session':
      if (message.sessionId) {
        client.subscribedSessions.delete(message.sessionId);
        sessionSubscribers.get(message.sessionId)?.delete(clientId);
        client.ws.send(JSON.stringify({ type: 'unsubscribed', sessionId: message.sessionId }));
      }
      break;

    case 'heartbeat':
      client.ws.send(JSON.stringify({ type: 'pong', timestamp: new Date().toISOString() }));
      break;

    default:
      client.ws.send(JSON.stringify({ type: 'error', error: 'Unknown message type' }));
  }
}

function cleanupClient(clientId) {
  const client = connectedClients.get(clientId);
  if (client) {
    for (const sessionId of client.subscribedSessions) {
      sessionSubscribers.get(sessionId)?.delete(clientId);
    }
    connectedClients.delete(clientId);
  }
}

// ─── Broadcast Functions ──────────────────────────────────────────────────────

/**
 * Broadcast an event to all subscribers of a session.
 */
function broadcastToSession(sessionId, event) {
  const subscribers = sessionSubscribers.get(sessionId);
  if (!subscribers) return;

  const message = JSON.stringify({
    ...event,
    timestamp: new Date().toISOString(),
  });

  for (const clientId of subscribers) {
    const client = connectedClients.get(clientId);
    if (client?.ws?.readyState === 1) { // WebSocket.OPEN
      try {
        client.ws.send(message);
      } catch (err) {
        console.error(`[WS] Failed to send to ${clientId}:`, err.message);
      }
    }
  }
}

/**
 * Broadcast to all connected admin/pengawas/guru clients.
 */
function broadcastToMonitors(event) {
  for (const [clientId, client] of connectedClients) {
    if (client.user && ['admin', 'pengawas', 'guru'].includes(client.user.role)) {
      if (client.ws.readyState === 1) {
        try {
          client.ws.send(JSON.stringify({ ...event, timestamp: new Date().toISOString() }));
        } catch {
          // Ignore send errors
        }
      }
    }
  }
}

// Event broadcast helpers
function broadcastStudentJoined(sessionId, student) {
  broadcastToSession(sessionId, { type: 'student_joined', sessionId, student });
}

function broadcastStudentSubmitted(sessionId, studentUid, examId) {
  broadcastToSession(sessionId, { type: 'student_submitted', sessionId, studentUid, examId });
}

function broadcastViolation(sessionId, violation, studentUid) {
  broadcastToSession(sessionId, { type: 'violation', sessionId, violation, studentUid });
  // Also notify monitors
  broadcastToMonitors({ type: 'violation_alert', sessionId, violation, studentUid });
}

function broadcastLocationUpdate(sessionId, studentUid, location) {
  broadcastToSession(sessionId, { type: 'location_update', sessionId, studentUid, location });
}

function broadcastSessionEnded(sessionId, examId) {
  broadcastToSession(sessionId, { type: 'session_ended', sessionId, examId });
  broadcastToMonitors({ type: 'session_ended', sessionId, examId });
}

function getStats() {
  return {
    totalClients: connectedClients.size,
    authenticatedClients: Array.from(connectedClients.values()).filter(c => c.user).length,
    sessionsWatched: sessionSubscribers.size,
  };
}

module.exports = {
  initializeWebSocket,
  broadcastStudentJoined,
  broadcastStudentSubmitted,
  broadcastViolation,
  broadcastLocationUpdate,
  broadcastSessionEnded,
  broadcastToMonitors,
  broadcastToSession,
  getStats,
};
