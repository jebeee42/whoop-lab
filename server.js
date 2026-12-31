import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '10mb' }));

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

function getRedirectUri(req) {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.get('host');
  return process.env.WHOOP_REDIRECT_URI || `${proto}://${host}/api/whoop/callback`;
}

// Health check endpoint
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

// WHOOP Developer API status check
app.get('/api/whoop/status', (req, res) => {
  const configured = Boolean(
    process.env.WHOOP_CLIENT_ID && process.env.WHOOP_CLIENT_SECRET
  );
  res.json({
    configured,
    redirectUri: getRedirectUri(req),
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

// Generate WHOOP OAuth2 authorize URL (supports either server env vars or user-supplied clientId)
app.get('/api/whoop/auth-url', (req, res) => {
  const clientId = String(req.query.clientId || process.env.WHOOP_CLIENT_ID || '').trim();
  if (!clientId) {
    return res.status(400).json({
      error: '请先填入你的 WHOOP Client ID（在 developer-dashboard.whoop.com 创建应用获取）。',
    });
  }
  const redirectUri = getRedirectUri(req);
  const state =
    Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-6);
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
    redirectUri,
    state,
  });
});

// OAuth2 callback
app.get('/api/whoop/callback', async (req, res) => {
  const { code, error, error_description } = req.query;
  if (error) {
    const msg = error_description ? `${error}: ${error_description}` : String(error);
    return res.redirect(`/?whoop_error=${encodeURIComponent(msg)}`);
  }
  if (!code) {
    return res.redirect('/?whoop_error=missing_authorization_code');
  }

  // If server-level credentials exist, exchange directly on the server
  if (process.env.WHOOP_CLIENT_ID && process.env.WHOOP_CLIENT_SECRET) {
    try {
      const tokenRes = await fetch('https://api.prod.whoop.com/oauth/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: String(code),
          client_id: process.env.WHOOP_CLIENT_ID,
          client_secret: process.env.WHOOP_CLIENT_SECRET,
          redirect_uri: getRedirectUri(req),
        }),
      });
      if (!tokenRes.ok) {
        const msg = await tokenRes.text();
        return res.redirect(
          `/?whoop_error=${encodeURIComponent('token_exchange_failed: ' + msg.slice(0, 140))}`
        );
      }
      const tokenData = await tokenRes.json();
      const refreshSuffix = tokenData.refresh_token
        ? `&whoop_refresh=${encodeURIComponent(tokenData.refresh_token)}`
        : '';
      return res.redirect(
        `/#whoop_token=${encodeURIComponent(tokenData.access_token || '')}${refreshSuffix}`
      );
    } catch (err) {
      return res.redirect(
        `/?whoop_error=${encodeURIComponent(err instanceof Error ? err.message : 'sync_error')}`
      );
    }
  }

  // Otherwise hand the one-time authorization code back to the client in URL hash
  // so it can complete exchange via POST /api/whoop/exchange with user's session credentials
  return res.redirect(`/#whoop_code=${encodeURIComponent(String(code))}`);
});

// Exchange authorization code for WHOOP access token (supports user-supplied Client ID & Secret)
app.post('/api/whoop/exchange', async (req, res) => {
  const { code, clientId, clientSecret } = req.body || {};
  const cid = String(clientId || process.env.WHOOP_CLIENT_ID || '').trim();
  const csec = String(clientSecret || process.env.WHOOP_CLIENT_SECRET || '').trim();

  if (!code || !cid || !csec) {
    return res.status(400).json({
      error: '缺少授权码 code、Client ID 或 Client Secret，请重新发起授权。',
    });
  }

  try {
    const tokenRes = await fetch('https://api.prod.whoop.com/oauth/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: String(code),
        client_id: cid,
        client_secret: csec,
        redirect_uri: getRedirectUri(req),
      }),
    });

    const rawText = await tokenRes.text();
    if (!tokenRes.ok) {
      return res.status(tokenRes.status).json({
        error: `WHOOP Token 换取失败 (${tokenRes.status}): ${rawText.slice(0, 200)}`,
      });
    }
    const tokenData = JSON.parse(rawText);
    res.json({
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token || null,
      expires_in: tokenData.expires_in,
      scope: tokenData.scope,
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'WHOOP Token 换取异常',
    });
  }
});

// Refresh WHOOP OAuth2 access token using rotating refresh token
app.post('/api/whoop/refresh', async (req, res) => {
  const { refreshToken, clientId, clientSecret } = req.body || {};
  const cid = String(clientId || process.env.WHOOP_CLIENT_ID || '').trim();
  const csec = String(clientSecret || process.env.WHOOP_CLIENT_SECRET || '').trim();

  if (!refreshToken || !cid || !csec) {
    return res.status(400).json({
      error: '缺少 refreshToken、Client ID 或 Client Secret，无法自动刷新授权。',
    });
  }

  try {
    const tokenRes = await fetch('https://api.prod.whoop.com/oauth/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: String(refreshToken),
        client_id: cid,
        client_secret: csec,
        scope: 'offline',
      }),
    });

    const rawText = await tokenRes.text();
    if (!tokenRes.ok) {
      return res.status(tokenRes.status).json({
        error: `WHOOP Token 刷新失败 (${tokenRes.status}): ${rawText.slice(0, 200)}`,
        reauthRequired: tokenRes.status === 400 || tokenRes.status === 401,
      });
    }
    const tokenData = JSON.parse(rawText);
    res.json({
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token || null,
      expires_in: tokenData.expires_in,
      scope: tokenData.scope,
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'WHOOP Token 刷新异常',
    });
  }
});

// Proxy WHOOP Developer v2 API requests (with v1 fallback) using user's OAuth bearer token
app.post('/api/whoop/sync', async (req, res) => {
  const { accessToken, limit = 25, start, maxPages } = req.body || {};
  if (!accessToken || typeof accessToken !== 'string') {
    return res.status(400).json({ error: '缺少 WHOOP accessToken' });
  }

  const pagesLimit = Math.max(1, Math.min(Number(maxPages) || 15, 20));
  const validStart =
    typeof start === 'string' && !Number.isNaN(Date.parse(start)) ? start : null;
  const headers = { Authorization: `Bearer ${accessToken}` };

  const fetchCollection = async (endpoint) => {
    const tryBase = async (version) => {
      const baseUrl = `https://api.prod.whoop.com/developer/${version}`;
      const items = [];
      let nextToken = null;
      let pages = 0;
      while (pages < pagesLimit) {
        const url = new URL(`${baseUrl}${endpoint}`);
        url.searchParams.set('limit', String(Math.min(Number(limit) || 25, 25)));
        if (validStart) url.searchParams.set('start', validStart);
        if (nextToken) url.searchParams.set('nextToken', nextToken);
        const r = await fetch(url.toString(), { headers });
        if (!r.ok) {
          const text = await r.text();
          const err = new Error(`WHOOP ${version} ${endpoint} (${r.status}): ${text.slice(0, 140)}`);
          err.status = r.status;
          throw err;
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
      return await tryBase('v2');
    } catch (err) {
      if (err && err.status === 404) {
        return await tryBase('v1');
      }
      throw err;
    }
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
