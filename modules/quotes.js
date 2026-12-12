// ========================================================
// MODULE: quotes.js — 💬 名人名言
// 每日名言（日期種子）+ 主題瀏覽/搜尋 + 收藏 + 反思寫作
// （每日 +10，防重派分）+ 名言挑戰（10 題，+5/題）。
// ========================================================
import { quotesData, dailyQuote, quoteThemes } from '../data/quotes.js';

const REFLECTION_POINTS = 10;
const QUIZ_POINTS = 5;
const QUIZ_QUESTIONS = 10;

const state = {
  tab: 'daily', // daily | browse | fav | quiz | history
  theme: '全部',
  search: '',
  current: null, // { quote, index, isDaily }
  quiz: null, // { questions, index, score, answered, chosen, finished }
  notice: ''
};

function esc(s = '') {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function uid() {
  return (typeof window !== 'undefined' && window.currentUser && window.currentUser.uid)
    ? String(window.currentUser.uid) : 'guest';
}
function todayKey(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
function lsGet(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v == null ? fallback : v; }
  catch (e) { return fallback; }
}
function lsSet(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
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

// ---------- 收藏 ----------
function favKey() { return `quotes_fav_${uid()}`; }
function getFavs() { const v = lsGet(favKey(), []); return Array.isArray(v) ? v : []; }
function isFav(quote) { return getFavs().includes(quote.text); }
function toggleFav(quote) {
  const favs = getFavs();
  const i = favs.indexOf(quote.text);
  if (i >= 0) favs.splice(i, 1); else favs.unshift(quote.text);
  lsSet(favKey(), favs.slice(0, 300));
  return i < 0;
}

// ---------- 每日反思 ----------
function reflectionGuardKey(dateKey) { return `quotes_reflection_${uid()}_${dateKey}`; }
function reflectionsKey() { return `quotes_reflections_${uid()}`; }
function getReflections() { const v = lsGet(reflectionsKey(), []); return Array.isArray(v) ? v : []; }
function todayReflection() {
  return getReflections().find(r => r.dateKey === todayKey()) || null;
}
function reflectionDoneToday() {
  try { return localStorage.getItem(reflectionGuardKey(todayKey())) === '1' || !!todayReflection(); }
  catch (e) { return !!todayReflection(); }
}
// 回傳 true = 首次提交（可派分）；先寫守衛紀錄再派分，防雙擊/刷新重派。
function submitReflection(quote, text) {
  const dateKey = todayKey();
  if (reflectionDoneToday()) return false;
  try { localStorage.setItem(reflectionGuardKey(dateKey), '1'); } catch (e) { /* ignore */ }
  const list = getReflections();
  list.unshift({ dateKey, quoteText: quote.text, author: quote.author, text, ts: Date.now() });
  lsSet(reflectionsKey(), list.slice(0, 200));
  return true;
}

// ---------- 名言挑戰出題 ----------
function pickDistractors(pool, count, keyFn, excludeValues) {
  const seen = new Set(excludeValues);
  const out = [];
  for (const item of shuffle(pool)) {
    const v = keyFn(item);
    if (!v || seen.has(v)) continue;
    seen.add(v);
    out.push(item);
    if (out.length >= count) break;
  }
  return out;
}
function buildQuestion(quote, type) {
  const sameTheme = quotesData.filter(q => q.theme === quote.theme && q.text !== quote.text);
  const others = quotesData.filter(q => q.text !== quote.text);
  let question, correctText, distractorItems, valueOf, whyWrong;
  if (type === 'meaning') {
    question = `「${quote.text}」——這句名言的意思是甚麼？`;
    correctText = quote.meaning;
    valueOf = q => q.meaning;
    distractorItems = pickDistractors(sameTheme, 3, valueOf, [correctText]);
    if (distractorItems.length < 3) distractorItems = distractorItems.concat(pickDistractors(others, 3 - distractorItems.length, valueOf, [correctText, ...distractorItems.map(valueOf)]));
    whyWrong = q => `那是${q.author}「${q.text}」的意思，與本句無關`;
  } else if (type === 'fill') {
    const parts = quote.text.split(/(?<=[，。；：！？])/).map(s => s.trim()).filter(Boolean);
    if (parts.length < 2) return buildQuestion(quote, 'who');
    const blankPart = parts[parts.length - 1].replace(/[。！？；]$/, '');
    if (blankPart.length < 3) return buildQuestion(quote, 'who');
    question = `補上名言的下半句：「${parts.slice(0, -1).join('')}＿＿＿」`;
    correctText = blankPart;
    valueOf = q => {
      const p = q.text.split(/(?<=[，。；：！？])/).map(s => s.trim()).filter(Boolean);
      return p.length > 1 ? p[p.length - 1].replace(/[。！？；]$/, '') : '';
    };
    distractorItems = pickDistractors(sameTheme, 3, valueOf, [correctText, '']);
    if (distractorItems.length < 3) distractorItems = distractorItems.concat(pickDistractors(others, 3 - distractorItems.length, valueOf, [correctText, '', ...distractorItems.map(valueOf)]));
    whyWrong = q => `那是${q.author}「${q.text}」的下半句，不能接在本句之後`;
  } else {
    question = `「${quote.text}」這句名言出自誰？`;
    correctText = quote.author;
    valueOf = q => q.author;
    distractorItems = pickDistractors(sameTheme, 3, valueOf, [correctText]);
    if (distractorItems.length < 3) distractorItems = distractorItems.concat(pickDistractors(others, 3 - distractorItems.length, valueOf, [correctText, ...distractorItems.map(valueOf)]));
    whyWrong = q => `${q.author}的名言是「${q.text}」，不是這一句`;
  }
  const optionsRaw = shuffle([
    { text: correctText, correct: true, item: quote },
    ...distractorItems.map(q => ({ text: valueOf(q), correct: false, item: q }))
  ]);
  const correctIndex = optionsRaw.findIndex(o => o.correct);
  const labels = ['A', 'B', 'C', 'D'];
  const wrongReasons = optionsRaw
    .map((o, i) => o.correct ? null : `${labels[i]} 不對：${whyWrong(o.item)}。`)
    .filter(Boolean).join('');
  const explanation = `✅ ${labels[correctIndex]}。${quote.author}（${quote.source}）：「${quote.text}」意思是${quote.meaning}。${wrongReasons}`;
  return { question, options: optionsRaw.map(o => o.text), correctIndex, explanation, source: '名言挑戰' };
}
function buildQuiz() {
  const types = ['who', 'meaning', 'fill'];
  const picked = shuffle(quotesData).slice(0, QUIZ_QUESTIONS);
  return picked.map((q, i) => buildQuestion(q, types[i % types.length]));
}

// ---------- 渲染 ----------
function quoteCard(quote, opts = {}) {
  const fav = isFav(quote);
  return `<div class="quote-card">
    <div class="quote-text">「${esc(quote.text)}」</div>
    <div class="quote-meta">—— ${esc(quote.author)}（${esc(quote.source)}）<span class="quote-theme">${esc(quote.theme)}</span></div>
    ${opts.showMeaning === false ? '' : `<p class="quote-meaning">💡 ${esc(quote.meaning)}</p>`}
    ${opts.showExplanation ? `<p class="quote-explain">${esc(quote.explanation)}</p>` : ''}
    <div class="quote-actions">
      <button class="btn-quote-act" data-act="fav" data-text="${esc(quote.text)}">${fav ? '⭐ 已收藏' : '☆ 收藏'}</button>
      <button class="btn-quote-act" data-act="copy" data-text="${esc(quote.text)}">📋 複製分享</button>
    </div>
  </div>`;
}
function findQuote(text) { return quotesData.find(q => q.text === text); }

function renderDaily(el) {
  if (!state.current) {
    const d = dailyQuote();
    state.current = { quote: d.quote, index: d.index, isDaily: true };
  }
  const { quote, isDaily } = state.current;
  const done = reflectionDoneToday();
  const mine = todayReflection();
  el.innerHTML = `
    <h3>${isDaily ? '📅 每日名言' : '🎲 隨機名言'}</h3>
    ${quoteCard(quote, { showExplanation: true })}
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin:15px 0;">
      <button class="btn-primary" id="quote-random">🎲 隨機一句</button>
      ${isDaily ? '' : '<button class="btn-primary" id="quote-today" style="background:#ff9800;">📅 回到每日名言</button>'}
    </div>
    <div class="quote-reflect">
      <h4>✍️ 今日反思（寫滿 30 字，+${REFLECTION_POINTS} 積分，每日一次）</h4>
      <p style="color:#555;margin:8px 0;">${esc(dailyQuote().quote.reflection)}</p>
      ${done
        ? `<div class="feedback success">✅ 今日反思已完成，明天再來！${mine ? `<br><br>我的反思：「${esc(mine.text)}」` : ''}</div>`
        : `<textarea id="quote-reflection-input" class="text-input" placeholder="寫下你的想法：這句名言對你有甚麼啟發？你會怎樣實踐？"></textarea>
           <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
             <button class="btn-primary" id="quote-reflection-submit">提交反思 +${REFLECTION_POINTS} 分</button>
             <span id="quote-reflection-count" style="color:#888;">0 / 30 字</span>
           </div>`}
    </div>`;
  const input = el.querySelector('#quote-reflection-input');
  if (input) {
    input.addEventListener('input', () => {
      const c = el.querySelector('#quote-reflection-count');
      if (c) c.textContent = `${input.value.trim().length} / 30 字`;
    });
    el.querySelector('#quote-reflection-submit').addEventListener('click', () => {
      const text = input.value.trim();
      if (text.length < 30) { state.notice = '反思要寫滿 30 字才可以提交。'; render(); return; }
      if (submitReflection(dailyQuote().quote, text)) addPoints(REFLECTION_POINTS);
      state.notice = '';
      render();
    });
  }
  el.querySelector('#quote-random').addEventListener('click', () => {
    const index = Math.floor(Math.random() * quotesData.length);
    state.current = { quote: quotesData[index], index, isDaily: false };
    render();
  });
  const todayBtn = el.querySelector('#quote-today');
  if (todayBtn) todayBtn.addEventListener('click', () => { state.current = null; render(); });
}

function renderBrowse(el) {
  const kw = state.search.trim().toLowerCase();
  const list = quotesData.filter(q =>
    (state.theme === '全部' || q.theme === state.theme) &&
    (!kw || q.text.toLowerCase().includes(kw) || q.author.toLowerCase().includes(kw)));
  el.innerHTML = `
    <div class="quote-themes">
      ${['全部', ...quoteThemes].map(t => `<button class="btn-quote-theme ${state.theme === t ? 'active' : ''}" data-theme="${esc(t)}">${esc(t)}</button>`).join('')}
    </div>
    <input id="quote-search" type="text" placeholder="🔍 搜尋名言或作者" value="${esc(state.search)}"
      style="width:100%;padding:12px;border:1px solid #ccc;border-radius:8px;font-size:1rem;margin-bottom:15px;">
    <p style="color:#888;margin-bottom:12px;">共 ${list.length} 句</p>
    <div class="quote-list">${list.slice(0, 60).map(q => quoteCard(q)).join('') || '<p>找不到符合的名言，換個關鍵字試試。</p>'}</div>
    ${list.length > 60 ? '<p style="color:#888;">只顯示首 60 句，請用主題或搜尋收窄範圍。</p>' : ''}`;
  el.querySelectorAll('.btn-quote-theme').forEach(b => b.addEventListener('click', () => { state.theme = b.dataset.theme; render(); }));
  const search = el.querySelector('#quote-search');
  search.addEventListener('input', () => {
    state.search = search.value;
    const pos = search.selectionStart;
    render();
    const s2 = document.querySelector('#quote-search');
    if (s2) { s2.focus(); s2.setSelectionRange(pos, pos); }
  });
}

function renderFav(el) {
  const favs = getFavs().map(findQuote).filter(Boolean);
  el.innerHTML = `<h3>⭐ 我的收藏（${favs.length} 句）</h3>
    <div class="quote-list" style="margin-top:15px;">${favs.map(q => quoteCard(q, { showExplanation: true })).join('') || '<p>還未收藏任何名言。在每日名言或名言庫按「☆ 收藏」就可以儲起喜歡的句子。</p>'}</div>`;
}

function renderHistory(el) {
  const list = getReflections();
  el.innerHTML = `<h3>📝 我的反思紀錄（${list.length} 篇）</h3>
    ${list.map(r => `<div class="memo-item"><strong>${esc(r.dateKey)}</strong>「${esc(r.quoteText)}」—— ${esc(r.author)}<br>${esc(r.text)}</div>`).join('') || '<p style="margin-top:12px;">還未寫過反思。去「每日名言」寫下第一篇吧。</p>'}`;
}

function renderQuiz(el) {
  if (!state.quiz) {
    el.innerHTML = `<h3>🏆 名言挑戰</h3>
      <p style="margin:12px 0;line-height:1.7;">10 條題目：誰說的、甚麼意思、補上下半句。每答對一題 +${QUIZ_POINTS} 積分，答錯的題目會加入「錯題重溫」。</p>
      <button class="btn-primary" id="quote-quiz-start">開始挑戰 ➔</button>`;
    el.querySelector('#quote-quiz-start').addEventListener('click', () => {
      state.quiz = { questions: buildQuiz(), index: 0, score: 0, answered: false, chosen: -1, finished: false };
      render();
    });
    return;
  }
  const quiz = state.quiz;
  if (quiz.finished) {
    el.innerHTML = `<h3>🏆 名言挑戰完成</h3>
      <div class="feedback success">你答對了 ${quiz.score} / ${quiz.questions.length} 題，獲得 ${quiz.score * QUIZ_POINTS} 積分！</div>
      <br><button class="btn-primary" id="quote-quiz-again">再挑戰一次 ➔</button>`;
    el.querySelector('#quote-quiz-again').addEventListener('click', () => { state.quiz = null; render(); });
    return;
  }
  const q = quiz.questions[quiz.index];
  el.innerHTML = `
    <p class="reading-progress">第 ${quiz.index + 1} / ${quiz.questions.length} 題 · 已答對 ${quiz.score} 題</p>
    <p class="question">${esc(q.question)}</p>
    <div class="options">
      ${q.options.map((opt, i) => {
        let style = '';
        if (quiz.answered && i === q.correctIndex) style = 'background:#d4edda;border-color:#28a745;';
        else if (quiz.answered && i === quiz.chosen) style = 'background:#f8d7da;border-color:#dc3545;';
        return `<button class="btn-option" data-i="${i}" ${quiz.answered ? 'disabled' : ''} style="${style}">${'ABCD'[i]}. ${esc(opt)}</button>`;
      }).join('')}
    </div>
    ${quiz.answered ? `<div class="feedback ${quiz.chosen === q.correctIndex ? 'success' : 'error'}">${quiz.chosen === q.correctIndex ? `🎉 答對了！+${QUIZ_POINTS} 積分` : '❌ 答錯了，已加入錯題重溫。'}<br><br>💡 ${esc(q.explanation)}</div>
    <br><button class="btn-primary" id="quote-quiz-next">${quiz.index + 1 >= quiz.questions.length ? '看結果 ➔' : '下一題 ➔'}</button>` : ''}`;
  el.querySelectorAll('.btn-option').forEach(btn => btn.addEventListener('click', () => {
    if (quiz.answered) return;
    quiz.answered = true;
    quiz.chosen = Number(btn.dataset.i);
    if (quiz.chosen === q.correctIndex) { quiz.score++; addPoints(QUIZ_POINTS); }
    else {
      try {
        if (typeof window.recordReviewWrong === 'function') {
          window.recordReviewWrong({ question: q.question, options: q.options, correctIndex: q.correctIndex, explanation: q.explanation, source: '名言挑戰' });
        }
      } catch (e) { /* ignore */ }
    }
    render();
  }));
  const next = el.querySelector('#quote-quiz-next');
  if (next) next.addEventListener('click', () => {
    quiz.index++; quiz.answered = false; quiz.chosen = -1;
    if (quiz.index >= quiz.questions.length) quiz.finished = true;
    render();
  });
}

function render() {
  const el = document.getElementById('quotes-container');
  if (!el) return;
  const tabs = [
    ['daily', '📅 每日名言'], ['browse', '📚 名言庫'], ['fav', '⭐ 我的收藏'],
    ['quiz', '🏆 名言挑戰'], ['history', '📝 反思紀錄']
  ];
  el.innerHTML = `
    <div class="quote-tabs">${tabs.map(([id, label]) =>
      `<button class="btn-quote-theme ${state.tab === id ? 'active' : ''}" data-tab="${id}">${label}</button>`).join('')}</div>
    ${state.notice ? `<div class="feedback error" style="margin-bottom:15px;">${esc(state.notice)}</div>` : ''}
    <div id="quotes-body"></div>`;
  el.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => {
    state.tab = b.dataset.tab; state.notice = ''; render();
  }));
  const body = el.querySelector('#quotes-body');
  if (state.tab === 'daily') renderDaily(body);
  else if (state.tab === 'browse') renderBrowse(body);
  else if (state.tab === 'fav') renderFav(body);
  else if (state.tab === 'quiz') renderQuiz(body);
  else renderHistory(body);
  // 收藏 / 複製按鈕（各分頁共用）
  el.querySelectorAll('[data-act]').forEach(btn => btn.addEventListener('click', async () => {
    const quote = findQuote(btn.dataset.text);
    if (!quote) return;
    if (btn.dataset.act === 'fav') { toggleFav(quote); render(); }
    if (btn.dataset.act === 'copy') {
      const text = `「${quote.text}」—— ${quote.author}`;
      try { await navigator.clipboard.writeText(text); btn.textContent = '✅ 已複製'; }
      catch (e) {
        const ta = document.createElement('textarea');
        ta.value = text; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); btn.textContent = '✅ 已複製'; } catch (e2) { btn.textContent = text; }
        ta.remove();
      }
    }
  }));
}

function initQuotes() { state.current = null; render(); }
if (typeof window !== 'undefined') window.initQuotes = initQuotes;
export { buildQuiz, submitReflection, reflectionDoneToday, toggleFav, getFavs };
