// ========================================================
// MODULE: literary.js — 📇 文學常識卡
// （每日一詩已按 CTM 要求刪除，本版面只保留文學常識卡。）
// 卡片背面除代表作外，加入價值觀、可用論點與議論文例子，
// 讓學生把作家事跡用於議論文論據。
// ========================================================
import { literaryCards } from '../data/literary-cards.js';

const MATCH_POINTS = 5;
const MATCH_QUESTIONS = 10;
const state = { cardIndex: 0, cardFlipped: false, match: null };

function esc(s = '') {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function addPoints(n) {
  try { if (typeof window.addPoints === 'function') window.addPoints(n); } catch (e) { /* ignore */ }
}
function recordWrong(text) {
  try { if (typeof window.recordReviewWrong === 'function') window.recordReviewWrong(text); } catch (e) { /* ignore */ }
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

function cardBackHtml(card) {
  const topics = Array.isArray(card.essayTopics) ? card.essayTopics : [];
  return `<div style="font-size:1.4rem;font-weight:bold;">《${esc(card.work)}》</div>
    <p style="color:#666;">${esc(card.dynasty)} · ${esc(card.author)}</p>
    <p style="text-align:left;">${esc(card.fact)}</p>
    ${card.values ? `<p style="text-align:left;">🌟 <strong>價值觀：</strong>${esc(card.values)}</p>` : ''}
    ${topics.length ? `<p style="text-align:left;">📌 <strong>可用於論點：</strong>${topics.map(t => `<span class="quote-theme">${esc(t)}</span>`).join(' ')}</p>` : ''}
    ${card.essayExample ? `<p style="text-align:left;background:#f1f8e9;border-left:4px solid #8bc34a;padding:10px 12px;border-radius:6px;">✍️ <strong>議論文例子：</strong>${esc(card.essayExample)}</p>` : ''}
    <p style="color:#888;">點按卡片翻回正面</p>`;
}

function renderCards() {
  const card = literaryCards[state.cardIndex];
  const face = state.cardFlipped ? cardBackHtml(card)
    : `<div style="font-size:1.8rem;font-weight:bold;">${esc(card.author)}</div>
       <p style="color:#888;">這位作家有甚麼代表作？他的價值觀又是甚麼？點按卡片翻看答案</p>`;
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

function buildMatchRound() {
  const targets = [];
  const usedAuthors = new Set();
  for (const card of shuffle(literaryCards)) {
    if (usedAuthors.has(card.author)) continue;
    usedAuthors.add(card.author); targets.push(card);
    if (targets.length === MATCH_QUESTIONS) break;
  }
  return targets.map((target, i) => {
    const authorToWork = i % 2 === 0;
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
    const valuesNote = target.values
      ? `從價值觀看，${target.author}${target.values}，寫議論文談${(target.essayTopics || []).join('、') || '人生態度'}時可用作例子。` : '';
    const explanation = `正確答案是 ${String.fromCharCode(65 + correctIndex)}「${options[correctIndex].text}」：` +
      `《${target.work}》是${target.author}（${target.dynasty}）的作品。${target.fact}${valuesNote}${wrong}`;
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
    <div class="options" id="literary-match-options">${optionsHtml(q, { answered: m.answered, chosen: m.chosen })}</div>
    ${m.answered ? `<div class="feedback ${m.chosen === q.correctIndex ? 'success' : 'error'}">
      ${m.chosen === q.correctIndex ? `🎉 答對了！獲得 ${MATCH_POINTS} 積分。` : `❌ 答錯了，✅ 正確答案是 <strong>${String.fromCharCode(65 + q.correctIndex)}</strong>。`}
      <br><br>💡 解析：${esc(q.explanation)}
      <br><br><button class="btn-primary" data-action="match-next">${m.index + 1 >= m.questions.length ? '查看成績' : '下一題 ➔'}</button></div>` : ''}
    </div>`;
}
function answerMatch(chosen) {
  const m = state.match;
  if (!m || m.finished || m.answered) return;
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

function render(root) {
  root.innerHTML = renderCards();
  const matchOpts = root.querySelector('#literary-match-options');
  if (matchOpts) matchOpts.querySelectorAll('[data-opt]').forEach(btn =>
    btn.addEventListener('click', () => { answerMatch(Number(btn.getAttribute('data-opt'))); render(root); }));
  root.querySelectorAll('[data-action]').forEach(btn =>
    btn.addEventListener('click', () => {
      const action = btn.getAttribute('data-action');
      if (action === 'card-flip') state.cardFlipped = !state.cardFlipped;
      else if (action === 'card-prev') {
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

export function initLiteraryCards(container) {
  const root = typeof container === 'string'
    ? document.getElementById(container)
    : (container || document.getElementById('literary-container'));
  if (!root) return;
  render(root);
}
if (typeof window !== 'undefined') window.initLiteraryCards = initLiteraryCards;
export default { initLiteraryCards };
