/* ============================================================
   《最后一个人工客服》 引擎: 状态机 + 渲染 + 交互
   ============================================================ */
'use strict';

const SAVE_KEY = 'lhcs_save_v1';
const $ = s => document.querySelector(s);

/* ---------- 状态 ---------- */
function freshState() {
  return {
    screen: 'title',            // title | main | ending
    cur: null,                  // t1..t5 | 'final' | null
    tab: 'chat',
    status: { t1: 'open', t2: 'locked', t3: 'locked', t4: 'locked', t5: 'locked', final: 'locked' },
    concl: {},                  // 工单 -> 结论 key
    best: {},                   // 工单 -> true (结论一致，隐藏备注解封)
    clues: [],                  // 已收集线索 id
    docs: [],                   // 已解封文档 id
    puz: { sentence: false, date: false, pattern: false, keyword: false, verdict: false },
    tries: {},                  // 谜题 -> 错误次数
    fb: {},                     // 反馈文案 (谜题/结论)
    archive: null,              // e1..e4
    t5done: false,
    playMs: 0,
    lastTick: Date.now(),
  };
}

function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || !s.status || !s.screen) return null;
    s.lastTick = Date.now();
    /* 刷新后回标题屏，由「继续复查」恢复现场 */
    s.screen = 'title';
    return s;
  } catch (e) { return null; }
}

function save() {
  const now = Date.now();
  if (S.screen !== 'title') S.playMs += now - S.lastTick;
  S.lastTick = now;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {}
}

let S = load() || freshState();

/* ---------- 工具 ---------- */
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
/* 线索标记 [[id|文本]] -> 可点击 span */
function fmt(s) {
  return esc(s).replace(/\[\[([a-z0-9_]+)\|([^\]]+?)\]\]/g, (m, id, txt) =>
    `<span class="clue${S.clues.includes(id) ? ' got' : ''}" data-clue="${id}">${txt}</span>`);
}
function normDigits(s) { return String(s).replace(/[^0-9]/g, ''); }
function normText(s) { return String(s).replace(/[\s。，,.．！!?？·・「」『』""'']/g, ''); }

let toastTimer = null;
function toast(msg, cls) {
  const el = $('#toast');
  el.textContent = msg;
  el.className = 'show' + (cls ? ' ' + cls : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, 2600);
}

function modal(title, bodyHTML, btns) {
  const w = $('#modal-wrap');
  const buttons = (btns || [{ label: '关闭', act: 'modal-close' }])
    .map(b => `<button class="btn ${b.cls || ''}" data-act="${b.act}">${b.label}</button>`).join('');
  w.innerHTML = `<div class="modal"><div class="modal-title">${title}</div><div class="modal-body">${bodyHTML}</div><div class="modal-btns">${buttons}</div></div>`;
  w.className = 'show';
}
function closeModal() { const w = $('#modal-wrap'); w.className = ''; w.innerHTML = ''; }

/* ---------- 线索 ---------- */
function addClue(id) {
  if (!D.clues[id] || S.clues.includes(id)) {
    if (D.clues[id]) { SFX.click(); modal('线索 · ' + D.clues[id].label, `<p>${esc(D.clues[id].desc)}</p>`); }
    return;
  }
  S.clues.push(id);
  save();
  SFX.clue();
  toast('已记录线索: ' + D.clues[id].label, 'ok');
  document.querySelectorAll(`[data-clue="${id}"]`).forEach(el => el.classList.add('got'));
  const box = $('#clues-box');
  if (box) box.outerHTML = cluesBoxHTML();
}

function cluesBoxHTML() {
  const items = S.clues.map(id =>
    `<div class="clue-item" data-clue="${id}">◈ ${esc(D.clues[id].label)}</div>`).join('');
  return `<div id="clues-box"><div class="side-h">线索 <span class="dim">${S.clues.length}/13</span></div>
    <div class="side-body">${items || '<div class="dim">点击带下划线的异常字段记录线索。</div>'}</div></div>`;
}

/* ---------- 消息渲染 ---------- */
function msgHTML(m) {
  const time = m.time ? `<span class="mt">${esc(m.time)}</span>` : '';
  switch (m.t) {
    case 'buyer':
      return `<div class="msg buyer"><div class="who">买家 ${time}</div><div class="bub">${fmt(m.text)}</div></div>`;
    case 'h':
      return `<div class="msg h"><div class="who">人工 H-0715 ${time}</div><div class="bub">${fmt(m.text)}</div></div>`;
    case 'ai':
      return `<div class="msg ai"><div class="who">AI自动回复 ${time}</div><div class="bub">${fmt(m.text)}</div></div>`;
    case 'soothe':
      return `<div class="msg ai"><div class="who">安抚AI ${time}</div><div class="bub">${fmt(m.text)}</div></div>`;
    case 'sug':
      return `<div class="msg sug"><div class="who">AI推荐话术 · ${m.used ? '已采用' : '<b class="warn">未采用</b>'}</div><div class="bub">${fmt(m.text)}</div></div>`;
    case 'ghost':
      return `<div class="msg ghost"><div class="who">异常语句</div><div class="bub">${fmt(m.text)}</div></div>`;
    case 'sys':
      return `<div class="msg sys">${fmt(m.text)}</div>`;
    case 'sysg':
      return `<div class="msg sys green">${fmt(m.text)}</div>`;
    case 'pause':
      return `<div class="msg sys pause">( ${m.secs} 秒无输入 )</div>`;
    default: return '';
  }
}
function annoHTML(t) {
  return `<div class="annos"><div class="annos-h">── 审计标注 (2049) ──</div>` +
    t.annos.map(a => `<div class="anno">▸ ${fmt(a)}</div>`).join('') + `</div>`;
}

/* ---------- 标题屏 ---------- */
function renderTitle() {
  const hasSave = !!localStorage.getItem(SAVE_KEY) && (S.cur || Object.keys(S.concl).length || S.clues.length || S.archive);
  const boot = D.boot.map((l, i) =>
    `<div class="boot-line" style="animation-delay:${i * 0.28}s">&gt; ${esc(l)}</div>`).join('');
  const rows = D.brief.rows.map(r =>
    `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('');
  const btns = hasSave
    ? `<button class="btn primary big" data-act="continue">继续复查</button>
       <button class="btn danger" data-act="ask-newgame">重新开始</button>`
    : `<button class="btn primary big" data-act="newgame">开始复查</button>`;
  const d = 0.28 * D.boot.length + 0.2;
  $('#app').innerHTML = `
  <div class="title-screen">
    <div class="boot">${boot}</div>
    <div class="brief" style="animation-delay:${d}s">
      <div class="brief-title">${esc(D.brief.title)}</div>
      <table class="brief-table">${rows}</table>
      <div class="brief-tip">${esc(D.brief.tip)}</div>
      <div class="title-btns">${btns}</div>
      <div class="brief-foot">${esc(D.brief.foot)}</div>
    </div>
  </div>`;
}

/* ---------- 主屏 ---------- */
const TICKET_NAMES = { t1: 't1', t2: 't2', t3: 't3', t4: 't4', t5: 't5' };

function currentGoal() {
  if (S.cur === 'final') return D.final.goal;
  if (S.cur && D.tickets[S.cur]) return D.tickets[S.cur].goal;
  if (S.status.final !== 'locked') return '所有工单已复查。进入「终审: 样本归档」。';
  return '打开工单 ' + D.tickets.t1.no + '，开始复查。';
}

function ticketListHTML() {
  let html = '<div class="side-h">工单队列</div>';
  for (const id of D.order) {
    const t = D.tickets[id];
    const st = S.status[id];
    const sel = S.cur === id ? ' sel' : '';
    if (st === 'locked') {
      html += `<div class="tk locked"><span class="tk-no">▨▨▨▨</span><span class="tk-title">[未解锁]</span></div>`;
    } else {
      const done = S.concl[id]
        ? `<span class="tk-done ${S.best[id] ? 'g' : 'o'}">${S.best[id] ? '◆' : '◇'} ${esc(D.conclusions.find(c => c.k === S.concl[id]).label)}</span>`
        : `<span class="tk-open">待审</span>`;
      html += `<div class="tk${sel}" data-act="open" data-id="${id}">
        <span class="tk-no">${esc(t.no)}</span>
        <span class="tk-title">${esc(t.title)}</span>${done}</div>`;
    }
  }
  if (S.status.final !== 'locked') {
    const sel = S.cur === 'final' ? ' sel' : '';
    html += `<div class="tk final${sel}" data-act="open" data-id="final">
      <span class="tk-no">${esc(D.final.no)}</span>
      <span class="tk-title">${esc(D.final.title)}</span>
      ${S.archive ? '<span class="tk-done g">已归档</span>' : '<span class="tk-open warn">待终审</span>'}</div>`;
  } else {
    html += `<div class="tk locked"><span class="tk-no">▨▨▨▨</span><span class="tk-title">[终审未解锁]</span></div>`;
  }
  return html;
}

function tabsHTML(t, id) {
  const tabs = [['chat', '对话记录'], ['order', '订单信息'], ['logi', '物流轨迹'], ['goods', '商品详情']];
  if (t.log) tabs.push(['log', '话术库日志']);
  tabs.push(['note', '备注']);
  return '<div class="tabs">' + tabs.map(([k, label]) =>
    `<button class="tab${S.tab === k ? ' on' : ''}" data-act="tab" data-k="${k}">${label}</button>`).join('') + '</div>';
}

function kvTableHTML(rows) {
  return '<table class="kv">' + rows.map(r =>
    `<tr><td>${fmt(r[0])}</td><td>${fmt(r[1])}</td></tr>`).join('') + '</table>';
}

function tabContentHTML(t, id) {
  switch (S.tab) {
    case 'chat': {
      if (id === 't5' && !S.t5done) {
        return `<div class="chat" id="chatbox" data-act="skip-t5">
          <div class="msg sys">— 点击任意处或下方按钮可跳过回放 —</div>
        </div>
        <div class="chat-foot"><button class="btn" data-act="skip-t5">跳过回放 ≫</button></div>`;
      }
      let msgs;
      if (id === 't5') {
        msgs = t.play.map(m => m.t === 'pause' ? { t: 'pause', secs: m.secs } : m);
      } else {
        msgs = t.chat;
      }
      let html = t.chatTitle ? `<div class="chat-cap">${esc(t.chatTitle)}</div>` : '';
      html += `<div class="chat">` + msgs.map(msgHTML).join('');
      if (id !== 't5' || S.t5done) html += annoHTML(t);
      html += `</div>`;
      return html;
    }
    case 'order': return kvTableHTML(t.order.rows);
    case 'logi':
      return '<table class="kv logi">' + t.logi.map(r =>
        `<tr><td>${fmt(r[0])}</td><td>${fmt(r[1])}</td></tr>`).join('') + '</table>';
    case 'goods':
      return `<div class="goods"><div class="goods-pic">${esc(t.goods.pic)}<div class="dim">[图像已降采样]</div></div>${kvTableHTML(t.goods.rows)}</div>`;
    case 'log': {
      let html = `<div class="chat-cap">${esc(t.log.title)}</div>
        <table class="kv logi">` + t.log.rows.map(r =>
          `<tr><td>${fmt(r[0])}</td><td>${fmt(r[1])}</td></tr>`).join('') + '</table>';
      if (S.puz.sentence) {
        html += `<div class="puz solved">✓ 条目#0000 已还原:「别让他签收。」 解封文档已加入右侧档案栏。</div>`;
      } else {
        html += `<div class="puz">
          <div class="puz-ask">${esc(t.log.puzzleTip)}</div>
          <div class="puz-row"><input id="inp-sentence" type="text" maxlength="20" placeholder="输入完整语句">
          <button class="btn primary" data-act="sub-sentence">提交还原</button></div>
          ${S.fb.sentence ? `<div class="fb bad">${esc(S.fb.sentence)}</div>` : ''}
        </div>`;
      }
      return html;
    }
    case 'note': {
      let html = '<div class="note-wrap">';
      if (t.note.visible) {
        html += `<div class="note-cap">工单备注 (2026 · H-0715)</div><div class="note">${fmt(t.note.visible)}</div>`;
      } else {
        html += `<div class="note-cap">工单备注</div><div class="note empty">备注为空。</div>`;
      }
      if (t.note.audit) html += `<div class="note-audit">${esc(t.note.audit)}</div>`;
      if (S.best[id]) {
        html += `<div class="note-cap hid">加密备注 · 已解封</div>
          <div class="note hidden-note"><div class="hn-title">${esc(t.hidden.title)}</div>${esc(t.hidden.text)}</div>`;
      } else {
        html += `<div class="note locked-note">▩ 加密备注 · 审计结论一致后解封</div>`;
      }
      return html + '</div>';
    }
  }
  return '';
}

function ticketHTML(id) {
  const t = D.tickets[id];
  const header = t.header.map(r => `<tr><td>${fmt(r[0])}</td><td>${fmt(r[1])}</td></tr>`).join('');
  return `<div class="win">
    <div class="win-bar"><span class="win-dot"></span>万灯商城 · 客服工作台 V4.2 — ${esc(t.no)} ${esc(t.title)}
      <span class="win-risk r-${t.risk === '高' ? 'hi' : t.risk === '中' ? 'md' : 'lo'}">风险: ${esc(t.risk)}</span></div>
    <div class="win-body">
      <table class="kv head-kv">${header}</table>
      ${tabsHTML(t, id)}
      <div class="tab-body">${tabContentHTML(t, id)}</div>
    </div>
  </div>`;
}

/* ---------- 结论面板 ---------- */
function conclBoxHTML() {
  const id = S.cur;
  if (!id || id === 'final') return '';
  const t = D.tickets[id];
  let gate = null;
  if (id === 't4' && !S.puz.sentence) gate = '结论锁定: 需先还原条目#0000 (见「话术库日志」)。';
  if (id === 't5' && !S.t5done) gate = '结论锁定: 需先完成会话回放。';
  const btns = D.conclusions.map(c =>
    `<button class="cbtn${S.concl[id] === c.k ? ' sel' : ''}" data-act="concl" data-k="${c.k}" ${gate ? 'disabled' : ''}>${c.label}</button>`).join('');
  let fb = '';
  if (gate) fb = `<div class="fb dim">${esc(gate)}</div>`;
  else if (S.concl[id]) {
    fb = S.best[id]
      ? `<div class="fb good">✓ 结论一致。隐藏备注已解封 (见「备注」页)。</div>`
      : `<div class="fb warn2">结论已记录 (置信度: 低，可修改)。</div>` +
        (S.fb['c_' + id] ? `<div class="fb dim">${esc(t.hint)}</div>` : '');
  }
  return `<div class="side-h">审计结论</div><div class="side-body concl-box">${btns}${fb}</div>`;
}

/* ---------- 档案面板 ---------- */
function docsBoxHTML() {
  const docsList = ['doc_notice', 'doc_field', 'doc_entry'].map(k => {
    if (S.docs.includes(k)) {
      return `<div class="doc-item" data-act="doc" data-k="${k}">▤ ${esc(D.docs[k].title)}</div>`;
    }
    return `<div class="doc-item locked">▩ [加密文档 · 未解封]</div>`;
  }).join('');
  const notes = D.order.filter(id => S.best[id]).map(id =>
    `<div class="doc-item note-i" data-act="note" data-k="${id}">✎ H-0715 备注 · ${esc(D.tickets[id].no)}</div>`).join('');
  const nCount = D.order.filter(id => S.best[id]).length;
  return `<div class="side-h">档案 <span class="dim">文档 ${S.docs.length}/3 · 备注 ${nCount}/5</span></div>
    <div class="side-body">${docsList}${notes}</div>`;
}

/* ---------- 终审 ---------- */
function finalHTML() {
  const F = D.final;
  let html = `<div class="final-pane">
    <div class="final-h">${esc(F.no)} ${esc(F.title)}</div>
    <div class="final-intro">${esc(F.intro)}</div>`;
  const steps = ['date', 'pattern', 'keyword', 'verdict'];
  let reached = true;
  for (const key of steps) {
    const st = F.steps[key];
    const done = S.puz[key === 'date' ? 'date' : key];
    html += `<div class="fstep ${done ? 'done' : reached ? 'act' : 'lock'}">`;
    html += `<div class="fstep-h">${done ? '✓' : reached ? '▸' : '▩'} ${esc(st.title)}</div>`;
    if (done) {
      html += `<div class="fstep-ok">${esc(st.ok)}</div>`;
    } else if (reached) {
      html += `<div class="fstep-ask">${esc(st.ask)}</div>`;
      if (key === 'date') {
        html += `<div class="puz-row"><input id="inp-date" type="text" maxlength="16" placeholder="${esc(st.placeholder)}">
          <button class="btn primary" data-act="sub-date">提交</button></div>`;
        if (S.fb.date) html += `<div class="fb bad">${esc(S.fb.date)}</div>`;
        if ((S.tries.date || 0) >= 2) html += `<div class="fb dim">${esc(st.failHint)}</div>`;
      } else if (key === 'pattern') {
        html += '<div class="fopts">' + st.opts.map(o =>
          `<button class="btn fopt" data-act="pat" data-k="${o.k}">${o.k}. ${esc(o.text)}</button>`).join('') + '</div>';
        if (S.fb.pattern) html += `<div class="fb bad">${esc(S.fb.pattern)}</div>`;
      } else if (key === 'keyword') {
        html += `<div class="puz-row"><input id="inp-keyword" type="text" maxlength="10" placeholder="${esc(st.placeholder)}">
          <button class="btn primary" data-act="sub-keyword">提交</button></div>`;
        if (S.fb.keyword) html += `<div class="fb bad">${esc(S.fb.keyword)}</div>`;
        if ((S.tries.keyword || 0) >= 2) html += `<div class="fb dim">${esc(st.failHint)}</div>`;
      } else if (key === 'verdict') {
        html += '<div class="fopts">' + st.opts.map(o =>
          `<button class="btn fopt" data-act="verdict" data-k="${o.k}">${esc(o.text)}</button>`).join('') + '</div>';
        if (S.fb.verdict) html += `<div class="fb bad">${esc(S.fb.verdict)}</div>`;
      }
      reached = false;
    }
    html += '</div>';
  }
  if (S.puz.verdict) {
    html += `<div class="fstep act"><div class="fstep-h">▸ ${esc(F.archive.title)}</div>
      <div class="fstep-ask">${esc(F.archive.ask)}</div>
      <div class="fopts arch">` + F.archive.opts.map(o =>
        `<button class="btn fopt ${o.k === 'e4' ? 'e4' : ''}" data-act="arch" data-k="${o.k}">${esc(o.text)}</button>`).join('') + `</div></div>`;
  } else if (!reached) {
    html += `<div class="fstep lock"><div class="fstep-h">▩ 归档类别选择 (需完成全部校验)</div></div>`;
  }
  return html + '</div>';
}

/* ---------- 结局 ---------- */
function renderEnding() {
  const e = D.endings[S.archive];
  if (S.archive !== 'e4') {
    $('#app').innerHTML = `<div class="ending">
      <div class="end-title">${esc(e.title)}</div>
      <div class="end-lines">${e.lines.map(l => `<div class="end-line">${esc(l) || '&nbsp;'}</div>`).join('')}</div>
      <div class="end-btns">
        <button class="btn primary" data-act="back-final">返回终审</button>
      </div>
    </div>`;
    return;
  }
  /* 真结局 */
  const nCount = D.order.filter(id => S.best[id]).length;
  const secs = Math.round(S.playMs / 1000);
  const lines = e.lines.map((l, i) =>
    `<div class="end-line fade" style="animation-delay:${(i * 0.55).toFixed(2)}s">${esc(l) || '&nbsp;'}</div>`).join('');
  const statDelay = (e.lines.length * 0.55 + 0.6).toFixed(2);
  const bonus = nCount === 5
    ? `<div class="end-bonus fade" style="animation-delay:${(parseFloat(statDelay) + 1.2).toFixed(2)}s">${esc(D.allNotesBonus)}</div>` : '';
  /* 逐行低音，最后两行静默 */
  e.lines.forEach((l, i) => {
    if (l && i < e.lines.length - 2) playTimers.push(setTimeout(() => SFX.etick(), Math.round(i * 550)));
  });
  $('#app').innerHTML = `<div class="ending true-end">
    <div class="end-lines">${lines}</div>
    <div class="end-stats fade" style="animation-delay:${statDelay}s">
      <div>隐藏备注 ${nCount}/5 · 解封档案 ${S.docs.length}/3 · 线索 ${S.clues.length}/13</div>
      <div>本次复查处理时长: ${secs} 秒</div>
      <div>业务产出: 0</div>
      <div>系统建议: 保留</div>
    </div>
    ${bonus}
    <div class="end-btns fade" style="animation-delay:${(parseFloat(statDelay) + 2).toFixed(2)}s">
      <button class="btn" data-act="back-final">返回终审</button>
      <button class="btn danger" data-act="ask-reset">重置进度</button>
    </div>
  </div>`;
}

/* ---------- 主渲染 ---------- */
function renderMain() {
  const center = S.cur === 'final' ? finalHTML()
    : S.cur ? ticketHTML(S.cur)
    : `<div class="empty-pane"><div>◈ 服务史料局 · 审计终端 AUD-9</div><div class="dim">从左侧工单队列选择一份工单，开始复查。</div><div class="dim">点击带下划线的异常字段可记录线索。</div></div>`;
  $('#app').innerHTML = `
  <div class="layout">
    <header class="hdr">
      <span class="hdr-sys">服务史料局 · 审计终端 AUD-9 <span class="dim">第7区 · 只读卷</span></span>
      <span class="hdr-clock">2049-07-15 03<span class="blink">:</span>17</span>
      <button class="btn sm" data-act="mute">♪ ${SFX.muted ? '关' : '开'}</button>
      <button class="btn sm danger" data-act="ask-reset">重置进度</button>
    </header>
    <aside class="left">${ticketListHTML()}</aside>
    <main class="center">${center}</main>
    <aside class="right">
      <div class="side-h">当前目标</div>
      <div class="side-body goal">${esc(currentGoal())}</div>
      ${conclBoxHTML()}
      ${cluesBoxHTML()}
      ${docsBoxHTML()}
    </aside>
    <footer class="tickerbar">▐ <span id="ticker-text">${esc(D.ticker[tickerIdx % D.ticker.length])}</span></footer>
  </div>`;
  if (S.cur === 't5' && S.tab === 'chat' && !S.t5done) startPlay();
}

function render() {
  stopPlay();
  if (S.screen === 'title') renderTitle();
  else if (S.screen === 'ending') renderEnding();
  else renderMain();
  SFX.hum(S.screen === 'main');
}

/* ---------- T5 回放 ---------- */
let playTimers = [];
let playInterval = null;
let playing = false;

function stopPlay() {
  playTimers.forEach(clearTimeout);
  playTimers = [];
  if (playInterval) clearInterval(playInterval);
  playInterval = null;
  playing = false;
}

function startPlay() {
  if (playing || S.t5done) return;
  const box = $('#chatbox');
  if (!box) return;
  playing = true;
  const steps = D.tickets.t5.play;
  let acc = 600;
  steps.forEach((m, i) => {
    playTimers.push(setTimeout(() => {
      if (m.t === 'pause') {
        box.insertAdjacentHTML('beforeend',
          `<div class="msg sys pause">( 无输入 · <span id="pausec">0</span> 秒 )</div>`);
        SFX.msg('pause');
        let c = 0;
        playInterval = setInterval(() => {
          c++;
          const el = $('#pausec');
          if (el) el.textContent = c;
          if (c % 3 === 0) SFX.ptick();
          if (c >= m.secs) { clearInterval(playInterval); playInterval = null; }
        }, 95);
      } else {
        box.insertAdjacentHTML('beforeend', msgHTML(m));
        SFX.msg(m.t);
      }
      box.scrollTop = box.scrollHeight;
      if (i === steps.length - 1) {
        playTimers.push(setTimeout(finishPlay, 1400));
      }
    }, acc));
    acc += m.d;
  });
}

function finishPlay() {
  stopPlay();
  S.t5done = true;
  SFX.stamp();
  save();
  render();
  toast('回放结束。审计标注已附加。');
}

/* ---------- 动作 ---------- */
function submitConcl(k) {
  const id = S.cur;
  const t = D.tickets[id];
  S.concl[id] = k;
  if (k === t.best) {
    if (!S.best[id]) {
      S.best[id] = true;
      SFX.ok();
      toast('结论一致。隐藏备注已解封。', 'ok');
    } else {
      toast('结论已更新。');
    }
    delete S.fb['c_' + id];
  } else {
    S.fb['c_' + id] = 1;
    SFX.warn();
    toast('结论已记录 (置信度: 低，可修改)。', 'warn');
  }
  /* 解锁下一工单 */
  const idx = D.order.indexOf(id);
  const next = idx >= 0 && idx < D.order.length - 1 ? D.order[idx + 1] : 'final';
  if (S.status[next] === 'locked') {
    S.status[next] = 'open';
    toast2(next === 'final' ? '「终审: 样本归档」已解锁。' : '下一份工单已解锁。');
  }
  S.status[id] = 'done';
  save();
  render();
}
let toast2Timer = null;
function toast2(msg) {
  /* 延迟第二条 toast，避免覆盖第一条 */
  clearTimeout(toast2Timer);
  toast2Timer = setTimeout(() => toast(msg), 2800);
}

function act(el) {
  const a = el.dataset.act;
  switch (a) {
    case 'newgame':
      S = freshState();
      S.screen = 'main';
      S.lastTick = Date.now();
      save(); render();
      break;
    case 'ask-newgame':
      modal('重新开始', '<p>检测到已有复查进度。重新开始将清除全部进度、线索与解封档案。</p><p class="dim">该操作不可撤销。</p>',
        [{ label: '清除并重新开始', act: 'confirm-newgame', cls: 'danger' }, { label: '取消', act: 'modal-close' }]);
      break;
    case 'confirm-newgame':
      try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
      S = freshState();
      S.screen = 'main';
      S.lastTick = Date.now();
      closeModal();
      save(); render();
      break;
    case 'ask-reset':
      modal('重置进度', '<p>将清除全部复查进度、线索与解封档案，回到初始状态。</p><p class="dim">该操作不可撤销。</p>',
        [{ label: '确认重置', act: 'confirm-reset', cls: 'danger' }, { label: '取消', act: 'modal-close' }]);
      break;
    case 'confirm-reset':
      try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
      S = freshState();
      closeModal();
      render();
      toast('进度已重置。');
      break;
    case 'continue':
      S.screen = S.archive ? 'ending' : 'main';
      S.lastTick = Date.now();
      save(); render();
      break;
    case 'open': {
      const id = el.dataset.id;
      if (S.status[id] === 'locked') break;
      S.cur = id;
      S.tab = 'chat';
      save(); render();
      break;
    }
    case 'tab':
      S.tab = el.dataset.k;
      save(); render();
      break;
    case 'concl':
      submitConcl(el.dataset.k);
      break;
    case 'skip-t5':
      if (!S.t5done) finishPlay();
      break;
    case 'sub-sentence': {
      const v = normText(($('#inp-sentence') || {}).value || '');
      if (!v) break;
      if (v === D.answers.sentence) {
        S.puz.sentence = true;
        delete S.fb.sentence;
        if (!S.docs.includes('doc_entry')) S.docs.push('doc_entry');
        SFX.unlock();
        save(); render();
        toast('条目#0000 已还原。解封文档: 还原报告。', 'ok');
      } else {
        S.tries.sentence = (S.tries.sentence || 0) + 1;
        S.fb.sentence = '还原失败: 与缓存镜像残片不符。' + (S.tries.sentence >= 2 ? ' 提示: 五个字，参考关联会话中买家的原话与残片「别▨▨签收。」' : '');
        SFX.bad();
        save(); render();
      }
      break;
    }
    case 'sub-date': {
      const v = normDigits(($('#inp-date') || {}).value || '');
      if (!v) break;
      if (D.answers.dateSet.includes(v)) {
        S.puz.date = true;
        delete S.fb.date;
        if (!S.docs.includes('doc_notice')) S.docs.push('doc_notice');
        SFX.unlock();
        save(); render();
        toast('校验 1 通过。解封文档: 平台公告 #2026-081。', 'ok');
      } else {
        S.tries.date = (S.tries.date || 0) + 1;
        S.fb.date = D.final.steps.date.fail;
        SFX.bad();
        save(); render();
      }
      break;
    }
    case 'pat': {
      if (el.dataset.k === D.final.steps.pattern.answer) {
        S.puz.pattern = true;
        delete S.fb.pattern;
        SFX.ok();
        save(); render();
        toast('校验 2 通过。', 'ok');
      } else {
        S.fb.pattern = D.final.steps.pattern.fail;
        SFX.bad();
        save(); render();
      }
      break;
    }
    case 'sub-keyword': {
      const v = (($('#inp-keyword') || {}).value || '').trim();
      if (!v) break;
      if (v === D.answers.keyword) {
        S.puz.keyword = true;
        delete S.fb.keyword;
        if (!S.docs.includes('doc_field')) S.docs.push('doc_field');
        SFX.unlock();
        save(); render();
        toast('校验 3 通过。解封文档: 字段考据。', 'ok');
      } else {
        S.tries.keyword = (S.tries.keyword || 0) + 1;
        S.fb.keyword = D.final.steps.keyword.fail;
        SFX.bad();
        save(); render();
      }
      break;
    }
    case 'verdict': {
      const k = el.dataset.k;
      if (k === D.final.steps.verdict.answer) {
        S.puz.verdict = true;
        delete S.fb.verdict;
        SFX.stamp();
        save(); render();
        toast('判定成立。归档类别选择已开启。', 'ok');
      } else {
        S.fb.verdict = D.final.steps.verdict.fails[k];
        SFX.bad();
        save(); render();
      }
      break;
    }
    case 'arch': {
      S.archive = el.dataset.k;
      S.screen = 'ending';
      save(); render();
      break;
    }
    case 'back-final':
      S.archive = null;
      S.screen = 'main';
      S.cur = 'final';
      save(); render();
      break;
    case 'doc': {
      const doc = D.docs[el.dataset.k];
      if (doc) modal(doc.title, doc.body.map(l => `<p class="${l.startsWith('【') ? 'doc-h' : ''}">${esc(l) || '&nbsp;'}</p>`).join(''));
      break;
    }
    case 'note': {
      const t = D.tickets[el.dataset.k];
      if (t && S.best[el.dataset.k]) {
        modal('加密备注 · ' + t.no, `<p class="doc-h">${esc(t.hidden.title)}</p><p>${esc(t.hidden.text)}</p>`);
      }
      break;
    }
    case 'mute': {
      const m = SFX.toggle();
      el.textContent = '♪ ' + (m ? '关' : '开');
      SFX.hum(!m && S.screen === 'main');
      break;
    }
    case 'modal-close':
      closeModal();
      break;
  }
}

/* ---------- 事件 ---------- */
document.addEventListener('click', e => {
  let clueEl = e.target.closest('[data-clue]');
  if (!clueEl) {
    /* 容错: 点中容器时，若其内恰有一个线索标记，视为点中 (折行空隙/胖手指) */
    const host = e.target.closest('.bub, .anno, td, .note');
    if (host) {
      const inner = host.querySelectorAll('[data-clue]');
      if (inner.length === 1) clueEl = inner[0];
    }
  }
  if (clueEl) { addClue(clueEl.dataset.clue); return; }
  const actEl = e.target.closest('[data-act]');
  if (actEl) { SFX.click(); act(actEl); }
});

document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const id = e.target.id;
  const map = { 'inp-date': 'sub-date', 'inp-keyword': 'sub-keyword', 'inp-sentence': 'sub-sentence' };
  if (map[id]) {
    const btn = document.querySelector(`[data-act="${map[id]}"]`);
    if (btn) act(btn);
  }
});

/* ---------- ticker ---------- */
let tickerIdx = 0;
setInterval(() => {
  tickerIdx++;
  const el = $('#ticker-text');
  if (el) el.textContent = D.ticker[tickerIdx % D.ticker.length];
}, 8000);

/* 定时累计时长 */
setInterval(() => { if (S.screen !== 'title') save(); }, 15000);

/* ---------- 启动 ---------- */
render();
