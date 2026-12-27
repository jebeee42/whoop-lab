import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '10mb' }));

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

// Health check endpoint
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

// WHOOP Developer API status check (reserved OAuth2 integration)
app.get('/api/whoop/status', (req, res) => {
  const configured = Boolean(
    process.env.WHOOP_CLIENT_ID && process.env.WHOOP_CLIENT_SECRET
  );
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.get('host');
  const redirectUri =
    process.env.WHOOP_REDIRECT_URI || `${proto}://${host}/api/whoop/callback`;
  res.json({
    configured,
    redirectUri,
    scopes: [
      'read:recovery',
      'read:cycles',
      'read:sleep',
      'read:workout',
      'read:profile',
      'read:body_measurement',
      'offline',
    ],
  });
});

// Generate WHOOP OAuth2 authorize URL when credentials are configured
app.get('/api/whoop/auth-url', (req, res) => {
  const clientId = process.env.WHOOP_CLIENT_ID;
  if (!clientId) {
    return res.status(400).json({
      error:
        'WHOOP_CLIENT_ID 未配置。请在服务环境变量中配置 WHOOP_CLIENT_ID 与 WHOOP_CLIENT_SECRET，或先使用 CSV/ZIP 导入数据。',
    });
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.get('host');
  const redirectUri =
    process.env.WHOOP_REDIRECT_URI || `${proto}://${host}/api/whoop/callback`;
  const state = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope:
      'read:recovery read:cycles read:sleep read:workout read:profile read:body_measurement offline',
    state,
  });
  res.json({
    url: `https://api.prod.whoop.com/oauth/oauth2/auth?${params.toString()}`,
    state,
  });
});

// OAuth2 callback & live WHOOP API fetch
app.get('/api/whoop/callback', async (req, res) => {
  const { code, error } = req.query;
  if (error) {
    return res.redirect(`/?whoop_error=${encodeURIComponent(String(error))}`);
  }
  if (!code || !process.env.WHOOP_CLIENT_ID || !process.env.WHOOP_CLIENT_SECRET) {
    return res.redirect('/?whoop_error=missing_config_or_code');
  }

  try {
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.headers['x-forwarded-host'] || req.get('host');
    const redirectUri =
      process.env.WHOOP_REDIRECT_URI || `${proto}://${host}/api/whoop/callback`;

    const tokenRes = await fetch('https://api.prod.whoop.com/oauth/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: String(code),
        client_id: process.env.WHOOP_CLIENT_ID,
        client_secret: process.env.WHOOP_CLIENT_SECRET,
        redirect_uri: redirectUri,
      }),
    });

    if (!tokenRes.ok) {
      const msg = await tokenRes.text();
      return res.redirect(
        `/?whoop_error=${encodeURIComponent('token_exchange_failed: ' + msg.slice(0, 120))}`
      );
    }

    const tokenData = await tokenRes.json();
    // Pass short-lived token in URL hash (never logged server-side) for client-side sync
    res.redirect(`/#whoop_token=${encodeURIComponent(tokenData.access_token || '')}`);
  } catch (err) {
    res.redirect(
      `/?whoop_error=${encodeURIComponent(err instanceof Error ? err.message : 'sync_error')}`
    );
  }
});

// Proxy WHOOP Developer v1 API requests from client using user's OAuth bearer token
app.post('/api/whoop/sync', async (req, res) => {
  const { accessToken, limit = 25 } = req.body || {};
  if (!accessToken || typeof accessToken !== 'string') {
    return res.status(400).json({ error: '缺少 WHOOP accessToken' });
  }

  const headers = { Authorization: `Bearer ${accessToken}` };
  const baseUrl = 'https://api.prod.whoop.com/developer/v1';

  const fetchCollection = async (endpoint) => {
    const items = [];
    let nextToken = null;
    let pages = 0;
    const maxPages = 12; // up to ~300 records per call
    while (pages < maxPages) {
      const url = new URL(`${baseUrl}${endpoint}`);
      url.searchParams.set('limit', String(Math.min(Number(limit) || 25, 25)));
      if (nextToken) url.searchParams.set('nextToken', nextToken);
      const r = await fetch(url.toString(), { headers });
      if (!r.ok) {
        const text = await r.text();
        throw new Error(`WHOOP API ${endpoint} failed (${r.status}): ${text.slice(0, 120)}`);
      }
      const data = await r.json();
      if (Array.isArray(data.records)) items.push(...data.records);
      nextToken = data.next_token || null;
      pages += 1;
      if (!nextToken) break;
    }
    return items;
  };

  try {
    const [cycles, recoveries, sleeps, workouts] = await Promise.all([
      fetchCollection('/cycle'),
      fetchCollection('/recovery'),
      fetchCollection('/activity/sleep'),
      fetchCollection('/activity/workout'),
    ]);
    res.json({ cycles, recoveries, sleeps, workouts });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'WHOOP API 同步失败',
    });
  }
});

// Serve static Vite build
const distDir = path.join(__dirname, 'dist');
app.use(express.static(distDir));
app.get('*', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`WHOOP Performance Lab running at http://localhost:${PORT}`);
});
