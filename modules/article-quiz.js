// ========================================================
// MODULE: article-quiz.js （閱讀理解挑戰）
// 171 篇散文，每篇 4 題：主旨／寫作手法／細節或推論／詞義語境。
// 答題時只顯示正文，在完成後才揭示，
// 避免賞析直接洩露主旨與手法答案。
// 積分：每位用戶每篇首次完成才計分（每答對一題 +10），
// 完成紀錄先寫入 localStorage 才派分；重玩為練習模式不計分。
// ========================================================

import { articlesData} from '../data/articles.js';
import { articleQuestions_part1} from '../data/article-questions-part1.js';
import { articleQuestions_part2} from '../data/article-questions-part2.js';
import { articleQuestions_part3} from '../data/article-questions-part3.js';
import { articleQuestions_part4} from '../data/article-questions-part4.js';
import { articleQuestions_part5} from '../data/article-questions-part5.js';

const QUESTIONS = {
...articleQuestions_part1,
...articleQuestions_part2,
...articleQuestions_part3,
...articleQuestions_part4,
...articleQuestions_part5
};

const POINTS_PER_CORRECT = 10;
const SOURCE = '閱讀理解挑戰';

// ---------- 純函數 helpers（可獨立測試） ----------

export function esc(s = '') {
return String(s)
.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// 把文章拆成正文與賞析兩部分（賞析標題起為賞析）
export function splitArticleText(text = '') {
const marker = '【賞析與學習重點】';
const idx = String(text).indexOf(marker);
if (idx === -1) return { prose: String(text), appreciation: ''};
return {
prose: String(text).slice(0, idx),
appreciation: String(text).slice(idx)
};
}

// 日期種子：同一天所有人抽到同一篇每日文章
export function dailyArticleIndex(date = new Date(), total = articlesData.length) {
if (!total) return 0;
const dayNumber = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
return ((dayNumber % total) + total) % total;
}

export function completionKey(uid) {
return `article_quiz_completed_${uid || 'guest'}`;
}

export function completedTitles(storage, uid) {
try {
const arr = JSON.parse(storage.getItem(completionKey(uid)) || '[]');
return Array.isArray(arr)? arr: [];
} catch (e) { return [];}
}

export function isCompleted(storage, uid, title) {
return completedTitles(storage, uid).includes(title);
}

// 回傳 true = 首次完成（可派分）；false = 已完成過（練習模式）。
// 必須在派分之前呼叫，先記錄、後派分，防刷新或連按重領。
export function claimFirstCompletion(storage, uid, title) {
const done = completedTitles(storage, uid);
if (done.includes(title)) return false;
try {
storage.setItem(completionKey(uid), JSON.stringify([...done, title]));
} catch (e) { /* localStorage 不可用時仍視為首次，避免阻擋派分流程 */}
return true;
}

// 打亂選項，並同步解析中的 A/B/C/D 標籤（與 quiz-engine.js 同一做法）
export function shuffleQuestion(question, random = Math.random) {
const entries = question.options.map((text, originalIndex) => ({
text: String(text).replace(/^[A-D]\.\s*/, ''),
originalIndex
}));
for (let i = entries.length - 1; i > 0; i--) {
const j = Math.floor(random() * (i + 1));
[entries[i], entries[j]] = [entries[j], entries[i]];
}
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

// ---------- 狀態與渲染 ----------

let state = null;

function container() { return document.getElementById('article-quiz-container');}

function uid() {
return (typeof window!== 'undefined' && window.currentUser && window.currentUser.uid)
? window.currentUser.uid: 'guest';
}

function storage() {
try { return window.localStorage;} catch (e) { return null;}
}

function doneSet() {
const s = storage();
return new Set(s? completedTitles(s, uid()): []);
}

// 文章原文含 <br> 與 <strong> 等標籤：先拆段、去標籤，再逐段跳脫，
// 不把原文 HTML 直接塞入頁面。
function textToParagraphsHtml(raw) {
return String(raw || '')
.replace(/<hr\s*\/?>/gi, '\n')
.replace(/<br\s*\/?>/gi, '\n')
.replace(/<[^>]+>/g, '')
.split(/\n+/)
.map(t => t.trim())
.filter(Boolean)
.map(t => `<p>${esc(t)}</p>`)
.join('');
}

function renderHome(filter = '') {
const el = container(); if (!el) return;
state = null;
const done = doneSet();
const daily = articlesData[dailyArticleIndex()];
const keyword = filter.trim();
const list = articlesData
.map((a, i) => ({ a, i}))
.filter(({ a}) =>!keyword || a.title.includes(keyword))
.map(({ a, i}) =>
`<button class="btn-passage" data-index="${i}">${done.has(a.title)? '✅ ': ''}${esc(a.title)}</button>`)
.join('');
el.innerHTML = `
<div class="card">
<p style="font-size:1.1rem; line-height:1.8;">閱讀一篇散文，再回答 4 條閱讀理解問題（主旨、寫作手法、細節或推論、詞義語境）。每篇首次完成，每答對一題得 ${POINTS_PER_CORRECT} 積分；重玩為練習模式，不計分。已完成 ${done.size} / ${articlesData.length} 篇。</p>
<div style="display:flex; gap:12px; flex-wrap:wrap; margin:15px 0;">
<button class="btn-primary" id="article-quiz-random">🎲 隨機抽一篇</button>
<button class="btn-primary" id="article-quiz-daily">📅 每日文章：${esc(daily? daily.title: '')}</button>
</div>
<input id="article-quiz-search" type="search" placeholder="搜尋篇名或作者" value="${esc(filter)}"
style="width:100%; padding:10px; margin-bottom:15px; border:1px solid #ccc; border-radius:8px; box-sizing:border-box;">
<div class="passage-list">${list || '<p>找不到符合的文章。</p>'}</div>
</div>`;
el.querySelector('#article-quiz-random').addEventListener('click', () =>
startArticle(Math.floor(Math.random() * articlesData.length)));
el.querySelector('#article-quiz-daily').addEventListener('click', () =>
startArticle(dailyArticleIndex()));
const search = el.querySelector('#article-quiz-search');
search.addEventListener('input', () => {
const pos = search.selectionStart;
renderHome(search.value);
const again = container().querySelector('#article-quiz-search');
if (again) { again.focus(); again.setSelectionRange(pos, pos);}
});
el.querySelectorAll('.btn-passage').forEach(b =>
b.addEventListener('click', () => startArticle(Number(b.dataset.index))));
}

function startArticle(index) {
const article = articlesData[index];
if (!article) return;
const questions = QUESTIONS[article.title] || [];
const { prose, appreciation} = splitArticleText(article.text);
state = {
index,
article,
questions,
prose,
appreciation,
qIndex: 0,
score: 0,
answered: false,
current: null,
paid: false,
// 開始時已完成過的篇章一律練習模式；首次挑戰在完成時先記錄才派分
practice: doneSet().has(article.title)
};
if (!questions.length) {
const el = container(); if (!el) return;
el.innerHTML = `<div class="card"><p class="question">⏳ 《${esc(article.title)}》的題目準備中。</p>
<button class="btn-primary" id="article-quiz-home">返回文章列表</button></div>`;
el.querySelector('#article-quiz-home').addEventListener('click', () => renderHome());
return;
}
renderQuestion();
}

function articleHtml() {
return `
<details open>
<summary style="cursor:pointer; font-weight:bold; margin-bottom:10px;">📖 文章正文（按此收起或展開）</summary>
<div class="passage-text" style="max-height:45vh; overflow-y:auto;">${textToParagraphsHtml(state.prose)}</div>
</details>`;
}

function renderQuestion() {
const el = container(); if (!el ||!state) return;
const q = state.questions[state.qIndex];
state.current = shuffleQuestion(q);
state.answered = false;
const options = state.current.options.map((opt, i) =>
`<button class="btn-option" data-idx="${i}">${String.fromCharCode(65 + i)}. ${esc(opt)}</button>`
).join('');
el.innerHTML = `
<div class="card">
<div class="reading-progress">閱讀理解挑戰 · ${esc(state.article.title)} · 第 ${state.qIndex + 1} / ${state.questions.length} 題 · 已答對 ${state.score} 題${state.practice? ' · 練習模式不計分': ''}</div>
${articleHtml()}
<p class="question">${esc(q.question)}</p>
<div class="options">${options}</div>
<div class="feedback hidden"></div>
<button class="btn-primary" id="article-quiz-quit" style="margin-top:15px; background:#90a4ae;">返回文章列表</button>
</div>`;
el.querySelectorAll('.btn-option').forEach(b =>
b.addEventListener('click', () => answer(Number(b.dataset.idx), b)));
el.querySelector('#article-quiz-quit').addEventListener('click', () => renderHome());
}

function answer(clicked, btn) {
if (!state || state.answered) return;
state.answered = true;
const el = container(); if (!el) return;
const q = state.questions[state.qIndex];
const { correctIndex, explanation} = state.current;
const correct = clicked === correctIndex;
if (correct) {
state.score++;
} else if (typeof window.recordReviewWrong === 'function') {
// 記錄原始選項次序與原始解析，方便教師後台統計常錯題目
try {
window.recordReviewWrong({
question: q.question,
options: q.options,
correctIndex: q.correctIndex,
explanation: q.explanation,
source: SOURCE
});
} catch (e) { /* 統計失敗不阻擋答題 */}
}
el.querySelectorAll('.btn-option').forEach(b => {
b.disabled = true;
if (Number(b.dataset.idx) === correctIndex) {
b.style.backgroundColor = '#d4edda'; b.style.borderColor = '#28a745';
} else if (b === btn) {
b.style.backgroundColor = '#f8d7da'; b.style.borderColor = '#dc3545';
}
});
const isLast = state.qIndex >= state.questions.length - 1;
const feedback = el.querySelector('.feedback');
feedback.classList.remove('hidden');
feedback.className = `feedback ${correct? 'success': 'error'}`;
feedback.innerHTML = `
${correct
? `🎉 答對！${state.practice? '（練習模式不計分）': `完成本篇後結算 +${POINTS_PER_CORRECT} 積分。`}`
: `❌ 答錯了，正確答案是 <strong>${String.fromCharCode(65 + correctIndex)}</strong>。`}
<br><br>💡 解析：${esc(explanation)}
<br><br><button class="btn-primary" id="article-quiz-next">${isLast? '查看成績 🏁': '下一題 ➔'}</button>`;
feedback.querySelector('#article-quiz-next').addEventListener('click', () => {
if (isLast) renderResult();
else { state.qIndex++; renderQuestion();}
});
}

function renderResult() {
const el = container(); if (!el ||!state) return;
const total = state.questions.length;
const points = state.score * POINTS_PER_CORRECT;
let pointsLine;
if (state.practice) {
pointsLine = '練習模式不計分。';
} else if (!state.paid) {
// 先記錄首次完成，記錄成功才派分，防刷新或連按重領
const s = storage();
const first = s? claimFirstCompletion(s, uid(), state.article.title): true;
state.paid = true;
if (first && points > 0 && typeof window.addPoints === 'function') {
window.addPoints(points);
}
pointsLine = first
? `首次完成，獲得 ${points} 積分/金幣。`
: '本篇已完成過，不再派分。';
} else {
pointsLine = `首次完成，獲得 ${points} 積分/金幣。`;
}
const emoji = state.score === total? '🏆': state.score >= 3? '🌟': '💪';
el.innerHTML = `
<div class="card" style="text-align:center; padding:20px;">
<div style="font-size:4rem;">${emoji}</div>
<h3 style="margin:15px 0;">${esc(state.article.title)} 完成！</h3>
<p style="font-size:1.3rem;">答對 <strong>${state.score} / ${total}</strong> 題</p>
<p>${esc(pointsLine)}</p>
${state.appreciation? `
<details style="text-align:left; margin:20px 0;">
<summary style="cursor:pointer; font-weight:bold;">🔍 賞析與學習重點（完成後揭示）</summary>
<div class="passage-text">${textToParagraphsHtml(state.appreciation)}</div>
</details>`: ''}
<div style="display:flex; gap:12px; justify-content:center; flex-wrap:wrap;">
<button class="btn-primary" id="article-quiz-again" style="padding:12px 25px;">🎲 再讀一篇</button>
<button class="btn-primary" id="article-quiz-home" style="padding:12px 25px; background:#90a4ae;">返回文章列表</button>
</div>
</div>`;
el.querySelector('#article-quiz-again').addEventListener('click', () => {
let next;
do { next = Math.floor(Math.random() * articlesData.length);}
while (articlesData.length > 1 && next === state.index);
startArticle(next);
});
el.querySelector('#article-quiz-home').addEventListener('click', () => renderHome());
}

export function initArticleQuiz() { renderHome();}

if (typeof window!== 'undefined') window.initArticleQuiz = initArticleQuiz;

export default { initArticleQuiz};
