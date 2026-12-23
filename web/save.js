/* ---------------- 昵称登录 + 云存档 ----------------
 * 服务端：server/server.js（Node + Express + SQLite，静态托管本目录）
 * 登录只凭昵称（首登即建号，昵称即账号）；存档整局序列化（Set 特殊处理）；
 * 自动存档防抖挂在 render() 末尾 + 页面关闭前补存；终局（胜/负）清档；
 * 保留期限由服务端清理（默认 30 天，按最近存档时间）。
 * 服务器不可达时降级为离线模式（不弹错、不存档）；带 hash（教学/调试入口）跳过登录。 */

var svApi = null;              // { token, nickname, isNew, save(原始JSON串), savedAt, ttlDays, offline }
var svBusy = false, svDirty = false, svTimer = 0;

/* Windows 版由 WebView2 注入受限的本机存档桥；浏览器版仍按原路径请求同源 API。
 * 游戏脚本只能调用下列六个固定存档动作，不能访问任意系统文件。 */
function svDesktopBridge() {
  try {
    const bridge = typeof window !== 'undefined' && window.lostRedemptionDesktop;
    return bridge && bridge.isDesktop ? bridge : null;
  } catch (e) { return null; }
}

function svStorageUnavailableText() {
  return svDesktopBridge() ? '无法访问本机存档。' : '无法连接服务器。';
}

/* ---- 序列化：S 内的 Set（explored/brokenEdges/shortcutWalls）特殊处理 ---- */
function svEncode(s) {
  return JSON.stringify(s, (k, v) => (v instanceof Set ? { __set: Array.from(v) } : v));
}
function svDecode(str) {
  try {
    return JSON.parse(str, (k, v) =>
      (v && typeof v === 'object' && Array.isArray(v.__set) ? new Set(v.__set) : v));
  } catch (e) { return null; }
}

/* ---- DOM 引用（登录框/主页同在 #start-screen 内，共用画布背景，互斥显示） ---- */
function svUi() {
  const q = (id) => document.getElementById(id);
  return {
    screen: q('start-screen'), login: q('login-box'), nick: q('login-nick'), go: q('login-go'), msg: q('login-msg'),
    pass: q('login-pass'), forgot: q('login-forgot'), off: q('login-off'),
    start: q('start-title'), cont: q('btn-continue'), info: q('save-info'),
    badge: q('user-badge'), nickEl: q('user-nick'), setpass: q('btn-setpass'), logout: q('btn-logout'),
  };
}

/* ---- 小型确认/输入弹窗（所有动态文字走 textContent，不能成为 HTML 注入点）---- */
function svPrompt(title, hint, inputMode, okText) {
  return new Promise((resolve) => {
    const old = document.getElementById('sv-modal');
    if (old && old.remove) old.remove();
    const m = document.createElement('div');
    m.id = 'sv-modal';
    const box = document.createElement('div');
    box.id = 'sv-box';
    const heading = document.createElement('h3');
    heading.textContent = title;
    box.appendChild(heading);
    if (hint) {
      const note = document.createElement('p');
      note.className = 'sv-hint';
      note.textContent = hint;
      box.appendChild(note);
    }
    const withInput = inputMode === true || typeof inputMode === 'string';
    let input = null;
    if (withInput) {
      input = document.createElement('input');
      input.id = 'sv-input';
      input.maxLength = inputMode === 'recovery' ? 32 : 16;
      input.type = inputMode === 'recovery' ? 'text' : 'password';
      input.autocomplete = inputMode === 'recovery' ? 'one-time-code' : 'new-password';
      input.spellcheck = false;
      input.placeholder = inputMode === 'recovery' ? '恢复码（如 1A2B3C4D-…）' : '4~16 位密码';
      box.appendChild(input);
    }
    const buttons = document.createElement('div');
    buttons.id = 'sv-btns';
    const accept = document.createElement('button');
    accept.id = 'sv-ok';
    accept.textContent = okText || '确定';
    const cancel = document.createElement('button');
    cancel.id = 'sv-cancel';
    cancel.textContent = '取消';
    buttons.append(accept, cancel);
    box.appendChild(buttons);
    m.appendChild(box);
    document.body.appendChild(m);
    const finish = () => {
      let v = withInput && input ? input.value || '' : true;
      if (inputMode === 'recovery') v = v.replace(/\s/g, '').toUpperCase();
      m.remove(); resolve(v);
    };
    cancel.addEventListener('click', () => { m.remove(); resolve(withInput ? null : false); });
    accept.addEventListener('click', finish);
    if (input) {
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(); });
      input.focus();
    }
  });
}

/* 设置密码时只展示一次的恢复码。它是“忘记密码后放弃旧档”的所有权凭据，不能从服务器取回。 */
function svRecoveryCodeNotice(code) {
  return new Promise((resolve) => {
    const old = document.getElementById('sv-modal');
    if (old && old.remove) old.remove();
    const m = document.createElement('div');
    m.id = 'sv-modal';
    const box = document.createElement('div');
    box.id = 'sv-box';
    const heading = document.createElement('h3');
    heading.textContent = '保存恢复码';
    const note = document.createElement('p');
    note.className = 'sv-hint';
    note.textContent = '请复制或截图保存。以后忘记密码时，只有它能让你重开此昵称；它不会再次显示。';
    const value = document.createElement('input');
    value.className = 'sv-recovery-code';
    value.type = 'text';
    value.readOnly = true;
    value.value = String(code || '');
    value.setAttribute('aria-label', '恢复码，点击可选中复制');
    value.addEventListener('click', () => value.select());
    const buttons = document.createElement('div');
    buttons.id = 'sv-btns';
    const done = document.createElement('button');
    done.textContent = '我已保存';
    done.addEventListener('click', () => { m.remove(); resolve(); });
    buttons.appendChild(done);
    box.append(heading, note, value, buttons);
    m.appendChild(box);
    document.body.appendChild(m);
    value.focus();
    value.select();
  });
}

/* 设置/修改密码（可选密码制：设过密码后，他人输对昵称也无法读档） */
async function svSetPassFlow() {
  const ui = svUi();
  if (!svApi || svApi.offline) {
    await svPrompt('设置密码', '离线模式无法设置密码——请通过服务器地址访问（如 http://localhost:3000）后再试。', false, '知道了');
    return;
  }
  const v = await svPrompt('设置密码',
    '没有设置密码时，任何输入昵称的人都能读取并覆盖存档。设置后，只有输入密码的人能进入。设置完成后请保存恢复码；它只用于忘记密码时重开此档。',
    true, '确定');
  if (!v) return;
  if (v.length < 4 || v.length > 16) { await svPrompt('设置密码', '密码需 4~16 位。', true, '确定'); return; }
  try {
    const desktop = svDesktopBridge();
    const j = desktop
      ? await desktop.setPassword({ token: svApi.token, password: v })
      : await fetch('/api/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Token': svApi.token },
        body: JSON.stringify({ password: v }),
      }).then(r => r.json());
    if (j && j.ok) {
      svApi.hasPass = true;
      if (ui.setpass) ui.setpass.textContent = '修改密码';
      if (j.recoveryCode) await svRecoveryCodeNotice(j.recoveryCode);
      if (ui.msg) ui.msg.textContent = '密码已设置。';
    } else {
      await svPrompt('设置密码', (j && j.error) || '设置失败，请重试。', true, '确定');
    }
  } catch (e) {
    await svPrompt('设置密码', svStorageUnavailableText(), true, '确定');
  }
}

/* 忘记密码 = 放弃该档：恢复码证明这是账号主人主动发起。 */
async function svForgotFlow() {
  const ui = svUi();
  const nick = (ui.nick.value || '').trim();
  const recoveryCode = await svPrompt('恢复码重开', `将清空「${nick}」的存档与密码。请输入设置密码时保存的恢复码。`, 'recovery', '确认重开');
  if (!recoveryCode) return;
  try {
    const desktop = svDesktopBridge();
    const j = desktop
      ? await desktop.resetAccount({ nickname: nick, recoveryCode })
      : await fetch('/api/password/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: nick, recoveryCode }),
      }).then(r => r.json());
    if (j && j.ok) {
      ui.pass.classList.add('hidden');
      ui.forgot.classList.add('hidden');
      ui.pass.value = '';
      ui.msg.textContent = '已重开此档（密码解除），再次点击「进入游戏」即可。';
    } else {
      ui.msg.textContent = (j && j.error) || '重置失败，请重试。';
    }
  } catch (e) { ui.msg.textContent = svStorageUnavailableText(); }
}

/* 登录成功后进入主页（与登录框互斥显示）；有存档则显示「读取存档」；右上角亮用户名 */
function svShowStart(saveRaw) {
  const ui = svUi();
  if (ui.login) ui.login.classList.add('hidden');
  if (ui.start) ui.start.classList.remove('hidden');
  if (ui.badge) {
    ui.badge.classList.remove('hidden');
    if (ui.nickEl && svApi) ui.nickEl.textContent = svApi.nickname || '';
  }
  if (ui.setpass) {
    // 入口常驻可见（含离线模式——点击时说明原因，避免“找不到设置密码”）
    ui.setpass.classList.remove('hidden');
    ui.setpass.textContent = (svApi && svApi.hasPass) ? '修改密码' : '设置密码';
  }
  const has = !!(saveRaw && svDecode(saveRaw));
  if (ui.cont) {
    ui.cont.classList.toggle('hidden', !has);
    if (has) {
      const s = svDecode(saveRaw);
      const layerName = (s && typeof UI !== 'undefined' && UI[s.layer]) ? UI[s.layer].name : '';
      const layerShort = layerName.split('·')[0].trim() || layerName;
      ui.cont.textContent = `读取存档（第 ${s.day} 天 · ${layerShort}）`;
    }
  }
  if (ui.info) {
    ui.info.classList.toggle('hidden', !has);
    if (has && svApi) {
      const source = svApi.desktop ? '本机存档' : '云端存档';
      const retention = svApi.desktop ? '本机永久保留' : `保留 ${svApi.ttlDays || 30} 天`;
      ui.info.textContent = `${source}：${svApi.nickname} · ${retention}`;
    }
  }
}

/* 续档：解码存档 → loadState 恢复整局 → 收起开始屏 */
function svContinue() {
  if (!svApi || !svApi.save) return;
  const s = svDecode(svApi.save);
  if (!s) { const ui = svUi(); if (ui.msg) ui.msg.textContent = '存档已损坏，请重新开始。'; return; }
  if (typeof loadState === 'function' && loadState(s)) {
    const ui = svUi();
    if (ui.screen) ui.screen.classList.add('hidden');
  }
}

async function svLogin() {
  const ui = svUi();
  if (!ui.nick) return;
  const nick = (ui.nick.value || '').trim();
  if (!nick) { ui.msg.textContent = '请输入昵称'; return; }
  const pw = (ui.pass && !ui.pass.classList.contains('hidden')) ? ui.pass.value : '';
  ui.go.disabled = true;
  ui.msg.textContent = '登录中…';
  try {
    const desktop = svDesktopBridge();
    const j = desktop
      ? await desktop.login({ nickname: nick, password: pw || undefined })
      : await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: nick, password: pw || undefined }),
      }).then(r => r.json());
    if (!j || !j.ok) {
      if (j && j.needPassword) {   // 该昵称已设密码：亮出密码框与「忘记密码」入口
        if (ui.pass) { ui.pass.classList.remove('hidden'); ui.pass.focus(); }
        if (ui.forgot) ui.forgot.classList.remove('hidden');
        ui.msg.textContent = (j && j.error) || '请输入密码';
      } else {
        ui.msg.textContent = (j && j.error) || '登录失败，请重试';
      }
      ui.go.disabled = false;
      return;
    }
    svApi = { token: j.token, nickname: j.nickname, isNew: j.isNew, hasPass: !!j.hasPass,
              save: j.save, savedAt: j.savedAt, ttlDays: j.ttlDays, offline: false, desktop: !!desktop };
    try { localStorage.setItem('lr_token', j.token); localStorage.setItem('lr_nick', j.nickname); } catch (e) {}
    ui.msg.textContent = j.isNew ? '欢迎新玩家！' : `欢迎回来，${j.nickname}`;
    svShowStart(j.save);
    if (j.recoveryCode) await svRecoveryCodeNotice(j.recoveryCode);
  } catch (e) {
    // 服务器不可达：离线模式（存档仅本浏览器临时有效）
    svApi = { offline: true, nickname: nick, save: null, hasPass: false };
    ui.msg.textContent = `${svStorageUnavailableText()}已进入离线模式（本局不存档）`;
    svShowStart(null);
  } finally {
    ui.go.disabled = false;
  }
}

function svLogout() {
  const desktop = svDesktopBridge();
  if (desktop && svApi && svApi.token) desktop.logout({ token: svApi.token }).catch(() => {});
  svApi = null;
  try { localStorage.removeItem('lr_token'); localStorage.removeItem('lr_nick'); } catch (e) {}
  if (typeof location !== 'undefined') location.reload();
}

/* ---- 存档时机：render() 防抖自动存 + 关页前补存 ---- */
function scheduleSave() {
  if (!svApi || svApi.offline || !svApi.token) return;
  if (typeof scenActive !== 'undefined' && scenActive && !scenActive.finished) return;   // 教学课时不存
  if (typeof S === 'undefined' || !S.commander || S.over) return;                        // 未开局/终局不存
  svDirty = true;
  if (svTimer) return;
  svTimer = setTimeout(() => { svTimer = 0; if (svDirty) svPush(); }, 800);
}

function svPush() {
  if (!svApi || svApi.offline || !svApi.token) return;
  if (typeof scenActive !== 'undefined' && scenActive && !scenActive.finished) return;   // 教学课时不存
  if (typeof S === 'undefined' || !S.commander || S.over) return;
  if (svBusy) { svDirty = true; return; }   // 上次未完成：标记待存，完成后续推
  svBusy = true;
  svDirty = false;
  const body = svEncode(S);
  const desktop = svDesktopBridge();
  const request = desktop
    ? desktop.writeSave({ token: svApi.token, save: body })
    : fetch('/api/save', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Token': svApi.token },
      body: JSON.stringify({ save: body }),
      keepalive: true,
    }).then(r => r.json());
  request.then(j => {
    if (j && j.ok && j.savedAt) { svApi.savedAt = j.savedAt; svApi.save = body; }   // 同步最新档，续档永远读最新
  }).catch(() => {}).finally(() => {
    svBusy = false;
    if (svDirty) svPush();
  });
}

/* Windows 宿主关闭窗口前同步读取最终快照。浏览器不会调用此函数；
 * 宿主拿到结果后直接写本机档，覆盖自动存档 800ms 防抖尚未触发的空窗。 */
function svDesktopSnapshot() {
  if (!svApi || svApi.offline || !svApi.token) return null;
  if (typeof scenActive !== 'undefined' && scenActive && !scenActive.finished) return null;
  if (typeof S === 'undefined' || !S.commander) return null;
  return { token: svApi.token, save: S.over ? null : svEncode(S) };
}

/* 终局清档：本局结束，云端旧档作废（避免「重新开始」后读到已结束的局） */
function svClearSave() {
  svDirty = false;
  if (svTimer) { clearTimeout(svTimer); svTimer = 0; }
  if (!svApi || svApi.offline || !svApi.token) return;
  const desktop = svDesktopBridge();
  const request = desktop
    ? desktop.writeSave({ token: svApi.token, save: null })
    : fetch('/api/save', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Token': svApi.token },
      body: JSON.stringify({ save: null }),
      keepalive: true,
    });
  request.catch(() => {});
  svApi.save = null;
}

/* ---- 启动：带 hash（教学演练/调试入口）直接进原流程；否则先登录/自动续登 ---- */
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('load', () => {
    const ui = svUi();
    if (!ui.login) return;
    if (ui.go) ui.go.addEventListener('click', svLogin);
    if (ui.nick) ui.nick.addEventListener('keydown', (e) => { if (e.key === 'Enter') svLogin(); });
    if (ui.pass) ui.pass.addEventListener('keydown', (e) => { if (e.key === 'Enter') svLogin(); });
    if (ui.off) ui.off.addEventListener('click', () => { svApi = { offline: true, save: null, hasPass: false }; svShowStart(null); });
    if (ui.cont) ui.cont.addEventListener('click', svContinue);
    if (ui.logout) ui.logout.addEventListener('click', svLogout);
    if (ui.setpass) ui.setpass.addEventListener('click', svSetPassFlow);
    if (ui.forgot) ui.forgot.addEventListener('click', svForgotFlow);

    const h = (typeof location !== 'undefined' && location.hash) || '';
    if (h) { if (ui.start) ui.start.classList.remove('hidden'); if (ui.login) ui.login.classList.add('hidden'); return; }

    // 有本地令牌 → 自动续登（后台取档，成功后直接进开始界面）
    let token = '';
    try { token = localStorage.getItem('lr_token') || ''; } catch (e) {}
    if (token) {
      const desktop = svDesktopBridge();
      const request = desktop ? desktop.readSave(token) : fetch('/api/save', { headers: { 'X-Token': token } }).then(r => r.json());
      request.then(j => {
        if (j && j.ok) {
          svApi = { token, nickname: j.nickname || '', hasPass: !!j.hasPass,
                    save: j.save, savedAt: j.savedAt, ttlDays: j.ttlDays, offline: false, desktop: !!desktop };
          svShowStart(j.save);
        } else {
          try { localStorage.removeItem('lr_token'); localStorage.removeItem('lr_nick'); } catch (e) {}
        }
      }).catch(() => { svApi = { offline: true, save: null, hasPass: false }; svShowStart(null); });
      return;
    }
    // 无令牌：显示登录屏（开始界面由 save.js 初始隐藏）
  });
  window.addEventListener('beforeunload', () => svPush());
}
