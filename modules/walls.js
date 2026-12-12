// ========================================================
// MODULE: walls.js
// 佳句提煉牆 (wall_8) / 文字接龍小說 (wall_10) / AI 魔法畫廳 (wall_11)
//
// The legacy loadSocialDataFromCloud() in script.js was never called,
// so existing posts never loaded; 文字接龍 had no input box at all.
// This module wires all three sections, reusing the existing Firestore
// collections and post fields ({name, nameEmoji, authorUid, text,
// likes, teacherLiked, timestampMs} and imgUrl for the gallery) so old
// posts load unchanged.
//
// Manual-login accounts (stu01-stu10, admin_ctm) are not Firebase
// authenticated while Anonymous sign-in is disabled, so cloud reads /
// writes are rejected. Like modules/sandbox.js, every section then
// degrades gracefully: local posts are shown, submissions are saved
// locally (never lost), points are still awarded, and a notice is shown.
// ========================================================

import { db} from './firebase.js';

const CHAIN_SEED = '從前，有一隻小貓走進了神秘的圖書館';
const AI_COST = 100;

// ---------- pure helpers (also exercised by tests) ----------
export function esc(s = '') {
return String(s)
.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Last meaningful character of a chain entry: ignore trailing
// punctuation, quotes and spaces, e.g. 「…圖書館。」 -> 館
export function lastChainChar(text = '') {
const cleaned = String(text).replace(/[\s，。！？、；：「」『』（）()《》〈〉"“”'‘’.,!?;:…—-]+$/u, '');
const chars = [...cleaned];
return chars.length? chars[chars.length - 1]: '';
}

export function validateChain(text = '', required = '') {
const cleaned = String(text).trim().replace(/^[「『"“'‘\s]+/u, '');
const length = [...cleaned.replace(/\s/g, '')].length;
if (length < 6) return { ok: false, reason: '太短了，請寫最少 6 字，把故事接下去！'};
if (length > 150) return { ok: false, reason: '太長了，每次接龍最多 150 字，留一點給下一位同學！'};
if (required &&!cleaned.startsWith(required)) {
return { ok: false, reason: `要以「${required}」字開頭接下去啊！`};
}
return { ok: true, text: cleaned};
}

// Merge local (offline) posts with cloud posts, de-duplicated.
// order: 'desc' newest first (walls 8/11), 'asc' story order (wall 10).
export function mergePosts(local = [], cloud = [], order = 'desc') {
const seen = new Set();
const all = [];
for (const p of [...local,...cloud]) {
const key = p.docId || p.localId || `${p.authorUid}|${p.timestampMs}|${p.text}`;
if (seen.has(key)) continue;
seen.add(key);
all.push(p);
}
all.sort((a, b) => order === 'asc'
? (a.timestampMs || 0) - (b.timestampMs || 0)
: (b.timestampMs || 0) - (a.timestampMs || 0));
return all;
}

export function safeImgUrl(url = '') {
const u = String(url).trim();
return /^https:\/\/[^\s"'<>]+$/.test(u)? u: '';
}

// ---------- shared state / storage ----------
const state = {
8: { posts: [], cloudOk: true, subscribed: false, draft: ''},
10: { posts: [], cloudOk: true, subscribed: false, draft: ''},
11: { posts: [], cloudOk: true, subscribed: false, draft: '',
ai: { status: 'idle', prompt: '', url: '', shared: false}}
};

function user() { return window.currentUser || null;}
function isTeacher() { return!!(user() && user().role === 'teacher');}
function uid() { return user()? user().uid: 'guest';}
function todayKey() {
const d = new Date();
return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}
function readJSON(key, fallback) {
try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback));}
catch (e) { return fallback;}
}
function writeJSON(key, value) {
try { localStorage.setItem(key, JSON.stringify(value));} catch (e) { /* ignore */}
}

function localPosts(wall) { return readJSON(`walls_local_${wall}_${uid()}`, []);}
function saveLocalPost(wall, post) {
const posts = localPosts(wall);
posts.push(post);
writeJSON(`walls_local_${wall}_${uid()}`, posts.slice(-50));
}
function updateLocalPost(wall, localId, patch) {
writeJSON(`walls_local_${wall}_${uid()}`,
localPosts(wall).map(p => p.localId === localId? {...p,...patch}: p));
}
function removeLocalPost(wall, localId) {
writeJSON(`walls_local_${wall}_${uid()}`,
localPosts(wall).filter(p => p.localId!== localId));
}

function likedSet() { return new Set(readJSON(`walls_liked_${uid()}`, []));}
function markLiked(key) {
const set = likedSet(); set.add(key);
writeJSON(`walls_liked_${uid()}`, [...set]);
}

// Anti-farming: award `amount` at most `maxTimes` per day per section.
function awardDaily(kind, amount, maxTimes) {
const key = `walls_points_${kind}_${uid()}_${todayKey()}`;
const count = Number(readJSON(key, 0)) || 0;
if (count >= maxTimes) return 0;
writeJSON(key, count + 1);
if (typeof window.addPoints === 'function') window.addPoints(amount);
return amount;
}

function basePost(extra = {}) {
return {
name: isTeacher()? `👑 ${user().displayName}`: user().displayName,
nameEmoji: window.equippedEmoji || '',
authorUid: user().uid,
likes: 0,
teacherLiked: false,
timestampMs: Date.now(),
...extra
};
}

function cloudNotice(wall) {
if (state[wall].cloudOk) return '';
return `<p style="color:#d84315;">⚠️ 未能連接雲端作品牆，現只顯示本機作品。` +
`${window.__firebaseAuthError
? `（Firebase 登入失敗：${esc(window.__firebaseAuthError)}，請老師在 Firebase Console 啟用 Anonymous 登入）`
: `（可能是 Firestore 安全規則未允許讀取 wall_${wall}）`}</p>`;
}

// Try cloud first; on failure (or a long hang) keep the work locally.
async function publish(wall, post) {
try {
await Promise.race([
db.collection('wall_' + wall).add(post),
new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 10000))
]);
return true;
} catch (e) {
console.warn(`wall_${wall} cloud submit failed, saving locally`, e);
saveLocalPost(wall, {
...post, localOnly: true,
localId: `local-${post.timestampMs}-${Math.random().toString(36).slice(2, 8)}`
});
state[wall].cloudOk = false;
return false;
}
}

function subscribe(wall) {
const st = state[wall];
if (st.subscribed) return;
st.subscribed = true;
// Newest 50 for every wall; the chain is re-sorted oldest-first for
// display so its tail (the character to continue from) is current.
db.collection('wall_' + wall).orderBy('timestampMs', 'desc').limit(50).onSnapshot((snapshot) => {
st.posts = [];
snapshot.forEach(doc => st.posts.push({ docId: doc.id,...doc.data()}));
st.cloudOk = true;
renderWall(wall);
}, (error) => {
console.warn(`wall_${wall} load failed`, error);
st.cloudOk = false;
renderWall(wall);
});
}

function feedback(wall, html, ok) {
const fb = document.getElementById(`wall${wall}-feedback`);
if (!fb) return;
fb.classList.remove('hidden');
fb.className = `feedback ${ok? 'success': 'error'}`;
fb.innerHTML = html;
}

// ---------- post actions (like once / edit 5 min / delete) ----------
async function wallAction(wall, action, id, authorUid) {
const posts = mergePosts(localPosts(wall), state[wall].posts, wall === 10? 'asc': 'desc');
const post = posts.find(p => p.docId === id || p.localId === id);
if (!post) return;
try {
if (action === 'delete') {
if (!confirm('確定刪除嗎？')) return;
if (post.localId) removeLocalPost(wall, post.localId);
else await db.collection('wall_' + wall).doc(post.docId).delete();
renderWall(wall);
} else if (action === 'edit') {
const newText = prompt('修改內容 (5分鐘內)：', post.text);
if (!newText ||!newText.trim() || newText.trim() === post.text) return;
if (post.localId) updateLocalPost(wall, post.localId, { text: newText.trim()});
else await db.collection('wall_' + wall).doc(post.docId).update({ text: newText.trim()});
renderWall(wall);
} else if (action === 'like') {
if (!post.docId) return;
const key = `${wall}:${post.docId}`;
if (likedSet().has(key)) return;
markLiked(key);
const inc = (n) => firebase.firestore.FieldValue.increment(n);
const postRef = db.collection('wall_' + wall).doc(post.docId);
if (isTeacher()) {
await postRef.update({ teacherLiked: true});
await rewardAuthor(authorUid, 20);
alert('已送出「老師讚好」，作者 +20 分！');
} else {
await postRef.update({ likes: inc(1)});
if (authorUid && authorUid!== uid()) await rewardAuthor(authorUid, 2);
}
renderWall(wall);
}
} catch (e) {
console.warn(`wall_${wall} action failed`, e);
alert('操作失敗，請稍後再試。');
}
}

async function rewardAuthor(authorUid, amount) {
if (!authorUid) return;
try {
const inc = (n) => firebase.firestore.FieldValue.increment(n);
await db.collection('users').doc(authorUid).update({ score: inc(amount), coins: inc(amount)});
} catch (e) { console.warn('author reward failed (author may be a manual account)', e);}
}

function actionButtons(wall, item) {
const isAuthor = user() && user().uid === item.authorUid;
const id = item.docId || item.localId;
let html = '';
if (wall!== 11 && isAuthor && id && Date.now() - (item.timestampMs || 0) <= 300000) {
html += `<span style="cursor:pointer; margin-left:10px; color:#4facfe;" data-wall="${wall}" data-action="edit" data-id="${esc(id)}">✏️修改</span>`;
}
if ((isAuthor || isTeacher()) && id) {
html += `<span style="cursor:pointer; margin-left:10px; color:#dc3545;" data-wall="${wall}" data-action="delete" data-id="${esc(id)}">🗑️刪除</span>`;
}
return html;
}

function likeButton(wall, item) {
if (!item.docId) return '';
const already = likedSet().has(`${wall}:${item.docId}`);
return `<button type="button" aria-label="${already? '已讚好' : '讚好'}，目前 ${Number(item.likes || 0)} 個讚" ${already? 'disabled' : ''} style="background:none; border:none; padding:0; font:inherit; color:inherit; cursor:${already? 'default': 'pointer'}; opacity:${already? 0.5: 1};" data-wall="${wall}" data-action="like" data-id="${esc(item.docId)}" data-author="${esc(item.authorUid || '')}">❤️ ${Number(item.likes || 0)}</button>`;
}

function bindActions(root) {
root.querySelectorAll('[data-action]').forEach(btn =>
btn.addEventListener('click', () =>
wallAction(Number(btn.dataset.wall), btn.dataset.action, btn.dataset.id, btn.dataset.author)));
}

function teacherBadge(item) {
return item.teacherLiked
? ' <span style="background:#ffecb3; color:#d84315; padding:2px 6px; border-radius:12px; font-size:0.8rem; font-weight:bold;">👨‍🏫 老師讚好</span>'
: '';
}
function localBadge(item) {
return item.localOnly? ' <span style="color:#888; font-size:0.8rem;">（本機）</span>': '';
}

// ========================================================
// 1) 佳句提煉牆 (wall_8)
// ========================================================
function initQuoteWall() {
const el = document.getElementById('quote-wall-container');
if (!el) return;
el.innerHTML = `
<p style="color:#555; margin-bottom:10px;">讀到打動你的句子？抄下來，再寫一句你喜歡它的原因，和同學分享。</p>
<textarea id="wall8-input" class="text-input" placeholder="例如：「我最不能忘記的是他的背影。」—— 我喜歡它，因為……"></textarea>
<div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
<button class="btn-primary" id="wall8-submit" style="padding:12px 25px;">提交佳句 (+20積分/金幣，每日一次)</button>
<span id="wall8-count" style="color:#888;">0 字</span>
</div>
<div id="wall8-feedback" class="feedback hidden"></div>
<div id="wall8-list" class="memo-container" style="margin-top:20px;"></div>`;
const input = el.querySelector('#wall8-input');
input.value = state[8].draft;
const count = () => { el.querySelector('#wall8-count').textContent = `${input.value.trim().length} 字`;};
count();
input.addEventListener('input', () => { state[8].draft = input.value; count();});
el.querySelector('#wall8-submit').addEventListener('click', submitQuote);
subscribe(8);
renderWall(8);
}

async function submitQuote() {
if (!user()) return alert('請先登入！');
const input = document.getElementById('wall8-input');
const text = input.value.trim();
if ([...text].length < 8) return alert('請寫最少 8 字，佳句加一句感想會更好！');
const btn = document.getElementById('wall8-submit');
btn.disabled = true;
const cloud = await publish(8, basePost({ text}));
const gained = awardDaily('quote', 20, 1);
input.value = ''; state[8].draft = '';
feedback(8, `🎉 發佈成功${cloud? '': '（已保存在本機）'}！${gained? `+${gained} 積分/金幣。`: '（今日佳句積分已領取）'}`, true);
btn.disabled = false;
renderWall(8);
}

// ========================================================
// 2) 文字接龍小說 (wall_10)
// ========================================================
function chainPosts() {
const posts = mergePosts(localPosts(10), state[10].posts, 'asc')
.filter(p => p.text);
return posts.length? posts: [{ text: CHAIN_SEED, name: '故事開頭', seed: true, timestampMs: 0}];
}
function requiredChar() {
const posts = chainPosts();
return lastChainChar(posts[posts.length - 1].text);
}

function initChainWall() {
const el = document.getElementById('chain-wall-container');
if (!el) return;
el.innerHTML = `
<p style="color:#555; margin-bottom:10px;">全班一起接龍寫小說：用上一句的最後一個字開頭，把故事接下去（6–150 字）。</p>
<div id="wall10-story" class="memo-container" style="background:#f0f8ff; padding:15px; border-radius:8px; border:1px solid #d0e9ff;"></div>
<div id="wall10-required" style="margin:15px 0; font-size:1.1rem;"></div>
<textarea id="wall10-input" class="text-input" style="min-height:80px;" placeholder="用指定的字開頭，寫下故事的下一句……"></textarea>
<div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
<button class="btn-primary" id="wall10-submit" style="padding:12px 25px;">接龍提交 (+10積分/金幣，每日首3次)</button>
<span id="wall10-count" style="color:#888;">0 字</span>
</div>
<div id="wall10-feedback" class="feedback hidden"></div>`;
const input = el.querySelector('#wall10-input');
input.value = state[10].draft;
const count = () => { el.querySelector('#wall10-count').textContent = `${[...input.value.trim()].length} 字`;};
count();
input.addEventListener('input', () => { state[10].draft = input.value; count();});
el.querySelector('#wall10-submit').addEventListener('click', submitChain);
subscribe(10);
renderWall(10);
}

async function submitChain() {
if (!user()) return alert('請先登入！');
const input = document.getElementById('wall10-input');
const check = validateChain(input.value, requiredChar());
if (!check.ok) return feedback(10, `⚠️ ${esc(check.reason)}`, false);
const btn = document.getElementById('wall10-submit');
btn.disabled = true;
const cloud = await publish(10, basePost({ text: check.text}));
const gained = awardDaily('chain', 10, 3);
input.value = ''; state[10].draft = '';
feedback(10, `🎉 接龍成功${cloud? '': '（已保存在本機）'}！${gained? `+${gained} 積分/金幣。`: '（今日接龍積分已領滿）'}下一位要以「${esc(lastChainChar(check.text))}」開頭。`, true);
btn.disabled = false;
renderWall(10);
}

// ========================================================
// 3) AI 魔法畫廳 (wall_11) — Pollinations, no API key needed
// ========================================================
function initAiGallery() {
const el = document.getElementById('ai-gallery-container');
if (!el) return;
el.innerHTML = `
<p style="margin-bottom:15px; color:#555;">請用詳細的文字描寫場景，AI 真的會畫出來！(支援中英文，英文效果更佳)</p>
<textarea id="wall11-input" class="text-input" placeholder="例如：一隻穿著太空衣的橘貓在火星上喝珍珠奶茶..."></textarea>
<button class="btn-primary" id="wall11-generate" style="padding:12px 25px;">🔮 施展魔法生成 (耗 ${AI_COST} 金幣)</button>
<div id="wall11-result" class="feedback hidden" style="margin-top:20px; text-align:center;"></div>
<div id="wall11-feedback" class="feedback hidden"></div>
<h3 style="margin-top:40px; margin-bottom:15px; color:#1976d2; border-top:1px solid #eee; padding-top:20px;">🖼️ 畫廊大廳</h3>
<div id="wall11-list" style="display:flex; flex-wrap:wrap; gap:15px; justify-content:center;"></div>`;
const input = el.querySelector('#wall11-input');
input.value = state[11].draft;
input.addEventListener('input', () => { state[11].draft = input.value;});
el.querySelector('#wall11-generate').addEventListener('click', generateAi);
renderAiResult();
subscribe(11);
renderWall(11);
}

function refundAi() {
// Coins only — addPoints would also add score.
window.userCoins = (window.userCoins || 0) + AI_COST;
if (typeof window.updateScoreUI === 'function') window.updateScoreUI();
if (typeof window.persistScore === 'function') window.persistScore();
}

function generateAi() {
if (!user()) return alert('請先登入！');
const promptText = document.getElementById('wall11-input').value.trim();
if ([...promptText].length < 4) return alert('請先描寫想畫的場景（最少 4 字）！');
if (state[11].ai.status === 'loading') return;
if (typeof window.deductCoins!== 'function' ||!window.deductCoins(AI_COST)) {
return alert(`金幣不足 ${AI_COST} 枚！`);
}
const seed = Math.floor(Math.random() * 1000000);
const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(promptText)}?width=512&height=512&nologo=true&seed=${seed}`;
state[11].ai = { status: 'loading', prompt: promptText, url, shared: false};
renderAiResult();
let settled = false;
const img = new Image();
const timer = setTimeout(() => fail('等候太久'), 90000);
function fail(why) {
if (settled) return;
settled = true;
clearTimeout(timer);
refundAi();
state[11].ai.status = 'error';
renderAiResult(why);
}
img.onload = () => {
if (settled) return;
settled = true;
clearTimeout(timer);
state[11].ai.status = 'done';
renderAiResult();
};
img.onerror = () => fail('生成服務暫時未能回應');
img.src = url;
}

function renderAiResult(errorWhy = '') {
const res = document.getElementById('wall11-result');
if (!res) return;
const ai = state[11].ai;
if (ai.status === 'idle') { res.classList.add('hidden'); return;}
res.classList.remove('hidden');
if (ai.status === 'loading') {
res.className = 'feedback info';
res.innerHTML = '⏳ 魔法施展中，AI 正在繪製您的想像……（可能需時數十秒，請勿重複按）';
} else if (ai.status === 'error') {
res.className = 'feedback error';
res.innerHTML = `😢 生成失敗（${esc(errorWhy)}），${AI_COST} 金幣已退回，請稍後再試。`;
} else if (ai.status === 'done') {
res.className = 'feedback success';
res.innerHTML = `🎨 生成成功！<br><img src="${esc(safeImgUrl(ai.url))}" alt="AI 生成作品" style="width:100%; max-width:300px; border-radius:8px; margin-top:15px; box-shadow:0 4px 10px rgba(0,0,0,0.2);"/><br>` +
(ai.shared
? '✅ 已分享至畫廊'
: '<button class="btn-primary" id="wall11-share" style="margin-top:15px; background:#4caf50;">將作品公開分享至畫廊</button>');
const shareBtn = res.querySelector('#wall11-share');
if (shareBtn) shareBtn.addEventListener('click', shareAi);
}
}

async function shareAi() {
const ai = state[11].ai;
if (!user() || ai.status!== 'done' || ai.shared) return;
ai.shared = true;
renderAiResult();
const cloud = await publish(11, basePost({ text: ai.prompt, imgUrl: ai.url}));
feedback(11, cloud? '🎉 作品已發佈到畫廊！': '🎉 作品已保存在本機畫廊（未能連接雲端）。', true);
renderWall(11);
}

// ---------- wall rendering ----------
function renderWall(wall) {
if (wall === 8) {
const list = document.getElementById('wall8-list');
if (!list) return;
const posts = mergePosts(localPosts(8), state[8].posts, 'desc');
list.innerHTML = cloudNotice(8) + (posts.length? posts.map(item => `
<div class="memo-item" style="border-left-color:#4facfe; margin-bottom:10px;">
<p style="font-size:1.15rem; margin-bottom:8px;">${esc(item.text)}${teacherBadge(item)}${localBadge(item)}</p>
<div style="display:flex; justify-content:space-between; color:#888; font-size:0.9rem;">
<span>✍️ ${esc(item.nameEmoji? item.nameEmoji + ' ': '')}${esc(item.name || '同學')}${actionButtons(8, item)}</span>
${likeButton(8, item)}
</div>
</div>`).join('')
: '<p style="color:#888; text-align:center; padding:20px;">暫時未有佳句，成為第一個分享的人吧！</p>');
bindActions(list);
} else if (wall === 10) {
const story = document.getElementById('wall10-story');
const required = document.getElementById('wall10-required');
if (!story) return;
const posts = chainPosts();
story.innerHTML = cloudNotice(10) + posts.map((item, i) => `
<div style="margin-bottom:10px;">
<span style="color:#1976d2; font-weight:bold;">${i + 1}.</span>
<span style="font-size:1.15rem;">${esc(item.text)}</span>${localBadge(item)}
<span style="color:#888; font-size:0.85rem;"> — ${esc(item.nameEmoji? item.nameEmoji + ' ': '')}${esc(item.name || '同學')}</span>
${item.seed? '': actionButtons(10, item)}
</div>`).join('');
if (required) {
required.innerHTML = `👉 下一句要以「<strong style="color:#d84315; font-size:1.3rem;">${esc(requiredChar())}</strong>」字開頭`;
}
bindActions(story);
} else if (wall === 11) {
const list = document.getElementById('wall11-list');
if (!list) return;
const posts = mergePosts(localPosts(11), state[11].posts, 'desc');
list.innerHTML = (cloudNotice(11)
? `<div style="width:100%;">${cloudNotice(11)}</div>`: '') +
(posts.length? posts.map(item => {
const img = safeImgUrl(item.imgUrl);
return `<div style="width:45%; min-width:250px; background:#fff; padding:10px; border-radius:8px; box-shadow:0 2px 5px rgba(0,0,0,0.1);">
${img? `<img src="${esc(img)}" alt="同學的 AI 作品" loading="lazy" style="width:100%; border-radius:8px; margin-bottom:10px;" onerror="this.outerHTML='<p style=&quot;color:#888;text-align:center;padding:30px 0;&quot;>🖼️ 圖片暫時載入不到</p>'">`
: '<p style="color:#888; text-align:center; padding:30px 0;">🖼️ 圖片暫時載入不到</p>'}
<p style="font-size:0.9rem; color:#555; margin-bottom:5px;">“${esc(item.text)}”${teacherBadge(item)}${localBadge(item)}</p>
<div style="font-size:0.8rem; color:#888; display:flex; justify-content:space-between;">
<span>✍️ ${esc(item.nameEmoji? item.nameEmoji + ' ': '')}${esc(item.name || '同學')}${actionButtons(11, item)}</span>
${likeButton(11, item)}
</div>
</div>`;
}).join('')
: '<p style="color:#888; text-align:center; padding:20px;">畫廊暫時未有作品，生成第一幅吧！</p>');
bindActions(list);
}
}

window.initQuoteWall = initQuoteWall;
window.initChainWall = initChainWall;
window.initAiGallery = initAiGallery;
export { initQuoteWall, initChainWall, initAiGallery};
