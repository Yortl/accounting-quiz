/* 会计知识答题 — vanilla SPA, iPhone first */
const $ = s => document.querySelector(s);
const app = $('#app');
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TYPE = {single:'单选', multi:'多选', judge:'判断'};
const SECS = ['政治理论','法律法规','企业会计准则','政府会计准则','管理会计','内部控制'];

const ICONS = {
  back:'<path d="M15 18l-6-6 6-6"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  home:'<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>',
  book:'<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  chart:'<path d="M3 3v18h18"/><path d="M7 15v3"/><path d="M12 9v9"/><path d="M17 5v13"/>',
  eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  check:'<path d="M20 6 9 17l-5-5"/>',
  x:'<path d="M18 6 6 18M6 6l12 12"/>',
  chev:'<path d="M9 18l6-6-6-6"/>',
  chevdown:'<path d="M6 9l6 6 6-6"/>',
  volume:'<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
  volumeX:'<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/>',
  arrow:'<path d="M5 12h14M13 6l6 6-6 6"/>',
  sync:'<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/>'
};
const icon = (n, cls='icon') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

let QS = [], ST = {answers:{}, last:null, updated:0, sound:true, manual:false};
let view = 'home';
let FILTER = {sec:'全部', type:'全部'};
let queue = [], qi = 0, mode = 'normal';
let picked = [], revealed = false, sheet = false, wrongSec = '全部', local = {};
let saveTimer = null;

/* ---------------- state ---------------- */
const answeredIds = () => Object.keys(ST.answers).map(Number);
const wrongIds = () => answeredIds().filter(id => !ST.answers[id].ok).sort((a,b)=>a-b);
const filtered = () => QS.filter(q =>
  (FILTER.sec === '全部' || q.sec === FILTER.sec) &&
  (FILTER.type === '全部' || q.type === FILTER.type));
const nowQ = () => QS[queue[qi] - 1];

function saveState() {
  ST.last = {qid: nowQ() ? nowQ().id : (ST.last?.qid || 1), filter: {...FILTER}};
  ST.updated = Date.now();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(pushState, 350);
}
let saveChain = Promise.resolve();
function pushState() {
  const body = JSON.stringify(ST);
  saveChain = saveChain.then(() =>
    fetch('/api/state', {method:'PUT', headers:{'Content-Type':'application/json'}, body})
  ).catch(() => {});
}
window.addEventListener('pagehide', () => {
  if (saveTimer) { clearTimeout(saveTimer); fetch('/api/state', {method:'PUT', keepalive:true,
    headers:{'Content-Type':'application/json'}, body: JSON.stringify(ST)}); }
});

const SFX = {};
function initSfx() {
  for (const [k, file] of [['correct','sfx-correct.wav'], ['wrong','sfx-wrong.wav']]) {
    const a = new Audio('/static/' + file);
    a.preload = 'auto'; a.volume = 0.55; a.load();
    SFX[k] = a;
  }
}
function playSfx(ok) {
  if (ST.sound === false) return;
  const a = SFX[ok ? 'correct' : 'wrong'];
  if (!a) return;
  try { a.currentTime = 0; a.play().catch(() => {}); } catch (e) {}
}

function showExplain() {
  requestAnimationFrame(() => {
    const el = $('.explain');
    if (el) el.scrollIntoView({behavior:'smooth', block:'nearest'});
  });
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 1600);
}

/* ---------------- navigation ---------------- */
function start(list, qid, m='normal') {
  if (!list.length) return toast('暂无题目');
  queue = list; mode = m;
  qi = Math.max(0, queue.indexOf(qid));
  picked = []; revealed = false; local = {}; view = 'practice';
  saveState(); render();
}
function resume() {
  const f = ST.last?.filter || {sec:'全部', type:'全部'};
  FILTER = {...f};
  const list = filtered().map(q => q.id);
  let qid = ST.last?.qid && list.includes(ST.last.qid) ? ST.last.qid : list[0];
  // continue at the next question once the saved one is answered
  if (ST.answers[qid]) {
    const i = list.indexOf(qid);
    if (i >= 0 && i < list.length - 1) qid = list[i + 1];
  }
  start(list, qid);
}
function jumpTo(id) {
  FILTER = {sec:'全部', type:'全部'};
  queue = QS.map(q => q.id);
  start(queue, id);
  sheet = false; render();
}

/* ---------------- answering ---------------- */
function choose(k) {
  const q = nowQ();
  if (!q || revealed || (mode !== 'wrong' && ST.answers[q.id])) return;
  if (q.type === 'multi') {
    picked.includes(k) ? picked = picked.filter(x => x !== k) : picked.push(k);
    render(); return;
  }
  if (ST.manual) { picked = [k]; render(); return; }
  submit([k]);
}
function submit(sel) {
  const q = nowQ();
  const key = q.type === 'judge' ? sel[0] : sel.sort().join('');
  const ok = key === q.ans;
  const prev = ST.answers[q.id];
  playSfx(ok);
  ST.answers[q.id] = {sel:key, ok, n:(prev?.n || 0) + 1, ts:Date.now()};
  local[q.id] = ST.answers[q.id];
  picked = []; revealed = false;
  if (ok && mode === 'wrong') toast('答对了，已移出错题本');
  saveState(); clearTimeout(saveTimer); pushState(); render(); showExplain();
}

/* ---------------- views ---------------- */
function homeView() {
  const done = answeredIds().length, total = QS.length;
  const wrong = wrongIds().length;
  const ok = answeredIds().filter(id => ST.answers[id].ok).length;
  const acc = done ? Math.round(ok / done * 100) : 0;
  const f = ST.last?.filter || {sec:'全部', type:'全部'};
  const flist = QS.filter(q => (f.sec==='全部'||q.sec===f.sec) && (f.type==='全部'||q.type===f.type));
  let lastId = ST.last?.qid || 1;
  if (ST.answers[lastId]) {
    const i = flist.findIndex(q => q.id === lastId);
    if (i >= 0 && i < flist.length - 1) lastId = flist[i + 1].id;
  }
  const rows = [{name:'全部题目', sec:'全部', total, done}, ...SECS.map(sec => {
    const qs = QS.filter(q => q.sec === sec);
    return {name:sec, sec, total:qs.length, done:qs.filter(q => ST.answers[q.id]).length};
  })];

  return `<div class="screen">
    <header class="topbar">
      <div><h1>会计知识答题</h1><p>共 ${total} 题 · ${SECS.length} 个部分</p></div>
      <div class="spacer"></div>
    </header>
    <section class="card hero">
      <div class="hero-top"><span class="label">练习进度</span><b>${done} / ${total}</b></div>
      <div class="bar"><i style="width:${total ? done/total*100 : 0}%"></i></div>
      <div class="stats3">
        <div><b>${acc}%</b><span>正确率</span></div>
        <div><b>${done}</b><span>已答</span></div>
        <div><b class="${wrong ? 'danger' : ''}">${wrong}</b><span>错题</span></div>
      </div>
      <button class="btn primary" data-act="resume">${done ? `继续练习 · 第 ${lastId} 题` : '开始练习'}${icon('arrow','icon sm')}</button>
      <div class="row2">
        <button class="btn soft" data-act="wrongview">${icon('book','icon sm')}错题训练${wrong ? ` · ${wrong}` : ''}</button>
        <button class="btn soft" data-act="sheet">${icon('grid','icon sm')}答题卡</button>
      </div>
    </section>

    <div class="section-title">按部分练习</div>
    <div class="list">
      ${rows.map(r => `<button class="list-item" data-act="start" data-sec="${r.sec}">
        <div class="li-main">
          <div class="li-title">${r.name}${r.sec!=='全部' && r.done===r.total && r.total ? '<span class="pill green">已完成</span>':''}</div>
          <div class="li-sub"><span class="mini"><i style="width:${r.total?r.done/r.total*100:0}%"></i></span>${r.done} / ${r.total} 题</div>
        </div>${icon('chev','icon sm')}
      </button>`).join('')}
    </div>
    <div class="footnote">进度自动保存在云端 · 换设备打开同一地址即可继续</div>
  </div>`;
}

function practiceView() {
  const q = nowQ();
  if (!q) return homeView();
  const a = mode === 'wrong' ? (local[q.id] || null) : ST.answers[q.id];
  const shown = !!a || revealed;
  const correct = q.type === 'judge' ? [q.ans] : q.ans.split('');
  const mine = a ? (q.type === 'judge' ? [a.sel] : a.sel.split('')) : picked;
  const qPos = queue.indexOf(q.id) + 1;

  const opts = q.type === 'judge'
    ? `<div class="judge">
        ${['对','错'].map(v => {
          let cls = shown && correct.includes(v) ? 'good' : '';
          if (shown && a && a.sel === v && v !== q.ans) cls = 'bad';
          if (!shown && picked.includes(v)) cls = 'picked';
          return `<button class="${cls}" data-act="opt" data-k="${v}">
            ${shown && correct.includes(v) ? icon('check') : ''}${v}</button>`;
        }).join('')}
      </div>`
    : `<div class="opts">${q.opts.map(o => {
        let cls = [];
        if (shown && correct.includes(o.k)) cls.push('good');
        else if (shown && a && mine.includes(o.k)) cls.push('bad');
        if (!shown && picked.includes(o.k)) cls.push('picked');
        if (shown && !cls.length) cls.push('dim');
        const mk = shown && correct.includes(o.k) ? icon('check','icon sm mark')
                 : shown && a && mine.includes(o.k) ? icon('x','icon sm mark') : '';
        return `<button class="opt ${cls.join(' ')}" data-act="opt" data-k="${o.k}">
          <span class="k">${o.k}</span><span class="v">${esc(o.v)}</span>${mk}</button>`;
      }).join('')}</div>`;

  const answerText = q.ans;
  let footer;
  if (shown) {
    const okBlock = a
      ? `<div class="result ${a.ok ? 'ok' : 'no'}">
          <div class="ricon">${icon(a.ok ? 'check' : 'x','icon sm')}</div>
          <div><b>${a.ok ? '回答正确' : '回答错误'}</b><span>${a.ok ? '继续保持' : '已收录到错题本'}</span></div>
          <div class="answer"><b>${answerText}</b>正确答案</div>
        </div>`
      : `<div class="result ok">
          <div class="ricon" style="background:var(--text2)">${icon('eye','icon sm')}</div>
          <div><b>已显示答案</b><span>本题未计入答题进度</span></div>
          <div class="answer"><b>${answerText}</b>正确答案</div>
        </div>`;
    const last = qPos >= queue.length;
    footer = `<div class="footer"><div class="inner">
      ${okBlock}
      <div class="navrow">
        <button class="prevbtn" data-act="prev">${icon('back','icon sm')}上一题</button>
        <button class="btn primary" data-act="next">${last ? '完成' : '下一题'}${last ? '' : icon('arrow','icon sm')}</button>
      </div></div></div>`;
  } else {
    footer = `<div class="footer"><div class="inner">
      <div class="hintrow">
        <button class="look" data-act="reveal">${icon('eye','icon sm')}查看答案</button>
        <button class="modeswitch ${ST.manual ? 'on' : ''}" data-act="togglemanual" aria-pressed="${!!ST.manual}">
          <span class="track"><i></i></span>手动判定
        </button>
      </div>
      ${(q.type === 'multi' || ST.manual) ? `<button class="btn primary" data-act="submit" ${picked.length ? '' : 'disabled'}>提交答案</button>` : ''}
    </div></div>`;
  }

  return `<div class="screen practice">
    <div class="ptop">
      <button class="iconbtn" data-act="home" aria-label="返回">${icon('back')}</button>
      <div class="mid"><b>第 ${q.id} 题</b><span>本组 ${qPos} / ${queue.length}</span></div>
      <button class="iconbtn" data-act="togglesound" aria-label="${ST.sound === false ? '开启音效' : '关闭音效'}">${icon(ST.sound === false ? 'volumeX' : 'volume')}</button>
      <button class="iconbtn" data-act="sheet" aria-label="答题卡">${icon('grid')}</button>
    </div>
    <div class="thinbar"><i style="width:${qPos/queue.length*100}%"></i></div>
    <div class="tags">
      <span class="pill">${q.sec}</span>
      <span class="pill blue">${TYPE[q.type]}</span>
      ${mode === 'wrong' ? '<span class="pill red">错题训练</span>' : ''}
    </div>
    <section class="qcard">
      <p class="qtext">${esc(q.q)}</p>
      ${opts}
      ${q.type === 'multi' && !shown ? '<div class="qhint">选择所有正确选项后提交</div>' : ''}
    </section>
    ${shown ? `<section class="explain">
      <button class="exhead" data-act="toggleexp" aria-expanded="true">
        <span class="exlabel">${icon('book','icon sm')}答案解析</span>
        <span class="exright"><span class="pill green">正确答案 ${answerText}</span>${icon('chevdown','icon sm exchev')}</span>
      </button>
      <p>${esc(q.exp || '暂无解析')}</p>
    </section>` : ''}
  </div>${footer}${sheet ? sheetView() : ''}`;
}

function sheetView() {
  const cur = view === 'practice' ? nowQ()?.id : null;
  const target = QS.map(q => q.id);
  return `<div class="backdrop" data-act="closesheet"></div>
  <div class="sheet">
    <div class="grab"></div>
    <div class="head"><b>答题卡</b><button class="iconbtn" data-act="closesheet">${icon('x')}</button></div>
    <div class="body">
      <div class="legend">
        <span><i style="background:var(--green-soft);border:1px solid var(--green-line)"></i>答对 ${answeredIds().filter(id=>ST.answers[id].ok).length}</span>
        <span><i style="background:var(--red-soft);border:1px solid var(--red-line)"></i>答错 ${wrongIds().length}</span>
        <span><i style="background:var(--surface2);border:1px solid var(--line)"></i>未答 ${QS.length - answeredIds().length}</span>
      </div>
      <div class="jump">
        <input id="jumpnum" type="number" inputmode="numeric" min="1" max="${QS.length}" placeholder="输入题号，1 - ${QS.length}">
        <button class="btn soft" style="width:88px;min-height:42px;font-size:14px" data-act="jump">前往</button>
      </div>
      <div class="grid">
        ${target.map(id => {
          const a = ST.answers[id];
          return `<button class="cell ${a ? (a.ok?'ok':'no') : ''} ${id===cur?'cur':''}" data-act="jumpid" data-id="${id}">${id}</button>`;
        }).join('')}
      </div>
    </div>
  </div>`;
}

function wrongView() {
  const all = wrongIds();
  const secs = ['全部', ...SECS.filter(s => all.some(id => QS[id-1].sec === s))];
  if (wrongSec !== '全部' && !secs.includes(wrongSec)) wrongSec = '全部';
  const ids = all.filter(id => wrongSec === '全部' || QS[id-1].sec === wrongSec);

  return `<div class="screen">
    <header class="topbar"><div><h1>错题本</h1><p>${all.length ? `共 ${all.length} 道错题 · 答对后自动移出` : '答错的题会自动收录在这里'}</p></div></header>
    ${all.length ? `
      <button class="btn primary" data-act="wrongtrain" style="margin-bottom:14px">${icon('refresh','icon sm')}开始错题训练 · ${ids.length} 题</button>
      <div class="chips">${secs.map(s => `<button class="chip ${s===wrongSec?'on':''}" data-act="wrongsec" data-sec="${s}">${s}</button>`).join('')}</div>
      <div class="list">
        ${ids.map(id => { const q = QS[id-1], a = ST.answers[id];
          return `<button class="wrong-item" data-act="wrongitem" data-id="${id}">
            <span class="numchip">${id}</span>
            <div class="wq"><p>${esc(q.q)}</p>
              <div class="meta"><span>${q.sec}</span><span>${TYPE[q.type]}</span><span>已答 ${a.n} 次</span></div>
            </div>${icon('chev','icon sm')}
          </button>`; }).join('')}
      </div>` : `<div class="empty">
        <div class="eicon">${icon('check')}</div>
        <b>还没有错题</b><p>练习中答错的题目会自动收录，支持反复训练</p>
      </div>`}
  </div>`;
}

function statsView() {
  const done = answeredIds().length, ok = answeredIds().filter(id => ST.answers[id].ok).length;
  const wrong = done - ok;
  const t = ST.updated ? new Date(ST.updated) : null;
  const hhmm = t ? `${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')} ${String(t.getHours()).padStart(2,'0')}:${String(t.getMinutes()).padStart(2,'0')}` : '—';
  return `<div class="screen">
    <header class="topbar"><div><h1>统计</h1><p>数据保存在服务器，多设备同步</p></div></header>
    <div class="stats-grid">
      <div class="stat"><b>${done}<span style="font-size:13px;color:var(--muted);font-weight:500"> / ${QS.length}</span></b><span>已答题数</span></div>
      <div class="stat green"><b>${done ? Math.round(ok/done*100) : 0}%</b><span>正确率</span></div>
      <div class="stat green"><b>${ok}</b><span>答对</span></div>
      <div class="stat red"><b>${wrong}</b><span>答错</span></div>
    </div>
    <div class="section-title">各部分掌握情况</div>
    <div class="list">
      ${SECS.map(sec => {
        const qs = QS.filter(q => q.sec === sec);
        const d = qs.filter(q => ST.answers[q.id]).length;
        const o = qs.filter(q => ST.answers[q.id]?.ok).length;
        return `<div class="secrow">
          <div class="t"><span style="color:var(--text)">${sec}</span><span>${o}/${d} 正确 · ${d}/${qs.length} 已答</span></div>
          <div class="bar"><i style="width:${d?o/d*100:0}%;background:${o?'var(--green)':'var(--accent)'}"></i></div>
        </div>`;
      }).join('')}
    </div>
    <div class="section-title">设置</div>
    <div class="list"><button class="list-item" data-act="togglesound">
      <div class="li-main"><div class="li-title">答题音效</div>
      <div class="li-sub">判定正确或错误时播放提示音</div></div>
      <span class="modeswitch ${ST.sound === false ? '' : 'on'}"><span class="track"><i></i></span></span>
    </button></div>
    <div class="section-title">数据</div>
    <div class="list"><button class="list-item" data-act="reset">
      <div class="li-main"><div class="li-title" style="color:var(--red)">清空答题记录</div>
      <div class="li-sub">保留本题库，仅删除你的作答与错题</div></div>
    </button></div>
    <div class="footnote">${icon('sync','icon sm')} 上次保存 ${hhmm}</div>
  </div>`;
}

function tabbar() {
  const tabs = [['home','练习','home'],['wrong','错题','book'],['stats','统计','chart']];
  return `<nav class="tabbar"><div class="inner">
    ${tabs.map(([v,label,ic]) => `<button class="tab ${view===v?'active':''}" data-act="nav" data-view="${v}">${icon(ic)}${label}</button>`).join('')}
  </div></nav>`;
}

function render() {
  let html;
  if (view === 'practice') html = practiceView();
  else if (view === 'wrong') html = wrongView() + tabbar();
  else if (view === 'stats') html = statsView() + tabbar();
  else html = homeView() + tabbar();
  app.innerHTML = html;
  if (sheet && view !== 'practice') app.insertAdjacentHTML('beforeend', sheetView());
  if (sheet) requestAnimationFrame(() => {
    const c = $('.cell.cur'); if (c) c.scrollIntoView({block:'center'});
  });
}

/* ---------------- events ---------------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const q = nowQ();

  if (act === 'nav') { view = el.dataset.view; sheet = false; render(); return; }
  if (act === 'start') {
    FILTER = {sec: el.dataset.sec, type:'全部'};
    start(filtered().map(x => x.id), filtered()[0]?.id);
    return;
  }
  if (act === 'resume') { resume(); return; }
  if (act === 'wrongview') { view = 'wrong'; sheet = false; render(); return; }
  if (act === 'sheet') { sheet = true; render(); return; }
  if (act === 'closesheet') { sheet = false; render(); return; }
  if (act === 'jump') {
    const n = parseInt($('#jumpnum')?.value, 10);
    if (n >= 1 && n <= QS.length) jumpTo(n); else toast(`请输入 1 - ${QS.length} 的题号`);
    return;
  }
  if (act === 'jumpid') { jumpTo(+el.dataset.id); return; }
  if (act === 'opt') { choose(el.dataset.k); return; }
  if (act === 'submit') { if (picked.length) submit([...picked]); return; }
  if (act === 'reveal') { revealed = true; render(); showExplain(); return; }
  if (act === 'toggleexp') {
    const box = el.closest('.explain'); const closed = box.classList.toggle('closed');
    el.setAttribute('aria-expanded', String(!closed)); return;
  }
  if (act === 'togglemanual') { ST.manual = !ST.manual; saveState(); render(); return; }
  if (act === 'togglesound') {
    ST.sound = ST.sound === false;   // false -> true, otherwise off
    saveState(); render();
    if (ST.sound) playSfx(true);
    toast(ST.sound ? '音效已开启' : '音效已关闭');
    return;
  }
  if (act === 'prev') { if (qi > 0) { qi--; picked = []; revealed = false; saveState(); render(); } else toast('已经是第一题'); return; }
  if (act === 'next') {
    if (qi < queue.length - 1) { qi++; picked = []; revealed = false; saveState(); render(); }
    else { toast(mode === 'wrong' ? '本组错题已完成' : '已完成本组题目'); view = mode === 'wrong' ? 'wrong' : 'home'; render(); }
    return;
  }
  if (act === 'wrongsec') { wrongSec = el.dataset.sec; render(); return; }
  if (act === 'wrongtrain') { start(wrongIds().filter(id => wrongSec === '全部' || QS[id-1].sec === wrongSec), wrongIds()[0], 'wrong'); return; }
  if (act === 'wrongitem') { start(wrongIds(), +el.dataset.id, 'wrong'); return; }
  if (act === 'reset') {
    if (confirm('确定清空全部答题记录？此操作不可恢复。')) {
      ST.answers = {}; ST.last = null; saveState(); toast('已清空'); render();
    }
    return;
  }
  if (act === 'home') { view = 'home'; sheet = false; render(); return; }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'jumpnum') $('[data-act="jump"]')?.click();
});

/* ---------------- boot ---------------- */
async function boot() {
  try {
    const [qs, st] = await Promise.all([
      fetch('/api/questions?v=4', {cache:'no-cache'}).then(r => r.json()),
      fetch('/api/state').then(r => r.json())
    ]);
    QS = qs;
    ST = Object.assign({answers:{}, last:null, updated:0, sound:true, manual:false}, st || {});
    initSfx();
    if (ST.last?.filter) FILTER = {...ST.last.filter};
    render();
  } catch (err) {
    app.innerHTML = `<div class="screen"><div class="empty"><b>加载失败</b><p>请检查网络后刷新页面</p></div></div>`;
  }
}
boot();
