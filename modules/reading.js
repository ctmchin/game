// ========================================================
// MODULE: reading.js （經典散文閱讀）
// 文章資料只有一個來源：data/articles.js 合併的 articlesData。
// 閱讀進度：每位用戶在本機記錄已讀篇名與上次位置，進入
// 版面時自動接續下一篇未讀（不再每次由第一篇《生命的化妝》
// 開始）；另有 📅 今日推薦（日期種子）與篇目選擇器。
// Google 登入用戶的已讀清單會同步到 users 文件的
// readArticles 欄位；手動帳號只存本機（介面會註明）。
// ========================================================

import { articlesData } from '../data/articles.js';

let currentArticleIndex = 0;
let readingTimer = null;
let secondsRead = 0;
let progressLoadedForUid = null;
let cloudMergedForUid = null;

function todayKey(date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function esc(s = '') {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function claimUid() {
  return (typeof window !== 'undefined' && window.currentUser && window.currentUser.uid)
    ? String(window.currentUser.uid) : 'guest';
}
function isManualAccount() {
  const u = (typeof window !== 'undefined') ? window.currentUser : null;
  return !!(u && String(u.email || '').endsWith('@local'));
}

// ---------- 每日領取防重（原有做法） ----------
function readingClaimKey(uid, title, date = new Date()) {
  return `reading_claim_${uid}_${todayKey(date)}_${encodeURIComponent(title || '')}`;
}
function hasClaimedToday(article) {
  if (!article) return false;
  try { return localStorage.getItem(readingClaimKey(claimUid(), article.title)) === '1'; }
  catch (e) { return false; }
}
function recordClaim(article) {
  if (hasClaimedToday(article)) return false;
  try { localStorage.setItem(readingClaimKey(claimUid(), article.title), '1'); } catch (e) { /* ignore */ }
  return true;
}

// ---------- 閱讀進度 ----------
function progressKey(uid) { return `reading_progress_${uid}`; }
function loadProgress() {
  try {
    const raw = JSON.parse(localStorage.getItem(progressKey(claimUid())) || 'null');
    if (raw && Array.isArray(raw.read)) {
      return { read: [...new Set(raw.read.filter(t => typeof t === 'string'))],
               lastIndex: Number.isInteger(raw.lastIndex) ? raw.lastIndex : 0 };
    }
  } catch (e) { /* ignore */ }
  return { read: [], lastIndex: 0 };
}
function saveProgress(progress) {
  try { localStorage.setItem(progressKey(claimUid()), JSON.stringify(progress)); } catch (e) { /* ignore */ }
  scheduleCloudSync(progress);
}
function readSet() { return new Set(loadProgress().read); }

function dailyArticleIndex(date = new Date(), total = articlesData.length) {
  if (!total) return 0;
  const dayNumber = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  return ((dayNumber % total) + total) % total;
}
// 接續位置：由上次位置之後找第一篇未讀；全部讀完則回到上次位置
function resumeIndex(progress) {
  const read = new Set(progress.read);
  const start = ((progress.lastIndex % articlesData.length) + articlesData.length) % articlesData.length;
  for (let step = 0; step < articlesData.length; step++) {
    const idx = (start + step) % articlesData.length;
    if (!read.has(articlesData[idx].title)) return idx;
  }
  return start;
}
function ensureProgressLoaded() {
  const uid = claimUid();
  if (progressLoadedForUid === uid) return;
  progressLoadedForUid = uid;
  currentArticleIndex = resumeIndex(loadProgress());
  mergeCloudProgress(uid);
}

// Google 登入才同步（與 review.js 相同門檻）；失敗靜默
function cloudEligibleUid() {
  try {
    const user = window.currentUser;
    if (!user || !user.uid || String(user.email || '').endsWith('@local')) return null;
    const fb = window.firebase;
    const authUser = fb && typeof fb.auth === 'function' ? fb.auth().currentUser : null;
    if (!authUser || authUser.isAnonymous) return null;
    if (String(authUser.uid) !== String(user.uid)) return null;
    if (!window.db || typeof window.db.collection !== 'function') return null;
    return String(user.uid);
  } catch (e) { return null; }
}
function mergeCloudProgress(uid) {
  if (cloudMergedForUid === uid || !cloudEligibleUid()) return;
  cloudMergedForUid = uid;
  window.db.collection('users').doc(uid).get().then(snap => {
    const data = snap && snap.exists && typeof snap.data === 'function' ? snap.data() : null;
    const cloudRead = data && Array.isArray(data.readArticles) ? data.readArticles : [];
    if (!cloudRead.length) return;
    const progress = loadProgress();
    const merged = [...new Set([...progress.read, ...cloudRead.filter(t => typeof t === 'string')])];
    if (merged.length !== progress.read.length) {
      progress.read = merged;
      try { localStorage.setItem(progressKey(uid), JSON.stringify(progress)); } catch (e) { /* ignore */ }
      currentArticleIndex = resumeIndex(progress);
      renderCurrentArticle();
    }
  }).catch(() => { /* 本機進度已保存 */ });
}
let cloudTimer = null;
function scheduleCloudSync(progress) {
  const uid = cloudEligibleUid();
  if (!uid) return;
  if (cloudTimer) clearTimeout(cloudTimer);
  cloudTimer = setTimeout(() => {
    cloudTimer = null;
    try {
      window.db.collection('users').doc(uid).set(
        { readArticles: progress.read.slice(0, 500), readArticlesUpdatedAt: Date.now() },
        { merge: true }).catch(() => {});
    } catch (e) { /* ignore */ }
  }, 600);
}

function markRead(article, read = true) {
  if (!article) return;
  const progress = loadProgress();
  const set = new Set(progress.read);
  if (read) set.add(article.title); else set.delete(article.title);
  progress.read = [...set];
  progress.lastIndex = currentArticleIndex;
  saveProgress(progress);
}
function recordPosition() {
  const progress = loadProgress();
  progress.lastIndex = currentArticleIndex;
  saveProgress(progress);
}

// ---------- 渲染 ----------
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

function renderProgressBar() {
  const el = document.getElementById('reading-progress');
  if (!el) return;
  const progress = loadProgress();
  const read = new Set(progress.read);
  const doneCount = articlesData.filter(a => read.has(a.title)).length;
  const daily = articlesData[dailyArticleIndex()];
  const current = articlesData[currentArticleIndex];
  const isRead = current && read.has(current.title);
  const options = articlesData.map((a, i) =>
    `<option value="${i}" ${i === currentArticleIndex ? 'selected' : ''}>${read.has(a.title) ? '✅' : '⬜'} ${i + 1}. ${esc(a.title)}</option>`).join('');
  el.innerHTML = `
    <p style="margin:0 0 10px;">📚 已讀 <strong>${doneCount} / ${articlesData.length}</strong> 篇
      ${isManualAccount() ? '<small style="color:#888;">（手動帳號進度只存本機）</small>' : ''}</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
      <button class="btn-primary" id="btn-reading-daily" style="padding:10px 16px;">📅 今日推薦：${esc(daily ? daily.title : '')}</button>
      <button class="btn-secondary" id="btn-reading-toggle" style="padding:10px 16px;">${isRead ? '↩️ 標記未讀' : '✅ 標記已讀'}</button>
      <label style="flex:1;min-width:220px;">選擇篇目
        <select id="reading-picker" style="width:100%;padding:10px;border:1px solid #ccc;border-radius:8px;font-size:1rem;">${options}</select>
      </label>
    </div>`;
  const dailyBtn = el.querySelector('#btn-reading-daily');
  if (dailyBtn) dailyBtn.addEventListener('click', () => goToArticle(dailyArticleIndex()));
  const toggleBtn = el.querySelector('#btn-reading-toggle');
  if (toggleBtn) toggleBtn.addEventListener('click', () => {
    markRead(articlesData[currentArticleIndex], !readSet().has(articlesData[currentArticleIndex].title));
    renderProgressBar();
  });
  const picker = el.querySelector('#reading-picker');
  if (picker) picker.addEventListener('change', () => goToArticle(Number(picker.value)));
}

function renderCurrentArticle() {
  ensureProgressLoaded();
  const a = articlesData[currentArticleIndex];
  if (!a) return;
  const titleEl = document.getElementById('reading-title');
  const textEl = document.getElementById('reading-text');
  if (titleEl) titleEl.innerText = a.title;
  if (textEl) textEl.innerHTML = a.text;
  stopReadingTimer();
  setClaimButton(hasClaimedToday(a) ? 'claimed' : 'waiting');
  renderProgressBar();
}

function goToArticle(index) {
  if (!articlesData.length) return;
  currentArticleIndex = ((index % articlesData.length) + articlesData.length) % articlesData.length;
  recordPosition();
  renderCurrentArticle();
  startReadingTimer();
}
function nextArticle() { goToArticle(currentArticleIndex + 1); }

function stopReadingTimer() {
  if (readingTimer) { clearInterval(readingTimer); readingTimer = null; }
  secondsRead = 0;
}
function startReadingTimer() {
  ensureProgressLoaded();
  stopReadingTimer();
  const a = articlesData[currentArticleIndex];
  renderCurrentArticleKeepTimer();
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
// startReadingTimer 進入版面時呼叫：先確保畫面是接續的篇目，
// 但不要重設計時（renderCurrentArticle 會 stopReadingTimer）。
function renderCurrentArticleKeepTimer() {
  const a = articlesData[currentArticleIndex];
  if (!a) return;
  const titleEl = document.getElementById('reading-title');
  if (titleEl && titleEl.innerText !== a.title) {
    titleEl.innerText = a.title;
    const textEl = document.getElementById('reading-text');
    if (textEl) textEl.innerHTML = a.text;
  }
  renderProgressBar();
}

function claimReadingPoints() {
  const a = articlesData[currentArticleIndex];
  if (!recordClaim(a)) { setClaimButton('claimed'); return; }
  markRead(a, true); // 領取成功同時標記已讀
  if (window.addPoints) window.addPoints(10);
  const btn = document.getElementById('btn-claim-reading');
  if (btn) { btn.disabled = true; btn.style.background = '#ccc'; btn.style.cursor = 'not-allowed'; btn.innerText = '✅ 已領取！請換下一篇'; }
  renderProgressBar();
}

if (typeof window !== 'undefined') {
  window.nextArticle = nextArticle;
  window.startReadingTimer = startReadingTimer;
  window.claimReadingPoints = claimReadingPoints;
  window.initReading = () => { ensureProgressLoaded(); renderCurrentArticle(); startReadingTimer(); };
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(renderCurrentArticle, 50));
  } else {
    setTimeout(renderCurrentArticle, 50);
  }
}

export { nextArticle, startReadingTimer, claimReadingPoints, readingClaimKey, todayKey,
         dailyArticleIndex, resumeIndex, progressKey };
