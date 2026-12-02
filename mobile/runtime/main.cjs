const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { serveQq, requestQq } = require('./qqBridge.cjs');
const { createPrivateStorage } = require('./privateStorage.cjs');
const { createKugouApiBridge } = require('./kugou/kugouApiBridge.cjs');
const { createQishuiApiBridge } = require('./qishui/qishuiApiBridge.cjs');
const { createPrivateStore } = require('./privateStore.cjs');
const { requestKugouPlain } = require('./kugouPlain.cjs');

require('./compat.cjs').installUtf8DecoderCompat();

// Embedded desktop music adapters. Only the private native bridge can access this loopback endpoint.
const stateDir = process.argv[2];
const secret = process.argv[3];
if (!stateDir || !secret) throw new Error('Private runtime arguments missing');
process.env.TMPDIR = stateDir;
// Android may suppress safeGetenv under its app security context. All desktop adapters
// must use our writable private directory rather than falling back to /tmp.
require('node:os').tmpdir = () => stateDir;
process.env.platform = 'lite';
fs.mkdirSync(stateDir, { recursive: true });
process.chdir(stateDir);
const tokenPath = path.join(stateDir, 'anonymous_token');
if (!fs.existsSync(tokenPath)) fs.writeFileSync(tokenPath, '', { mode: 0o600 });
const ncmRoot = path.dirname(require.resolve('@neteasecloudmusicapienhanced/api/package.json'));
const kgRoot = path.dirname(require.resolve('kugoumusicapi/package.json'));
const ncmUtil = require(path.join(ncmRoot, 'util'));
const { createNeteaseKeyInitializer } = require('./neteaseKey.cjs');
global.deviceId = ncmUtil.generateDeviceId();
const initializeNeteaseKey = createNeteaseKeyInitializer(stateDir, global.deviceId,
  (...args) => require(path.join(ncmRoot, 'util/xeapiKey')).getXeapiPublicKey(...args));
global.cnIp = ncmUtil.generateRandomChineseIP();
const sessionFile = path.join(stateDir, 'kugou-session.json');
let session = {};
try { session = JSON.parse(fs.readFileSync(sessionFile, 'utf8')); } catch {}
const kugou = createKugouApiBridge({
  safeStorage: createPrivateStorage(stateDir),
  platform: 'android',
  store: { get: key => session[key], set: (key, value) => {
    session[key] = value;
    fs.writeFileSync(sessionFile + '.tmp', JSON.stringify(session), { mode: 0o600 });
    fs.renameSync(sessionFile + '.tmp', sessionFile);
  } },
  apiLoader: () => new Proxy({}, { get: (_, operation) => {
    if (typeof operation !== 'string' || !/^[a-z_]+$/.test(operation)) return undefined;
    const moduleFile = path.join(kgRoot, 'module', operation + '.js');
    if (!fs.existsSync(moduleFile)) return undefined;
    return params => require(moduleFile)(params, (...args) => require(path.join(kgRoot, 'util/request')).createRequest(...args));
  } }),
});

const qishui = createQishuiApiBridge({
  store: createPrivateStore(stateDir, 'qishui-session.json'),
  safeStorage: createPrivateStorage(stateDir),
  log: () => {},
  warn: () => console.warn('[Qishui] Private music request failed'),
});

async function dispatch(provider, endpoint, method = 'GET', payload = '') {
  if (provider === 'qishui') {
    if (!/^\/[a-z_]+$/.test(endpoint) || method !== 'POST') throw new Error('Invalid Qishui operation');
    return qishui.request(endpoint.slice(1), JSON.parse(payload || '{}'));
  }
  if (provider === 'qq') {
    if (!/^\/(login\/|logout(?:\?|$)|user\/|recommend\/|search(?:\?|$)|radio\/|song\/|get[A-Za-z]+(?:\/|\?|$))/.test(endpoint)) throw new Error('Invalid QQ operation');
    return requestQq(endpoint, stateDir, server.address().port, secret, method, payload);
  }
  const url = new URL(endpoint, 'http://localhost');
  const operation = url.pathname.slice(1).replace(/\//g, '_');
  if (!/^[a-zA-Z0-9_]+$/.test(operation)) throw new Error('Invalid operation');
  const params = provider === 'kugou' && method === 'POST' ? JSON.parse(payload || '{}') : Object.fromEntries(url.searchParams);
  // No externally supplied proxy or target host is accepted by the embedded service.
  delete params.proxy; delete params.domain; delete params.realIP;
  if (provider === 'kugou') {
    if (operation === 'folia_anonymous_search' || operation === 'folia_legacy_play_info') return requestKugouPlain(operation, params);
    try { return { ok: true, data: await kugou.request(operation, params) }; }
    catch (error) {
      return { ok: false, message: String(error.message).replace(/https?:\S+/g, '[url]').replace(/[A-Za-z0-9_-]{24,}/g, '[redacted]').slice(0, 240) };
    }
  }
  if (provider !== 'netease') throw new Error('Unknown provider');
  const file = path.join(ncmRoot, 'module', operation + '.js');
  if (!fs.existsSync(file)) throw new Error('Unknown music operation');
  params.cookie = ncmUtil.cookieToJson(params.cookie || '');
  params.timeout = 12000;
  // Use the package's default transport, including its signed key registration.
  if (operation === 'song_url_v1') await initializeNeteaseKey();
  const result = await require(file)(params, (...args) => require(path.join(ncmRoot, 'util/request'))(...args));
  const body = result.body ?? result;
  if (Array.isArray(result.cookie) && result.cookie.length && !body.cookie) body.cookie = result.cookie.join(';');
  return body;
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  if (req.headers['x-folia-token'] !== secret) { res.writeHead(403); res.end('{}'); return; }
  if (req.url.startsWith('/qq/')) {
    try { return serveQq(req, res, stateDir); }
    catch { res.writeHead(503); res.end(JSON.stringify({code:503,message:'QQ music runtime unavailable'})); return; }
  }
  if (req.url === '/health') { res.end(JSON.stringify({ ready: true, node: process.version, providers: ['netease', 'kugou', 'qq', 'qishui'] })); return; }
  if (req.method !== 'POST' || req.url !== '/request') { res.writeHead(404); res.end('{}'); return; }
  try {
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > 256000) throw new Error('Request too large'); }
    const { provider, endpoint, method, payload } = JSON.parse(raw);
    res.end(JSON.stringify({ data: await dispatch(provider, endpoint, method, payload) }));
  } catch (error) {
    // Keep upstream cookies, URLs and credentials out of logs and client diagnostics.
    const body = error && typeof error.body === 'object' ? error.body : null;
    if (body) res.end(JSON.stringify({ data: body }));
    else { res.end(JSON.stringify({ data: {code:502, file:error?.path ? path.basename(error.path) : undefined, diagnostic: String(error?.code || error?.name || 'UNKNOWN').replace(/[^A-Za-z0-9_]/g, '').slice(0,64), upstreamCode: error?.errorCode, httpStatus: error?.status, detail: error?.name === 'KuGouApiError' ? String(error.message).replace(/https?:\S+/g, '[url]').replace(/[A-Za-z0-9_-]{24,}/g,'[redacted]').slice(0,200) : undefined, frames: String(error?.stack || '').split('\n').slice(1,7).map(line => line.match(/([A-Za-z0-9_.-]+\.[cm]?js):(\d+):(\d+)/)?.[0]).filter(Boolean)} })); }
  }
});
server.listen(0, '127.0.0.1', () => {
  fs.writeFileSync(path.join(stateDir, 'port.tmp'), String(server.address().port), { mode: 0o600 });
  fs.renameSync(path.join(stateDir, 'port.tmp'), path.join(stateDir, 'port'));
  console.info('Folia embedded music runtime ready');
});
