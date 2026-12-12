// ========================================================
// MODULE: profile.js
// ========================================================
import { currentWeekId } from './week.js';
const prefixes = ["見習", "尚學", "勤奮", "通達", "睿智", "超凡", "入聖", "登峰", "造極", "傳說"];
const nouns = ["書童", "墨客", "秀才", "舉人", "探花", "榜眼", "狀元", "大師", "宗師", "泰斗"];
// Score state lives on window.* so auth.js (which loads the saved profile),
// the legacy script.js (var globals) and this module all share ONE copy.
// Previously this module kept its own let variables: loaded scores went to
// window.* while addPoints mutated the module copy from 0, and nothing was
// ever saved, so scores reset on refresh.
if (typeof window.userScore !== 'number') window.userScore = 0;
if (typeof window.userCoins !== 'number') window.userCoins = 0;
if (typeof window.weeklyScore !== 'number') window.weeklyScore = 0;
if (!window.weeklyWeek) window.weeklyWeek = currentWeekId();

// 本週積分換週重置：跨週（包括登入時載入上週分數）先歸零，
// 之後 addPoints 只累計今週分數。
function ensureCurrentWeek() {
  const week = currentWeekId();
  if (window.weeklyWeek !== week) {
    window.weeklyWeek = week;
    window.weeklyScore = 0;
  }
}
window.ensureCurrentWeek = ensureCurrentWeek;
if (typeof window.equippedEmoji !== 'string') window.equippedEmoji = "";

let saveTimer = null;
function persistScore() {
  ensureCurrentWeek();
  const user = window.currentUser;
  if (!user || !user.uid) return;
  // 1) Synchronous local cache, so a refresh right after earning points
  //    (or a Firestore permission failure for manual-login accounts)
  //    still keeps the score on this device.
  try {
    const key = `game_profile_${user.uid}`;
    const cached = JSON.parse(localStorage.getItem(key) || '{}');
    localStorage.setItem(key, JSON.stringify({
      ...cached,
      uid: user.uid,
      email: user.email || cached.email || '',
      displayName: user.displayName || cached.displayName || '學生',
      role: user.role || cached.role || 'student',
      score: window.userScore,
      coins: window.userCoins,
      weeklyScore: window.weeklyScore,
      weeklyWeek: window.weeklyWeek,
      equippedEmoji: window.equippedEmoji || '',
      updatedAt: Date.now()
    }));
  } catch (e) { console.warn('local score cache failed', e); }
  // 2) Debounced cloud save through auth.js saveUserProgress.
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (typeof window.saveUserProgress === 'function') {
      Promise.resolve(window.saveUserProgress()).catch(e => console.warn('cloud score save failed', e));
    }
  }, 600);
}
window.persistScore = persistScore;
// Flush the pending cloud save when the page is hidden/closed.
window.addEventListener('pagehide', () => {
  if (saveTimer && typeof window.saveUserProgress === 'function') {
    clearTimeout(saveTimer); saveTimer = null;
    Promise.resolve(window.saveUserProgress()).catch(() => {});
  }
});

// List of admin identifiers that should get indefinite points/coins.
// Add more emails or uids here when needed.
const adminAccounts = new Set([
  "admin_ctm",
  "ctmlwsss@gmail.com",
  "jimchanchin@gmail.com"
]);

function isAdminUser() {
  if (!window.currentUser) return false;
  const id = (window.currentUser.uid || "").toString();
  const email = (window.currentUser.email || "").toString().toLowerCase();
  return adminAccounts.has(id) || adminAccounts.has(email);
}

function getPetInfo(score) {
  // Level curve: Lv.n needs 20*(n-1)^2 total points, so Lv.100 = 196,020.
  // (The old 99,999 shortcut jumped from Lv.71 straight to Lv.100.)
  let lv = Math.floor(Math.sqrt(Math.max(0, score) / 20)) + 1; if (lv > 100) lv = 100;
  if (lv >= 100) return { lv: 100, name: "🌟 中文宇宙真神", emoji: "👑", nextScore: 196020 };
  let nextScore = 20 * Math.pow(lv, 2);
  let emoji = '🌱';
  if (lv >= 10) emoji = '🌿'; if (lv >= 20) emoji = '📚'; if (lv >= 30) emoji = '✍️'; if (lv >= 40) emoji = '🖋️';
  if (lv >= 50) emoji = '🦄'; if (lv >= 60) emoji = '🦅'; if (lv >= 70) emoji = '🎓'; if (lv >= 80) emoji = '📜'; if (lv >= 90) emoji = '🐉';
  let name = prefixes[Math.floor((lv - 1) / 10)] + nouns[(lv - 1) % 10];
  return { lv, name, emoji, nextScore };
}

function updateScoreUI() {
  // If admin -> show infinity glyph and a special pet label
  try {
    if (isAdminUser()) {
      const scoreEl = document.getElementById('score');
      const coinsEl = document.getElementById('coins');
      const petAvatar = document.getElementById('pet-avatar');
      const petLevel = document.getElementById('pet-level');
      if (scoreEl) scoreEl.innerText = '∞';
      if (coinsEl) coinsEl.innerText = '∞';
      if (petAvatar) petAvatar.innerText = '👑';
      if (petLevel) petLevel.innerText = '測試用 (∞)';
    } else {
      const scoreEl = document.getElementById('score');
      const coinsEl = document.getElementById('coins');
      if (scoreEl) scoreEl.innerText = window.userScore;
      if (coinsEl) coinsEl.innerText = window.userCoins;
      const pet = getPetInfo(window.userScore);
      const levelText = `${pet.name} (Lv.${pet.lv})`;
      const petAvatar = document.getElementById('pet-avatar');
      const petLevel = document.getElementById('pet-level');
      if (petAvatar) petAvatar.innerText = pet.emoji;
      if (petLevel) petLevel.innerText = levelText;
    }

    const petSection = document.getElementById('feature-12');
    if (petSection && petSection.classList.contains('active') && typeof window.initPet === 'function') {
      window.initPet();
    }
    if (window.currentUser) {
      const displayNameWithEmoji = (window.equippedEmoji ? window.equippedEmoji + " " : "") + window.currentUser.displayName;
      const nameEl = document.getElementById('user-display-name');
      if (nameEl) nameEl.innerText = displayNameWithEmoji;
    }
  } catch (e) {
    console.error('updateScoreUI error', e);
  }
}
window.updateScoreUI = updateScoreUI;
window.getPetInfo = getPetInfo;

function addPoints(points) {
  // Never alter admin users' displayed points/coins
  if (!window.currentUser || isAdminUser() || window.currentUser.role === 'teacher') return;
  if (typeof points !== 'number') points = Number(points) || 0;
  if (!points) return;
  ensureCurrentWeek();
  window.userScore += points;
  window.userCoins += points;
  window.weeklyScore += points;
  updateScoreUI();
  persistScore();
}
window.addPoints = addPoints;

// Deduct coins helper (returns true if successful)
function deductCoins(amount) {
  if (isAdminUser() || (window.currentUser && window.currentUser.role === 'teacher')) return true;
  if (typeof amount !== 'number') amount = Number(amount) || 0;
  if (typeof window.userCoins !== 'number' || window.userCoins < amount) return false;
  window.userCoins -= amount;
  updateScoreUI();
  persistScore();
  return true;
}
window.deductCoins = deductCoins;
