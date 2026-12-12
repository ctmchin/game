// ========================================================
// MODULE: boss-game.js （一詞多義打怪）
// 每隻 Boss 是一個多義詞：答對扣 Boss 血，答錯被反擊扣心
// ========================================================

import { polysemyPart1} from '../data/polysemy-part1.js';
import { polysemyPart2} from '../data/polysemy-part2.js';
import { polysemyPart3} from '../data/polysemy-part3.js';
import { recordWrongAnswer } from './error-stats.js';

const BOSSES = [...polysemyPart1,...polysemyPart2,...polysemyPart3];
const BOSS_HP = 5;
const PLAYER_HEARTS = 3;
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

function container() { return document.getElementById('boss-game-container');}

function renderHome() {
const el = container(); if (!el) return;
state = null;
const grid = BOSSES.map((b, i) =>
`<button class="btn-boss" data-index="${i}">${b.emoji || '👹'}<br><strong>「${esc(b.word)}」</strong><small>${b.questions.length} 招</small></button>`
).join('');
el.innerHTML = `
<p style="font-size:1.1rem; line-height:1.8; text-align:center;">每隻 Boss 都是一個多義詞。看句子判斷紅字的意思，答對攻擊 Boss，答錯會被反擊扣一顆心。擊敗 Boss（扣完 ${BOSS_HP} 格血）即可獲勝！</p>
<button class="btn-primary" id="boss-random" style="width:100%; margin:15px 0;">🎲 隨機挑戰一隻 Boss</button>
<div class="boss-grid">${grid}</div>`;
el.querySelectorAll('.btn-boss').forEach(b =>
b.addEventListener('click', () => startBattle(Number(b.dataset.index))));
el.querySelector('#boss-random').addEventListener('click', () =>
startBattle(Math.floor(Math.random() * BOSSES.length)));
}

function startBattle(index) {
const boss = BOSSES[index];
if (!boss) return;
state = {
boss,
// 題池用全部題目：只抽 5 題時，混合答對答錯會在第 5 題後
// 既未擊敗 Boss 又未扣完心，下一題不存在而卡死。
questions: shuffle(boss.questions),
qIndex: 0,
bossHp: BOSS_HP,
hearts: PLAYER_HEARTS,
mistakes: 0,
answered: false,
finished: false
};
renderQuestion();
}

function heartsHtml() {
return '❤️'.repeat(state.hearts) + '🖤'.repeat(PLAYER_HEARTS - state.hearts);
}

function sentenceHtml(sentence) {
return esc(sentence).replace(/\u3010(.+?)\u3011/g, '<strong class=\"boss-target\">$1</strong>');
}

function shuffleOptions(question) {
const entries = shuffle(question.options.map((text, originalIndex) => ({
text: text.replace(/^[A-D]\.\s*/, ''), originalIndex
})));
const newLabel = [];
entries.forEach((e, newIdx) => { newLabel[e.originalIndex] = String.fromCharCode(65 + newIdx);});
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

function renderQuestion() {
const el = container(); if (!el ||!state) return;
const q = state.questions[state.qIndex];
state.current = shuffleOptions(q);
state.answered = false;
const hpPct = Math.max(0, state.bossHp / BOSS_HP * 100);
el.innerHTML = `
<div class="boss-stage">
<div class="boss-emoji" id="boss-emoji">${state.boss.emoji || '👹'}</div>
<h3>「${esc(state.boss.word)}」之魔王</h3>
<div class="boss-hpbar"><div class="boss-hpfill" style="width:${hpPct}%"></div></div>
<div class="boss-stats">Boss 血量 ${state.bossHp} / ${BOSS_HP} · 你 ${heartsHtml()}</div>
</div>
<p class="question" style="text-align:center;">「${sentenceHtml(q.sentence)}」<br><small style="font-weight:normal;">紅字的「${esc(state.boss.word)}」是甚麼意思？</small></p>
<div class="options">
${state.current.options.map((opt, i) => `<button class="btn-option" data-idx="${i}">${String.fromCharCode(65 + i)}. ${esc(opt)}</button>`).join('')}
</div>
<div class="feedback hidden"></div>`;
el.querySelectorAll('.btn-option').forEach(b =>
b.addEventListener('click', () => answer(Number(b.dataset.idx), b)));
}

function answer(clicked, btn) {
if (!state || state.answered || state.finished) return;
state.answered = true;
const el = container();
const { correctIndex, explanation} = state.current;
const correct = clicked === correctIndex;
if (correct) state.bossHp--;
else {
state.hearts--; state.mistakes++;
const q = state.questions[state.qIndex];
const statsQuestion = `一詞多義打怪「${state.boss.word}」：${String(q.sentence || '').replace(/[【】]/g, '')}`;
if (typeof window.recordReviewWrong === 'function') window.recordReviewWrong({question: statsQuestion, options: q.options, correctIndex: q.correctIndex, explanation: q.explanation, source: '一詞多義打怪', context: `紅字的「${state.boss.word}」是甚麼意思？`});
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
const emoji = el.querySelector('#boss-emoji');
if (emoji) {
emoji.textContent = state.bossHp <= 0? '💥': correct? '😵': '😈';
emoji.classList.add(correct? 'boss-hit': 'boss-attack');
}
const fill = el.querySelector('.boss-hpfill');
if (fill) fill.style.width = `${Math.max(0, state.bossHp / BOSS_HP * 100)}%`;
const stats = el.querySelector('.boss-stats');
if (stats) stats.innerHTML = `Boss 血量 ${Math.max(0, state.bossHp)} / ${BOSS_HP} · 你 ${heartsHtml()}`;

const won = state.bossHp <= 0;
const lost = state.hearts <= 0;
const feedback = el.querySelector('.feedback');
feedback.classList.remove('hidden');
feedback.className = `feedback ${correct? 'success': 'error'}`;
feedback.innerHTML = `
${correct? '⚔️ 攻擊成功！Boss -1 血': `💥 被反擊了！正確答案是 <strong>${String.fromCharCode(65 + correctIndex)}</strong>，你失去一顆心。`}
<br><br>💡 解析：${esc(explanation)}
<br><br><button class="btn-primary" id="boss-next">${won || lost? '查看結果 🏁': '下一招 ➔'}</button>`;
feedback.querySelector('#boss-next').addEventListener('click', () => {
if (won) renderResult(true);
else if (lost) renderResult(false);
else {
state.qIndex++;
if (state.qIndex >= state.questions.length) {
// 題池用完仍未分勝負：重新洗牌再戰，避免卡死
state.questions = shuffle(state.boss.questions);
state.qIndex = 0;
}
renderQuestion();
}
});
}

function renderResult(won) {
const el = container(); if (!el ||!state || state.finished) return;
state.finished = true;
const points = won? Math.max(20, 50 - state.mistakes * 10): 0;
if (won && typeof window.addPoints === 'function') window.addPoints(points);
el.innerHTML = `
<div style="text-align:center; padding:20px 0;">
<div style="font-size:4.5rem;">${won? '🏆': '💀'}</div>
<h3 style="margin:15px 0;">${won? `擊敗「${esc(state.boss.word)}」之魔王！`: `被「${esc(state.boss.word)}」之魔王打敗了……`}</h3>
<p style="font-size:1.2rem; margin-bottom:25px;">${won
? `答錯 ${state.mistakes} 次，剩下 ${state.hearts} 顆心，獲得 ${points} 積分/金幣！`
: '記住剛才的解析，再挑戰一次吧！'}</p>
<div style="display:flex; gap:12px; justify-content:center; flex-wrap:wrap;">
<button class="btn-primary" id="boss-retry" style="padding:12px 25px;">${won? '再戰這隻 Boss': '重新挑戰'}</button>
<button class="btn-primary" id="boss-home" style="padding:12px 25px; background:#90a4ae;">選擇其他 Boss</button>
</div>
</div>`;
const index = BOSSES.indexOf(state.boss);
el.querySelector('#boss-retry').addEventListener('click', () => startBattle(index));
el.querySelector('#boss-home').addEventListener('click', renderHome);
}

function initBossGame() { if (!state) renderHome();}
window.initBossGame = initBossGame;

if (typeof document!== 'undefined') {
document.addEventListener('DOMContentLoaded', () => setTimeout(initBossGame, 50));
}

export { initBossGame};
