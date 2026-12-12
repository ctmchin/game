// ========================================================
// MODULE: home.js — 🏠 首頁（登入後預設畫面）
// 修復登入後畫面一片空白：以前沒有任何 .module 是 active，
// 登入流程亦沒有呼叫 switchTab，學生不知從何入手。
// 首頁顯示問候、靈獸/積分、今日任務、每日名言與快速入口。
// ========================================================
import { dailyQuote } from '../data/quotes.js';

function esc(s = '') {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function uid() {
  return (window.currentUser && window.currentUser.uid) ? String(window.currentUser.uid) : 'guest';
}
function todayKey(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
// 與 quiz-engine.js 相同的每日題 dayIndex 計算
function daysSinceSept1(now = new Date()) {
  let year = now.getFullYear();
  if (now.getMonth() < 8) year--;
  return Math.floor(Math.abs(now - new Date(year, 8, 1)) / 86400000);
}
function dailyQuizDone(containerId) {
  try {
    const rec = JSON.parse(localStorage.getItem(`daily_quiz_${uid()}_${containerId}`) || 'null');
    return !!(rec && rec.dayIndex === daysSinceSept1());
  } catch (e) { return false; }
}
function lsFlag(key) {
  try { return localStorage.getItem(key) != null; } catch (e) { return false; }
}
function reviewDueCount() {
  try {
    const queue = JSON.parse(localStorage.getItem(`review_queue_${uid()}`) || '[]');
    if (!Array.isArray(queue)) return 0;
    const now = Date.now();
    return queue.filter(item => item && Number(item.dueAt) <= now).length;
  } catch (e) { return 0; }
}

function greeting() {
  const h = new Date().getHours();
  if (h < 6) return '夜深了';
  if (h < 12) return '早安';
  if (h < 18) return '午安';
  return '晚安';
}

function renderHome() {
  const el = document.getElementById('home-container');
  if (!el) return;
  const user = window.currentUser || {};
  const name = user.displayName || '同學';
  const isTeacher = user.role === 'teacher';
  const score = Number(window.userScore || 0);
  const coins = Number(window.userCoins || 0);
  const weekly = Number(window.weeklyScore || 0);
  const pet = (typeof window.getPetInfo === 'function') ? window.getPetInfo(score) : { lv: 1, name: '', emoji: '🌱' };
  const quote = dailyQuote().quote;
  const due = reviewDueCount();

  const tasks = [
    { label: '🎯 成語大挑戰（每日一題）', tab: 'feature-1', done: dailyQuizDone('quiz-container-1') },
    { label: '🕵️ 語病通緝令（每日一題）', tab: 'feature-2a', done: dailyQuizDone('quiz-container-2a') },
    { label: '🔍 錯別字偵探（每日一題）', tab: 'feature-2b', done: dailyQuizDone('quiz-container-2b') },
    { label: '🌸 每日一詩', tab: 'feature-22', done: lsFlag(`poetry_daily_${uid()}_${todayKey()}`) },
    { label: '💬 每日名言反思', tab: 'feature-23', done: lsFlag(`quotes_reflection_${uid()}_${todayKey()}`) },
    { label: `🔁 錯題重溫${due > 0 ? `（${due} 題到期）` : ''}`, tab: 'feature-20', done: due === 0 }
  ];
  const doneCount = tasks.filter(t => t.done).length;

  const quick = [
    ['🗺️', '閱讀地圖', '文言文挑戰', 'feature-7'],
    ['🎭', '古人表情包', '輕鬆學古文', 'feature-3'],
    ['📚', '閱讀理解挑戰', '171 篇文章', 'feature-19'],
    ['💬', '名人名言', '每日一句增值自己', 'feature-23'],
    ['🎁', '抽卡盲盒', '用金幣抽道具', 'feature-13'],
    ['🐉', '靈獸進化', '看看你的靈獸', 'feature-12']
  ];

  el.innerHTML = `
    <div class="home-hero">
      <div class="home-pet">${esc(pet.emoji)}</div>
      <div>
        <h3>${greeting()}，${esc(name)}！</h3>
        <p>${isTeacher ? '老師帳號 · 👑 教師後台在選單最上方' : `${esc(pet.name)} · Lv.${pet.lv}`}</p>
        <p class="home-stats">⭐ 總積分 ${isTeacher ? '∞' : score}　💰 金幣 ${isTeacher ? '∞' : coins}　📅 本週積分 ${isTeacher ? '∞' : weekly}</p>
      </div>
    </div>

    <div class="quote-card home-quote">
      <div class="quote-text">「${esc(quote.text)}」</div>
      <div class="quote-meta">—— ${esc(quote.author)}（${esc(quote.source)}）<span class="quote-theme">${esc(quote.theme)}</span></div>
      <p class="quote-meaning">💡 ${esc(quote.meaning)}</p>
      <button class="btn-primary" data-tab="feature-23" style="margin-top:10px;">✍️ 寫今日反思 +10 分</button>
    </div>

    <h3 style="margin:25px 0 12px;">✅ 今日任務（${doneCount} / ${tasks.length} 完成）</h3>
    <div class="home-tasks">
      ${tasks.map(t => `<button class="home-task ${t.done ? 'done' : ''}" data-tab="${t.tab}">
        <span>${t.done ? '✅' : '⬜'} ${esc(t.label)}</span><span>${t.done ? '已完成' : '去挑戰 ➔'}</span>
      </button>`).join('')}
    </div>

    <h3 style="margin:25px 0 12px;">🚀 快速入口</h3>
    <div class="home-quick">
      ${quick.map(([emoji, title, sub, tab]) => `<button class="home-quick-card" data-tab="${tab}">
        <span class="home-quick-emoji">${emoji}</span><strong>${esc(title)}</strong><small>${esc(sub)}</small>
      </button>`).join('')}
    </div>
    <p style="color:#888;margin-top:20px;">從左邊選單或上方卡片開始學習吧！手機用戶可按左上角「☰ 選單」。</p>`;

  el.querySelectorAll('[data-tab]').forEach(btn => btn.addEventListener('click', () => {
    if (typeof window.switchTab === 'function') window.switchTab(btn.dataset.tab);
    // 同步選單高亮（switchTab 無 event 時不會高亮）
    document.querySelectorAll('.nav-links a').forEach(link => {
      link.classList.toggle('active', (link.getAttribute('onclick') || '').includes(`'${btn.dataset.tab}'`));
    });
  }));
}

function initHome() { renderHome(); }
if (typeof window !== 'undefined') window.initHome = initHome;
export { renderHome };
