'use strict';

/* 轻交互用 WebAudio 合成；战斗与攻城用 REAPER 离线混音的采样。 */
(function () {
  let ctx = null;
  let enabled = localStorage.getItem('lr-sfx') !== 'off';
  // 结果音由按钮事件的处理函数先触发；略过同一次 click 的通用按键音，避免叠成两声。
  let suppressUiUntil = 0;
  const lastPlayed = Object.create(null);
  const samplePools = new Map();
  const activeSamples = new Set();
  const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const clampVol = v => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0.6));
  function playSample(name, delayMs, volume) {
    const fire = () => {
      if (!enabled || typeof Audio !== 'function') return;
      let pool = samplePools.get(name);
      if (!pool) { pool = []; samplePools.set(name, pool); }
      let node = pool.find(n => n.paused || n.ended);
      if (!node && pool.length < 4) {
        try {
          node = new Audio(`media/${name}.mp3`);
          node.preload = 'auto';
          pool.push(node);
        } catch (e) { return; }
      }
      if (!node) {
        pool.next = ((pool.next || 0) + 1) % pool.length;
        node = pool[pool.next];
      }
      try {
        node.pause();
        node.currentTime = 0;
        node.volume = clampVol(volume);
        activeSamples.add(node);
        node.addEventListener('ended', () => activeSamples.delete(node), { once: true });
        const playback = node.play();
        if (playback && playback.catch) playback.catch(() => {});
      } catch (e) {}
    };
    if (delayMs > 0) setTimeout(fire, delayMs);
    else fire();
  }
  function stopSamples() {
    for (const node of activeSamples) {
      try { node.pause(); } catch (e) {}
    }
    activeSamples.clear();
  }
  const soundGap = {
    ui: 60, train: 120, recruit: 120, resource: 120, trade: 120, rest: 120,
    soul: 120, build: 120, 'space-build': 140, 'space-move': 140, 'space-fold': 180,
    'move-mid': 90, 'move-upper': 90, 'move-lower': 90, danger: 800,
    'battle-clash': 100, 'battle-win': 220, 'battle-loss': 380, 'battle-retreat': 260,
    'soul-clash': 100, 'soul-win': 220, 'soul-loss': 380,
    'arrow-volley': 130, 'arrow-in': 130, 'bolt-shot': 55, 'bomb-volley': 80,
    'bomb': 160, 'bomb-fuse': 100, 'break': 100, 'siege-impact': 100,
    'facility-break': 180, 'gate-open': 150, 'ram-crack': 150, 'ram-breach': 150,
    'arrow-hit': 90, 'wall-bump': 110, snap: 180, slay: 180, thunder: 900,
    'ending-win': 1000, 'ending-loss': 1000,
  };

  function audioContext() {
    if (!enabled) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, dur, gain, type, slide) {
    const ac = audioContext();
    if (!ac) return;
    const now = ac.currentTime, osc = ac.createOscillator(), vol = ac.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, now);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slide), now + dur);
    vol.gain.setValueAtTime(0.0001, now);
    vol.gain.exponentialRampToValueAtTime(gain || 0.04, now + 0.012);
    vol.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(vol); vol.connect(ac.destination); osc.start(now); osc.stop(now + dur + 0.02);
  }

  function noise(dur, gain) {
    const ac = audioContext();
    if (!ac) return;
    const n = Math.max(1, Math.floor(ac.sampleRate * dur)), buf = ac.createBuffer(1, n, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    const src = ac.createBufferSource(), vol = ac.createGain(), filter = ac.createBiquadFilter();
    src.buffer = buf; filter.type = 'lowpass'; filter.frequency.value = 900;
    vol.gain.value = gain || 0.035; src.connect(filter); filter.connect(vol); vol.connect(ac.destination); src.start();
  }

  window.sfx = function (name, delayMs, volume) {
    if (!enabled) return;
    const delay = Math.max(0, Number(delayMs) || 0);
    const now = nowMs(), stamp = now + delay;
    const gap = soundGap[name] || 0;
    if (gap && stamp - (lastPlayed[name] || -Infinity) < gap) return;
    lastPlayed[name] = stamp;
    if (name !== 'ui') suppressUiUntil = now + 40;
    switch (name) {
      case 'ram-crack': case 'ram-breach': playSample(name, delay, volume ?? 0.72); break;
      case 'battle-clash': playSample(name, delay, volume ?? 0.56); break;
      case 'battle-win': playSample(name, delay, volume ?? 0.56); break;
      case 'battle-loss': playSample(name, delay, volume ?? 0.48); break;
      case 'battle-retreat': playSample(name, delay, volume ?? 0.48); break;
      case 'soul-clash': playSample(name, delay, volume ?? 0.58); break;
      case 'soul-win': playSample(name, delay, volume ?? 0.55); break;
      case 'soul-loss': playSample(name, delay, volume ?? 0.5); break;
      case 'arrow-volley': playSample(name, delay, volume ?? 0.52); break;
      case 'arrow-in': playSample(name, delay, volume ?? 0.6); break;
      case 'bolt-shot': playSample(name, delay, volume ?? 0.5); break;
      case 'bomb-volley': playSample(name, delay, volume ?? 0.52); break;
      case 'bomb': playSample('bomb', delay, volume ?? 0.62); break;
      case 'bomb-fuse': playSample(name, delay, volume ?? 0.42); break;
      case 'siege-impact': playSample(name, delay, volume ?? 0.6); break;
      case 'facility-break': playSample(name, delay, volume ?? 0.55); break;
      case 'gate-open': playSample(name, delay, volume ?? 0.55); break;
      // 箭雨落点、撞墙、通道绷断、灭口与雷击用短促合成音，避免再加采样文件。
      case 'arrow-hit':
        setTimeout(() => noise(.08, .028), delay);
        setTimeout(() => tone(190, .075, .022, 'triangle', 95), delay + 18);
        break;
      case 'wall-bump':
        setTimeout(() => tone(96, .1, .038, 'sine', 62), delay);
        setTimeout(() => noise(.055, .026), delay + 8);
        break;
      case 'snap':
        setTimeout(() => noise(.07, .04), delay);
        setTimeout(() => tone(520, .07, .02, 'sawtooth', 130), delay + 6);
        setTimeout(() => tone(108, .13, .022, 'sine', 58), delay + 48);
        break;
      case 'slay':
        setTimeout(() => noise(.13, .035), delay);
        setTimeout(() => tone(640, .08, .018, 'triangle', 170), delay + 8);
        setTimeout(() => tone(108, .17, .03, 'sine', 54), delay + 92);
        break;
      case 'thunder':
        setTimeout(() => noise(.55, .055), delay);
        setTimeout(() => noise(.34, .036), delay + 150);
        setTimeout(() => tone(54, .72, .05, 'sawtooth', 32), delay);
        setTimeout(() => tone(88, .42, .026, 'triangle', 46), delay + 45);
        setTimeout(() => tone(41, .5, .025, 'sine', 28), delay + 250);
        break;
      case 'ending-win':
        setTimeout(() => tone(392, .22, .03, 'sine'), delay + 120);
        setTimeout(() => tone(523, .24, .03, 'sine'), delay + 250);
        setTimeout(() => tone(659, .42, .034, 'triangle', 784), delay + 390);
        break;
      case 'ending-loss':
        setTimeout(() => tone(220, .3, .03, 'sine', 174), delay + 100);
        setTimeout(() => tone(147, .42, .03, 'triangle', 110), delay + 260);
        setTimeout(() => tone(98, .55, .026, 'sine', 73), delay + 480);
        break;
      case 'move-mid': tone(190, .07, .025, 'triangle', 145); break;
      case 'move-upper': tone(310, .18, .032, 'sine', 520); setTimeout(() => tone(520, .12, .02, 'sine', 650), 80); break;
      // 下层移动保留一点深处回响，但不用明亮三角波，避免连续移动时刺耳。
      case 'move-lower': tone(105, .14, .018, 'sine', 128); break;
      case 'build': tone(170, .08, .035, 'square', 130); setTimeout(() => tone(260, .12, .025, 'triangle'), 70); break;
      case 'break': playSample('wall-break', delay, volume ?? 0.54); break;
      // 风险提示只在关键阈值触发；不绑定拖拽、悬停或普通移动，避免环境声变成噪音。
      case 'danger': tone(118, .18, .018, 'sine', 94); setTimeout(() => tone(94, .22, .015, 'sine', 74), 90); break;
      case 'day': tone(245, .16, .025, 'sine', 185); setTimeout(() => tone(165, .2, .025, 'sine'), 130); break;
      case 'error': tone(105, .11, .035, 'square', 80); break;
      case 'train': tone(220, .07, .025, 'triangle', 280); setTimeout(() => tone(330, .09, .022, 'triangle', 390), 65); break;
      case 'recruit': tone(285, .08, .025, 'triangle', 360); setTimeout(() => tone(430, .11, .02, 'sine', 520), 75); break;
      case 'resource': tone(410, .08, .022, 'sine', 520); setTimeout(() => tone(660, .13, .018, 'sine', 790), 70); break;
      case 'trade': tone(610, .05, .018, 'sine', 760); setTimeout(() => tone(820, .09, .016, 'sine', 980), 50); break;
      case 'rest': tone(235, .16, .02, 'sine', 180); setTimeout(() => tone(310, .16, .015, 'sine', 260), 100); break;
      case 'soul': tone(92, .22, .028, 'sine', 146); setTimeout(() => tone(175, .13, .016, 'triangle', 128), 100); break;
      case 'boon': tone(440, .12, .022, 'sine', 620); setTimeout(() => tone(740, .18, .02, 'sine', 980), 95); break;
      case 'supply': noise(.1, .028); tone(135, .18, .03, 'triangle', 92); break;
      case 'dismiss': tone(270, .12, .022, 'sine', 190); setTimeout(() => tone(180, .16, .018, 'sine', 125), 80); break;
      case 'warp-upper': tone(180, .28, .025, 'sine', 620); setTimeout(() => tone(690, .2, .018, 'sine', 920), 140); break;
      case 'warp-mid': tone(620, .26, .024, 'sine', 185); setTimeout(() => tone(260, .2, .018, 'sine', 150), 140); break;
      case 'warp-abyss': tone(250, .24, .022, 'sine', 80); setTimeout(() => tone(110, .25, .02, 'triangle', 58), 120); break;
      case 'space-build': tone(150, .13, .022, 'sine', 245); setTimeout(() => tone(315, .14, .016, 'sine', 260), 80); break;
      case 'space-move': tone(120, .17, .021, 'sine', 195); setTimeout(() => tone(250, .16, .015, 'sine', 205), 90); break;
      case 'space-fold': tone(95, .24, .022, 'sine', 330); setTimeout(() => tone(430, .24, .018, 'sine', 210), 110); break;
      case 'space': tone(155, .16, .025, 'sine', 300); setTimeout(() => tone(420, .2, .018, 'sine', 260), 90); break;
      default: tone(420, .045, .012, 'sine', 380); break;
    }
  };

  function syncButton() {
    const b = document.getElementById('btn-sound');
    if (!b) return;
    b.title = enabled ? '关闭音效' : '开启音效';
    b.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  }

  window.toggleSfx = function () {
    enabled = !enabled;
    localStorage.setItem('lr-sfx', enabled ? 'on' : 'off');
    syncButton();
    if (enabled) window.sfx('ui');
    else stopSamples();
  };

  document.addEventListener('pointerdown', audioContext, { once: true });
  document.addEventListener('keydown', audioContext, { once: true });
  document.addEventListener('click', (e) => {
    if (enabled && e.target && e.target.closest && e.target.closest('button')
      && e.target.id !== 'btn-sound'
      && (typeof performance === 'undefined' || performance.now() >= suppressUiUntil)) window.sfx('ui');
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', syncButton);
  else syncButton();
})();
