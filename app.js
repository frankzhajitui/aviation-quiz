'use strict';
/* 航空题库 —— 本地单页应用（file:// 可直接打开） */
var CORE = window.__CORE;
var CIDS = ['20', '21', '24'];
var MODES = [
  { id: 'practice', name: '章节练习' },
  { id: 'test', name: '章节小考' },
  { id: 'exam', name: '智能模考' },
  { id: 'new', name: '新题速递' },
  { id: 'emp', name: '考点攻克' },
  { id: 'bftest', name: '考前押题密卷' },
  { id: 'wrong', name: '错题' },
  { id: 'collect', name: '收藏' },
  { id: 'uncertaint', name: '不确定题' },
  { id: 'errcnt', name: '错误次数' },
  { id: 'zl', name: '考试大纲' },
  { id: 'bgexam', name: '真实考试模拟' }
];

var S = loadState();
var notes = null;
var notesCid = null;
var view = { mode: 'practice' };
var timer = null;
var autoNextTimer = null;
var _qmapCid = null;
var QMAP = {};
var MUST = window.__MUST || null;
var _mustCid = null, _mustMap = null;
function mustMap() {
  if (_mustCid !== S.cid) {
    _mustMap = {};
    var arr = (MUST && MUST.ids && MUST.ids[S.cid]) || [];
    for (var i = 0; i < arr.length; i++) _mustMap[arr[i]] = 1;
    _mustCid = S.cid;
  }
  return _mustMap;
}
function isMust(eid) { return !!mustMap()[eid]; }
function mustCount() { return (MUST && MUST.ids && MUST.ids[S.cid]) ? MUST.ids[S.cid].length : 0; }
function toggleMustOnly() { S.mustOnly = !S.mustOnly; save(); render(); }
function toggleRecite() { S.recite = !S.recite; save(); render(); }

var errSel = {};
function bumpWrong(eid) { if (!S.wrongCnt) S.wrongCnt = {}; S.wrongCnt[eid] = (S.wrongCnt[eid] || 0) + 1; }
function toggleErrSel(k) { if (errSel[k]) delete errSel[k]; else errSel[k] = 1; render(); }
function clearErrSel() { errSel = {}; render(); }
function startErrSet() {
  var subj = CORE.subjects[S.cid];
  var wc = S.wrongCnt || {};
  var eids = [], labels = [];
  for (var i = 0; i < subj.questions.length; i++) {
    var q = subj.questions[i];
    if (errSel[wc[q.eid] || 0]) eids.push(q.eid);
  }
  if (!eids.length) { alert('请先点柱子勾选错误次数'); return; }
  Object.keys(errSel).forEach(function (k) { if (errSel[k]) labels.push(k + ' 次'); });
  openQuestionList(eids, '错误次数题集 · 错误 ' + labels.join('、'), 'errset');
}

function $(id) { return document.getElementById(id); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function loadState() {
  var st = {};
  try { st = JSON.parse(localStorage.getItem('fy_state_v1') || '{}'); } catch (e) { st = {}; }
  if (!st.cid) st.cid = '20';
  if (!st.ans) st.ans = {};
  if (!st.wrong) st.wrong = [];
  if (!st.collect) st.collect = [];
  if (!st.uncertain) st.uncertain = [];
  if (!st.seeded) st.seeded = {};
  if (st.mustOnly === undefined) st.mustOnly = false;
  if (st.recite === undefined) st.recite = false;
  if (!st.marks || typeof st.marks !== 'object') st.marks = {};
  if (!st.tombs || typeof st.tombs !== 'object') st.tombs = {};
  for (var i = 0; i < CIDS.length; i++) {
    var c = CIDS[i];
    if (!st.seeded[c]) {
      st.seeded[c] = 1;
      var ws = (CORE.subjects[c].wrongIds || []);
      for (var j = 0; j < ws.length; j++) if (st.wrong.indexOf(ws[j]) < 0) st.wrong.push(ws[j]);
    }
  }
  if (!st.wrongCnt || typeof st.wrongCnt !== 'object') {
    st.wrongCnt = {};
    for (var wk in st.ans) if (st.ans[wk] && st.ans[wk].ok === false) st.wrongCnt[wk] = 1;
    for (var wj = 0; wj < st.wrong.length; wj++) if (!st.wrongCnt[st.wrong[wj]]) st.wrongCnt[st.wrong[wj]] = 1;
  }
  return st;
}
function save() { try { localStorage.setItem('fy_state_v1', JSON.stringify(S)); } catch (e) {} if (!cloudApplying) scheduleCloudSync(); }

function getQ(eid) {
  if (_qmapCid !== S.cid) {
    QMAP = {};
    var qs = CORE.subjects[S.cid].questions;
    for (var i = 0; i < qs.length; i++) QMAP[qs[i].eid] = qs[i];
    _qmapCid = S.cid;
  }
  return QMAP[eid];
}

function loadNotesFor(cid) {
  return new Promise(function (resolve) {
    if (window['__NOTES_' + cid]) { notes = window['__NOTES_' + cid]; notesCid = cid; resolve(); return; }
    var s = document.createElement('script');
    s.src = 'data/notes_' + cid + '.js';
    s.onload = function () { notes = window['__NOTES_' + cid] || {}; notesCid = cid; resolve(); };
    s.onerror = function () { notes = null; resolve(); };
    document.head.appendChild(s);
  });
}

function switchCid(cid) {
  if (S.cid === cid) return;
  S.cid = cid; save();
  clearInterval(timer);
  errSel = {};
  view = { mode: 'practice' };
  notes = null; notesCid = null;
  render();
  loadNotesFor(cid).then(function () { render(); });
}

function setMode(id) {
  clearInterval(timer);
  view = { mode: id };
  render();
}

function curEid() {
  if (view.q) return view.q.eids[view.q.idx];
  if (view.exam) return view.exam.eids[view.exam.idx];
  return null;
}

function render() {
  var tabs = '';
  for (var i = 0; i < CIDS.length; i++) {
    var c = CIDS[i];
    tabs += '<button class="tab' + (c === S.cid ? ' active' : '') + '" onclick="switchCid(\'' + c + '\')">' + esc(CORE.subjects[c].name) + '</button>';
  }
  $('subjectTabs').innerHTML = tabs;

  var done = 0, okN = 0;
  for (var k in S.ans) { done++; if (S.ans[k].ok) okN++; }
  $('stats').textContent = '已做 ' + done + ' 题 · 正确率 ' + (done ? Math.round(okN / done * 100) : 0) + '%';

  var sb = '';
  for (var m = 0; m < MODES.length; m++) {
    sb += '<a class="' + (view.mode === MODES[m].id ? 'active' : '') + '" onclick="setMode(\'' + MODES[m].id + '\')">' + MODES[m].name + '</a>';
  }
  $('sidebar').innerHTML = sb;

  if (view.exam) renderExam();
  else if (view.q) renderQuestion();
  else renderMode();
}

function renderMode() {
  var subj = CORE.subjects[S.cid];
  var mode = view.mode;
  var main = $('main');
  var h = '';

  if (mode === 'practice' || mode === 'test') {
    h += '<h2>' + (mode === 'practice' ? '章节练习' : '章节小考') + '</h2>';
    if (mode === 'test') h += '<p class="tip">每卷随机抽取 ' + subj.examinfo.number + ' 题，限时 ' + Math.round(subj.examinfo.time / 60) + ' 分钟，' + (subj.examinfo.score || 60) + ' 分及格。</p>';
    h += '<div class="must-bar"><button class="btn small' + (S.mustOnly ? ' primary' : '') + '" onclick="toggleMustOnly()">' + (S.mustOnly ? '✓ 只做必做' : '只做必做') + '</button><button class="btn small' + (S.recite ? ' primary' : '') + '" onclick="toggleRecite()">' + (S.recite ? '✓ 背题' : '背题') + '</button><span class="muted">' + (S.mustOnly ? '只显示必做题（' + mustCount() + ' 题）' : '显示全部题目（' + subj.questions.length + ' 题）') + (S.recite ? ' · 背题：直接显示答案与解析' : '') + '</span></div>';
    h += '<div class="grid">';
    var secs = subj.sections.practice || [];
    for (var i = 0; i < secs.length; i++) {
      var s = secs[i];
      var cnt = 0, dn = 0;
      for (var a = 0; a < subj.questions.length; a++) {
        if (subj.questions[a].sid === s.id && (!S.mustOnly || isMust(subj.questions[a].eid))) { cnt++; if (S.ans[subj.questions[a].eid]) dn++; }
      }
      var fn = mode === 'practice' ? 'openSection(' + s.id + ')' : 'startExam(\'test\',' + s.id + ')';
      var pct = cnt ? Math.round(dn / cnt * 100) : 0;
      h += '<div class="card' + (pct >= 100 ? ' done' : '') + '" onclick="' + fn + '">'
        + (dn ? '<div class="prog-fill" style="width:' + pct + '%"></div>' : '')
        + '<div class="card-name">' + esc(s.name) + '</div><div class="card-sub">题目数 ' + cnt + (mode === 'practice' ? ' · 已做 ' + dn + ' · ' + pct + '%' : '') + '</div>'
        + (mode === 'practice' ? '<button class="sec-reset" onclick="event.stopPropagation();resetSection(' + s.id + ')">↺ 重置本章</button>' : '')
        + '</div>';
    }
    h += '</div>';
  } else if (mode === 'exam') {
    var ex = subj.examinfo;
    h += '<h2>智能模考</h2><div class="panel">' +
      '<p>题量：' + ex.number + ' 题</p><p>限时：' + Math.round(ex.time / 60) + ' 分钟</p><p>及格：' + (ex.score || 60) + ' 分</p>' +
      '<p class="tip">' + esc(ex.intro || '') + '</p>' +
      '<button class="btn primary" onclick="startExam(\'exam\')">开始考试</button></div>';
  } else if (mode === 'new') {
    h += '<h2>新题速递</h2><div class="grid">';
    var ns = subj.sections.new || [];
    for (var n = 0; n < ns.length; n++) {
      var sec = ns[n];
      var ids = subj.newIds.filter(function (e) { var q = getQ(e); return q && q.sid === sec.id && (!S.mustOnly || isMust(e)); });
      h += '<div class="card" onclick="openNew(' + sec.id + ')"><div class="card-name">' + esc(sec.name) + '</div><div class="card-sub">' + ids.length + ' 道新题</div></div>';
    }
    h += '</div>';
  } else if (mode === 'emp') {
    h += '<h2>考点攻克</h2>';
    var tree = (subj.examTree && subj.examTree.list) || [];
    for (var t = 0; t < tree.length; t++) {
      var node = tree[t];
      h += '<h3>' + esc(node.no || '') + ' ' + esc(node.name || '') + '</h3><div class="grid">';
      var chs = node.child || [];
      for (var c2 = 0; c2 < chs.length; c2++) {
        var ch = chs[c2];
        var nshow = ch.number || '';
        if (S.mustOnly) { var ee = ((window.__EMP || {})[ch.id] && window.__EMP[ch.id].eids) || []; nshow = ee.filter(function (x) { return isMust(x); }).length; }
        h += '<div class="card" onclick="openEmp(' + ch.id + ')"><div class="card-name">' + esc(ch.name) + '</div><div class="card-sub">' + nshow + ' 题</div></div>';
      }
      h += '</div>';
    }
  } else if (mode === 'bftest') {
    h += '<h2>考前押题密卷</h2><div class="grid">';
    var ps = subj.papers || [];
    for (var p = 0; p < ps.length; p++) {
      h += '<div class="card" onclick="startPaper(' + ps[p].id + ')"><div class="card-name">' + esc(ps[p].name) + '</div><div class="card-sub">' + ps[p].count + ' 题</div></div>';
    }
    h += '</div>';
  } else if (mode === 'wrong' || mode === 'collect' || mode === 'uncertaint') {
    var arr = mode === 'wrong' ? S.wrong : (mode === 'collect' ? S.collect : S.uncertain);
    var valid = arr.filter(function (e) { return !!getQ(e); });
    var label = mode === 'wrong' ? '错题' : (mode === 'collect' ? '收藏' : '不确定题');
    var tip = '共 ' + valid.length + ' 题（保存在本机浏览器）';
    if (mode === 'wrong') tip += ' · 可重新作答，答对后移出错题本';
    else if (mode === 'uncertaint') tip += ' · 可重新作答，答对后移出不确定题';
    else tip += ' · 可重新作答';
    h += '<h2>' + label + '</h2><p class="tip">' + tip + '</p>';
    if (!valid.length) h += '<div class="empty">暂无' + label + '</div>';
    else h += '<button class="btn primary" onclick="openList(\'' + mode + '\')">开始练习' + label + '</button>';
  } else if (mode === 'errcnt') {
    h += '<h2>错误次数</h2>';
    h += '<p class="tip">按「答错次数」统计本科目：横轴 = 错误次数，纵轴 = 题目数量。错误次数是累计记录，刷新页面或重置进度都不会清零。点柱子可勾选，合成新题集练习。</p>';
    var wc = S.wrongCnt || {};
    var hist = {}, totalWrongQ = 0, totalWrongN = 0;
    for (var qi = 0; qi < subj.questions.length; qi++) {
      var qe = subj.questions[qi].eid; var cn = wc[qe] || 0;
      if (cn > 0) { hist[cn] = (hist[cn] || 0) + 1; totalWrongQ++; totalWrongN += cn; }
    }
    if (!totalWrongQ) {
      h += '<div class="empty">还没有错误记录。答错的题会自动累计「错误次数」。</div>';
    } else {
      var ks = Object.keys(hist).map(Number).sort(function (a, b) { return a - b; });
      var maxN = 0;
      for (var kk0 = 0; kk0 < ks.length; kk0++) if (hist[ks[kk0]] > maxN) maxN = hist[ks[kk0]];
      h += '<div class="panel">';
      h += '<div class="err-sum">共 ' + totalWrongQ + ' 题有错误记录，累计答错 ' + totalWrongN + ' 次</div>';
      h += '<div class="err-chart"><div class="err-yaxis"><span>' + maxN + ' 题</span><span>' + Math.ceil(maxN / 2) + '</span><span>0</span></div>';
      h += '<div class="err-plot"><div class="err-cols">';
      for (var kk = 0; kk < ks.length; kk++) {
        var k = ks[kk], num = hist[k];
        var barH = Math.max(4, Math.round(num / maxN * 150));
        var seld = !!errSel[k];
        h += '<div class="err-col' + (seld ? ' sel' : '') + '" onclick="toggleErrSel(' + k + ')">' +
          '<div class="err-bar" style="height:' + barH + 'px"><span class="err-val">' + num + '</span></div>' +
          '<div class="err-xlab">' + (seld ? '☑' : '☐') + ' 错' + k + ' 次</div></div>';
      }
      h += '</div></div></div>';
      var selN = 0;
      Object.keys(errSel).forEach(function (k3) { if (!hist[k3]) delete errSel[k3]; else if (errSel[k3]) selN += hist[k3]; });
      h += '<div class="err-actions">';
      if (selN > 0) h += '<button class="btn primary" onclick="startErrSet()">开始练习所选（' + selN + ' 题）</button> <button class="btn small" onclick="clearErrSel()">取消选择</button>';
      else h += '<span class="muted">点上面的柱子勾选错误次数（可多选），即可作为新题集练习</span>';
      h += '</div></div>';
    }
  } else if (mode === 'zl') {
    h += '<h2>考试大纲</h2><div class="outline">' + (subj.outline || '<p>暂无</p>') + '</div>';
  } else if (mode === 'bgexam') {
    h += '<h2>真实考试模拟</h2><div class="empty">该科目暂无真实考试模拟数据（原站该列表为空）。</div>';
  }
  main.innerHTML = h;
}

/* ---------- 题目列表入口 ---------- */
function openQuestionList(eids, title, review) {
  if (!eids || !eids.length) { alert('暂无题目'); return; }
  clearInterval(timer);
  view = { mode: view.mode, q: { eids: eids, idx: 0, title: title, review: review || null, ans: {} } };
  render(); window.scrollTo(0, 0);
}

function openSection(sid) {
  var subj = CORE.subjects[S.cid];
  var sec = (subj.sections.practice || []).find(function (x) { return x.id === sid; });
  var eids = subj.questions.filter(function (q) { return q.sid === sid && (!S.mustOnly || isMust(q.eid)); }).map(function (q) { return q.eid; });
  openQuestionList(eids, '章节练习 · ' + (sec ? sec.name : ''));
}
function openNew(sid) {
  var subj = CORE.subjects[S.cid];
  var sec = (subj.sections.new || []).find(function (x) { return x.id === sid; });
  var eids = subj.newIds.filter(function (e) { var q = getQ(e); return q && q.sid === sid && (!S.mustOnly || isMust(e)); });
  openQuestionList(eids, '新题速递 · ' + (sec ? sec.name : ''));
}
function empLeaf(epid) {
  var tree = (CORE.subjects[S.cid].examTree && CORE.subjects[S.cid].examTree.list) || [];
  for (var i = 0; i < tree.length; i++) {
    var ch = tree[i].child || [];
    for (var j = 0; j < ch.length; j++) if (ch[j].id === epid) return ch[j];
  }
  return null;
}
function openEmp(epid) {
  var emp = window.__EMP || {};
  var ids = (emp[epid] && emp[epid].eids) || [];
  var eids = ids.filter(function (e) { return !!getQ(e) && (!S.mustOnly || isMust(e)); });
  var leaf = empLeaf(epid);
  openQuestionList(eids, '考点攻克 · ' + (leaf ? (leaf.no + ' ' + leaf.name) : epid));
}
function openList(kind) {
  var arr = kind === 'wrong' ? S.wrong : (kind === 'collect' ? S.collect : S.uncertain);
  var eids = arr.filter(function (e) { return !!getQ(e); });
  openQuestionList(eids, kind === 'wrong' ? '错题' : (kind === 'collect' ? '收藏' : '不确定题'), kind);
}
function backToList() { clearInterval(timer); view = { mode: view.mode }; render(); }

function gotoIdx(i) { if (view.q) { view.q.idx = i; render(); } }
function qPrev() { if (view.q && view.q.idx > 0) { view.q.idx--; render(); } }
function qNext() { if (view.q && view.q.idx < view.q.eids.length - 1) { view.q.idx++; render(); } }

function chooseOpt(i) {
  if (!view.q) return;
  if (S.recite) return;
  var q = view.q;
  var eid = q.eids[q.idx];
  var a = q.review ? q.ans[eid] : S.ans[eid];
  if (a) return;
  var qq = getQ(eid);
  if (!qq) return;
  var ch = qq.opts[i][0];
  var ok = (ch === qq.ans);
  var rec = { ch: ch, ok: ok, ts: Date.now() };
  if (!ok) bumpWrong(eid);
  if (q.review) {
    q.ans[eid] = rec;
    if (ok) {
      if (q.review === 'wrong') {
        var wi = S.wrong.indexOf(eid);
        if (wi >= 0) { S.wrong.splice(wi, 1); markList('wrong', eid); }
      } else if (q.review === 'uncertaint') {
        var ui = S.uncertain.indexOf(eid);
        if (ui >= 0) { S.uncertain.splice(ui, 1); markList('uncertain', eid); }
      }
    }
  } else {
    S.ans[eid] = rec;
    if (S.tombs) delete S.tombs[eid];
    if (!ok && S.wrong.indexOf(eid) < 0) { S.wrong.push(eid); markList('wrong', eid); }
  }
  save(); render();
  if (ok) {
    if (autoNextTimer) clearTimeout(autoNextTimer);
    autoNextTimer = setTimeout(function () {
      autoNextTimer = null;
      if (view.q && view.q.eids[view.q.idx] === eid) qNext();
    }, 1000);
  }
}

function toggleCollect() {
  var eid = curEid(); if (eid == null) return;
  var i = S.collect.indexOf(eid);
  if (i >= 0) S.collect.splice(i, 1); else S.collect.push(eid);
  markList('collect', eid);
  save(); render();
}
function toggleUncertain() {
  var eid = curEid(); if (eid == null) return;
  var i = S.uncertain.indexOf(eid);
  if (i >= 0) S.uncertain.splice(i, 1); else S.uncertain.push(eid);
  markList('uncertain', eid);
  save(); render();
}

function renderComments(eid) {
  var h = '<div class="comments"><h3>评论区（做题笔记）</h3>';
  if (!notes) return h + '<div class="muted">评论数据加载中…</div></div>';
  var nd = notes[eid];
  if (!nd || !nd.list || !nd.list.length) return h + '<div class="muted">暂无评论</div></div>';
  h += '<div class="muted">共 ' + nd.total + ' 条笔记，此处显示前 ' + nd.list.length + ' 条</div>';
  for (var i = 0; i < nd.list.length; i++) {
    var n = nd.list[i];
    h += '<div class="note"><div class="nmeta">' + esc(n.u) + ' · ' + esc(n.d) + ' · 👍 ' + (n.t || 0) + '</div>' +
      '<div class="ncontent">' + esc(n.c) + '</div>';
    if (n.cm && n.cm.length) {
      h += '<div class="replies">' + n.cm.map(function (r) { return '<div class="reply">↳ ' + esc(r[0]) + '：' + esc(r[1]) + '</div>'; }).join('') + '</div>';
    }
    if ((n.ct || 0) > (n.cm ? n.cm.length : 0)) h += '<div class="muted">… 回复共 ' + n.ct + ' 条，离线仅含接口返回的部分</div>';
    h += '</div>';
  }
  h += '</div>';
  return h;
}

function renderQuestion() {
  var q = view.q;
  var main = $('main');
  if (!q || !q.eids.length) { main.innerHTML = '<div class="empty">没有题目</div>'; return; }
  var eid = q.eids[q.idx];
  var qq = getQ(eid);
  if (!qq) { main.innerHTML = '<div class="empty">题目不存在</div>'; return; }
  var a = q.review ? (q.ans[eid] || null) : S.ans[eid];
  var recite = !!S.recite;

  var h = '<div class="qhead"><button class="btn small" onclick="backToList()">← 返回列表</button><span class="qtitle">' + esc(q.title) + (q.review ? ' · 重做' : '') + (recite ? ' · 背题' : '') + '</span><span class="qcount">第 ' + (q.idx + 1) + ' / ' + q.eids.length + ' 题</span></div>';
  h += '<div class="panel">';
  h += '<div class="qstem">' + esc(qq.stem) + '</div>';
  if (qq.simg && qq.simg.length) h += qq.simg.map(function (u) { return '<img class="qimg" src="' + esc(u) + '" alt="">'; }).join('');

  h += '<div class="opts">';
  for (var i = 0; i < qq.opts.length; i++) {
    var idx = qq.opts[i][0], txt = qq.opts[i][1];
    var cls = 'opt';
    if (a) { if (idx === qq.ans) cls += ' correct'; else if (idx === a.ch) cls += ' wrong'; }
    else if (recite && idx === qq.ans) cls += ' correct';
    h += '<button class="' + cls + '"' + ((a || recite) ? ' disabled' : '') + ' onclick="chooseOpt(' + i + ')">' + esc(idx) + '. ' + esc(txt) + '</button>';
  }
  h += '</div>';

  if (a) {
    var okText = '✓ 回答正确，1 秒后自动下一题';
    if (a.ok && q.review === 'wrong') okText = '✓ 回答正确，已移出错题本，1 秒后自动下一题';
    else if (a.ok && q.review === 'uncertaint') okText = '✓ 回答正确，已移出不确定题，1 秒后自动下一题';
    h += '<div class="result ' + (a.ok ? 'ok' : 'bad') + '">' + (a.ok ? okText : ('✗ 回答错误，正确答案：' + esc(qq.ans))) + '</div>';
    if (qq.ana) h += '<div class="analysis"><b>解析</b>\n' + esc(qq.ana) + '</div>';
    if (qq.aimg && qq.aimg.length) h += qq.aimg.map(function (u) { return '<img class="qimg" src="' + esc(u) + '" alt="">'; }).join('');
  } else if (recite) {
    h += '<div class="result ok">📖 背题模式 · 正确答案：' + esc(qq.ans) + '</div>';
    if (qq.ana) h += '<div class="analysis"><b>解析</b>\n' + esc(qq.ana) + '</div>';
    if (qq.aimg && qq.aimg.length) h += qq.aimg.map(function (u) { return '<img class="qimg" src="' + esc(u) + '" alt="">'; }).join('');
  }

  h += '<div class="qa-meta">考点：' + esc(qq.ep || '') + ' · 题码：' + esc(qq.code || '');
  if (qq.tags && qq.tags.length) h += ' · 标签：' + qq.tags.map(function (t) { return '<span class="chip">' + esc(t) + '</span>'; }).join(' ');
  h += '</div>';

  var col = S.collect.indexOf(eid) >= 0, unc = S.uncertain.indexOf(eid) >= 0;
  h += '<div class="toolbar"><button class="btn" onclick="qPrev()">← 上一题</button><button class="btn" onclick="qNext()">下一题 →</button>' +
    '<span class="spacer"></span>' +
    '<button class="btn' + (col ? ' primary' : '') + '" onclick="toggleCollect()">' + (col ? '★ 已收藏' : '☆ 收藏') + '</button>' +
    '<button class="btn' + (unc ? ' primary' : '') + '" onclick="toggleUncertain()">' + (unc ? '已标记 不确定' : '标记 不确定') + '</button></div>';

  h += '<div class="swipe-hint">← 左右滑动可翻页 →</div>';
  h += '<details' + (window.innerWidth < 768 ? '' : ' open') + '><summary>答题卡</summary><div class="answer-card">';
  for (var j = 0; j < q.eids.length; j++) {
    var e2 = q.eids[j]; var aa = q.review ? q.ans[e2] : S.ans[e2];
    var cc = 'cell' + (aa ? (aa.ok ? ' ok' : ' bad') : '') + (j === q.idx ? ' cur' : '');
    h += '<span class="' + cc + '" onclick="gotoIdx(' + j + ')">' + (j + 1) + '</span>';
  }
  h += '</div></details></div>';

  if (a || recite) h += renderComments(eid);
  else h += '<div class="muted" style="margin-top:14px">💬 作答后可查看评论区</div>';
  main.innerHTML = h;
  window.scrollTo(0, 0);
}

/* ---------- 考试 ---------- */
function sample(arr, n) {
  var a = arr.slice();
  for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
  return a.slice(0, Math.min(n, a.length));
}

function startExam(kind, sectionId) {
  var subj = CORE.subjects[S.cid];
  var ex = subj.examinfo;
  var eids, title;
  if (kind === 'test') {
    var sec = (subj.sections.practice || []).find(function (x) { return x.id === sectionId; });
    eids = sample(subj.questions.filter(function (q) { return q.sid === sectionId && (!S.mustOnly || isMust(q.eid)); }).map(function (q) { return q.eid; }), ex.number || 100);
    title = '章节小考 · ' + (sec ? sec.name : '');
  } else {
    eids = sample(subj.questions.filter(function (q) { return !S.mustOnly || isMust(q.eid); }).map(function (q) { return q.eid; }), ex.number || 100);
    title = '智能模考';
  }
  clearInterval(timer);
  view = { mode: view.mode, exam: { kind: kind, eids: eids, idx: 0, answers: {}, start: Date.now(), limit: ex.time || 7200, title: title, submitted: false, result: null } };
  render(); startTimer(); window.scrollTo(0, 0);
}

function startPaper(pid) {
  var subj = CORE.subjects[S.cid];
  var eids = (subj.paperQs[String(pid)] || []).filter(function (e) { return !!getQ(e); });
  var p = (subj.papers || []).find(function (x) { return x.id === pid; });
  if (!eids.length) { alert('试卷为空'); return; }
  clearInterval(timer);
  view = { mode: view.mode, exam: { kind: 'paper', eids: eids, idx: 0, answers: {}, start: Date.now(), limit: subj.examinfo.time || 7200, title: '考前押题密卷 · ' + (p ? p.name : ''), submitted: false, result: null } };
  render(); startTimer(); window.scrollTo(0, 0);
}

function fmtTime(s) {
  s = Math.max(0, s);
  var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
}

function startTimer() {
  clearInterval(timer);
  timer = setInterval(function () {
    var ex = view.exam;
    if (!ex || ex.submitted) { clearInterval(timer); return; }
    var left = ex.limit - Math.floor((Date.now() - ex.start) / 1000);
    var t = $('timer');
    if (t) t.textContent = fmtTime(left);
    if (left <= 0) submitExam();
  }, 1000);
}

function examChoose(i) {
  var ex = view.exam; if (!ex || ex.submitted) return;
  ex.answers[ex.eids[ex.idx]] = getQ(ex.eids[ex.idx]).opts[i][0];
  render();
}
function examGoto(i) { if (view.exam) { view.exam.idx = i; render(); } }
function examPrev() { if (view.exam && view.exam.idx > 0) { view.exam.idx--; render(); } }
function examNext() { if (view.exam && view.exam.idx < view.exam.eids.length - 1) { view.exam.idx++; render(); } }

function submitExam() {
  var ex = view.exam; if (!ex || ex.submitted) return;
  if (!confirm('确定交卷吗？')) return;
  ex.submitted = true; clearInterval(timer);
  var right = 0;
  ex.eids.forEach(function (eid) {
    var ch = ex.answers[eid];
    if (ch) {
      var ok = (ch === getQ(eid).ans);
      S.ans[eid] = { ch: ch, ok: ok, ts: Date.now() };
      if (S.tombs) delete S.tombs[eid];
      if (ok) right++;
      else { bumpWrong(eid); if (S.wrong.indexOf(eid) < 0) { S.wrong.push(eid); markList('wrong', eid); } }
    }
  });
  ex.result = { right: right, total: ex.eids.length, score: Math.round(right / ex.eids.length * 100) };
  save(); render();
}

function reviewWrong() {
  var ex = view.exam; if (!ex || !ex.result) return;
  var wrong = ex.eids.filter(function (e) { return ex.answers[e] !== getQ(e).ans; });
  if (!wrong.length) { alert('没有错题'); return; }
  view = { mode: view.mode, q: { eids: wrong, idx: 0, title: '错题回顾 · ' + ex.title, review: 'wrong', ans: {} } };
  render(); window.scrollTo(0, 0);
}
function backFromExam() { clearInterval(timer); view = { mode: view.mode }; render(); }

function renderExam() {
  var main = $('main');
  var ex = view.exam;
  if (ex.submitted) {
    var r = ex.result;
    var pass = r.score >= (CORE.subjects[S.cid].examinfo.score || 60);
    var h = '<div class="exam-result"><h2>' + esc(ex.title) + '</h2>' +
      '<div class="score ' + (pass ? 'pass' : 'fail') + '">' + r.score + ' 分</div>' +
      '<p>答对 ' + r.right + ' / ' + r.total + ' 题 · ' + (pass ? '已通过' : '未通过') + '</p>' +
      '<div class="toolbar"><button class="btn primary" onclick="reviewWrong()">查看错题</button>' +
      '<button class="btn" onclick="backFromExam()">返回</button></div></div>';
    main.innerHTML = h; return;
  }
  var eid = ex.eids[ex.idx];
  var qq = getQ(eid);
  var chosen = ex.answers[eid];
  var left = ex.limit - Math.floor((Date.now() - ex.start) / 1000);
  var done = Object.keys(ex.answers).length;

  var h2 = '<div class="qhead"><span class="qtitle">' + esc(ex.title) + '</span>' +
    '<span class="timer" id="timer">' + fmtTime(left) + '</span>' +
    '<span class="qcount">第 ' + (ex.idx + 1) + ' / ' + ex.eids.length + ' 题 · 已答 ' + done + '</span></div>';

  h2 += '<div class="panel"><div class="qstem">' + esc(qq.stem) + '</div>';
  if (qq.simg && qq.simg.length) h2 += qq.simg.map(function (u) { return '<img class="qimg" src="' + esc(u) + '" alt="">'; }).join('');

  h2 += '<div class="opts">';
  for (var i = 0; i < qq.opts.length; i++) {
    var idx = qq.opts[i][0], txt = qq.opts[i][1];
    h2 += '<button class="opt' + (chosen === idx ? ' sel' : '') + '" onclick="examChoose(' + i + ')">' + esc(idx) + '. ' + esc(txt) + '</button>';
  }
  h2 += '</div>';

  var col = S.collect.indexOf(eid) >= 0, unc = S.uncertain.indexOf(eid) >= 0;
  h2 += '<div class="toolbar"><button class="btn" onclick="examPrev()">← 上一题</button><button class="btn" onclick="examNext()">下一题 →</button>' +
    '<span class="spacer"></span>' +
    '<button class="btn' + (col ? ' primary' : '') + '" onclick="toggleCollect()">' + (col ? '★ 已收藏' : '☆ 收藏') + '</button>' +
    '<button class="btn' + (unc ? ' primary' : '') + '" onclick="toggleUncertain()">' + (unc ? '已标记 不确定' : '标记 不确定') + '</button>' +
    '<button class="btn primary exam-submit" onclick="submitExam()">交卷</button></div>';
  h2 += '<div class="swipe-hint">← 左右滑动可翻页 →</div>';

  h2 += '<details' + (window.innerWidth < 768 ? '' : ' open') + '><summary>答题卡</summary><div class="answer-card">';
  for (var j = 0; j < ex.eids.length; j++) {
    var e2 = ex.eids[j];
    var has = ex.answers[e2] != null;
    var cc = 'cell' + (has ? ' sel' : '') + (j === ex.idx ? ' cur' : '');
    h2 += '<span class="' + cc + '" onclick="examGoto(' + j + ')">' + (j + 1) + '</span>';
  }
  h2 += '</div></details></div>';

  main.innerHTML = h2;
  window.scrollTo(0, 0);
}

function resetState() {
  if (!confirm('确定清空本机的做题进度/错题/收藏吗？此操作不可恢复。')) return;
  localStorage.removeItem('fy_state_v1');
  location.reload();
}

/* ---------- 触屏左右滑动翻页 ---------- */
(function () {
  var sx = 0, sy = 0, tracking = false;
  document.addEventListener('touchstart', function (e) {
    if (!view.q && !(view.exam && !view.exam.submitted)) return;
    if (e.touches.length !== 1) return;
    var tg = e.target;
    if (tg && tg.closest && (!tg.closest('#main') || tg.closest('input,textarea,select'))) return;
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; tracking = true;
  }, { passive: true });
  document.addEventListener('touchend', function (e) {
    if (!tracking) return;
    tracking = false;
    var t = e.changedTouches[0];
    var dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (view.q) { if (dx < 0) qNext(); else qPrev(); }
    else if (view.exam && !view.exam.submitted) { if (dx < 0) examNext(); else examPrev(); }
  }, { passive: true });
})();

/* ---------- 导出 / 导入进度 ---------- */
function exportProgress() {
  var payload = { app: 'aviation-quiz', kind: 'progress', version: 1, exportedAt: new Date().toISOString(), state: S };
  var blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  var d = new Date();
  a.href = url;
  a.download = '航空题库-进度-' + d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2) + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
}

function importProgress(el) {
  var f = el.files && el.files[0];
  if (!f) return;
  var rd = new FileReader();
  rd.onload = function () {
    try {
      var j = JSON.parse(String(rd.result));
      var st = (j && j.state) ? j.state : j;
      if (!st || typeof st !== 'object' || !st.ans || typeof st.ans !== 'object') throw new Error('文件格式不对');
      var n = Object.keys(st.ans).length;
      if (!confirm('将导入 ' + n + ' 条答题记录，并覆盖当前进度/错题/收藏/不确定题。继续？')) { el.value = ''; return; }
      var oldWc = S.wrongCnt || {};
      var newWc = (st.wrongCnt && typeof st.wrongCnt === 'object') ? st.wrongCnt : {};
      var mwc = {};
      Object.keys(oldWc).forEach(function (k) { mwc[k] = oldWc[k]; });
      Object.keys(newWc).forEach(function (k) { var v = newWc[k] || 0; if (v > (mwc[k] || 0)) mwc[k] = v; });
      S = {
        cid: (st.cid === '20' || st.cid === '21' || st.cid === '24') ? st.cid : S.cid,
        ans: st.ans || {},
        wrong: Array.isArray(st.wrong) ? st.wrong : [],
        collect: Array.isArray(st.collect) ? st.collect : [],
        uncertain: Array.isArray(st.uncertain) ? st.uncertain : [],
        seeded: st.seeded || S.seeded,
        mustOnly: !!st.mustOnly,
        recite: !!st.recite,
        marks: (st.marks && typeof st.marks === 'object') ? st.marks : {},
        tombs: (st.tombs && typeof st.tombs === 'object') ? st.tombs : {},
        wrongCnt: mwc
      };
      save(); render();
      alert('已导入：' + n + ' 条答题记录');
    } catch (e) { alert('导入失败：' + (e && e.message || e)); }
    el.value = '';
  };
  rd.readAsText(f);
}

/* ---------- GitHub 云存档（自动同步） ---------- */
var GH_OWNER = 'frankzhajitui', GH_REPO = 'aviation-quiz', GH_BRANCH = 'main', GH_PATH = 'sync/progress.json';
var GH_TOKEN_KEY = 'fy_gh_token';
var cloudTimer = null, cloudBusy = false, cloudAgain = false, cloudApplying = false, cloudMsg = '';

function ghToken() { try { return localStorage.getItem(GH_TOKEN_KEY) || ''; } catch (e) { return ''; } }
function setCloudStatus(msg) { cloudMsg = msg || ''; var el = document.getElementById('cloudStatus'); if (el) el.textContent = cloudMsg; }
function saveGhToken() {
  var el = document.getElementById('ghTokenInput');
  var v = el ? el.value.trim() : '';
  try { if (v) localStorage.setItem(GH_TOKEN_KEY, v); else localStorage.removeItem(GH_TOKEN_KEY); } catch (e) {}
  if (v) { setCloudStatus('令牌已保存，正在同步…'); scheduleCloudSync(0); }
  else setCloudStatus('令牌已清除。');
}
function clearGhToken() {
  var el = document.getElementById('ghTokenInput'); if (el) el.value = '';
  try { localStorage.removeItem(GH_TOKEN_KEY); } catch (e) {}
  if (cloudTimer) { clearTimeout(cloudTimer); cloudTimer = null; }
  setCloudStatus('令牌已清除。');
}
function b64enc(s) {
  var b = new TextEncoder().encode(s), bin = '';
  for (var i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]);
  return btoa(bin);
}
function b64dec(s) {
  var bin = atob(String(s).replace(/\s/g, ''));
  var b = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(b);
}
function ghCloudUrl() { return 'https://api.github.com/repos/' + GH_OWNER + '/' + GH_REPO + '/contents/' + GH_PATH; }
function ghErrFail(r) {
  return r.json().catch(function () { return {}; }).then(function (j) {
    throw new Error((j && j.message ? j.message : ('HTTP ' + r.status)) + '（' + r.status + '）');
  });
}

function stableStr(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(stableStr).join(',') + ']';
  var ks = Object.keys(v).sort(), out = [];
  for (var i = 0; i < ks.length; i++) out.push(JSON.stringify(ks[i]) + ':' + stableStr(v[ks[i]]));
  return '{' + out.join(',') + '}';
}
function cleanMarks(m) {
  var out = {};
  if (m && typeof m === 'object') Object.keys(m).forEach(function (k) {
    if (m[k] && typeof m[k] === 'object' && Object.keys(m[k]).length) out[k] = m[k];
  });
  return out;
}
function syncSig(s) {
  return stableStr({ a: s.ans || {}, w: s.wrong || [], c: s.collect || [], u: s.uncertain || [], mk: cleanMarks(s.marks || {}), tb: s.tombs || {}, wc: s.wrongCnt || {} });
}
function markList(kind, eid, ts) {
  if (!S.marks) S.marks = {};
  if (!S.marks[kind]) S.marks[kind] = {};
  S.marks[kind][eid] = ts || Date.now();
}
function tombAns(eid, ts) { if (!S.tombs) S.tombs = {}; S.tombs[eid] = ts || Date.now(); }

function mergeListState(kind, remoteList, remoteMarks) {
  var lm = (S.marks && S.marks[kind]) || {};
  var rm = remoteMarks || {};
  var localSet = {}, remoteSet = {}, pool = {};
  (S[kind] || []).forEach(function (e) { localSet[e] = 1; pool[e] = 1; });
  (remoteList || []).forEach(function (e) { remoteSet[e] = 1; pool[e] = 1; });
  Object.keys(lm).forEach(function (e) { pool[e] = 1; });
  Object.keys(rm).forEach(function (e) { pool[e] = 1; });
  var out = [], outMarks = {};
  Object.keys(pool).forEach(function (k) {
    var e = Number(k), lt = lm[k] || 0, rt = rm[k] || 0;
    var inc;
    if (lt > rt) inc = !!localSet[e];
    else if (rt > lt) inc = !!remoteSet[e];
    else inc = !!(localSet[e] || remoteSet[e]);
    if (inc) out.push(e);
    var mx = Math.max(lt, rt);
    if (mx) outMarks[k] = mx;
  });
  S[kind] = out;
  if (!S.marks) S.marks = {};
  S.marks[kind] = outMarks;
}

function mergeRemoteState(rs) {
  var added = 0, updated = 0;
  if (!S.tombs) S.tombs = {};
  var rtb = rs.tombs || {};
  Object.keys(rtb).forEach(function (k) { var t = rtb[k] || 0; if (t > (S.tombs[k] || 0)) S.tombs[k] = t; });
  var rwc = rs.wrongCnt || {};
  if (!S.wrongCnt) S.wrongCnt = {};
  Object.keys(rwc).forEach(function (k) { var c = rwc[k] || 0; if (c > (S.wrongCnt[k] || 0)) S.wrongCnt[k] = c; });
  for (var k in rs.ans) {
    var rr = rs.ans[k]; if (!rr || typeof rr !== 'object') continue;
    var ll = S.ans[k];
    if (!ll) {
      if (S.tombs[k] && S.tombs[k] > (rr.ts || 0)) continue;
      S.ans[k] = { ch: rr.ch, ok: !!rr.ok, ts: rr.ts || 0 }; added++;
    } else if ((rr.ts || 0) > (ll.ts || 0)) { S.ans[k] = { ch: rr.ch, ok: !!rr.ok, ts: rr.ts || 0 }; updated++; }
  }
  mergeListState('wrong', rs.wrong || [], rs.marks && rs.marks.wrong);
  mergeListState('collect', rs.collect || [], rs.marks && rs.marks.collect);
  mergeListState('uncertain', rs.uncertain || [], rs.marks && rs.marks.uncertain);
  return { added: added, updated: updated };
}

function manualCloudSave() {
  var el = document.getElementById('ghTokenInput');
  if (el) { var v = el.value.trim(); if (v) { try { localStorage.setItem(GH_TOKEN_KEY, v); } catch (e) {} } }
  if (!ghToken()) { setCloudStatus('请先填写 GitHub Token'); return; }
  if (cloudTimer) { clearTimeout(cloudTimer); cloudTimer = null; }
  setCloudStatus('正在同步…');
  cloudSync();
}

function scheduleCloudSync(delay) {
  if (!ghToken()) return;
  if (cloudTimer) clearTimeout(cloudTimer);
  cloudTimer = setTimeout(function () { cloudTimer = null; cloudSync(); }, delay == null ? 2500 : delay);
}

function cloudSync() {
  var t = ghToken();
  if (!t) return;
  if (cloudBusy) { cloudAgain = true; return; }
  cloudBusy = true;
  var hdr = { Authorization: 'Bearer ' + t, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
  var attempt = 0;

  function done(msg) {
    cloudBusy = false;
    if (msg) setCloudStatus(msg);
    if (cloudAgain) { cloudAgain = false; scheduleCloudSync(200); }
  }

  function step() {
    attempt++;
    fetch(ghCloudUrl() + '?ref=' + GH_BRANCH + '&t=' + Date.now(), { headers: hdr, cache: 'no-store' })
      .then(function (r) {
        if (r.status === 404) return null;
        if (!r.ok) return ghErrFail(r);
        return r.json();
      })
      .then(function (info) {
        var remote = null;
        if (info) { try { var p = JSON.parse(b64dec(info.content || '')); remote = p && p.state ? p.state : p; } catch (e) { remote = null; } }
        var before = syncSig(S);
        if (remote && remote.ans && typeof remote.ans === 'object') mergeRemoteState(remote);
        var after = syncSig(S);
        if (after !== before) {
          cloudApplying = true; save(); cloudApplying = false;
          var sy = (typeof window.scrollY === 'number') ? window.scrollY : 0;
          render();
          if (window.scrollTo) window.scrollTo(0, sy);
        }
        var needPush = !info || after !== syncSig(remote || {});
        if (!needPush) { done('✓ 已与云端同步 ' + new Date().toLocaleTimeString()); return; }
        var payload = { app: 'aviation-quiz', kind: 'progress', version: 1, exportedAt: new Date().toISOString(), state: S };
        var body = { message: 'Auto sync progress (' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC)', content: b64enc(JSON.stringify(payload)), branch: GH_BRANCH };
        if (info && info.sha) body.sha = info.sha;
        return fetch(ghCloudUrl(), { method: 'PUT', headers: hdr, body: JSON.stringify(body) })
          .then(function (r2) {
            if (r2.status === 409 && attempt < 3) { return step(); }
            if (!r2.ok) return ghErrFail(r2);
            return r2.json().then(function () { done('✓ 已同步到云端 ' + new Date().toLocaleTimeString()); });
          });
      })
      .catch(function (e) { done('云同步失败：' + (e && e.message || e)); });
  }
  step();
}

/* ---------- 设置 / 深色模式 / 重置 ---------- */
function currentTheme() { try { return localStorage.getItem('fy_theme') === 'dark' ? 'dark' : 'light'; } catch (e) { return 'light'; } }
function applyTheme(t) {
  document.documentElement.classList.toggle('dark', t === 'dark');
  var mt = document.querySelector('meta[name="theme-color"]');
  if (mt) mt.setAttribute('content', t === 'dark' ? '#0b1018' : '#1f2a44');
}
function updateThemeBtn() { var b = document.getElementById('themeBtn'); if (b) b.textContent = currentTheme() === 'dark' ? '已开启' : '已关闭'; }
function toggleTheme() {
  var t = currentTheme() === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('fy_theme', t); } catch (e) {}
  applyTheme(t); updateThemeBtn();
}
function openSettings() {
  var m = document.getElementById('settingsMask'); if (m) m.style.display = 'flex';
  updateThemeBtn();
  var ti = document.getElementById('ghTokenInput'); if (ti) ti.value = ghToken();
  var cs = document.getElementById('cloudStatus'); if (cs) cs.textContent = cloudMsg;
}
function closeSettings() { var m = document.getElementById('settingsMask'); if (m) m.style.display = 'none'; }

function resetSessionBySet(set, label) {
  if (!confirm('确定重置「' + label + '」的学习进度吗？\n该范围的答题记录、错题、收藏、不确定题会被清空。')) return false;
  var now = Date.now();
  Object.keys(S.ans).forEach(function (k) { if (set.has(Number(k))) { delete S.ans[k]; tombAns(Number(k), now); } });
  ['wrong', 'collect', 'uncertain'].forEach(function (kind) {
    S[kind] = S[kind].filter(function (e) { if (set.has(e)) { markList(kind, e, now); return false; } return true; });
  });
  save(); render();
  return true;
}
function resetSubject(cid) {
  var subj = CORE.subjects[cid];
  var set = new Set(subj.questions.map(function (q) { return q.eid; }));
  resetSessionBySet(set, subj.name + '（整个科目）');
}
function resetSection(sid) {
  var subj = CORE.subjects[S.cid];
  var sec = (subj.sections.practice || []).find(function (x) { return x.id === sid; });
  var set = new Set();
  subj.questions.forEach(function (q) { if (q.sid === sid) set.add(q.eid); });
  if (!set.size) return;
  var any = Object.keys(S.ans).some(function (k) { return set.has(Number(k)); }) ||
    S.wrong.some(function (e) { return set.has(e); }) ||
    S.collect.some(function (e) { return set.has(e); }) ||
    S.uncertain.some(function (e) { return set.has(e); });
  if (!any) { alert('该章节还没有做题记录'); return; }
  resetSessionBySet(set, (sec ? sec.name : '') + ' 章节');
}

/* ---------- 启动 ---------- */
applyTheme(currentTheme());
render();
loadNotesFor(S.cid).then(function () { render(); });
if (ghToken()) scheduleCloudSync(400);
document.addEventListener('visibilitychange', function () { if (!document.hidden && ghToken()) scheduleCloudSync(300); });
if (window.addEventListener) window.addEventListener('focus', function () { if (ghToken()) scheduleCloudSync(300); });
