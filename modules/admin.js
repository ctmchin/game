// ========================================================
// MODULE: admin.js （教師後台）
// 老師帳號查看全校學生分數：即時更新、搜尋、匯出 CSV
// ========================================================

import { db, auth } from './firebase.js';
import { effectiveWeeklyScore } from './week.js';

let students = [];
let subscribed = false;
let searchText = '';

function esc(s = '') {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function levelOf(score) {
  // Same curve as the pet system (modules/profile.js getPetInfo):
  // Lv.n needs 20*(n-1)^2 points, so Lv.100 = 196,020 (no 99,999 shortcut).
  if (typeof window.getPetInfo === 'function') return window.getPetInfo(score).lv;
  return Math.min(100, Math.floor(Math.sqrt(Math.max(0, score) / 20)) + 1);
}

function formatTime(value) {
  if (!value) return '未記錄';
  const ms = typeof value === 'number' ? value : Date.parse(value);
  if (!ms || Number.isNaN(ms)) return String(value);
  return new Date(ms).toLocaleString('zh-HK', { hour12: false });
}

function visibleStudents() {
  const q = searchText.trim().toLowerCase();
  const list = q
    ? students.filter(s =>
        (s.displayName || '').toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q) ||
        (s.uid || '').toLowerCase().includes(q))
    : students;
  return [...list].sort((a, b) => (b.score || 0) - (a.score || 0));
}

function render() {
  const table = document.getElementById('admin-users-table');
  const summary = document.getElementById('admin-score-summary');
  if (!table) return;
  const list = visibleStudents();
  if (summary) {
    const total = students.reduce((sum, s) => sum + Number(s.score || 0), 0);
    const avg = students.length ? Math.round(total / students.length) : 0;
    const top = students.length ? Math.max(...students.map(s => Number(s.score || 0))) : 0;
    summary.innerHTML =
      `👥 學生 <strong>${students.length}</strong> 人 · 平均總積分 <strong>${avg}</strong> · 最高 <strong>${top}</strong>` +
      (searchText ? ` · 搜尋結果 ${list.length} 人` : '');
  }
  const rows = list.map((s, i) => `<tr>
    <td>${i + 1}</td>
    <td>${esc(s.equippedEmoji ? s.equippedEmoji + ' ' : '')}${esc(s.displayName || s.name || '學生')}</td>
    <td>${esc(s.email || s.uid || '無')}</td>
    <td>Lv.${levelOf(Number(s.score || 0))}</td>
    <td>${effectiveWeeklyScore(s)}</td>
    <td><strong>${Number(s.score || 0)}</strong></td>
    <td>${Number(s.coins || 0)}</td>
    <td>${esc(formatTime(s.updatedAt || s.lastLogin))}</td>
  </tr>`).join('');
  table.innerHTML =
    '<tr><th>排名</th><th>學生姓名</th><th>帳號</th><th>等級</th><th>本週積分</th><th>總積分</th><th>金幣</th><th>最後更新</th></tr>' +
    (rows || '<tr><td colspan="8" style="text-align:center; color:#888;">未有學生資料</td></tr>');
}

function renderError(error) {
  const summary = document.getElementById('admin-score-summary');
  const table = document.getElementById('admin-users-table');
  const msg = '⚠️ 無法讀取學生資料（' + esc(error && error.message ? error.message : error) +
    '）。若使用手動帳號 admin_ctm 登入，Firestore 可能因未經 Firebase 認證而拒絕讀取；請改用老師 Google 帳號登入，或檢查 Firestore 安全規則是否允許老師讀取 users 集合。';
  if (summary) summary.innerHTML = msg;
  if (table) table.innerHTML = '<tr><td style="color:#d32f2f;">讀取失敗</td></tr>';
}

function exportCsv() {
  const list = visibleStudents();
  const cell = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const lines = [
    ['排名', '學生姓名', '帳號', 'UID', '等級', '本週積分', '總積分', '金幣', '最後更新'].join(','),
    ...list.map((s, i) => [
      i + 1, s.displayName || s.name || '學生', s.email || '', s.uid || '',
      levelOf(Number(s.score || 0)), effectiveWeeklyScore(s),
      Number(s.score || 0), Number(s.coins || 0), formatTime(s.updatedAt || s.lastLogin)
    ].map(cell).join(','))
  ];
  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `student-scores-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// Read via Firestore REST with the signed-in user's token: the compat
// SDK's read transport silently never delivered in the browser while
// writes worked (same failure as the honour leaderboard).
function parseFields(fields) {
  const out = {};
  Object.keys(fields || {}).forEach(k => {
    const v = fields[k] || {};
    if ('stringValue' in v) out[k] = v.stringValue;
    else if ('integerValue' in v) out[k] = Number(v.integerValue);
    else if ('doubleValue' in v) out[k] = Number(v.doubleValue);
    else if ('booleanValue' in v) out[k] = v.booleanValue;
    else if ('timestampValue' in v) out[k] = v.timestampValue;
    else if ('arrayValue' in v) out[k] = (v.arrayValue.values || []).map(x => parseFields({ x }).x);
  });
  return out;
}

async function fetchCollection(name) {
  let user = auth && auth.currentUser;
  if (!user && auth) user = (await auth.signInAnonymously()).user;
  if (!user) throw new Error('no auth');
  const token = await user.getIdToken();
  const resp = await fetch(
    'https://firestore.googleapis.com/v1/projects/ctm-game/databases/(default)/documents/' + name + '?pageSize=200',
    { headers: { 'Authorization': 'Bearer ' + token } });
  if (!resp.ok) throw new Error('http ' + resp.status);
  const json = await resp.json();
  return (json.documents || []).map(d => ({ uid: d.name.split('/').pop(), ...parseFields(d.fields) }));
}

function loadAdminDashboard() {
  if (!window.currentUser || window.currentUser.role !== 'teacher') return;
  const search = document.getElementById('admin-search');
  if (search && !search.dataset.bound) {
    search.dataset.bound = '1';
    search.addEventListener('input', () => { searchText = search.value; render(); });
  }
  const exportBtn = document.getElementById('admin-export');
  if (exportBtn && !exportBtn.dataset.bound) {
    exportBtn.dataset.bound = '1';
    exportBtn.addEventListener('click', exportCsv);
  }
  fetchCollection('users').then(docs => {
    students = docs.filter(d => d.role !== 'teacher');
    render();
  }).catch(renderError);

  fetchCollection('redemptions').then(docs => {
    const logDiv = document.getElementById('admin-redemption-log');
    if (!logDiv) return;
    docs.sort((a, b) => Number(b.timeMs || 0) - Number(a.timeMs || 0));
    const html = docs.slice(0, 50).map(data =>
      `<div style="border-bottom: 1px solid #ccc; padding: 8px 0;"><span style="color:#d84315; font-weight:bold;">[${esc(data.time)}]</span> <strong>${esc(data.name)}</strong> 兌換了 <span style="color:#1976d2;">${esc(data.item)}</span></div>`).join('');
    logDiv.innerHTML = html || "<p style='color:#888;'>尚無紀錄。</p>";
  }).catch(() => {
    const logDiv = document.getElementById('admin-redemption-log');
    if (logDiv) logDiv.innerHTML = "<p style='color:#888;'>無法讀取兌換紀錄。</p>";
  });

  fetchCollection('error_stats').then(docs => {
    const errDiv = document.getElementById('admin-error-log');
    if (!errDiv) return;
    docs.sort((a, b) => Number(b.count || 0) - Number(a.count || 0));
    const html = docs.slice(0, 10).map(data =>
      `<li><strong style="color:#d32f2f;">錯 ${Number(data.count || 0)} 次</strong>：${esc(data.q)}</li>`).join('');
    errDiv.innerHTML = html || "<p style='color:#888;'>太棒了！目前沒有學生答錯任何題目。</p>";
  }).catch(() => {
    const errDiv = document.getElementById('admin-error-log');
    if (errDiv) errDiv.innerHTML = "<p style='color:#888;'>無法讀取錯題紀錄。</p>";
  });
}

window.loadAdminDashboard = loadAdminDashboard;
export { loadAdminDashboard };
