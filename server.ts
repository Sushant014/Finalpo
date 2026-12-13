import express from 'express';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

dotenv.config();

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseProjectId = '';

if (fs.existsSync(configPath)) {
  try {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    if (raw.projectId && raw.projectId !== 'remixed-project-id') {
      firebaseProjectId = raw.projectId;
    }
  } catch (err) {
    console.error('Failed to read firebase-applet-config.json:', err);
  }
}

if (firebaseProjectId) {
  if (!getApps().length) {
    initializeApp({ projectId: firebaseProjectId });
  } else {
    getApp();
  }
}

async function verifyBearerToken(req: express.Request): Promise<{ uid: string; email?: string; email_verified?: boolean } | null> {
  if (!firebaseProjectId) return null;
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;
  try {
    const decoded = await getAuth().verifyIdToken(token);
    return {
      uid: decoded.uid,
      email: decoded.email,
      email_verified: decoded.email_verified,
    };
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      firebaseConfigured: Boolean(firebaseProjectId),
      emailRelayConfigured: Boolean(process.env.EMAIL_WEBHOOK_URL),
    });
  });

  // Extensible email notification dispatch endpoint verified by Firebase ID token
  app.post('/api/notifications/email', async (req, res) => {
    const caller = await verifyBearerToken(req);
    if (!caller || !caller.email_verified) {
      res.status(401).json({ error: 'Unauthorized: valid verified Firebase ID token required.' });
      return;
    }

    const { to, subject, eventType, poNumber, body } = req.body ?? {};
    if (
      typeof subject !== 'string' ||
      subject.trim().length === 0 ||
      subject.length > 200 ||
      typeof body !== 'string' ||
      body.trim().length === 0 ||
      body.length > 4000
    ) {
      res.status(400).json({ error: 'Invalid notification payload.' });
      return;
    }

    const webhookUrl = process.env.EMAIL_WEBHOOK_URL;
    if (webhookUrl) {
      try {
        const parsed = new URL(webhookUrl);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          res.status(500).json({ error: 'Invalid EMAIL_WEBHOOK_URL scheme.' });
          return;
        }
        const relayResp = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: process.env.EMAIL_FROM_ADDRESS || 'noreply@procurement.local',
            to: Array.isArray(to) ? to.slice(0, 20) : [],
            subject: subject.trim(),
            eventType: String(eventType || ''),
            poNumber: String(poNumber || ''),
            text: body.trim(),
            triggeredBy: caller.email || caller.uid,
            sentAt: new Date().toISOString(),
          }),
        });
        if (!relayResp.ok) {
          res.status(502).json({ dispatched: false, reason: `Webhook responded with ${relayResp.status}` });
          return;
        }
        res.json({ dispatched: true, channel: 'webhook' });
        return;
      } catch (err) {
        console.error('Email webhook dispatch error:', err);
        res.status(502).json({ dispatched: false, reason: 'Webhook relay failed.' });
        return;
      }
    }

    // No external webhook configured: report queued-in-app cleanly without failing workflow
    res.json({
      dispatched: false,
      channel: 'in_app_only',
      note: 'Configure EMAIL_WEBHOOK_URL in environment secrets to enable external SMTP/webhook email delivery.',
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PO Management System server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
