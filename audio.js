'use strict';

/* 轻量程序化音效：不依赖外部音频文件，首次键盘/点击后自动解锁。 */
(function () {
  let ctx = null;
  let enabled = localStorage.getItem('lr-sfx') !== 'off';
  // 结果音由按钮事件的处理函数先触发；略过同一次 click 的通用按键音，避免叠成两声。
  let suppressUiUntil = 0;
  const lastPlayed = Object.create(null);
  const soundGap = {
    ui: 60, train: 120, recruit: 120, resource: 120, trade: 120, rest: 120,
    soul: 120, build: 120, 'space-build': 140, 'space-move': 140, 'space-fold': 180,
    'move-mid': 90, 'move-upper': 90, 'move-lower': 90, danger: 800,
    bomb: 300, 'battle-win': 300, 'battle-loss': 300,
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

  window.sfx = function (name) {
    if (!enabled) return;
    const stamp = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const gap = soundGap[name] || 0;
    if (gap && stamp - (lastPlayed[name] || -Infinity) < gap) return;
    lastPlayed[name] = stamp;
    if (name !== 'ui') suppressUiUntil = stamp + 40;
    switch (name) {
      case 'move-mid': tone(190, .07, .025, 'triangle', 145); break;
      case 'move-upper': tone(310, .18, .032, 'sine', 520); setTimeout(() => tone(520, .12, .02, 'sine', 650), 80); break;
      // 下层移动保留一点深处回响，但不用明亮三角波，避免连续移动时刺耳。
      case 'move-lower': tone(105, .14, .018, 'sine', 128); break;
      case 'build': tone(170, .08, .035, 'square', 130); setTimeout(() => tone(260, .12, .025, 'triangle'), 70); break;
      case 'break': noise(.16, .055); tone(95, .16, .045, 'sawtooth', 55); break;
      case 'bomb': noise(.42, .085); tone(85, .4, .06, 'sawtooth', 35); break;
      case 'battle-win': tone(330, .12, .035, 'triangle', 440); setTimeout(() => tone(554, .2, .035, 'triangle'), 120); break;
      case 'battle-loss': tone(180, .22, .04, 'sawtooth', 80); break;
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
    b.textContent = enabled ? '🔊' : '🔇';
    b.title = enabled ? '关闭音效' : '开启音效';
    b.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  }

  window.toggleSfx = function () {
    enabled = !enabled;
    localStorage.setItem('lr-sfx', enabled ? 'on' : 'off');
    syncButton();
    if (enabled) window.sfx('battle-win');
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
