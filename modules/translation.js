// ========================================================
// MODULE: translation.js （文言句譯擂台）
// 每局 10 題、每題 60 秒、3 顆心；答對 +10 分，
// 連續答對達 5 題起，每答對一題額外 +2 連勝獎勵。
// 答錯或超時扣一顆心，心用完即提前結束本局。
// ========================================================

import { translationData } from '../data/translation.js';

const ROUND_SIZE = 10;
const TIME_PER_QUESTION = 60; // 秒
const START_LIVES = 3;
const POINTS_PER_CORRECT = 10;
const STREAK_BONUS = 2;
const STREAK_BONUS_FROM = 5;

let state = null;

function esc(s = '') {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function container() { return document.getElementById('translation-container'); }

// 同步解析裏的 A/B/C/D 標籤與打亂後的選項次序
// （複製 quiz-engine.js 的 syncExplanationLabels 邏輯：
//  只替換獨立出現的 A-D，一次過用對照表替換，不連環誤改。）
function syncExplanationLabels(question, shuffledArr) {
  const newLabelByOriginalIndex = [];
  shuffledArr.forEach((item, newIdx) => {
    newLabelByOriginalIndex[item.originalIndex] = String.fromCharCode(65 + newIdx);
  });
  return String(question.explanation || '').replace(
    /(^|[^A-Za-z])([A-D])(?![A-Za-z])/g,
    (match, prefix, oldLabel) =>
      prefix + (newLabelByOriginalIndex[oldLabel.charCodeAt(0) - 65] || oldLabel)
  );
}

function shuffleOptions(question) {
  const entries = shuffle(question.options.map((text, originalIndex) => ({
    text: String(text).replace(/^[A-D]\.\s*/, ''),
    originalIndex
  })));
  return {
    options: entries.map(e => e.text),
    correctIndex: entries.findIndex(e => e.originalIndex === question.correctIndex),
    explanation: syncExplanationLabels(question, entries)
  };
}

// ---------- 計時器 ----------
// 用 deadline 時間戳倒數，暫停時記下剩餘毫秒，恢復時重設 deadline。
function clearTimer() {
  if (state && state.timerId !== null) {
    clearInterval(state.timerId);
    state.timerId = null;
  }
}

function startTimer() {
  clearTimer();
  if (!state || state.answered || state.finished) return;
  state.deadline = Date.now() + state.remainingMs;
  state.paused = false;
  state.timerId = setInterval(tick, 200);
  tick();
}

function pauseTimer() {
  if (!state || state.timerId === null) return;
  state.remainingMs = Math.max(0, state.deadline - Date.now());
  clearTimer();
  state.paused = true;
}

function tick() {
  if (!state || state.answered || state.finished) { clearTimer(); return; }
  const el = container();
  // 切換到其他分頁（區塊被隱藏）時暫停計時，回到本區再由
  // initTranslation 恢復，避免學生看不到題目時白白超時。
  if (!el || !el.isConnected || el.offsetParent === null) { pauseTimer(); return; }
  const remaining = state.deadline - Date.now();
  const timerEl = el.querySelector('#translation-timer');
  if (timerEl) {
    const seconds = Math.max(0, Math.ceil(remaining / 1000));
    timerEl.textContent = `⏱️ ${seconds} 秒`;
    timerEl.style.color = seconds <= 10 ? '#d32f2f' : '';
    timerEl.style.fontWeight = seconds <= 10 ? 'bold' : '';
  }
  if (remaining <= 0) answer(-1); // 超時當答錯
}

// 瀏覽器分頁切到背景時暫停，回到前景時恢復
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!state || state.answered || state.finished) return;
    if (document.hidden) pauseTimer();
    else if (state.paused) startTimer();
  });
}

// ---------- 畫面 ----------
function rulesHtml() {
  return `<p style="font-size:1.1rem; line-height:1.8;">
    每局 ${ROUND_SIZE} 題文言名句，選出正確的現代漢語翻譯。
    每題限時 ${TIME_PER_QUESTION} 秒，超時當答錯；你有 ${START_LIVES} 顆心，
    答錯或超時扣一顆心，心用完即提前結束本局。<br>
    計分：答對一題 +${POINTS_PER_CORRECT} 分；連續答對達 ${STREAK_BONUS_FROM} 題起，
    該題及其後每答對一題額外 +${STREAK_BONUS} 分連勝獎勵（即每題 ${POINTS_PER_CORRECT + STREAK_BONUS} 分），
    答錯或超時連勝歸零。</p>`;
}

function renderHome() {
  clearTimer();
  state = null;
  const el = container(); if (!el) return;
  el.innerHTML = `
    ${rulesHtml()}
    <button class="btn-primary" id="translation-start" style="width:100%; margin-top:15px;">⚔️ 開始挑戰</button>`;
  el.querySelector('#translation-start').addEventListener('click', startRound);
}

function startRound() {
  clearTimer();
  state = {
    questions: shuffle(translationData).slice(0, ROUND_SIZE),
    qIndex: 0,
    streak: 0,
    bestStreak: 0,
    correctCount: 0,
    answeredCount: 0,
    score: 0,
    lives: START_LIVES,
    answered: false,
    finished: false,
    current: null,
    paidQuestions: new Set(),
    timerId: null,
    deadline: 0,
    remainingMs: TIME_PER_QUESTION * 1000,
    paused: false
  };
  renderQuestion();
}

function livesHtml() {
  return '❤️'.repeat(Math.max(0, state.lives)) +
    '🖤'.repeat(Math.max(0, START_LIVES - state.lives));
}

function statusHtml() {
  return `<div class="boss-stats" style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:15px;">
    <span>第 ${state.qIndex + 1} / ${state.questions.length} 題</span>
    <span>🔥 連勝 ${state.streak}</span>
    <span>${livesHtml()}</span>
    <span>本局得分 ${state.score}</span>
    <span id="translation-timer">⏱️ ${TIME_PER_QUESTION} 秒</span>
  </div>`;
}

function renderQuestion() {
  const el = container(); if (!el || !state) return;
  const q = state.questions[state.qIndex];
  state.current = shuffleOptions(q);
  state.answered = false;
  state.remainingMs = TIME_PER_QUESTION * 1000;
  el.innerHTML = `
    ${statusHtml()}
    <p class="question" style="text-align:center;">「${esc(q.sentence)}」<br>
      <small style="font-weight:normal;">${esc(q.source)}，正確的現代漢語翻譯是？</small></p>
    <div class="options">
      ${state.current.options.map((opt, i) =>
        `<button class="btn-option" data-idx="${i}">${String.fromCharCode(65 + i)}. ${esc(opt)}</button>`).join('')}
    </div>
    <div class="feedback hidden"></div>`;
  el.querySelectorAll('.btn-option').forEach(b =>
    b.addEventListener('click', () => answer(Number(b.dataset.idx))));
  startTimer();
}

function answer(clicked) {
  if (!state || state.answered || state.finished) return;
  // 先記錄本題已答（並停錶），之後才派分；連按、超時與點擊
  // 同時發生都只會處理第一次，同一題不會重複派分。
  state.answered = true;
  state.answeredCount++;
  clearTimer();
  state.paused = false;

  const el = container(); if (!el) return;
  const q = state.questions[state.qIndex];
  const { correctIndex, explanation } = state.current;
  const timedOut = clicked < 0;
  const correct = !timedOut && clicked === correctIndex;

  let points = 0;
  let bonus = 0;
  if (correct) {
    state.streak++;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    state.correctCount++;
    bonus = state.streak >= STREAK_BONUS_FROM ? STREAK_BONUS : 0;
    points = POINTS_PER_CORRECT + bonus;
    state.score += points;
    if (!state.paidQuestions.has(state.qIndex)) {
      state.paidQuestions.add(state.qIndex);
      if (typeof window.addPoints === 'function') window.addPoints(points);
    }
  } else {
    state.streak = 0;
    state.lives--;
    if (typeof window.recordReviewWrong === 'function') {
      try {
        window.recordReviewWrong({
          question: '句譯：' + q.sentence,
          options: q.options,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
          source: '文言句譯擂台'
        });
      } catch (e) { /* 統計失敗不阻擋答題 */ }
    }
  }

  el.querySelectorAll('.btn-option').forEach(b => {
    b.disabled = true;
    const idx = Number(b.dataset.idx);
    if (idx === correctIndex) {
      b.style.backgroundColor = '#d4edda';
      b.style.borderColor = '#28a745';
      b.style.borderWidth = '2px';
    } else if (idx === clicked) {
      b.style.backgroundColor = '#f8d7da';
      b.style.borderColor = '#dc3545';
    }
  });
  const stats = el.querySelector('.boss-stats');
  if (stats) stats.outerHTML = statusHtml();
  const timerEl = el.querySelector('#translation-timer');
  if (timerEl) timerEl.textContent = timedOut ? '⏱️ 時間到' : '⏱️ 已作答';

  const roundOver = state.lives <= 0 || state.qIndex >= state.questions.length - 1;
  const headline = correct
    ? `🎉 答對了！+${points} 分${bonus ? `（連勝 ${state.streak}，含 +${bonus} 連勝獎勵）` : ''}`
    : timedOut
      ? `⏰ 時間到！正確答案是 <strong>${String.fromCharCode(65 + correctIndex)}</strong>，扣一顆心，連勝歸零。`
      : `❌ 答錯了！正確答案是 <strong>${String.fromCharCode(65 + correctIndex)}</strong>，扣一顆心，連勝歸零。`;
  const feedback = el.querySelector('.feedback');
  feedback.classList.remove('hidden');
  feedback.className = `feedback ${correct ? 'success' : 'error'}`;
  feedback.innerHTML = `${headline}<br><br>💡 解析：${esc(explanation)}
    <br><br><button class="btn-primary" id="translation-next">${roundOver ? '查看結果 🏁' : '下一題 ➔'}</button>`;
  feedback.querySelector('#translation-next').addEventListener('click', () => {
    if (roundOver) renderResult();
    else { state.qIndex++; renderQuestion(); }
  });
}

function renderResult() {
  clearTimer();
  if (!state) return;
  state.finished = true;
  const el = container(); if (!el) return;
  const outOfLives = state.lives <= 0 && state.answeredCount < state.questions.length;
  const emoji = state.correctCount === state.questions.length ? '🏆'
    : state.correctCount >= 7 ? '🎉' : state.correctCount >= 4 ? '💪' : '📚';
  el.innerHTML = `
    <div style="text-align:center; padding:20px 0;">
      <div style="font-size:4.5rem;">${emoji}</div>
      <h3 style="margin:15px 0;">${outOfLives ? '心用完了，本局提前結束' : '本局完成！'}</h3>
      <p style="font-size:1.2rem; line-height:1.9; margin-bottom:25px;">
        答對 ${state.correctCount} / ${state.answeredCount} 題（本局共 ${state.questions.length} 題）<br>
        最高連勝 ${state.bestStreak} · 剩下 ${Math.max(0, state.lives)} 顆心<br>
        本局共獲得 ${state.score} 積分/金幣！</p>
      <div style="display:flex; gap:12px; justify-content:center; flex-wrap:wrap;">
        <button class="btn-primary" id="translation-retry" style="padding:12px 25px;">再來一局</button>
        <button class="btn-primary" id="translation-home" style="padding:12px 25px; background:#90a4ae;">返回擂台首頁</button>
      </div>
    </div>`;
  el.querySelector('#translation-retry').addEventListener('click', startRound);
  el.querySelector('#translation-home').addEventListener('click', renderHome);
}

// 父層切換分頁時呼叫：未開始就顯示首頁；進行中若計時曾因
// 區塊隱藏或分頁切換而暫停，回到本區時恢復倒數。
function initTranslation() {
  const el = container(); if (!el) return;
  if (!state) { renderHome(); return; }
  if (!state.answered && !state.finished && state.paused) startTimer();
}

window.initTranslation = initTranslation;
// 供父層在切換分頁時主動暫停計時（可選）
window.stopTranslationTimer = pauseTimer;

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(initTranslation, 50));
}

export { initTranslation };
