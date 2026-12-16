// ========================================================
// MODULE: review.js （錯題重溫）
// 答錯的題目會進入個人重溫隊列，按 1 日 → 3 日 → 7 日的
// 間隔重溫；三次到期重溫都答對即「畢業」移出隊列，
// 答錯則回到起點（1 日後再來）。
//
// 對外介面（供其他模組呼叫，見檔案尾的整合說明）：
//   window.recordWrongAnswer({ question, options, correctIndex,
//                              explanation, source, context? })
//   window.initReview()  —— 渲染到 #review-container
//
// 注意命名衝突：modules/error-stats.js（常錯題目排行榜）
// 亦有一個 recordWrongAnswer(questionText)，並把它掛到
// window。本模組 import 它作聚合統計，再把 window 上的
// 版本換成本模組的（物件參數 = 入隊列 + 聚合統計；
// 字串參數 = 只做聚合統計，向後相容舊呼叫）。其他模組
// import { recordWrongAnswer } from './error-stats.js'
// 的綁定不受影響。整合時請檢查 window.recordReviewWrong
// 是否存在來判斷本模組是否已載入（見整合說明）。
//
// 儲存：
//   本機 localStorage `review_queue_<uid|guest>`，上限 200 題。
//   Google / Firebase 登入用戶另同步到 Firestore
//   users/<uid> 的 reviewQueue 欄位；手動帳號（stu01 等）
//   只存本機，雲端失敗一律靜默，永不阻擋答題。
// ========================================================

import {
  recordWrongAnswer as recordErrorStat,
  hashQuestion
} from './error-stats.js';

export { hashQuestion };

export const DAY_MS = 86400000;
export const REVIEW_CAP = 200;
export const REVIEW_POINTS = 5;
// 到期答對後的下次間隔：stage 0→1 等 3 日，1→2 等 7 日，
// stage 2 再答對即畢業。答錯（或新入隊）一律 1 日後。
const STAGE_DELAY_DAYS = [1, 3, 7];
const SESSION_LIMIT = 20;

// ---------- 環境存取（瀏覽器 / Node 測試共用，全部防爆） ----------
function W() {
  try { return typeof window !== 'undefined' ? window : globalThis; }
  catch (e) { return globalThis; }
}
function storage() {
  try { return W().localStorage || globalThis.localStorage || null; }
  catch (e) { return null; }
}
function currentUid() {
  try {
    const u = W().currentUser;
    return (u && u.uid) ? String(u.uid) : 'guest';
  } catch (e) { return 'guest'; }
}
function queueKey(uid) { return `review_queue_${uid || currentUid()}`; }

// ---------- 純函數：正規化 / 排程 / 合併（可獨立測試） ----------
export function esc(s = '') {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// 解析原文含有 <b>、<br> 和換行（同 quiz-engine 的處理）：
// 先跳脫，再還原少量排版標籤，其他 HTML 一律不放行。
export function formatExplanationHtml(s = '') {
  return esc(s)
    .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
    .replace(/&lt;(\/?)(b|strong|i|em|u)&gt;/gi, '<$1$2>')
    .replace(/\r?\n/g, '<br>');
}

function cleanOptions(options) {
  if (!Array.isArray(options)) return null;
  const raw = options.map(o => String(o == null ? '' : o).trim());
  if (raw.length < 2 || raw.some(o => !o)) return null;
  // 選項可能帶 "A. " 前綴（題庫原格式），也可能已去除。
  // 全部帶前綴就全部去除；否則只去除與位置相符的標籤，
  // 避免誤刪選項內容本身開頭的字母。
  const prefixRe = /^([A-D])\s*[.、．)）]\s*/;
  const allPrefixed = raw.every(o => prefixRe.test(o));
  return raw.map((o, i) => {
    const m = o.match(prefixRe);
    if (m && (allPrefixed || m[1] === String.fromCharCode(65 + i))) {
      return o.slice(m[0].length).trim().slice(0, 500);
    }
    return o.slice(0, 500);
  });
}

// 把外部傳入的題目 / 已存的隊列項目正規化；不合格式回傳 null。
// stage >= 3 代表已畢業，同樣回傳 null（不應留在隊列）。
export function normalizeItem(raw, now = Date.now()) {
  try {
    if (!raw || typeof raw !== 'object') return null;
    const question = String(raw.question || '').trim().slice(0, 1000);
    const options = cleanOptions(raw.options);
    const correctIndex = Number(raw.correctIndex);
    if (!question || !options) return null;
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) return null;
    const stage = Number(raw.stage || 0);
    if (!Number.isFinite(stage) || stage >= 3) return null;
    const firstWrongAt = Number(raw.firstWrongAt) > 0 ? Number(raw.firstWrongAt) : now;
    const item = {
      id: String(raw.id || hashQuestion(question)),
      question,
      options,
      correctIndex,
      explanation: String(raw.explanation || '').slice(0, 2000),
      source: String(raw.source || '錯題重溫').trim().slice(0, 60) || '錯題重溫',
      firstWrongAt,
      dueAt: Number(raw.dueAt) > 0 ? Number(raw.dueAt) : firstWrongAt + DAY_MS,
      stage: Math.max(0, Math.floor(stage)),
      timesWrong: Math.max(1, Math.floor(Number(raw.timesWrong) || 1)),
      updatedAt: Number(raw.updatedAt) > 0 ? Number(raw.updatedAt) : firstWrongAt
    };
    const context = String(raw.context || '').trim().slice(0, 1200);
    if (context) item.context = context;
    return item;
  } catch (e) { return null; }
}

function touchedAt(item) {
  return Number(item.updatedAt) || Number(item.firstWrongAt) || 0;
}

// 上限 200：先丟已畢業（stage>=3，正常不應存在），
// 再丟最久沒有動過的（updatedAt 最舊）。
export function applyCap(queue, cap = REVIEW_CAP) {
  const list = Array.isArray(queue) ? [...queue] : [];
  if (list.length <= cap) return list;
  const removalOrder = list
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const aMastered = Number(a.item.stage) >= 3 ? 0 : 1;
      const bMastered = Number(b.item.stage) >= 3 ? 0 : 1;
      if (aMastered !== bMastered) return aMastered - bMastered;
      return touchedAt(a.item) - touchedAt(b.item);
    });
  const remove = new Set(removalOrder.slice(0, list.length - cap).map(x => x.index));
  return list.filter((_, index) => !remove.has(index));
}

// 答錯入隊列（純函數，回傳新隊列）：
// 新題 stage=0、1 日後到期；重複答錯同一題則重置
// stage=0、dueAt=+1 日、timesWrong++，並以最新題面覆寫。
export function upsertWrong(queue, entry, now = Date.now()) {
  const fresh = normalizeItem(entry, now);
  if (!fresh) return Array.isArray(queue) ? [...queue] : [];
  const list = (Array.isArray(queue) ? queue : [])
    .map(item => normalizeItem(item, now)).filter(Boolean);
  const existing = list.find(item => item.id === fresh.id);
  if (existing) {
    existing.question = fresh.question;
    existing.options = fresh.options;
    existing.correctIndex = fresh.correctIndex;
    existing.explanation = fresh.explanation;
    existing.source = fresh.source;
    if (fresh.context) existing.context = fresh.context;
    existing.stage = 0;
    existing.dueAt = now + STAGE_DELAY_DAYS[0] * DAY_MS;
    existing.timesWrong += 1;
    existing.updatedAt = now;
    // firstWrongAt 保留最初答錯時間
  } else {
    list.push({
      ...fresh,
      stage: 0,
      dueAt: now + STAGE_DELAY_DAYS[0] * DAY_MS,
      timesWrong: 1,
      firstWrongAt: now,
      updatedAt: now
    });
  }
  return applyCap(list);
}

// 重溫答題後的排程轉移（純函數）：
//   mode 'due'（到期重溫）：答對 stage+1（+3 日 / +7 日），
//     stage 2 答對回傳 null = 畢業移出；答錯重置 stage 0、+1 日。
//   mode 'practice'（練習未到期題）：答對不改排程；
//     答錯同樣重置 stage 0、+1 日。兩種模式答錯都 timesWrong++。
export function transitionReview(item, correct, now = Date.now(), mode = 'due') {
  const base = normalizeItem(item, now);
  if (!base) return null;
  if (!correct) {
    return {
      ...base,
      stage: 0,
      dueAt: now + STAGE_DELAY_DAYS[0] * DAY_MS,
      timesWrong: base.timesWrong + 1,
      updatedAt: now
    };
  }
  if (mode === 'practice') return { ...base };
  if (base.stage >= 2) return null; // 畢業
  const nextStage = base.stage + 1;
  return {
    ...base,
    stage: nextStage,
    dueAt: now + STAGE_DELAY_DAYS[nextStage] * DAY_MS,
    updatedAt: now
  };
}

export function dueItems(queue, now = Date.now()) {
  return (Array.isArray(queue) ? queue : [])
    .map(item => normalizeItem(item, now)).filter(Boolean)
    .filter(item => item.dueAt <= now)
    .sort((a, b) => (a.dueAt - b.dueAt) || (a.firstWrongAt - b.firstWrongAt));
}

export function upcomingItems(queue, now = Date.now()) {
  return (Array.isArray(queue) ? queue : [])
    .map(item => normalizeItem(item, now)).filter(Boolean)
    .filter(item => item.dueAt > now)
    .sort((a, b) => (a.dueAt - b.dueAt) || (a.firstWrongAt - b.firstWrongAt));
}

export function nextDueAt(queue, now = Date.now()) {
  const upcoming = upcomingItems(queue, now);
  return upcoming.length ? upcoming[0].dueAt : null;
}

// 本機與雲端隊列合併：以 id 去重，保留 stage 較後者，
// stage 相同保留 dueAt 較後者；timesWrong 取大、
// firstWrongAt 取小。已畢業（stage>=3）不復活進隊列——
// 但注意：另一部裝置已畢業移出的題，若本機仍有舊副本，
// 合併後會重新出現（無 tombstone 的已知限制）。
export function mergeQueues(a, b, now = Date.now()) {
  const byId = new Map();
  for (const raw of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    const item = normalizeItem(raw, now);
    if (!item) continue;
    const prev = byId.get(item.id);
    if (!prev) { byId.set(item.id, item); continue; }
    let winner = prev;
    if (item.stage > prev.stage) winner = item;
    else if (item.stage === prev.stage && item.dueAt > prev.dueAt) winner = item;
    else if (item.stage === prev.stage && item.dueAt === prev.dueAt
      && touchedAt(item) > touchedAt(prev)) winner = item;
    byId.set(item.id, {
      ...winner,
      timesWrong: Math.max(prev.timesWrong, item.timesWrong),
      firstWrongAt: Math.min(prev.firstWrongAt, item.firstWrongAt),
      updatedAt: Math.max(touchedAt(prev), touchedAt(item))
    });
  }
  return applyCap([...byId.values()].sort((x, y) => x.dueAt - y.dueAt));
}

// 同步解析裡的 A/B/C/D 標籤與打亂後的選項順序
// （複刻 quiz-engine.js 的 syncExplanationLabels 邏輯）。
export function syncExplanationLabels(explanation, shuffledEntries) {
  const newLabelByOriginalIndex = [];
  shuffledEntries.forEach((entry, newIdx) => {
    newLabelByOriginalIndex[entry.originalIndex] = String.fromCharCode(65 + newIdx);
  });
  return String(explanation || '').replace(
    /(^|[^A-Za-z])([A-D])(?![A-Za-z])/g,
    (match, prefix, oldLabel) =>
      prefix + (newLabelByOriginalIndex[oldLabel.charCodeAt(0) - 65] || oldLabel)
  );
}

// 打亂選項並同步解析標籤；rng 可注入以便測試。
export function shuffleForReview(item, rng = Math.random) {
  const entries = item.options.map((text, originalIndex) => ({ text, originalIndex }));
  for (let i = entries.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [entries[i], entries[j]] = [entries[j], entries[i]];
  }
  return {
    options: entries.map(e => e.text),
    correctIndex: entries.findIndex(e => e.originalIndex === item.correctIndex),
    explanation: syncExplanationLabels(item.explanation, entries)
  };
}

// 雲端寫入前裁剪：欄位長度上限 + 總量預算（Firestore 文件
// 上限 1MB），優先保留最早到期的題。
export function trimForCloud(queue) {
  const items = (Array.isArray(queue) ? queue : [])
    .map(item => normalizeItem(item)).filter(Boolean)
    .sort((a, b) => a.dueAt - b.dueAt)
    .map(item => {
      const trimmed = {
        id: item.id,
        question: item.question.slice(0, 600),
        options: item.options.map(o => o.slice(0, 300)),
        correctIndex: item.correctIndex,
        explanation: item.explanation.slice(0, 1500),
        source: item.source.slice(0, 60),
        firstWrongAt: item.firstWrongAt,
        dueAt: item.dueAt,
        stage: item.stage,
        timesWrong: item.timesWrong,
        updatedAt: item.updatedAt
      };
      if (item.context) trimmed.context = item.context.slice(0, 800);
      return trimmed;
    })
    .slice(0, REVIEW_CAP);
  const budget = 650000; // JSON 字元數預算，留足 1MB 文件上限餘裕
  const kept = [];
  let size = 2;
  for (const item of items) {
    size += JSON.stringify(item).length + 1;
    if (size > budget && kept.length) break;
    kept.push(item);
  }
  return kept;
}

// ---------- 本機隊列讀寫 ----------
export function loadQueue(uid) {
  try {
    const store = storage();
    if (!store) return [];
    const parsed = JSON.parse(store.getItem(queueKey(uid)) || '[]');
    if (!Array.isArray(parsed)) return [];
    // 讀取時順便去重 / 清走不合格式或已畢業的項目
    return mergeQueues(parsed, []);
  } catch (e) { return []; }
}

export function saveQueue(queue, uid) {
  try {
    const store = storage();
    if (!store) return false;
    const capped = applyCap(Array.isArray(queue) ? queue : []);
    try {
      store.setItem(queueKey(uid), JSON.stringify(capped));
    } catch (e) {
      // localStorage 滿了：只保留一半（最早到期優先）再試一次
      const half = [...capped].sort((a, b) => a.dueAt - b.dueAt)
        .slice(0, Math.ceil(capped.length / 2));
      store.setItem(queueKey(uid), JSON.stringify(half));
    }
    return true;
  } catch (e) { return false; }
}

// ---------- 雲端同步（Google / Firebase 登入才啟用） ----------
const cloud = {
  status: 'local', // local | syncing | cloud | error
  mergedUid: null, // 已完成「先合併雲端再寫入」的 uid
  chain: Promise.resolve(),
  timer: null
};

function firebaseAuthUser() {
  try {
    const fb = W().firebase;
    if (fb && typeof fb.auth === 'function') return fb.auth().currentUser || null;
  } catch (e) { /* ignore */ }
  return null;
}

// 只有 Firebase 本人登入（Google，非匿名）且 uid 與
// window.currentUser 一致才同步。手動帳號 email 為
// <uid>@local、Firebase 身份至多是匿名，一律只存本機。
function cloudEligibleUid() {
  try {
    const user = W().currentUser;
    if (!user || !user.uid) return null;
    if (String(user.email || '').endsWith('@local')) return null;
    const authUser = firebaseAuthUser();
    if (!authUser || authUser.isAnonymous) return null;
    if (String(authUser.uid) !== String(user.uid)) return null;
    if (!W().db || typeof W().db.collection !== 'function') return null;
    return String(user.uid);
  } catch (e) { return null; }
}

function isManualAccount() {
  try {
    const user = W().currentUser;
    return !!(user && String(user.email || '').endsWith('@local'));
  } catch (e) { return false; }
}

// 先把雲端隊列合併進本機，之後才准寫入，避免新裝置的
// 本機空隊列覆寫雲端。失敗靜默，狀態標示為本機。
function ensureCloudMerged(uid) {
  if (cloud.mergedUid === uid) return Promise.resolve(true);
  cloud.status = 'syncing';
  // Timeout so a hung read cannot leave the UI on 正在同步雲端 forever.
  const read = W().db.collection('users').doc(uid).get();
  const timeout = new Promise((_, reject) =>
    setTimeout(() => reject(new Error('timeout')), 8000));
  return Promise.race([read, timeout])
    .then(snap => {
      const data = (snap && snap.exists && typeof snap.data === 'function')
        ? snap.data() : null;
      const cloudQueue = data && Array.isArray(data.reviewQueue) ? data.reviewQueue : [];
      if (cloudQueue.length) {
        saveQueue(mergeQueues(loadQueue(uid), cloudQueue), uid);
      }
      cloud.mergedUid = uid;
      cloud.status = 'cloud';
      return true;
    })
    .catch(() => { cloud.status = 'error'; return false; });
}

function scheduleCloudSync() {
  try {
    const uid = cloudEligibleUid();
    if (!uid) {
      if (cloud.status !== 'error') cloud.status = 'local';
      return;
    }
    if (cloud.timer) clearTimeout(cloud.timer);
    cloud.timer = setTimeout(() => {
      cloud.timer = null;
      // 串行化寫入，避免多次快速答錯互相覆寫
      cloud.chain = cloud.chain.then(async () => {
        try {
          if (!(await ensureCloudMerged(uid))) return;
          await W().db.collection('users').doc(uid).set({
            reviewQueue: trimForCloud(loadQueue(uid)),
            reviewQueueUpdatedAt: Date.now()
          }, { merge: true });
          cloud.status = 'cloud';
        } catch (e) {
          cloud.status = 'error'; // 本機隊列已保存，靜默失敗
        }
        refreshHomeIfIdle();
      }).catch(() => {});
    }, 600);
  } catch (e) { /* never block gameplay */ }
}

// ---------- 對外：記錄答錯 ----------
export function recordWrongAnswer(input) {
  try {
    // 舊呼叫方式 recordWrongAnswer(questionText)：只做聚合統計
    if (typeof input === 'string') {
      try { recordErrorStat(input); } catch (e) { /* ignore */ }
      return false;
    }
    if (!input || typeof input !== 'object') return false;
    const question = String(input.question || '').trim();
    if (!question) return false;
    // 常錯題目排行榜聚合：恰好記一次。呼叫方若已自行呼叫
    // error-stats，傳 skipErrorStats: true 避免重複計數；
    // statsQuestion 可指定聚合用的題目文字（預設用 question）。
    if (!input.skipErrorStats) {
      try { recordErrorStat(String(input.statsQuestion || question)); }
      catch (e) { /* ignore */ }
    }
    const entry = normalizeItem(input);
    if (!entry) return false; // 題面不完整：已聚合，但不入隊列
    const uid = currentUid();
    saveQueue(upsertWrong(loadQueue(uid), entry), uid);
    scheduleCloudSync();
    refreshHomeIfIdle();
    return true;
  } catch (e) { return false; }
}

// ---------- UI ----------
let session = null; // { mode, items, index, answered, correctCount, points, masteredCount, uid }

function container() {
  try {
    return typeof document !== 'undefined'
      ? document.getElementById('review-container') : null;
  } catch (e) { return null; }
}

function cloudStatusHtml() {
  if (cloud.status === 'cloud') {
    return '<p style="color:#2e7d32;">☁️ 已同步雲端：換裝置登入同一 Google 帳號也可繼續重溫。</p>';
  }
  if (cloud.status === 'syncing') {
    return '<p style="color:#888;">☁️ 正在同步雲端…</p>';
  }
  if (isManualAccount()) {
    return '<p style="color:#888;">📱 本機儲存：手動帳號的錯題只保存在這部裝置。</p>';
  }
  if (currentUid() === 'guest') {
    return '<p style="color:#888;">📱 本機儲存（未登入）。</p>';
  }
  return '<p style="color:#d84315;">📱 本機儲存：未能連接雲端，錯題已保存在這部裝置。</p>';
}

function formatDueDate(ts, now = Date.now()) {
  try {
    const days = Math.ceil((ts - now) / DAY_MS);
    const dateText = new Date(ts).toLocaleDateString('zh-HK', {
      month: 'long', day: 'numeric', weekday: 'short'
    });
    const rel = days <= 1 ? '明天' : `${days} 日後`;
    return `${dateText}（${rel}）`;
  } catch (e) { return ''; }
}

function stageLabel(stage) {
  return ['首次重溫', '第二次重溫', '最後一次重溫'][stage] || '重溫';
}

function renderHome() {
  const el = container();
  if (!el) return;
  session = null;
  const now = Date.now();
  const queue = loadQueue();
  const due = dueItems(queue, now);
  const upcoming = upcomingItems(queue, now);
  const next = upcoming.length ? upcoming[0].dueAt : null;

  let body = '';
  if (!queue.length) {
    body = `
      <p style="font-size:1.15rem; line-height:1.8; text-align:center;">
        🎉 暫時沒有錯題，太厲害了！<br>
        之後在任何練習答錯的題目，都會自動來到這裡，<br>
        按 1 日 → 3 日 → 7 日的間隔陪你重溫到記熟為止。
      </p>`;
  } else if (due.length) {
    body = `
      <p style="font-size:1.15rem; line-height:1.8; text-align:center;">
        📚 有 <strong>${due.length}</strong> 題到期要重溫了！
        每答對一題 +${REVIEW_POINTS} 積分/金幣。
        ${due.length > SESSION_LIMIT ? `<br>今次先做最早到期的 ${SESSION_LIMIT} 題。` : ''}
      </p>
      <button class="btn-primary" id="review-start-due" style="width:100%; margin:15px 0;">
        ▶️ 開始重溫（${Math.min(due.length, SESSION_LIMIT)} 題）
      </button>`;
  } else {
    body = `
      <p style="font-size:1.15rem; line-height:1.8; text-align:center;">
        🌟 今日的錯題都重溫完了，做得好！<br>
        還有 <strong>${upcoming.length}</strong> 題未到期，
        下一題將於 <strong>${esc(formatDueDate(next, now))}</strong> 到期。
      </p>`;
  }

  const practiceHtml = upcoming.length ? `
    <button class="btn-primary" id="review-start-practice"
      style="width:100%; margin:10px 0; background:#90a4ae;">
      🏋️ 練習模式（未到期 ${Math.min(upcoming.length, SESSION_LIMIT)} 題）
    </button>
    <p style="color:#888; line-height:1.7;">
      練習模式不派分；答對不會提前畢業或改變到期日，
      但答錯會把該題重置為 1 日後再重溫。
    </p>` : '';

  el.innerHTML = `
    <p style="line-height:1.8;">
      答錯的題目會在 <strong>1 日後</strong>回來重溫；答對後隔
      <strong>3 日</strong>、再隔 <strong>7 日</strong>各重溫一次，
      三次都答對即畢業 🎓。重溫時答錯，會回到 1 日後重新開始。
    </p>
    <p style="line-height:1.9;">
      ⏰ 到期題目：<strong>${due.length}</strong> 題 ·
      📦 隊列總數：<strong>${queue.length}</strong> 題
      ${next ? `· 📅 下次到期：<strong>${esc(formatDueDate(next, now))}</strong>` : ''}
    </p>
    ${cloudStatusHtml()}
    ${body}
    ${practiceHtml}`;

  const dueBtn = el.querySelector('#review-start-due');
  if (dueBtn) dueBtn.addEventListener('click', () => startSession('due'));
  const practiceBtn = el.querySelector('#review-start-practice');
  if (practiceBtn) practiceBtn.addEventListener('click', () => startSession('practice'));
}

function refreshHomeIfIdle() {
  try {
    if (session) return;
    const el = container();
    // 只在重溫區已渲染過首頁時刷新，避免未進入該分頁就搶先渲染
    if (el && el.innerHTML.trim()) renderHome();
  } catch (e) { /* ignore */ }
}

function startSession(mode) {
  const now = Date.now();
  const queue = loadQueue();
  const items = (mode === 'due' ? dueItems(queue, now) : upcomingItems(queue, now))
    .slice(0, SESSION_LIMIT);
  if (!items.length) { renderHome(); return; }
  session = {
    mode,
    items,
    index: 0,
    answered: false,
    correctCount: 0,
    points: 0,
    masteredCount: 0,
    uid: currentUid()
  };
  renderQuestion();
}

function renderQuestion() {
  const el = container();
  if (!el || !session) return;
  const item = session.items[session.index];
  if (!item) { renderSummary(); return; }
  session.answered = false;
  session.current = shuffleForReview(item);
  const modeText = session.mode === 'due' ? '⏰ 到期重溫' : '🏋️ 練習模式（不派分）';
  el.innerHTML = `
    <div data-review-session="1">
      <p style="color:#888; line-height:1.7;">
        ${modeText} · 第 ${session.index + 1} / ${session.items.length} 題 ·
        來源：${esc(item.source)} · ${stageLabel(item.stage)}
        （曾答錯 ${item.timesWrong} 次）
      </p>
      ${item.context
        ? `<div class="card" style="margin-bottom:15px; line-height:1.9; white-space:pre-wrap;">${esc(item.context)}</div>`
        : ''}
      <p class="question">${esc(item.question)}</p>
      <div class="options">
        ${session.current.options.map((opt, i) =>
          `<button class="btn-option" data-idx="${i}">${String.fromCharCode(65 + i)}. ${esc(opt)}</button>`
        ).join('')}
      </div>
      <div class="feedback hidden"></div>
      <button class="btn-primary" id="review-quit"
        style="margin-top:15px; background:#90a4ae;">返回錯題重溫首頁</button>
    </div>`;
  el.querySelectorAll('.btn-option').forEach(btn =>
    btn.addEventListener('click', () => answer(Number(btn.dataset.idx), btn)));
  const quit = el.querySelector('#review-quit');
  if (quit) quit.addEventListener('click', renderHome);
}

function answer(clicked, btn) {
  const el = container();
  if (!el || !session || session.answered) return;
  session.answered = true;
  const item = session.items[session.index];
  const { correctIndex, explanation } = session.current;
  const correct = clicked === correctIndex;
  const now = Date.now();

  // 先更新排程並持久化（防刷新重答刷分），之後才派分。
  const updated = transitionReview(item, correct, now, session.mode);
  try {
    const queue = loadQueue(session.uid).filter(q => q.id !== item.id);
    if (updated) queue.push(updated);
    saveQueue(queue, session.uid);
  } catch (e) { /* 本機保存失敗也不阻擋回饋 */ }
  scheduleCloudSync();

  let pointsNote = '';
  if (correct) {
    session.correctCount += 1;
    if (!updated) session.masteredCount += 1;
    if (session.mode === 'due') {
      session.points += REVIEW_POINTS;
      pointsNote = `🌟 +${REVIEW_POINTS} 積分/金幣！`;
      try {
        if (typeof W().addPoints === 'function') W().addPoints(REVIEW_POINTS);
      } catch (e) { /* ignore */ }
    }
  }

  el.querySelectorAll('.btn-option').forEach(b => {
    b.disabled = true;
    if (Number(b.dataset.idx) === correctIndex) {
      b.style.backgroundColor = '#d4edda';
      b.style.borderColor = '#28a745';
      b.style.borderWidth = '2px';
    } else if (b === btn) {
      b.style.backgroundColor = '#f8d7da';
      b.style.borderColor = '#dc3545';
    }
  });

  let scheduleNote = '';
  if (!updated) scheduleNote = '🎓 這題畢業了，已移出錯題隊列！';
  else if (correct && session.mode === 'practice') {
    scheduleNote = `📅 練習答對不改排程，下次到期：${formatDueDate(updated.dueAt, now)}。`;
  } else if (correct) {
    scheduleNote = `📅 下次重溫：${formatDueDate(updated.dueAt, now)}。`;
  } else {
    scheduleNote = '📅 這題會在明天再回來重溫，記住解析啊！';
  }

  const isLast = session.index >= session.items.length - 1;
  const feedback = el.querySelector('.feedback');
  if (feedback) {
    feedback.classList.remove('hidden');
    feedback.className = `feedback ${correct ? 'success' : 'error'}`;
    feedback.innerHTML = `
      ${correct
        ? '🎉 答對了，記性真好！'
        : `❌ 答錯了，正確答案是 <strong>${String.fromCharCode(65 + correctIndex)}</strong>。`}
      ${pointsNote ? `<br>${pointsNote}` : ''}
      <br><br>💡 解析：${explanation ? formatExplanationHtml(explanation) : '暫無解析，請記住正確答案。'}
      <br><br>${esc(scheduleNote)}
      <br><br><button class="btn-primary" id="review-next">${isLast ? '查看總結 🏁' : '下一題 ➔'}</button>`;
    const nextBtn = feedback.querySelector('#review-next');
    if (nextBtn) nextBtn.addEventListener('click', () => {
      if (isLast) renderSummary();
      else { session.index += 1; renderQuestion(); }
    });
  }
}

function renderSummary() {
  const el = container();
  if (!el || !session) return;
  const { mode, items, correctCount, points, masteredCount } = session;
  session = null;
  const queue = loadQueue();
  const dueLeft = dueItems(queue).length;
  const emoji = correctCount === items.length ? '🏆' : correctCount >= items.length / 2 ? '🌟' : '💪';
  el.innerHTML = `
    <div style="text-align:center; padding:20px 0;">
      <div style="font-size:4rem;">${emoji}</div>
      <h3 style="margin:15px 0;">${mode === 'due' ? '重溫完成！' : '練習完成！'}</h3>
      <p style="font-size:1.2rem; line-height:1.9;">
        答對 <strong>${correctCount} / ${items.length}</strong> 題
        ${points ? `· 獲得 ${points} 積分/金幣` : ''}
        ${masteredCount ? `<br>🎓 有 ${masteredCount} 題畢業，移出錯題隊列！` : ''}
        ${dueLeft ? `<br>⏰ 尚有 ${dueLeft} 題到期未重溫。` : ''}
      </p>
      <button class="btn-primary" id="review-home" style="padding:12px 25px;">
        返回錯題重溫首頁
      </button>
    </div>`;
  const homeBtn = el.querySelector('#review-home');
  if (homeBtn) homeBtn.addEventListener('click', renderHome);
}

export function initReview() {
  try {
    const el = container();
    if (!el) return;
    // 同一用戶重溫進行中切換分頁回來：保留進度，不重渲染
    if (session && session.uid === currentUid()
      && el.querySelector('[data-review-session]')) return;
    renderHome();
    const uid = cloudEligibleUid();
    if (uid && cloud.mergedUid !== uid) {
      cloud.status = 'syncing';
      renderHome();
      ensureCloudMerged(uid).then(() => {
        scheduleCloudSync(); // 把合併結果寫回雲端，兩邊一致
        refreshHomeIfIdle();
      }).catch(() => refreshHomeIfIdle());
    } else if (!uid && cloud.status === 'syncing') {
      cloud.status = 'local';
      renderHome();
    }
  } catch (e) { /* never throw into switchTab */ }
}

// Firebase 登入狀態稍後才恢復（Google 用戶）時，
// 若重溫區已顯示，重新合併雲端隊列。
try {
  const fb = W().firebase;
  if (fb && typeof fb.auth === 'function'
    && typeof fb.auth().onAuthStateChanged === 'function') {
    fb.auth().onAuthStateChanged(() => {
      try {
        const uid = cloudEligibleUid();
        if (uid && cloud.mergedUid !== uid && container() && !session) initReview();
      } catch (e) { /* ignore */ }
    });
  }
} catch (e) { /* ignore */ }

if (typeof window !== 'undefined') {
  window.recordWrongAnswer = recordWrongAnswer;
  window.recordReviewWrong = recordWrongAnswer; // 整合時用作「已載入」檢查
  window.initReview = initReview;
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(initReview, 50));
}

export default { initReview, recordWrongAnswer };
