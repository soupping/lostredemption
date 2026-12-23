'use strict';
/* SQLite 存取层（Node 内置 node:sqlite，零原生依赖；需 Node 22.5+，推荐 Node 24）
 * players 单表：昵称即账号 + 可选密码（scrypt 哈希）+ 整局存档 JSON + 时间戳 */
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

// GAME_DATA_DIR 便于容器、测试和多实例把运行数据与代码目录分开；未配置时保持原有位置。
const DATA_DIR = process.env.GAME_DATA_DIR
  ? path.resolve(process.env.GAME_DATA_DIR)
  : path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_FILE = path.join(DATA_DIR, 'game.db');
const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode = WAL');    // WAL 模式：并发读 + 崩溃安全（README 承诺的模式，这里真正开启）
db.exec('PRAGMA synchronous = NORMAL');  // WAL 下 NORMAL 足够安全，写入更快
db.exec('PRAGMA busy_timeout = 5000');

db.exec(`CREATE TABLE IF NOT EXISTS players (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nickname   TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  last_seen  TEXT NOT NULL,
  token      TEXT,
  save_json  TEXT,
  saved_at   TEXT
)`);

// 旧库迁移：新增可选密码列
const cols = db.prepare('PRAGMA table_info(players)').all().map(c => c.name);
if (!cols.includes('pass_hash')) db.exec('ALTER TABLE players ADD COLUMN pass_hash TEXT');
if (!cols.includes('pass_salt')) db.exec('ALTER TABLE players ADD COLUMN pass_salt TEXT');
// 令牌和恢复码都是可直接操作账号的凭据，不在数据库中保留原文。
// 旧库保留 token 列做一次按需迁移；首次用旧令牌读档时会自动散列并清空原文。
if (!cols.includes('token_hash')) db.exec('ALTER TABLE players ADD COLUMN token_hash TEXT');
if (!cols.includes('recovery_hash')) db.exec('ALTER TABLE players ADD COLUMN recovery_hash TEXT');
db.exec('CREATE INDEX IF NOT EXISTS idx_players_token_hash ON players(token_hash)');

const now = () => new Date().toISOString();
const TOKEN_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const get = (sql, ...p) => db.prepare(sql).get(...p);
const run = (sql, ...p) => db.prepare(sql).run(...p);

/* ---- 密码哈希：scrypt + 独立盐，恒定时间比较 ---- */
function hashPassword(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (error, derived) => {
      if (error) reject(error);
      else resolve(derived.toString('hex'));
    });
  });
}
function newSalt() {
  return crypto.randomBytes(16).toString('hex');
}
async function verifyPassword(password, salt, hash) {
  try {
    const calc = Buffer.from(await hashPassword(password, salt), 'hex');
    const want = Buffer.from(hash, 'hex');
    return calc.length === want.length && crypto.timingSafeEqual(calc, want);
  } catch (e) { return false; }
}

function hashSecret(value, domain) {
  return crypto.createHash('sha256').update(domain).update(String(value)).digest();
}
function toStoredHash(value, domain) {
  return hashSecret(value, domain).toString('hex');
}
function verifySecret(value, stored, domain) {
  try {
    const actual = hashSecret(value, domain);
    const expected = Buffer.from(String(stored || ''), 'hex');
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch (e) { return false; }
}
function newRecoveryCode() {
  const raw = crypto.randomBytes(12).toString('hex').toUpperCase();
  return `${raw.slice(0, 8)}-${raw.slice(8, 16)}-${raw.slice(16, 24)}`;
}
function normalizeRecoveryCode(code) {
  const normalized = String(code || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return /^[0-9A-F]{24}$/.test(normalized) ? normalized : '';
}

module.exports = {
  dataPath: DB_FILE,
  /* 取号或建号（不签发 token——密码校验通过后由 issueToken 签发） */
  getOrCreate(nickname) {
    let row = get('SELECT * FROM players WHERE nickname = ?', nickname);
    const isNew = !row;
    if (!row) {
      const t = now();
      // 两个并发的首次登录可能同时看到“未建号”；INSERT OR IGNORE 保证其中只有一个成功。
      const result = run('INSERT OR IGNORE INTO players (nickname, created_at, last_seen) VALUES (?,?,?)', nickname, t, t);
      row = get('SELECT * FROM players WHERE nickname = ?', nickname);
      return { row, isNew: Number(result.changes) === 1 };
    }
    return { row, isNew };
  },
  issueToken(id) {
    const token = crypto.randomUUID();
    run('UPDATE players SET token = NULL, token_hash = ?, last_seen = ? WHERE id = ?',
      toStoredHash(token, 'lost-redemption.token.v1\0'), now(), id);
    return token;
  },
  hasPassword(nickname) {
    const r = get('SELECT pass_hash FROM players WHERE nickname = ?', nickname);
    return !!(r && r.pass_hash);
  },
  async checkPassword(nickname, password) {
    const r = get('SELECT pass_hash, pass_salt FROM players WHERE nickname = ?', nickname);
    if (!r || !r.pass_hash) return true;   // 未设密码：免密通过
    return verifyPassword(String(password || ''), r.pass_salt, r.pass_hash);
  },
  async setPassword(nickname, password) {
    const salt = newSalt();
    const hash = await hashPassword(String(password), salt);
    const recoveryCode = newRecoveryCode();
    run('UPDATE players SET pass_hash = ?, pass_salt = ?, recovery_hash = ? WHERE nickname = ?',
      hash, salt, toStoredHash(normalizeRecoveryCode(recoveryCode), 'lost-redemption.recovery.v1\0'), nickname);
    return recoveryCode;
  },
  // 旧版已设密码账号没有恢复码：在一次成功的密码登录后补发，而不让无凭据请求重置它。
  ensureRecoveryCode(id) {
    const row = get('SELECT pass_hash, recovery_hash FROM players WHERE id = ?', id);
    if (!row || !row.pass_hash || row.recovery_hash) return null;
    const recoveryCode = newRecoveryCode();
    run('UPDATE players SET recovery_hash = ? WHERE id = ?',
      toStoredHash(normalizeRecoveryCode(recoveryCode), 'lost-redemption.recovery.v1\0'), id);
    return recoveryCode;
  },
  findByToken(token) {
    const value = String(token || '');
    // 当前与旧版令牌都由 crypto.randomUUID() 签发；先过滤畸形 Header，避免无效输入进入哈希和数据库查询。
    if (!TOKEN_RE.test(value)) return null;
    const hash = toStoredHash(value, 'lost-redemption.token.v1\0');
    const hashed = get('SELECT * FROM players WHERE token_hash = ?', hash);
    if (hashed) return hashed;
    // 兼容升级前尚未过期的会话；成功使用后立即去掉可读的旧 token。
    const legacy = get('SELECT * FROM players WHERE token = ?', value);
    if (!legacy) return null;
    run('UPDATE players SET token = NULL, token_hash = ? WHERE id = ?', hash, legacy.id);
    legacy.token = null;
    legacy.token_hash = hash;
    return legacy;
  },
  save(nickname, json) {
    const t = now();
    run('UPDATE players SET save_json = ?, saved_at = ? WHERE nickname = ?', json, t, nickname);
    return t;
  },
  clearSave(nickname) {
    run('UPDATE players SET save_json = NULL, saved_at = NULL WHERE nickname = ?', nickname);
  },
  /* 恢复码验证通过后才允许放弃该档；避免“只知道昵称”就能恶意毁档。 */
  resetAccount(nickname, recoveryCode) {
    const row = get('SELECT id, recovery_hash FROM players WHERE nickname = ?', nickname);
    const code = normalizeRecoveryCode(recoveryCode);
    if (!row || !code || !verifySecret(code, row.recovery_hash, 'lost-redemption.recovery.v1\0')) return false;
    run('UPDATE players SET save_json = NULL, saved_at = NULL, pass_hash = NULL, pass_salt = NULL, recovery_hash = NULL, token = NULL, token_hash = NULL WHERE id = ?', row.id);
    return true;
  },
  /* 保留期限清理：有存档按最近存档时间，从未存档按建号时间 */
  cleanup(ttlDays) {
    const cutoff = new Date(Date.now() - ttlDays * 86400000).toISOString();
    const info = run(
      'DELETE FROM players WHERE (saved_at IS NULL AND created_at < ?) OR (saved_at IS NOT NULL AND saved_at < ?)',
      cutoff, cutoff);
    return Number(info.changes);
  },
  count() {
    return Number(get('SELECT COUNT(*) AS c FROM players').c);
  },
};
