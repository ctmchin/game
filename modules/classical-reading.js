// ========================================================
// MODULE: classical-reading.js （閱讀地圖）
// 選擇難度 → 閱讀一篇短文言文 → 回答 5 條問題
// ========================================================

import { classicalEasy } from '../data/classical-easy.js';
import { classicalMedium } from '../data/classical-medium.js';
import { classicalHard } from '../data/classical-hard.js';
import { recordWrongAnswer } from './error-stats.js';

const LEVELS = {
  easy:   { label: '🌱 簡單', points: 10, passages: classicalEasy },
  medium: { label: '🌲 中等', points: 15, passages: classicalMedium },
  hard:   { label: '🔥 困難', points: 20, passages: classicalHard }
};

let state = { level: 'easy', passage: null, qIndex: 0, score: 0, answered: false };

function esc(s = '') {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function container() { return document.getElementById('reading-quiz-container'); }

// 打亂選項，並同步解析中的 A/B/C/D 標籤
function shuffleQuestion(question) {
  const entries = question.options.map((text, originalIndex) => ({
    text: text.replace(/^[A-D]\.\s*/, ''),
    originalIndex
  }));
  for (let i = entries.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [entries[i], entries[j]] = [entries[j], entries[i]];
  }
  const newLabel = [];
  entries.forEach((e, newIdx) => { newLabel[e.originalIndex] = String.fromCharCode(65 + newIdx); });
  const explanation = String(question.explanation || '').replace(
    /(^|[^A-Za-z])([A-D])(?![A-Za-z])/g,
    (m, prefix, old) => prefix + (newLabel[old.charCodeAt(0) - 65] || old)
  );
  return {
    options: entries.map(e => e.text),
    correctIndex: entries.findIndex(e => e.originalIndex === question.correctIndex),
    explanation
  };
}

function doneIds() {
  try { return JSON.parse(localStorage.getItem('classicalReadingDone') || '[]'); }
  catch (e) { return []; }
}

function markDone(id) {
  try {
    const ids = doneIds();
    if (!ids.includes(id)) { ids.push(id); localStorage.setItem('classicalReadingDone', JSON.stringify(ids)); }
  } catch (e) { /* localStorage unavailable */ }
}

function renderHome(level = state.level) {
  const el = container(); if (!el) return;
  state = { level, passage: null, qIndex: 0, score: 0, answered: false };
  const done = doneIds();
  const levelBtns = Object.entries(LEVELS).map(([key, lv]) =>
    `<button class="btn-level${key === level ? ' active' : ''}" data-level="${key}">${lv.label}<br><small>${lv.passages.length} 篇 · 每題 ${lv.points} 分</small></button>`
  ).join('');
  const list = LEVELS[level].passages.map((p, i) =>
    `<button class="btn-passage" data-index="${i}">${done.includes(p.id) ? '✅ ' : ''}《${esc(p.title)}》<small>${esc(p.author)}</small></button>`
  ).join('');
  el.innerHTML = `
    <p style="font-size:1.1rem; line-height:1.8;">選擇難度，閱讀一篇短文言文，再回答 5 條問題。</p>
    <div class="reading-levels">${levelBtns}</div>
    <button class="btn-primary" id="reading-random" style="width:100%; margin:15px 0;">🎲 隨機抽一篇</button>
    <div class="passage-list">${list}</div>`;
  el.querySelectorAll('.btn-level').forEach(b =>
    b.addEventListener('click', () => renderHome(b.dataset.level)));
  el.querySelectorAll('.btn-passage').forEach(b =>
    b.addEventListener('click', () => startPassage(Number(b.dataset.index))));
  el.querySelector('#reading-random').addEventListener('click', () =>
    startPassage(Math.floor(Math.random() * LEVELS[level].passages.length)));
}

function startPassage(index) {
  const passage = LEVELS[state.level].passages[index];
  if (!passage) return;
  state.passage = passage;
  state.qIndex = 0;
  state.score = 0;
  renderQuestion();
}

function renderQuestion() {
  const el = container(); if (!el || !state.passage) return;
  const p = state.passage;
  const q = p.questions[state.qIndex];
  const shuffled = shuffleQuestion(q);
  state.current = shuffled;
  state.answered = false;
  const paragraphs = p.text.split(/\n\s*\n/).map(t => `<p>${esc(t)}</p>`).join('');
  const options = shuffled.options.map((opt, i) =>
    `<button class="btn-option" data-idx="${i}">${String.fromCharCode(65 + i)}. ${esc(opt)}</button>`
  ).join('');
  el.innerHTML = `
    <div class="reading-progress">${LEVELS[state.level].label} · 《${esc(p.title)}》${esc(p.author)} · 第 ${state.qIndex + 1} / ${p.questions.length} 題 · 已答對 ${state.score} 題</div>
    <div class="passage-text">${paragraphs}</div>
    <p class="question">${esc(q.question)}</p>
    <div class="options">${options}</div>
    <div class="feedback hidden"></div>`;
  el.querySelectorAll('.btn-option').forEach(b =>
    b.addEventListener('click', () => answer(Number(b.dataset.idx), b)));
}

function answer(clicked, btn) {
  if (state.answered) return;
  state.answered = true;
  const el = container();
  const { correctIndex, explanation } = state.current;
  const correct = clicked === correctIndex;
  if (correct) {
    state.score++;
    if (typeof window.addPoints === 'function') window.addPoints(LEVELS[state.level].points);
  } else {
    const q = state.passage.questions[state.qIndex];
    const statsQuestion = `閱讀地圖《${state.passage.title}》：${q.question || ''}`;
    if (typeof window.recordReviewWrong === 'function') window.recordReviewWrong({question: statsQuestion, options: q.options, correctIndex: q.correctIndex, explanation: q.explanation, source: '閱讀地圖', context: state.passage.text});
    else recordWrongAnswer(statsQuestion);
  }
  el.querySelectorAll('.btn-option').forEach(b => {
    b.disabled = true;
    if (Number(b.dataset.idx) === correctIndex) {
      b.style.backgroundColor = '#d4edda'; b.style.borderColor = '#28a745';
    } else if (b === btn) {
      b.style.backgroundColor = '#f8d7da'; b.style.borderColor = '#dc3545';
    }
  });
  const isLast = state.qIndex >= state.passage.questions.length - 1;
  const feedback = el.querySelector('.feedback');
  feedback.classList.remove('hidden');
  feedback.className = `feedback ${correct ? 'success' : 'error'}`;
  feedback.innerHTML = `
    ${correct ? `🎉 答對！+${LEVELS[state.level].points} 積分/金幣` : `❌ 答錯了，正確答案是 <strong>${String.fromCharCode(65 + correctIndex)}</strong>。`}
    <br><br>💡 解析：${esc(explanation)}
    <br><br><button class="btn-primary" id="reading-next">${isLast ? '查看成績 🏁' : '下一題 ➔'}</button>`;
  feedback.querySelector('#reading-next').addEventListener('click', () => {
    if (isLast) renderResult();
    else { state.qIndex++; renderQuestion(); }
  });
}

function renderResult() {
  const el = container(); if (!el || !state.passage) return;
  const total = state.passage.questions.length;
  markDone(state.passage.id);
  const emoji = state.score === total ? '🏆' : state.score >= 3 ? '🌟' : '💪';
  el.innerHTML = `
    <div style="text-align:center; padding:20px 0;">
      <div style="font-size:4rem;">${emoji}</div>
      <h3 style="margin:15px 0;">《${esc(state.passage.title)}》完成！</h3>
      <p style="font-size:1.3rem; margin-bottom:25px;">答對 <strong>${state.score} / ${total}</strong> 題 · 獲得 ${state.score * LEVELS[state.level].points} 積分/金幣</p>
      <div style="display:flex; gap:12px; justify-content:center; flex-wrap:wrap;">
        <button class="btn-primary" id="reading-again" style="padding:12px 25px;">再讀一篇</button>
        <button class="btn-primary" id="reading-home" style="padding:12px 25px; background:#90a4ae;">換難度 / 選篇章</button>
      </div>
    </div>`;
  el.querySelector('#reading-again').addEventListener('click', () => {
    const passages = LEVELS[state.level].passages;
    let next;
    do { next = Math.floor(Math.random() * passages.length); }
    while (passages.length > 1 && passages[next].id === state.passage.id);
    startPassage(next);
  });
  el.querySelector('#reading-home').addEventListener('click', () => renderHome(state.level));
}

function initClassicalReading() { renderHome('easy'); }
window.initClassicalReading = initClassicalReading;

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(initClassicalReading, 50));
}

export { initClassicalReading };
