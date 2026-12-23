'use strict';
/* 失落救赎 · 单进程服务器：静态托管 web/ + 昵称登录/云存档 API
 * 启动：npm install && npm start（默认 3000 端口）
 * 环境变量：PORT（端口）、HOST（监听地址，默认 0.0.0.0）、SAVE_TTL_DAYS（存档保留天数，默认 30）、
 *           LOGIN_RATE_PER_MIN（登录限速，默认 10）、TRUST_PROXY（反向代理信任，默认 loopback） */
const path = require('path');
const express = require('express');
const db = require('./db');

function envInteger(value, fallback, min, max) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

const PORT = envInteger(process.env.PORT, 3000, 1, 65535);
const HOST = process.env.HOST || '0.0.0.0';
const SAVE_TTL_DAYS = envInteger(process.env.SAVE_TTL_DAYS, 30, 1, 3650);
const LOGIN_RATE_PER_MIN = envInteger(process.env.LOGIN_RATE_PER_MIN, 10, 1, 120);
const NICK_RE = /^[\u4e00-\u9fa5A-Za-z0-9_]{1,12}$/;

const app = express();
app.disable('x-powered-by');
// 非开发环境不向客户端输出堆栈等调试信息
app.set('env', process.env.NODE_ENV || 'production');
/* 反向代理信任：默认只信任本机回环代理——同机 Nginx 反代时能取到真实客户端 IP，
 * 登录限速才真正按「同 IP」计算（否则所有人的 req.ip 都是 127.0.0.1，限速变成全站共享）。
 * Docker 等非回环代理场景设 TRUST_PROXY=1（信任第一跳）。 */
const TRUST_PROXY = process.env.TRUST_PROXY;
app.set('trust proxy', TRUST_PROXY === undefined ? 'loopback' : (TRUST_PROXY === '1' ? 1 : TRUST_PROXY));
/* 浏览器端不执行内联脚本；本地 WebView2 也在 index.html 中带同一份 CSP 元标签。 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "frame-src 'none'",
].join('; ');
/* 基础安全响应头 */
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'no-referrer');
  res.set('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  res.set('Cross-Origin-Opener-Policy', 'same-origin');
  res.set('Cross-Origin-Resource-Policy', 'same-origin');
  res.set('Permissions-Policy', 'camera=(), geolocation=(), microphone=(), payment=(), usb=()');
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
  next();
});
app.use(express.json({ limit: '1mb' }));
/* HTML 页面不缓存（JS/CSS 靠 ?v= 版本号强制换新）：改版后刷新即生效，杜绝旧页面+旧资源组合 */
app.use((req, res, next) => {
  if (req.path === '/' || /\.html$/i.test(req.path)
    || /(?:^|\/)(?:favicon|apple-touch-icon|icon-\d+|lost-redemption-mark-v\d+(?:-\d+)?)\.(?:svg|ico|png)$/i.test(req.path)) {
    res.set('Cache-Control', 'no-cache, must-revalidate');
  }
  next();
});
app.use(express.static(path.join(__dirname, '..', 'web'), {
  // index.html 中的 JS/CSS 均带版本参数；稳定版本资源可直接命中缓存，避免每次进游戏重新校验大脚本。
  setHeaders(res, filePath) {
    if (/\.(?:js|css)$/i.test(filePath)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
  },
}));

/* ---- 登录限速：同 IP 每分钟 N 次（登录与密码重置共用；LOGIN_RATE_PER_MIN 可配，默认 10） ---- */
const loginHits = new Map();
const RATE_WINDOW_MS = 60 * 1000;
const MAX_RATE_KEYS = 10000;
function pruneLoginHits(now) {
  for (const [ip, hits] of loginHits) {
    const fresh = hits.filter(t => now - t < RATE_WINDOW_MS);
    if (fresh.length) loginHits.set(ip, fresh);
    else loginHits.delete(ip);
  }
}
const rateLimit = (req, res, next) => {
  const now = Date.now();
  const ip = req.ip || req.socket.remoteAddress || '?';
  const arr = (loginHits.get(ip) || []).filter(t => now - t < RATE_WINDOW_MS);
  if (arr.length >= LOGIN_RATE_PER_MIN) return res.status(429).json({ ok: false, error: '操作过于频繁，请稍后再试' });
  // X-Forwarded-For 配错或恶意请求不能让 Map 无限增长；优先删过期项，满额时淘汰最久未访问的键。
  if (!loginHits.has(ip) && loginHits.size >= MAX_RATE_KEYS) {
    pruneLoginHits(now);
    if (loginHits.size >= MAX_RATE_KEYS) loginHits.delete(loginHits.keys().next().value);
  }
  arr.push(now);
  loginHits.set(ip, arr);
  next();
};
const rateCleanup = setInterval(() => pruneLoginHits(Date.now()), RATE_WINDOW_MS);
rateCleanup.unref();

app.post('/api/login', rateLimit, async (req, res, next) => {
  try {
    const nick = String((req.body && req.body.nickname) || '').trim();
    if (!NICK_RE.test(nick))
      return res.status(400).json({ ok: false, error: '昵称需为 1~12 位中文/字母/数字/下划线' });

    const { row, isNew } = db.getOrCreate(nick);
    // 可选密码：异步 scrypt 在 libuv 工作线程执行，不阻塞同一进程的存档读取和静态资源响应。
    if (row.pass_hash) {
      const pw = String((req.body && req.body.password) || '');
      if (!pw) return res.json({ ok: false, needPassword: true, error: '该昵称已设置密码，请输入密码' });
      if (!(await db.checkPassword(nick, pw))) return res.json({ ok: false, needPassword: true, error: '密码错误' });
    }
    const recoveryCode = row.pass_hash ? db.ensureRecoveryCode(row.id) : null;
    const token = db.issueToken(row.id);
    res.json({
      ok: true, isNew, nickname: row.nickname, token,
      hasPass: !!row.pass_hash,
      recoveryCode,
      save: row.save_json || null,          // 原始 JSON 串，客户端自行反序列化
      savedAt: row.saved_at || null,
      ttlDays: SAVE_TTL_DAYS,
    });
  } catch (error) { next(error); }
});

/* ---- 令牌校验（读档/存档/设置密码） ---- */
const auth = (req, res, next) => {
  const token = String(req.headers['x-token'] || '');
  const p = db.findByToken(token);
  if (!p) return res.status(401).json({ ok: false, error: '登录已失效，请重新输入昵称' });
  req.player = p;
  next();
};

app.get('/api/save', auth, (req, res) => {
  res.json({
    ok: true, nickname: req.player.nickname, hasPass: !!req.player.pass_hash,
    save: req.player.save_json || null,
    savedAt: req.player.saved_at || null,
    ttlDays: SAVE_TTL_DAYS,
  });
});

app.put('/api/save', auth, (req, res) => {
  const save = req.body && req.body.save;
  if (save === null) {          // 只有显式 save=null 才算清档（终局后作废旧档）
    db.clearSave(req.player.nickname);
    return res.json({ ok: true, savedAt: null, cleared: true });
  }
  if (typeof save !== 'string' || !save.length) return res.status(400).json({ ok: false, error: '存档格式错误' });
  if (Buffer.byteLength(save, 'utf8') > 800 * 1024) return res.status(413).json({ ok: false, error: '存档过大' });
  const t = db.save(req.player.nickname, save);
  res.json({ ok: true, savedAt: t });
});

/* 设置/修改密码（登录后，令牌校验；4~16 位） */
app.post('/api/password', auth, async (req, res, next) => {
  try {
    const pw = String((req.body && req.body.password) || '');
    if (pw.length < 4 || pw.length > 16) return res.status(400).json({ ok: false, error: '密码需 4~16 位' });
    const recoveryCode = await db.setPassword(req.player.nickname, pw);
    res.json({ ok: true, recoveryCode });
  } catch (error) { next(error); }
});

/* 忘记密码 = 放弃该档：必须验证设置密码时领取的恢复码，不能只靠昵称毁档。 */
app.post('/api/password/reset', rateLimit, (req, res) => {
  const nick = String((req.body && req.body.nickname) || '').trim();
  if (!NICK_RE.test(nick)) return res.status(400).json({ ok: false, error: '昵称格式错误' });
  const recoveryCode = String((req.body && req.body.recoveryCode) || '');
  if (!db.resetAccount(nick, recoveryCode))
    return res.status(401).json({ ok: false, error: '恢复码无效。旧账号请先用密码登录一次以领取恢复码。' });
  res.json({ ok: true, error: null, message: '已重开该昵称的存档（密码已解除）' });
});

app.get('/api/health', (req, res) => {
  if (process.env.HEALTH_DETAILS === '1')
    return res.json({ ok: true, players: db.count(), ttlDays: SAVE_TTL_DAYS, uptime: Math.round(process.uptime()) });
  res.json({ ok: true });
});

/* ---- 保留期限清理：启动时 + 每 6 小时 ---- */
const cleanup = () => {
  try { const n = db.cleanup(SAVE_TTL_DAYS); if (n) console.log(`[cleanup] 清理过期存档 ${n} 个`); }
  catch (e) { console.error('[cleanup] 失败：', e.message); }
};
cleanup();
setInterval(cleanup, 6 * 3600 * 1000).unref();

/* JSON 解析/体积错误不能回退成 Express 的 HTML 错误页，也不向客户端泄露内部错误详情。 */
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error && error.type === 'entity.parse.failed')
    return res.status(400).json({ ok: false, error: '请求 JSON 格式错误' });
  if (error && error.type === 'entity.too.large')
    return res.status(413).json({ ok: false, error: '请求体过大' });
  console.error(`[server] ${req.method} ${req.path} 失败：${error && error.message || error}`);
  res.status(500).json({ ok: false, error: '服务器暂时无法处理请求，请稍后重试' });
});

const shownHost = HOST === '0.0.0.0' ? 'localhost' : HOST;
app.listen(PORT, HOST, () => {
  console.log(`失落救赎 · 服务器已启动：http://${shownHost}:${PORT}`);
  console.log(`静态目录：web/　存档保留：${SAVE_TTL_DAYS} 天　数据库：${db.dataPath}`);
});
