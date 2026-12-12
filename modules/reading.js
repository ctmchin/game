// ========================================================
// MODULE: reading.js （散文閱讀）
// 文章資料只有一個來源：data/articles-part1-4.js（經
// data/articles.js 合併為 articlesData）。此模組只負責
// 渲染、30 秒計時與領取積分，不再內嵌一份文章副本。
// ========================================================

import { articlesData } from '../data/articles.js';

let currentArticleIndex = 0;
let readingTimer = null;
let secondsRead = 0;

function todayKey(date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function claimUid() {
  return (typeof window !== 'undefined' && window.currentUser && window.currentUser.uid)
    ? window.currentUser.uid : 'guest';
}

// 每位用戶、每篇文章、每日一條領取紀錄（與每日一題防刷新
// 刷分同一做法）：同一篇文章同一日只能領取一次，換下一篇
// 或隔日才可再領。
function readingClaimKey(uid, title, date = new Date()) {
  return `reading_claim_${uid}_${todayKey(date)}_${encodeURIComponent(title || '')}`;
}

function hasClaimedToday(article) {
  if (!article) return false;
  try {
    return localStorage.getItem(readingClaimKey(claimUid(), article.title)) === '1';
  } catch (e) { return false; }
}

// 回傳 true = 今次是首次領取（可派分）；false = 今日已領過
function recordClaim(article) {
  if (hasClaimedToday(article)) return false;
  try {
    localStorage.setItem(readingClaimKey(claimUid(), article.title), '1');
  } catch (e) { /* ignore */ }
  return true;
}

function setClaimButton(state) {
  const btn = document.getElementById('btn-claim-reading');
  if (!btn) return;
  if (state === 'ready') {
    btn.disabled = false; btn.style.background = '#4caf50'; btn.style.cursor = 'pointer';
    btn.innerText = '💰 領取 10 積分/金幣';
  } else if (state === 'claimed') {
    btn.disabled = true; btn.style.background = '#ccc'; btn.style.cursor = 'not-allowed';
    btn.innerText = '✅ 今日已領取！請換下一篇';
  } else {
    btn.disabled = true; btn.style.background = '#ccc'; btn.style.cursor = 'not-allowed';
    btn.innerText = '⏳ 閱讀 30 秒後領取';
  }
}

function renderCurrentArticle() {
  const a = articlesData[currentArticleIndex];
  if (!a) return;
  const titleEl = document.getElementById('reading-title');
  const textEl = document.getElementById('reading-text');
  if (titleEl) titleEl.innerText = a.title;
  if (textEl) textEl.innerHTML = a.text;
  stopReadingTimer();
  setClaimButton(hasClaimedToday(a) ? 'claimed' : 'waiting');
}

function nextArticle() {
  currentArticleIndex = (currentArticleIndex + 1) % articlesData.length;
  renderCurrentArticle();
  startReadingTimer();
}

function stopReadingTimer() {
  if (readingTimer) { clearInterval(readingTimer); readingTimer = null; }
  secondsRead = 0;
}

function startReadingTimer() {
  stopReadingTimer();
  const a = articlesData[currentArticleIndex];
  if (hasClaimedToday(a)) { setClaimButton('claimed'); return; }
  const btn = document.getElementById('btn-claim-reading');
  if (!btn) return;
  setClaimButton('waiting');

  readingTimer = setInterval(() => {
    secondsRead++;
    if (secondsRead >= 30) {
      clearInterval(readingTimer); readingTimer = null;
      setClaimButton(hasClaimedToday(a) ? 'claimed' : 'ready');
    } else {
      btn.innerText = `⏳ 閱讀中... (${30 - secondsRead}s)`;
    }
  }, 1000);
}

function claimReadingPoints() {
  const a = articlesData[currentArticleIndex];
  // 先記錄領取，先到先得；今日已領過同一篇就不再派分
  // （防連按、刷新、切換分頁重領）。
  if (!recordClaim(a)) { setClaimButton('claimed'); return; }
  if (window.addPoints) window.addPoints(10);
  const btn = document.getElementById('btn-claim-reading');
  if (btn) { btn.disabled = true; btn.style.background = '#ccc'; btn.style.cursor = 'not-allowed'; btn.innerText = '✅ 已領取！請換下一篇'; }
}

if (typeof window !== 'undefined') {
  window.nextArticle = nextArticle;
  window.startReadingTimer = startReadingTimer;
  window.claimReadingPoints = claimReadingPoints;
}

// Initial render when module loads
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      setTimeout(renderCurrentArticle, 50);
    });
  } else {
    setTimeout(renderCurrentArticle, 50);
  }
}

export { nextArticle, startReadingTimer, claimReadingPoints, readingClaimKey, todayKey };
