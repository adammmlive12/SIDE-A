import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = express();
const PORT = Number(process.env.PORT || 8787);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
app.use(cors({ origin: process.env.CORS_ORIGIN || true }));
app.use(express.json({ limit: '1mb' }));

const env = () => ({
  storeId: process.env.TUNED_STORE_ID,
  username: process.env.TUNED_USERNAME,
  password: process.env.TUNED_PASSWORD,
  deviceId: process.env.TUNED_DEVICE_ID,
  country: process.env.TUNED_COUNTRY || 'NL',
});
const config = env();
const configured = Boolean(config.storeId && config.username && config.password && config.deviceId);
let tokenCache = { token: null, expiresAt: 0 };

async function getAccessToken() {
  if (tokenCache.token && Date.now() < tokenCache.expiresAt - 60_000) return tokenCache.token;
  const form = new URLSearchParams({ grant_type: 'password', username: config.username, password: config.password });
  const response = await fetch('https://api-authentication-connect.tunedglobal.com/oauth2/token', {
    method: 'POST', headers: { StoreId: config.storeId, 'Content-Type': 'application/x-www-form-urlencoded' }, body: form,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error_description || payload.message || `Tuned Global authentication failed (${response.status}).`);
  const token = payload.access_token || payload.token;
  if (!token) throw new Error('Tuned Global authentication response did not contain an access token.');
  tokenCache = { token, expiresAt: Date.now() + (Number(payload.expires_in || 1800) * 1000) };
  return token;
}

app.get('/api/status', (_req, res) => {
  const missing = [];
  if (!config.storeId) missing.push('TUNED_STORE_ID');
  if (!config.username) missing.push('TUNED_USERNAME');
  if (!config.password) missing.push('TUNED_PASSWORD');
  if (!config.deviceId) missing.push('TUNED_DEVICE_ID');
  res.json({ configured, provider: 'Tuned Global', missing, message: configured ? 'Provider credentials are present. Entitlements and territory permissions are still checked by Tuned Global.' : 'Demo listening is available. Add your Tuned Global sandbox or production credentials to enable its catalogue.' });
});

app.get('/api/music/search', async (req, res) => {
  if (!config.storeId) return res.status(503).json({ error: 'Tuned Global is not configured. Demo music is still available.' });
  const q = String(req.query.q || '').trim();
  if (!q) return res.json({ items: [] });
  try {
    const url = new URL('https://api-metadata-connect.tunedglobal.com/api/v2.4/search/songs');
    url.searchParams.set('q', q);
    const response = await fetch(url, { headers: { StoreId: config.storeId, Country: config.country } });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(response.status).json({ error: payload.message || payload.error || `Catalogue search failed (${response.status}).` });
    res.json(payload);
  } catch (error) {
    res.status(502).json({ error: error.message || 'Catalogue search failed.' });
  }
});

app.post('/api/music/play/:trackId', async (req, res) => {
  if (!configured) return res.status(503).json({ error: 'Tuned Global credentials are not configured. Choose a SIDE A demo track to listen now.' });
  try {
    const token = await getAccessToken();
    const deviceId = encodeURIComponent(config.deviceId);
    const trackId = encodeURIComponent(req.params.trackId);
    const base = `https://api-services-connect.tunedglobal.com/api/v3/plays/${deviceId}/${trackId}`;
    const headers = { StoreId: config.storeId, Authorization: `Bearer ${token}`, Country: config.country };

    // Current Tuned Global docs describe a short-lived stream-token exchange for stores that require it.
    // Try that first; some environments can return a stream URL directly without a token exchange.
    let streamToken = '';
    const tokenResponse = await fetch(`${base}/token`, { method: 'POST', headers });
    if (tokenResponse.ok) {
      const tokenPayload = await tokenResponse.json().catch(() => ({}));
      streamToken = typeof tokenPayload === 'string' ? tokenPayload : (tokenPayload.Token || tokenPayload.token || '');
      if (!streamToken) return res.status(502).json({ error: 'Tuned Global accepted the stream-token request but did not return a token.' });
    } else if (tokenResponse.status !== 404 && tokenResponse.status !== 405) {
      const tokenError = await tokenResponse.json().catch(() => ({}));
      return res.status(tokenResponse.status).json({ error: tokenError.message || tokenError.error || `Stream token request failed (${tokenResponse.status}).` });
    }

    const url = new URL(`${base}/stream`);
    url.searchParams.set('streamType', 'Music');
    url.searchParams.set('streamProvider', 'Tuned');
    const streamResponse = await fetch(url, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      ...(streamToken ? { body: JSON.stringify(streamToken) } : {}),
    });
    const payload = await streamResponse.json().catch(() => ({}));
    if (!streamResponse.ok) return res.status(streamResponse.status).json({ error: payload.message || payload.error || `Playback authorization failed (${streamResponse.status}). Check the account's territory and subscription entitlements.` });
    const streamUrl = typeof payload === 'string' ? payload : Array.isArray(payload) && payload.every((part) => typeof part === 'string') ? payload.join('') : (payload.StreamUrl || payload.streamUrl || payload.Url || payload.url || payload.PlayUrl || payload.playUrl || payload.Data?.StreamUrl || payload.data?.streamUrl);
    if (!streamUrl || !String(streamUrl).startsWith('http')) return res.status(502).json({ error: 'Tuned Global returned a response without a recognized playable stream URL. Confirm the current response schema in your provisioned API environment.' });
    res.json({ streamUrl, logContext: { trackId: String(req.params.trackId), deviceId: config.deviceId } });
  } catch (error) {
    res.status(502).json({ error: error.message || 'Could not authorize playback.' });
  }
});

app.post('/api/music/log', async (req, res) => {
  if (!configured) return res.status(503).json({ error: 'Tuned Global is not configured.' });
  try {
    const token = await getAccessToken();
    const allowedTypes = new Set(['Start', 'Progress', 'Skip', 'End']);
    const body = req.body || {};
    const logPlayType = allowedTypes.has(body.logPlayType) ? body.logPlayType : 'Start';
    const payload = {
      TrackId: Number(body.trackId),
      LogPlayType: logPlayType,
      FileSource: 'Stream',
      Guid: String(body.guid || ''),
      Seconds: Math.max(0, Math.floor(Number(body.seconds || 0))),
      Source: String(body.source || 'Search'),
      SourceId: Number(body.sourceId || 0),
      Country: config.country,
      PlayerType: 'WebPlayer',
    };
    const response = await fetch(`https://api-services-connect.tunedglobal.com/api/v3/plays/${encodeURIComponent(config.deviceId)}`, {
      method: 'POST', headers: { StoreId: config.storeId, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(response.status).json({ error: result.message || result.error || `Playback log failed (${response.status}).` });
    res.json({ ok: true });
  } catch (error) {
    res.status(502).json({ error: error.message || 'Playback log failed.' });
  }
});

// Serve the production frontend from the same origin when built.
app.use(express.static(path.join(rootDir, 'dist')));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(rootDir, 'dist', 'index.html'), (error) => { if (error) next(); });
});

app.listen(PORT, () => console.log(`SIDE A server listening on http://localhost:${PORT}`));
