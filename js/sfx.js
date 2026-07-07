/* ============================================================
   《最后一个人工客服》 音效: Web Audio 合成，零资产
   低保真短促，像素终端风。首次用户点击后 AudioContext 解锁。
   ============================================================ */
'use strict';

const SFX = (() => {
  let ctx = null, humOsc = null, humGain = null, humLfo = null;
  let muted = false;
  try { muted = localStorage.getItem('lhcs_mute') === '1'; } catch (e) {}
  const MASTER = 0.5;

  function ac() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  /* 单音: f1 起始频率, dur 秒, type 波形, vol 音量, f2 滑向频率, delay 延迟秒 */
  function tone(f1, dur, type, vol, f2, delay) {
    if (muted) return;
    const c = ac(); if (!c) return;
    const t0 = c.currentTime + (delay || 0);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f1, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol * MASTER, t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }

  return {
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      try { localStorage.setItem('lhcs_mute', muted ? '1' : '0'); } catch (e) {}
      if (muted) this.hum(false);
      return muted;
    },
    /* UI 按钮 */
    click()  { tone(240, .045, 'square', .05, 190); },
    /* 线索收集: 两音上行 */
    clue()   { tone(660, .06, 'triangle', .07); tone(880, .09, 'triangle', .07, 0, .07); },
    /* 结论一致 / 校验通过: 琶音 */
    ok()     { tone(523, .07, 'triangle', .06); tone(659, .07, 'triangle', .06, 0, .08); tone(784, .13, 'triangle', .06, 0, .16); },
    /* 低置信度: 下滑 */
    warn()   { tone(330, .12, 'sawtooth', .04, 262); },
    /* 错误 / 驳回: 低哑两击 */
    bad()    { tone(196, .09, 'square', .05, 165); tone(147, .14, 'square', .05, 0, .1); },
    /* 文档解封: 上滑 + 高尾音 */
    unlock() { tone(300, .1, 'sine', .07, 900); tone(1200, .1, 'sine', .04, 0, .1); },
    /* 审计标注 / 判定盖章: 低沉一击 */
    stamp()  { tone(110, .16, 'sawtooth', .07, 82); },
    /* 真结局逐行 */
    etick()  { tone(165, .05, 'sine', .035); },
    /* 37秒计数 */
    ptick()  { tone(1050, .015, 'triangle', .018); },
    /* T5 回放消息气泡: 按角色分音色 */
    msg(t) {
      if (t === 'buyer') tone(470, .05, 'sine', .05);
      else if (t === 'h') tone(587, .07, 'triangle', .06);
      else if (t === 'sysg') { tone(587, .06, 'triangle', .06); tone(880, .1, 'triangle', .05, 0, .07); }
      else if (t === 'sys' || t === 'pause') tone(220, .03, 'square', .025);
      else tone(340, .04, 'square', .04); /* ai / sug / soothe */
    },
    /* 主界面环境低鸣: 55Hz + 缓慢呼吸 */
    hum(on) {
      const c = (on && !muted) ? ac() : ctx;
      if (on && !muted && c) {
        if (humOsc) return;
        humOsc = c.createOscillator(); humGain = c.createGain(); humLfo = c.createOscillator();
        const lg = c.createGain();
        humOsc.type = 'sine'; humOsc.frequency.value = 55;
        humGain.gain.value = 0.012 * MASTER;
        humLfo.type = 'sine'; humLfo.frequency.value = 0.11;
        lg.gain.value = 0.004 * MASTER;
        humLfo.connect(lg); lg.connect(humGain.gain);
        humOsc.connect(humGain); humGain.connect(c.destination);
        humOsc.start(); humLfo.start();
      } else if (humOsc) {
        try { humOsc.stop(); humLfo.stop(); } catch (e) {}
        try { humOsc.disconnect(); humGain.disconnect(); } catch (e) {}
        humOsc = humGain = humLfo = null;
      }
    },
  };
})();
