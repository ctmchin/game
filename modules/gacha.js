// ========================================================
// MODULE: gacha.js （抽卡盲盒）
// 500 金幣一抽：道具卡 / 物理書包裝備 / 稱號 Emoji
// ========================================================

import { db} from './firebase.js';

const COST = 500;
const BAGS = [
{ n: '書包', u: 'https://cdnjs.cloudflare.com/ajax/libs/twemoji/14.0.2/svg/1f392.svg', w: 60},
{ n: '課本', u: 'https://cdnjs.cloudflare.com/ajax/libs/twemoji/14.0.2/svg/1f4d8.svg', w: 50},
{ n: '筆記本', u: 'https://cdnjs.cloudflare.com/ajax/libs/twemoji/14.0.2/svg/1f4d3.svg', w: 45},
{ n: '水瓶', u: 'https://cdnjs.cloudflare.com/ajax/libs/twemoji/14.0.2/svg/1f9e4.svg', w: 30},
{ n: '直尺', u: 'https://cdnjs.cloudflare.com/ajax/libs/twemoji/14.0.2/svg/1f4cf.svg', w: 60},
{ n: '原子筆', u: 'https://cdnjs.cloudflare.com/ajax/libs/twemoji/14.0.2/svg/1f58a.svg', w: 20}
];
const EMOJIS = ['😀','😃','😄','😁','😆','😅','😂','🤣','☺️','😊','😇','🙂','🙃','😉','😌','😍','🥰','😘','😗','😙','😚','😋','😛','🥺','😩','😫','😖','😣','☹️','🙁','😕','😟','😔','🙂‍↔️','😞','😒','😏','🙂‍↕','🥳','🤩','😎','🤓','🧐','🤨','🤪','😜','😝','😢','😭','😤','😠','😡','🤬','🤯','😳','🥵','🥶','😶‍🌫️','😱','😨','😰','😥','😓','🤗','🤔','🤫','🤭','🤥','🥴','🤐','😵‍💫','😵','😮‍💨','😪','🤤','😴','🥱','😲','😮','😧','😦','😯','🙄','😬','😑','😐','😶','🤧','😷','🤒','🤕','🤠','🤡','👻','🔥','✨','👑','👽','💩','🦄','🐼','🚀','🌟'];

let rendered = false;
let drawing = false;
let physics = null;

function esc(s = '') {
return String(s)
.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function container() { return document.getElementById('gacha-container');}
function user() { return window.currentUser || null;}
function items() { if (!Array.isArray(window.userItems)) window.userItems = []; return window.userItems;}
function emojis() { if (!Array.isArray(window.userEmojis)) window.userEmojis = []; return window.userEmojis;}
function bags() { if (!Array.isArray(window.userBags)) window.userBags = []; return window.userBags;}

function save() {
if (typeof window.saveUserProgress === 'function') {
Promise.resolve(window.saveUserProgress()).catch(e => console.warn('gacha save failed', e));
}
}

function rollPrize(r = Math.random() * 100) {
if (r < 1) return { type: 'item', card: '抵消現場紅牌 🛑', color: '#d32f2f'};
if (r < 2) return { type: 'item', card: '獲綠色牌 🍀', color: '#4caf50'};
if (r < 5) return { type: 'item', card: '自選座位一天 🎵', color: '#9c27b0'};
if (r < 10) return { type: 'item', card: '免答問題一次 🤫', color: '#ff9800'};
if (r < 15) return { type: 'item', card: '小懲罰豁免權 🛡️', color: '#2196f3'};
if (r < 55) {
const bag = BAGS[Math.floor(Math.random() * BAGS.length)];
return { type: 'bag', bag, card: `物理裝備：${bag.n}`, color: '#00796b'};
}
const emoji = EMOJIS[Math.floor(Math.random() * EMOJIS.length)];
return { type: 'emoji', emoji, card: `專屬稱號 Emoji：${emoji}`, color: '#757575'};
}

function initGacha() {
const el = container(); if (!el) return;
if (!rendered) { rendered = true; render();}
else renderInventory();
setTimeout(initPhysics, 100);
}

function render() {
const el = container(); if (!el) return;
el.innerHTML = `
<p style="margin-bottom:10px; font-size:1.2rem; color:#d84315; font-weight:bold;">
每次抽卡消耗 <strong>${COST} 金幣</strong> · 你有 <span id="gacha-coins">${Number(window.userCoins || 0)}</span> 金幣
</p>
<div style="background:#f9f9f9; padding:15px; border-radius:8px; text-align:left; margin:0 auto 20px; width:100%; max-width:500px; font-size:0.9rem; line-height:1.8;">
<div style="border-bottom:2px solid #ccc; padding-bottom:8px; margin-bottom:8px; font-weight:bold;">📜 盲盒機率表：</div>
<div style="color:#d32f2f;"><strong>(1%)</strong> 抵消紅牌 🛑</div>
<div style="color:#4caf50;"><strong>(1%)</strong> 獲綠色牌 🍀</div>
<div style="color:#9c27b0;"><strong>(3%)</strong> 自選座位一天 🎵</div>
<div style="color:#ff9800;"><strong>(5%)</strong> 免答問題一次 🤫</div>
<div style="color:#2196f3;"><strong>(5%)</strong> 小懲罰豁免權 🛡️</div>
<div style="color:#00796b;"><strong>(40%)</strong> 物理書包裝備 🎒</div>
<div style="color:#757575;"><strong>(45%)</strong> 專屬稱號 Emoji ✨（重複抽中退回 100 金幣）</div>
</div>
<div id="gacha-box" style="font-size:5rem; margin:10px 0;">🎁</div>
<button class="btn-primary" id="gacha-draw" style="padding:15px 40px; font-size:1.2rem;">🎲 抽卡（${COST} 金幣）</button>
<div id="gacha-result" class="feedback hidden" style="margin-top:20px;"></div>
<div id="gacha-inventory" style="text-align:left; margin-top:30px;"></div>`;
el.querySelector('#gacha-draw').addEventListener('click', draw);
renderInventory();
}

function renderInventory() {
const box = document.getElementById('gacha-inventory');
const coinsEl = document.getElementById('gacha-coins');
if (coinsEl) coinsEl.textContent = Number(window.userCoins || 0);
if (!box) return;
const itemRows = items().length
? items().map((item, i) => `<div style="background:#fff; border:1px solid #ccc; padding:10px; border-radius:8px; display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
<span style="font-weight:bold;">${esc(item)}</span>
<button class="btn-primary" style="background:#dc3545; padding:5px 15px;" data-redeem="${i}">核銷</button></div>`).join('')
: "<p style='color:#888;'>尚未獲得道具卡。</p>";
const emojiRows = emojis().length
? emojis().map(e => `<span data-equip="${esc(e)}" title="點擊裝備/卸下" style="display:inline-block; border:3px solid ${e === window.equippedEmoji? '#d32f2f': 'transparent'}; border-radius:12px; padding:8px; cursor:pointer; background:${e === window.equippedEmoji? '#ffebee': 'transparent'}; font-size:1.4rem;">${esc(e)}</span>`).join('')
: "<p style='color:#888;'>尚未收集到稱號。</p>";
box.innerHTML = `
<h3 style="margin-bottom:12px;">🎒 我的背包</h3>
<h4 style="color:#d84315; margin:15px 0 8px;">道具卡（${items().length}）</h4>${itemRows}
<h4 style="color:#d84315; margin:20px 0 8px;">稱號 Emoji（${emojis().length}）· 目前裝備：${esc(window.equippedEmoji || '無')}</h4>${emojiRows}
<h4 style="color:#00796b; margin:20px 0 8px;">物理書包（${bags().length} 件裝備，可拖動）</h4>
<div id="physics-canvas-container"></div>`;
box.querySelectorAll('[data-redeem]').forEach(b =>
b.addEventListener('click', () => redeem(Number(b.dataset.redeem))));
box.querySelectorAll('[data-equip]').forEach(b =>
b.addEventListener('click', () => equip(b.dataset.equip)));
// Inventory re-render replaces the physics container; rebuild if needed.
if (physics) { physics = null; setTimeout(initPhysics, 50);}
}

async function redeem(index) {
const item = items()[index];
if (!item) return;
if (!confirm(`⚠️ 請在老師面前按下確認！\n\n確定現在兌換\n${item} 嗎？`)) return;
items().splice(index, 1);
save();
try {
await db.collection('redemptions').add({
name: user()? user().displayName: '學生', item,
timeMs: Date.now(), time: new Date().toLocaleString()
});
} catch (e) { console.warn('redemption record failed', e);}
alert('✅ 兌換成功！已發送紀錄至老師後台。');
renderInventory();
}

function equip(emoji) {
window.equippedEmoji = window.equippedEmoji === emoji? '': emoji;
save();
if (typeof window.updateScoreUI === 'function') window.updateScoreUI();
renderInventory();
}

function draw() {
if (drawing) return;
if (!user()) return alert('請先登入！');
if (typeof window.deductCoins!== 'function' ||!window.deductCoins(COST)) {
return alert(`💰 金幣不足 ${COST} 枚！先去答題賺金幣吧。`);
}
drawing = true;
const btn = document.getElementById('gacha-draw');
const box = document.getElementById('gacha-box');
const res = document.getElementById('gacha-result');
if (btn) btn.disabled = true;
if (box) box.classList.add('gacha-shake');
if (res) { res.classList.remove('hidden'); res.className = 'feedback'; res.innerHTML = '🎲 盲盒開啟中...';}
renderInventory();

setTimeout(() => {
const prize = rollPrize();
let note = '';
if (prize.type === 'item') {
items().push(prize.card);
} else if (prize.type === 'bag') {
bags().push(prize.bag);
} else if (emojis().includes(prize.emoji)) {
note = '<br><small>（已擁有此稱號，退回 100 金幣）</small>';
if (typeof window.addPoints === 'function') {
// Refund coins only, not score: adjust directly then persist.
window.userCoins += 100;
if (typeof window.updateScoreUI === 'function') window.updateScoreUI();
if (typeof window.persistScore === 'function') window.persistScore();
}
} else {
emojis().push(prize.emoji);
}
save();
if (box) { box.classList.remove('gacha-shake'); box.textContent = prize.type === 'bag'? '🎒': prize.type === 'emoji'? prize.emoji: '🎉';}
if (res) {
res.className = 'feedback success';
res.innerHTML = `🎉 恭喜抽中：<br><br><span style="font-size:1.4rem; color:${prize.color}; font-weight:bold;">${esc(prize.card)}</span>${note}`;
}
drawing = false;
if (btn) btn.disabled = false;
renderInventory();
if (prize.type === 'bag') setTimeout(() => addPhysicsBody(prize.bag), 150);
}, 1200);
}

// --- Physics backpack (Matter.js, lazy-loaded on first 抽卡盲盒 open
// so it is not part of the upfront page payload) ---
let matterPromise = null;
function loadMatter() {
if (typeof Matter!== 'undefined') return Promise.resolve(true);
if (!matterPromise) {
matterPromise = new Promise(resolve => {
const s = document.createElement('script');
s.src = 'https://cdnjs.cloudflare.com/ajax/libs/matter-js/0.19.0/matter.min.js';
s.onload = () => resolve(true);
s.onerror = () => { matterPromise = null; resolve(false);};
document.head.appendChild(s);
});
}
return matterPromise;
}

function initPhysics() {
const el = document.getElementById('physics-canvas-container');
if (!el || physics) return;
if (typeof Matter === 'undefined') {
loadMatter().then(ok => { if (ok) initPhysics();});
return;
}
if (el.clientWidth === 0) { setTimeout(initPhysics, 300); return;}
const engine = Matter.Engine.create();
const render = Matter.Render.create({
element: el, engine,
options: { width: el.clientWidth, height: 300, wireframes: false, background: 'transparent', pixelRatio: window.devicePixelRatio || 1}
});
const ground = Matter.Bodies.rectangle(el.clientWidth / 2, 310, el.clientWidth, 20, { isStatic: true, render: { fillStyle: 'transparent'}});
const left = Matter.Bodies.rectangle(-10, 150, 20, 300, { isStatic: true});
const right = Matter.Bodies.rectangle(el.clientWidth + 10, 150, 20, 300, { isStatic: true});
Matter.World.add(engine.world, [ground, left, right]);
const mouse = Matter.Mouse.create(render.canvas);
mouse.pixelRatio = window.devicePixelRatio || 1;
const mouseConstraint = Matter.MouseConstraint.create(engine, { mouse, constraint: { stiffness: 0.2, render: { visible: false}}});
Matter.World.add(engine.world, mouseConstraint);
render.mouse = mouse;
Matter.Render.run(render);
const runner = Matter.Runner.create();
Matter.Runner.run(runner, engine);
physics = { engine, render, runner, el};
bags().forEach((b, i) => setTimeout(() => addPhysicsBody(b), i * 150));
}

function addPhysicsBody(bagData) {
if (!physics || typeof Matter === 'undefined') return;
const { engine, el} = physics;
const w = bagData.w || 50;
const x = Math.random() * Math.max(50, el.clientWidth - 50) + 25;
const body = Matter.Bodies.rectangle(x, -50, w, w, { restitution: 0.8});
Matter.World.add(engine.world, body);
const img = document.createElement('img');
img.src = bagData.u; img.alt = bagData.n || '';
img.className = 'physics-item'; img.style.width = w + 'px';
el.appendChild(img);
Matter.Events.on(engine, 'afterUpdate', () => {
img.style.left = body.position.x + 'px';
img.style.top = body.position.y + 'px';
img.style.transform = `translate(-50%, -50%) rotate(${body.angle}rad)`;
});
}

window.initGacha = initGacha;
window.drawGacha = draw;
export { initGacha};
