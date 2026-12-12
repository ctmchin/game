// ========================================================
// MODULE: evidence.js — 📌 論據配對裁判
// 給一個論點，判斷四個人物例子中哪一個最適合用作論據。
// 每輪 10 題，答對 +10，解釋說明最佳論據為何最貼題、
// 其他例子為何較弱，並附議論文示範句。答錯入錯題重溫。
// ========================================================
import { evidenceData } from '../data/evidence.js';

const ROUND_QUESTIONS = 10;
const POINTS = 10;
let state = null;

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
function shuffleQuestion(question) {
  const entries = shuffle(question.options.map((text, originalIndex) => ({
    text: String(text).replace(/^[A-D]\.\s*/, ''), originalIndex
  })));
  const newLabel = [];
  entries.forEach((e, newIdx) => { newLabel[e.originalIndex] = String.fromCharCode(65 + newIdx); });
  const explanation = String(question.explanation || '').replace(
    /(^|[^A-Za-z])([A-D])(?![A-Za-z])/g,
    (m, prefix, old) => prefix + (newLabel[old.charCodeAt(0) - 65] || old));
  return { ...question, options: entries.map(e => e.text),
           correctIndex: entries.findIndex(e => e.originalIndex === question.correctIndex),
           explanation };
}
function container() { return document.getElementById('evidence-container'); }

function renderHome() {
  const el = container(); if (!el) return;
  state = null;
  el.innerHTML = `
    <p style="font-size:1.1rem;line-height:1.8;">議論文最怕論據不貼題。每一題會給你一個<strong>論點</strong>和四個人物例子，你要判斷哪一個<strong>最適合</strong>用來證明論點。每輪 ${ROUND_QUESTIONS} 題，答對每題得 ${POINTS} 積分，解釋會說明其他例子為何較弱，並附一句可套用的議論文示範句。</p>
    <p style="color:#666;">題庫共 ${evidenceData.length} 題，涵蓋勤力、堅持、創新、誠信、愛國、逆境等常見論點。</p>
    <button class="btn-primary" id="evidence-start" style="width:100%;padding:15px;font-size:1.1rem;font-weight:bold;">📌 開始裁判</button>`;
  el.querySelector('#evidence-start').addEventListener('click', startRound);
}
function startRound() {
  state = {
    questions: shuffle(evidenceData).slice(0, ROUND_QUESTIONS).map(shuffleQuestion),
    index: 0, score: 0, points: 0, streak: 0, bestStreak: 0,
    answered: false, chosen: null, finished: false, awarded: new Set()
  };
  renderQuestion();
}
function renderQuestion() {
  const el = container(); if (!el || !state) return;
  const q = state.questions[state.index];
  if (!q) { renderResult(); return; }
  state.answered = false; state.chosen = null;
  el.innerHTML = `
    <p class="reading-progress">📌 論據配對裁判 · 第 ${state.index + 1} / ${state.questions.length} 題 · 已答對 ${state.score} 題 · 連勝 ${state.streak}</p>
    <p class="question">論點：「${esc(q.thesis)}」</p>
    <p class="question" style="font-size:1.1rem;">${esc(q.question || '下列哪一個人物例子最適合用來證明這個論點？')}</p>
    <div class="options">
      ${q.options.map((opt, i) => `<button class="btn-option" data-idx="${i}">${String.fromCharCode(65 + i)}. ${esc(opt)}</button>`).join('')}
    </div>
    <div class="feedback hidden"></div>`;
  el.querySelectorAll('.btn-option').forEach(b =>
    b.addEventListener('click', () => answer(Number(b.dataset.idx), b)));
}
function answer(chosen, btn) {
  if (!state || state.answered || state.finished) return;
  state.answered = true; state.chosen = chosen;
  const el = container();
  const q = state.questions[state.index];
  const correct = chosen === q.correctIndex;
  if (correct) {
    state.streak++; state.bestStreak = Math.max(state.bestStreak, state.streak);
    if (!state.awarded.has(state.index)) {
      state.awarded.add(state.index); state.score++; state.points += POINTS;
      if (typeof window.addPoints === 'function') window.addPoints(POINTS);
    }
  } else {
    state.streak = 0;
    if (typeof window.recordReviewWrong === 'function') {
      window.recordReviewWrong({
        question: `論據配對裁判：論點「${q.thesis}」，哪個例子最適合？`,
        options: q.options, correctIndex: q.correctIndex,
        explanation: q.explanation, source: '論據配對裁判'
      });
    }
  }
  el.querySelectorAll('.btn-option').forEach(b => {
    b.disabled = true;
    if (Number(b.dataset.idx) === q.correctIndex) {
      b.style.backgroundColor = '#d4edda'; b.style.borderColor = '#28a745'; b.style.borderWidth = '2px';
    } else if (b === btn) {
      b.style.backgroundColor = '#f8d7da'; b.style.borderColor = '#dc3545';
    }
  });
  const isLast = state.index >= state.questions.length - 1;
  const feedback = el.querySelector('.feedback');
  feedback.classList.remove('hidden');
  feedback.className = `feedback ${correct ? 'success' : 'error'}`;
  feedback.innerHTML = `
    ${correct ? `🎉 判斷準確！獲得 ${POINTS} 積分。` : `❌ 最適合的是 <strong>${String.fromCharCode(65 + q.correctIndex)}</strong>。`}
    <br><br>💡 解析：${esc(q.explanation)}
    ${q.modelSentence ? `<br><br>✍️ 議論文示範句：${esc(q.modelSentence)}` : ''}
    <br><br><button class="btn-primary" id="evidence-next">${isLast ? '查看成績 🏁' : '下一題 ➔'}</button>`;
  feedback.querySelector('#evidence-next').addEventListener('click', () => {
    if (isLast) renderResult();
    else { state.index++; renderQuestion(); }
  });
}
function renderResult() {
  const el = container(); if (!el || !state || state.finished) return;
  state.finished = true;
  el.innerHTML = `
    <div style="text-align:center;padding:20px 0;">
      <div style="font-size:4rem;">📌</div>
      <h3 style="margin:15px 0;">裁判完成！答對 ${state.score} / ${state.questions.length} 題</h3>
      <p style="font-size:1.15rem;">共獲得 ${state.points} 積分 · 最高連勝 ${state.bestStreak}</p>
      <p style="color:#666;">記住：好的論據要與論點緊扣，人物事跡愈具體、愈能直接證明論點，就愈有說服力。</p>
      <button class="btn-primary" id="evidence-again" style="padding:12px 25px;">再來一輪</button>
      <button class="btn-primary" id="evidence-home" style="padding:12px 25px;background:#90a4ae;">返回說明</button>
    </div>`;
  el.querySelector('#evidence-again').addEventListener('click', startRound);
  el.querySelector('#evidence-home').addEventListener('click', renderHome);
}
export function initEvidence() { if (!state) renderHome(); }
if (typeof window !== 'undefined') window.initEvidence = initEvidence;
export default { initEvidence };
