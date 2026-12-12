// ========================================================
// MODULE: poetry.js — SECTION 6 每日一詩 + 文學常識卡
// 整合方式（由 parent 處理）：在 index.html 加 #poetry-container，
// main.js import 本模組後呼叫 window.initPoetry()（登入狀態改變後
// 應再呼叫一次，令每日紀錄按正確 uid 讀取）。
// ========================================================
import { poemsData } from '../data/poems.js';
import { literaryCards } from '../data/literary-cards.js';

const DAILY_POINTS = 15;
const MATCH_POINTS = 5;
const MATCH_QUESTIONS = 10;

const state = {
  tab: 'daily', // 'daily' | 'cards'
  archiveIndex: null,
  archivePractice: null, // { poemIndex, q, answered, chosen }
  cardIndex: 0,
  cardFlipped: false,
  match: null, // { questions, index, score, points, answered, chosen, finished, awarded:Set }
};
// localStorage 不可用時的日內防重派分（同一頁面內有效）
const memoryDailyDone = new Set();

function esc(s = '') {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function uid() {
  return (typeof window !== 'undefined' && window.currentUser && window.currentUser.uid)
    ? String(window.currentUser.uid) : 'guest';
}
function shuffle(arr, random = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function seededRandom(seed) {
  let s = Math.abs(Math.floor(seed)) % 233280 || 1;
  return function () { s = (s * 9301 + 49297) % 233280; return s / 233280; };
}
// 打亂選項後，同步解析中獨立出現的 A-D 標籤（與 quiz-engine 同一做法）
function shuffleQuestion(question, random = Math.random) {
  const clean = question.options.map(o => String(o).replace(/^[A-D]\.\s*/, ''));
  const flagged = clean.map((text, idx) => ({ text, isCorrect: idx === question.correctIndex, originalIndex: idx }));
  const arr = shuffle(flagged, random);
  const newLabel = [];
  arr.forEach((item, newIdx) => { newLabel[item.originalIndex] = String.fromCharCode(65 + newIdx); });
  const explanation = String(question.explanation || '').replace(
    /(^|[^A-Za-z])([A-D])(?![A-Za-z])/g,
    (m, prefix, old) => prefix + (newLabel[old.charCodeAt(0) - 65] || old));
  return { ...question, options: arr.map(i => i.text), correctIndex: arr.findIndex(i => i.isCorrect), explanation };
}
function addPoints(n) {
  try { if (typeof window.addPoints === 'function') window.addPoints(n); } catch (e) { /* ignore */ }
}
function recordWrong(text) {
  try { if (typeof window.recordReviewWrong === 'function') window.recordReviewWrong(text); } catch (e) { /* ignore */ }
}

// ---------- 每日一詩：日期種子 + 完成紀錄 ----------
function todayInfo(now = new Date()) {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const dateKey = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const dayIndex = Math.floor(Date.UTC(y, m, d) / 86400000);
  return { dateKey, dayIndex };
}
function dailyPoem(dayIndex) {
  const idx = ((dayIndex % poemsData.length) + poemsData.length) % poemsData.length;
  return { poem: poemsData[idx], index: idx };
}
function dailyKey(dateKey) { return `poetry_daily_${uid()}_${dateKey}`; }
function getDailyRecord(dateKey) {
  if (memoryDailyDone.has(dailyKey(dateKey))) {
    try { return JSON.parse(localStorage.getItem(dailyKey(dateKey)) || 'null') || { memoryOnly: true }; }
    catch (e) { return { memoryOnly: true }; }
  }
  try {
    const rec = JSON.parse(localStorage.getItem(dailyKey(dateKey)) || 'null');
    return (rec && rec.dateKey === dateKey) ? rec : null;
  } catch (e) { return null; }
}
// 先記錄、後派分：回傳 true 表示今次是首次完成
function recordDaily(dateKey, record) {
  if (getDailyRecord(dateKey)) return false;
  memoryDailyDone.add(dailyKey(dateKey));
  try { localStorage.setItem(dailyKey(dateKey), JSON.stringify({ dateKey, ...record })); } catch (e) { /* ignore */ }
  return true;
}
function poemLines(poem) {
  return Array.isArray(poem.text) ? poem.text : String(poem.text || '').split('\n').filter(Boolean);
}
function missingLineIndex(poem) {
  const correct = String(poem.question.options[poem.question.correctIndex]).replace(/^[A-D]\.\s*/, '');
  const idx = poemLines(poem).indexOf(correct);
  return idx >= 0 ? idx : -1;
}
function poemTextHtml(poem, blankMissing) {
  const miss = blankMissing ? missingLineIndex(poem) : -1;
  return poemLines(poem).map((line, i) =>
    `<div>${i === miss ? '＿＿＿＿＿＿' : esc(line)}</div>`).join('');
}
function optionsHtml(q, opts = {}) {
  return q.options.map((opt, i) => {
    let style = '';
    if (opts.answered) {
      if (i === q.correctIndex) style = 'background-color:#d4edda;border-color:#28a745;border-width:2px;';
      else if (i === opts.chosen) style = 'background-color:#f8d7da;border-color:#dc3545;';
    }
    return `<button class="btn-option" data-opt="${i}" ${opts.answered ? 'disabled' : ''} style="${style}">${String.fromCharCode(65 + i)}. ${esc(opt)}</button>`;
  }).join('');
}

function renderDaily(root) {
  const { dateKey, dayIndex } = todayInfo();
  const { poem, index } = dailyPoem(dayIndex);
  // 同日同種子：刷新後選項次序不變，已選答案標示才對得上
  const q = shuffleQuestion(poem.question, seededRandom(dayIndex * 31 + index));
  const record = getDailyRecord(dateKey);
  const head = `<div class="card" style="margin-bottom:20px;">
    <p class="question">📅 每日一詩（${esc(dateKey)}）</p>
    <h3 style="text-align:center;">《${esc(poem.title)}》</h3>
    <p style="text-align:center;color:#666;">${esc(poem.dynasty)} · ${esc(poem.author)}</p>
    <div style="text-align:center;font-size:1.15rem;line-height:2;margin:16px 0;">${poemTextHtml(poem, !record)}</div>`;
  if (record && typeof record.chosenIndex === 'number') {
    const correct = !!record.correct;
    return `${head}
      <p class="question">${esc(q.question).replace(/\n/g, '<br>')}</p>
      <div class="options">${optionsHtml(q, { answered: true, chosen: record.chosenIndex })}</div>
      <div class="feedback ${correct ? 'success' : 'error'}">
        ${correct ? `🎉 你今日答對了，已獲得 ${DAILY_POINTS} 積分！` : `❌ 你今日答錯了，✅ 正確答案是 <strong>${String.fromCharCode(65 + q.correctIndex)}</strong>。`}
        <br><br>💡 解析：${esc(q.explanation)}
        <br><br>📖 賞析：${esc(poem.appreciation)}
        <br><br><div style="padding:15px;background:#e3f2fd;color:#0d47a1;border-radius:8px;display:inline-block;">✅ 今日已完成，明天再來挑戰！</div>
      </div></div>${renderArchive()}`;
  }
  return `${head}
    <p class="question">${esc(q.question).replace(/\n/g, '<br>')}</p>
    <p style="color:#666;">答對可得 ${DAILY_POINTS} 積分，每日只計一次；答後會顯示賞析與解析。</p>
    <div class="options" id="poetry-daily-options">${optionsHtml(q)}</div>
    <div class="feedback hidden" id="poetry-daily-feedback"></div></div>${renderArchive()}`;
}

function answerDaily(root, chosen) {
  const { dateKey, dayIndex } = todayInfo();
  const { poem, index } = dailyPoem(dayIndex);
  const q = shuffleQuestion(poem.question, seededRandom(dayIndex * 31 + index));
  const correct = chosen === q.correctIndex;
  // 先寫完成紀錄（防刷新／連按重答），確認首次完成才派分
  const first = recordDaily(dateKey, { poemTitle: poem.title, chosenIndex: chosen, correct });
  if (!first) { render(root); return; }
  if (correct) addPoints(DAILY_POINTS);
  else recordWrong(`每日一詩《${poem.title}》：${q.question}`);
  render(root); // 以已完成狀態重繪：全文、賞析、解析一併顯示
}

// ---------- 詩詞檔案（瀏覽 + 不計分練習） ----------
function renderArchive() {
  const list = poemsData.map((p, i) =>
    `<button class="btn-passage" data-archive="${i}" style="text-align:left;">《${esc(p.title)}》<small>${esc(p.dynasty)} · ${esc(p.author)}</small></button>`).join('');
  let detail = '';
  if (state.archiveIndex !== null && poemsData[state.archiveIndex]) {
    const poem = poemsData[state.archiveIndex];
    const practice = state.archivePractice && state.archivePractice.poemIndex === state.archiveIndex
      ? state.archivePractice : null;
    if (practice) {
      const q = practice.q;
      detail = `<div class="card" style="margin-top:16px;">
        <h3>《${esc(poem.title)}》填句練習（練習模式，不計分）</h3>
        <p class="question">${esc(q.question).replace(/\n/g, '<br>')}</p>
        <div class="options" id="poetry-practice-options">${optionsHtml(q, { answered: practice.answered, chosen: practice.chosen })}</div>
        ${practice.answered ? `<div class="feedback ${practice.chosen === q.correctIndex ? 'success' : 'error'}">
          ${practice.chosen === q.correctIndex ? '🎉 答對了！（練習模式，不計分）' : `❌ 答錯了，✅ 正確答案是 <strong>${String.fromCharCode(65 + q.correctIndex)}</strong>。（練習模式，不計分）`}
          <br><br>💡 解析：${esc(q.explanation)}
          <br><br>📖 賞析：${esc(poem.appreciation)}</div>` : ''}
        <p style="margin-top:14px;"><button class="btn-primary" data-action="practice-again">再練一次</button>
        <button class="btn-primary" data-action="practice-close">返回原文賞析</button></p></div>`;
    } else {
      detail = `<div class="card" style="margin-top:16px;">
        <h3 style="text-align:center;">《${esc(poem.title)}》</h3>
        <p style="text-align:center;color:#666;">${esc(poem.dynasty)} · ${esc(poem.author)}</p>
        <div style="text-align:center;font-size:1.1rem;line-height:2;margin:14px 0;">${poemTextHtml(poem, false)}</div>
        <p>📖 賞析：${esc(poem.appreciation)}</p>
        <p><button class="btn-primary" data-action="practice-start">填句練習（不計分）</button></p></div>`;
    }
  }
  return `<div class="card"><p class="question">📚 詩詞檔案（共 ${poemsData.length} 首，點選瀏覽原文與賞析）</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;max-height:360px;overflow-y:auto;">${list}</div>
    ${detail}</div>`;
}

// ---------- 文學常識卡：翻卡 ----------
function renderCards() {
  const card = literaryCards[state.cardIndex];
  const face = state.cardFlipped
    ? `<div style="font-size:1.4rem;font-weight:bold;">《${esc(card.work)}》</div>
       <p style="color:#666;">${esc(card.dynasty)} · ${esc(card.author)}</p><p>${esc(card.fact)}</p>
       <p style="color:#888;">點按卡片翻回正面</p>`
    : `<div style="font-size:1.8rem;font-weight:bold;">${esc(card.author)}</div>
       <p style="color:#888;">這位作家有甚麼代表作？點按卡片翻看答案</p>`;
  return `<div class="card" style="margin-bottom:20px;">
    <p class="question">🃏 文學常識卡（${state.cardIndex + 1} / ${literaryCards.length}）</p>
    <button class="btn-option" data-action="card-flip" aria-pressed="${state.cardFlipped}"
      style="width:100%;text-align:center;min-height:180px;line-height:1.7;">${face}</button>
    <p style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px;">
      <button class="btn-primary" data-action="card-prev">⬅ 上一張</button>
      <button class="btn-primary" data-action="card-next">下一張 ➔</button>
      <button class="btn-primary" data-action="card-shuffle">🔀 隨機抽卡</button>
    </p></div>${renderMatch()}`;
}

// ---------- 文學常識卡：配對測驗 ----------
function buildMatchRound() {
  const targets = [];
  const usedAuthors = new Set();
  for (const card of shuffle(literaryCards)) {
    if (usedAuthors.has(card.author)) continue;
    usedAuthors.add(card.author); targets.push(card);
    if (targets.length === MATCH_QUESTIONS) break;
  }
  return targets.map((target, i) => {
    const authorToWork = i % 2 === 0; // 交替：作家→作品 / 作品→作家
    const pool = literaryCards.filter(c => authorToWork
      ? (c.author !== target.author && c.work !== target.work &&
         !literaryCards.some(x => x.author === target.author && x.work === c.work))
      : (c.author !== target.author && c.work !== target.work &&
         !literaryCards.some(x => x.work === target.work && x.author === c.author)));
    const distractors = [];
    const seen = new Set();
    for (const c of shuffle(pool)) {
      const text = authorToWork ? c.work : c.author;
      if (seen.has(text)) continue;
      seen.add(text); distractors.push(c);
      if (distractors.length === 3) break;
    }
    const options = shuffle([
      { text: authorToWork ? target.work : target.author, card: target, isCorrect: true },
      ...distractors.map(c => ({ text: authorToWork ? c.work : c.author, card: c, isCorrect: false })),
    ]);
    const correctIndex = options.findIndex(o => o.isCorrect);
    const question = authorToWork
      ? `下列哪一部是${target.author}（${target.dynasty}）的作品？`
      : `《${target.work}》的作者是誰？`;
    const wrong = options.map((o, k) => o.isCorrect ? '' :
      `${String.fromCharCode(65 + k)} 選項「${o.text}」不正確，因為《${o.card.work}》是${o.card.author}（${o.card.dynasty}）的作品。`).join('');
    const explanation = `正確答案是 ${String.fromCharCode(65 + correctIndex)}「${options[correctIndex].text}」：` +
      `《${target.work}》是${target.author}（${target.dynasty}）的作品。${target.fact}${wrong}`;
    return { target, authorToWork, question, options: options.map(o => o.text), correctIndex, explanation };
  });
}
function renderMatch() {
  const m = state.match;
  if (!m) {
    return `<div class="card"><p class="question">🎯 作家—作品配對測驗</p>
      <p>每輪 ${MATCH_QUESTIONS} 題，交替考「作家→作品」與「作品→作家」，答對每題得 ${MATCH_POINTS} 積分。</p>
      <button class="btn-primary" data-action="match-start">開始測驗</button></div>`;
  }
  if (m.finished) {
    return `<div class="card"><p class="question">🏁 測驗完成！</p>
      <p>你答對了 <strong>${m.score} / ${m.questions.length}</strong> 題，共獲得 <strong>${m.points}</strong> 積分。</p>
      <button class="btn-primary" data-action="match-start">再來一輪</button></div>`;
  }
  const q = m.questions[m.index];
  return `<div class="card"><p class="question">🎯 配對測驗（第 ${m.index + 1} / ${m.questions.length} 題，已答對 ${m.score} 題）</p>
    <p class="question">${esc(q.question)}</p>
    <div class="options" id="poetry-match-options">${optionsHtml(q, { answered: m.answered, chosen: m.chosen })}</div>
    ${m.answered ? `<div class="feedback ${m.chosen === q.correctIndex ? 'success' : 'error'}">
      ${m.chosen === q.correctIndex ? `🎉 答對了！獲得 ${MATCH_POINTS} 積分。` : `❌ 答錯了，✅ 正確答案是 <strong>${String.fromCharCode(65 + q.correctIndex)}</strong>。`}
      <br><br>💡 解析：${esc(q.explanation)}
      <br><br><button class="btn-primary" data-action="match-next">${m.index + 1 >= m.questions.length ? '查看成績' : '下一題 ➔'}</button></div>` : ''}
    </div>`;
}
function answerMatch(chosen) {
  const m = state.match;
  if (!m || m.finished || m.answered) return; // 每題只計一次
  const q = m.questions[m.index];
  m.answered = true; m.chosen = chosen;
  if (chosen === q.correctIndex) {
    if (!m.awarded.has(m.index)) {
      m.awarded.add(m.index); m.score += 1; m.points += MATCH_POINTS;
      addPoints(MATCH_POINTS);
    }
  } else {
    recordWrong(`文學常識配對：${q.question}`);
  }
}

// ---------- 主渲染 ----------
function render(root) {
  root.innerHTML = `
    <div style="display:flex;gap:10px;margin-bottom:16px;flex-wrap:wrap;">
      <button class="btn-level ${state.tab === 'daily' ? 'active' : ''}" data-tab="daily" aria-pressed="${state.tab === 'daily'}">📅 每日一詩</button>
      <button class="btn-level ${state.tab === 'cards' ? 'active' : ''}" data-tab="cards" aria-pressed="${state.tab === 'cards'}">🃏 文學常識卡</button>
    </div>
    ${state.tab === 'daily' ? renderDaily(root) : renderCards()}`;
  bind(root);
}
function bind(root) {
  root.querySelectorAll('[data-tab]').forEach(btn =>
    btn.addEventListener('click', () => { state.tab = btn.getAttribute('data-tab'); render(root); }));
  const dailyOpts = root.querySelector('#poetry-daily-options');
  if (dailyOpts) dailyOpts.querySelectorAll('[data-opt]').forEach(btn =>
    btn.addEventListener('click', () => answerDaily(root, Number(btn.getAttribute('data-opt')))));
  root.querySelectorAll('[data-archive]').forEach(btn =>
    btn.addEventListener('click', () => {
      state.archiveIndex = Number(btn.getAttribute('data-archive'));
      state.archivePractice = null; render(root);
    }));
  const practiceOpts = root.querySelector('#poetry-practice-options');
  if (practiceOpts) practiceOpts.querySelectorAll('[data-opt]').forEach(btn =>
    btn.addEventListener('click', () => {
      const p = state.archivePractice;
      if (!p || p.answered) return; // 練習不計分，仍只答一次
      p.answered = true; p.chosen = Number(btn.getAttribute('data-opt')); render(root);
    }));
  const matchOpts = root.querySelector('#poetry-match-options');
  if (matchOpts) matchOpts.querySelectorAll('[data-opt]').forEach(btn =>
    btn.addEventListener('click', () => { answerMatch(Number(btn.getAttribute('data-opt'))); render(root); }));
  root.querySelectorAll('[data-action]').forEach(btn =>
    btn.addEventListener('click', () => {
      const action = btn.getAttribute('data-action');
      if (action === 'practice-start' || action === 'practice-again') {
        const poem = poemsData[state.archiveIndex];
        state.archivePractice = { poemIndex: state.archiveIndex, q: shuffleQuestion(poem.question), answered: false, chosen: null };
      } else if (action === 'practice-close') {
        state.archivePractice = null;
      } else if (action === 'card-flip') {
        state.cardFlipped = !state.cardFlipped;
      } else if (action === 'card-prev') {
        state.cardIndex = (state.cardIndex - 1 + literaryCards.length) % literaryCards.length; state.cardFlipped = false;
      } else if (action === 'card-next') {
        state.cardIndex = (state.cardIndex + 1) % literaryCards.length; state.cardFlipped = false;
      } else if (action === 'card-shuffle') {
        let next = state.cardIndex;
        while (literaryCards.length > 1 && next === state.cardIndex) next = Math.floor(Math.random() * literaryCards.length);
        state.cardIndex = next; state.cardFlipped = false;
      } else if (action === 'match-start') {
        state.match = { questions: buildMatchRound(), index: 0, score: 0, points: 0, answered: false, chosen: null, finished: false, awarded: new Set() };
      } else if (action === 'match-next') {
        const m = state.match;
        if (m.index + 1 >= m.questions.length) m.finished = true;
        else { m.index += 1; m.answered = false; m.chosen = null; }
      }
      render(root);
    }));
}

export function initPoetry(container) {
  const root = typeof container === 'string'
    ? document.getElementById(container)
    : (container || document.getElementById('poetry-container'));
  if (!root) return;
  render(root);
}
if (typeof window !== 'undefined') window.initPoetry = initPoetry;
export default { initPoetry };
