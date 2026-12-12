// ========================================================
// MODULE: sandbox.js （修辭改寫沙盒）
// 每日修辭挑戰：提交自己的改寫後，解鎖觀摩同學作品
// ========================================================

import { db } from './firebase.js';

const PROMPTS = [
  { technique: '擬人', task: '將「風吹過樹梢」加入擬人法', hint: '讓風像人一樣做動作、說話或有心情。' },
  { technique: '誇張', task: '將「這間教室很小」加入誇張法', hint: '故意放大到不可能的程度，突出「小」。' },
  { technique: '神態描寫', task: '將「媽媽看著我」加入細緻的神態描寫', hint: '寫眼神、眉毛、嘴角的細微變化。' },
  { technique: '比喻', task: '用比喻形容「下雨前的天空」', hint: '找一個和天空相似的事物來比，寫出相似點。' },
  { technique: '排比', task: '用排比寫「校園的清晨」', hint: '三個結構相同的短句並排，節奏整齊。' },
  { technique: '對偶', task: '為「春風吹綠了柳枝」配一句對偶的下句', hint: '上下句字數相同、詞性相對。' },
  { technique: '反問', task: '將「我們應該珍惜時間」改成反問句', hint: '用疑問的形式表達肯定的意思。' },
  { technique: '設問', task: '用設問開頭寫「甚麼是勇氣」', hint: '先提出問題，再自己回答。' },
  { technique: '借代', task: '用借代寫「同學們都很勤奮讀書」', hint: '用相關事物代替本體，如以「書聲」代讀書。' },
  { technique: '反覆', task: '用反覆強調「我很想念故鄉」', hint: '重複關鍵詞語，加強感情。' },
  { technique: '層遞', task: '用層遞寫「雨越下越大」', hint: '一層比一層強，逐步推進。' },
  { technique: '對比', task: '用對比寫「城市與鄉村的夜晚」', hint: '把兩種相反的景象放在一起。' },
  { technique: '擬人', task: '將「月亮升起來了」加入擬人法', hint: '讓月亮有人的動作或情感。' },
  { technique: '比喻', task: '用比喻形容「考試前的緊張心情」', hint: '把抽象的心情比作具體事物。' },
  { technique: '誇張', task: '將「他跑得很快」加入誇張法', hint: '誇大速度，令人印象深刻。' },
  { technique: '動作描寫', task: '將「他走進教室」改成細緻的動作描寫', hint: '分解動作：推門、邁步、放下書包……' },
  { technique: '心理描寫', task: '寫「第一次上台表演前」的心理活動', hint: '寫內心獨白和胡思亂想。' },
  { technique: '環境描寫', task: '用環境描寫烘托「離別的傷感」', hint: '借景物傳情，不直接說「傷心」。' },
  { technique: '排比', task: '用排比讚美「老師的付出」', hint: '三個結構相同的句子層層讚美。' },
  { technique: '引用', task: '引用一句古詩寫「秋天的思念」', hint: '引用後要和自己的句子自然銜接。' },
  { technique: '雙關', task: '用雙關寫一句關於「蓮」的話', hint: '一語雙意，表面寫蓮，暗含另一層意思。' },
  { technique: '頂真', task: '用頂真寫「讀書的好處」', hint: '上一句結尾的詞，作下一句的開頭。' },
  { technique: '回文', task: '試寫一句回文，形容「湖水與青山」', hint: '正讀反讀都可以，意思完整。' },
  { technique: '比喻', task: '用比喻形容「時間流逝」', hint: '想想流水、沙、箭……哪個最貼切？' },
  { technique: '擬人', task: '將「冬天來了」加入擬人法', hint: '讓冬天像一位訪客一樣登場。' },
  { technique: '誇張', task: '將「這本書很厚」加入誇張法', hint: '誇大厚度或重量。' },
  { technique: '語言描寫', task: '用對話表現「朋友之間的誤會解開了」', hint: '讓人物自己說話，少用旁白解釋。' },
  { technique: '外貌描寫', task: '描寫一位「慈祥的老人」的外貌', hint: '抓住一兩個最有特點的部位細寫。' },
  { technique: '設問', task: '用設問寫「為甚麼要運動」', hint: '自問自答，引人思考。' },
  { technique: '對偶', task: '為「書山有路勤為徑」配一句對偶的下句', hint: '注意平仄和詞性對應，意思相關。' }
];

let state = null;

function esc(s = '') {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function dailyPrompt() {
  const now = new Date();
  const dayOfYear = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 86400000);
  return PROMPTS[dayOfYear % PROMPTS.length];
}

function container() { return document.getElementById('sandbox-container'); }
function user() { return window.currentUser || null; }
function isTeacher() { return user() && user().role === 'teacher'; }

function doneKey() { return `sandbox_done_${user() ? user().uid : 'guest'}_${todayKey()}`; }
function hasSubmittedToday() {
  try { return localStorage.getItem(doneKey()) === '1'; } catch (e) { return false; }
}
function markSubmittedToday() {
  try { localStorage.setItem(doneKey(), '1'); } catch (e) { /* ignore */ }
}

function localPosts() {
  try { return JSON.parse(localStorage.getItem(`sandbox_local_${user() ? user().uid : 'guest'}`) || '[]'); }
  catch (e) { return []; }
}
function saveLocalPost(post) {
  try {
    const posts = localPosts();
    posts.unshift(post);
    localStorage.setItem(`sandbox_local_${user().uid}`, JSON.stringify(posts.slice(0, 20)));
  } catch (e) { /* ignore */ }
}

function likedSet() {
  try { return new Set(JSON.parse(localStorage.getItem(`sandbox_liked_${user() ? user().uid : 'guest'}`) || '[]')); }
  catch (e) { return new Set(); }
}
function markLiked(id) {
  try {
    const set = likedSet(); set.add(id);
    localStorage.setItem(`sandbox_liked_${user().uid}`, JSON.stringify([...set]));
  } catch (e) { /* ignore */ }
}

function initSandbox() {
  const el = container(); if (!el) return;
  if (state && state.rendered) { renderWall(); return; }
  state = { prompt: dailyPrompt(), isDaily: true, posts: [], cloudOk: true, rendered: true, subscribed: false };
  render();
  subscribe();
}

function render() {
  const el = container(); if (!el || !state) return;
  const unlocked = isTeacher() || hasSubmittedToday();
  const done = hasSubmittedToday();
  el.innerHTML = `
    <div style="background:#fff3e0; padding:15px; border-radius:8px; margin-bottom:15px; border-left:4px solid #ff9800;">
      <strong>📅 ${state.isDaily ? '今日挑戰' : '練習題'}（${esc(state.prompt.technique)}）：</strong>${esc(state.prompt.task)}
      <div style="color:#888; font-size:0.9rem; margin-top:6px;">💡 ${esc(state.prompt.hint)}</div>
    </div>
    <textarea id="sandbox-input" class="text-input" placeholder="寫下你的創意改寫（最少 10 字），提交後即可觀摩同學的作品！"></textarea>
    <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
      <button class="btn-primary" id="sandbox-submit" style="padding:12px 25px;">提交改寫${done || !state.isDaily ? '' : ' (+15積分/金幣)'}</button>
      <button class="btn-primary" id="sandbox-random" style="padding:12px 25px; background:#90a4ae;">🎲 換一題練習</button>
      ${state.isDaily ? '' : '<button class="btn-primary" id="sandbox-daily" style="padding:12px 25px; background:#ff9800;">📅 回到今日挑戰</button>'}
      <span id="sandbox-count" style="color:#888;">0 字</span>
    </div>
    <div id="sandbox-feedback" class="feedback hidden"></div>
    ${unlocked
      ? '<div id="sandbox-wall" class="memo-container" style="margin-top:20px;"></div>'
      : '<div style="text-align:center; padding:30px; color:#888; background:#f9f9f9; margin-top:20px; border-radius:8px;">🔒 必須先提交你自己的改寫，才能解鎖觀摩區。</div>'}`;
  const input = el.querySelector('#sandbox-input');
  input.addEventListener('input', () => {
    el.querySelector('#sandbox-count').textContent = `${input.value.trim().length} 字`;
  });
  el.querySelector('#sandbox-submit').addEventListener('click', submit);
  el.querySelector('#sandbox-random').addEventListener('click', () => {
    let next;
    do { next = PROMPTS[Math.floor(Math.random() * PROMPTS.length)]; } while (next === state.prompt);
    state.prompt = next; state.isDaily = false; render(); renderWall();
  });
  const dailyBtn = el.querySelector('#sandbox-daily');
  if (dailyBtn) dailyBtn.addEventListener('click', () => {
    state.prompt = dailyPrompt(); state.isDaily = true; render(); renderWall();
  });
  renderWall();
}

function subscribe() {
  if (state.subscribed) return;
  state.subscribed = true;
  db.collection('wall_9').orderBy('timestampMs', 'desc').limit(50).onSnapshot((snapshot) => {
    state.posts = [];
    snapshot.forEach(doc => state.posts.push({ docId: doc.id, ...doc.data() }));
    state.cloudOk = true;
    // Own post today in the cloud also unlocks (e.g. submitted on another device)
    const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
    if (user() && state.posts.some(p => p.authorUid === user().uid && (p.timestampMs || 0) >= startOfDay.getTime())) {
      if (!hasSubmittedToday()) { markSubmittedToday(); render(); return; }
    }
    renderWall();
  }, (error) => {
    console.warn('sandbox wall load failed', error);
    state.cloudOk = false;
    renderWall();
  });
}

function renderWall() {
  const wall = document.getElementById('sandbox-wall');
  if (!wall || !state) return;
  const liked = likedSet();
  const posts = [...localPosts(), ...state.posts];
  const notice = state.cloudOk ? '' :
    `<p style="color:#d84315;">⚠️ 未能連接雲端作品牆，現只顯示本機作品。${window.__firebaseAuthError ? `（Firebase 登入失敗：${esc(window.__firebaseAuthError)}，請老師在 Firebase Console 啟用 Anonymous 登入）` : '（可能是 Firestore 安全規則未允許讀取 wall_9）'}</p>`;
  if (!posts.length) {
    wall.innerHTML = notice + '<p style="color:#888; text-align:center; padding:20px;">暫時未有同學作品，成為第一個吧！</p>';
    return;
  }
  wall.innerHTML = notice + posts.map(item => {
    const isAuthor = user() && user().uid === item.authorUid;
    const canEdit = isAuthor && item.docId && Date.now() - (item.timestampMs || 0) <= 300000;
    const canDelete = (isAuthor || isTeacher()) && item.docId;
    const alreadyLiked = item.docId && liked.has(item.docId);
    return `<div class="memo-item" style="border-left-color:#ff9800; margin-bottom:10px;">
      ${item.prompt ? `<div style="color:#888; font-size:0.85rem; margin-bottom:6px;">✍️ ${esc(item.prompt)}</div>` : ''}
      <p style="font-size:1.15rem; margin-bottom:8px;">${esc(item.text)}${item.teacherLiked ? ' <span style="background:#ffecb3; color:#d84315; padding:2px 6px; border-radius:12px; font-size:0.8rem; font-weight:bold;">👨‍🏫 老師讚好</span>' : ''}${item.localOnly ? ' <span style="color:#888; font-size:0.8rem;">（本機）</span>' : ''}</p>
      <div style="display:flex; justify-content:space-between; color:#888; font-size:0.9rem;">
        <span>✍️ ${esc(item.nameEmoji ? item.nameEmoji + ' ' : '')}${esc(item.name || '同學')}
          ${canEdit ? `<span style="cursor:pointer; margin-left:10px; color:#4facfe;" data-action="edit" data-id="${esc(item.docId)}">✏️修改</span>` : ''}
          ${canDelete ? `<span style="cursor:pointer; margin-left:10px; color:#dc3545;" data-action="delete" data-id="${esc(item.docId)}">🗑️刪除</span>` : ''}
        </span>
        ${item.docId ? `<button type="button" aria-label="${alreadyLiked ? '已讚好' : '讚好'}，目前 ${Number(item.likes || 0)} 個讚" ${alreadyLiked ? 'disabled' : ''} style="background:none; border:none; padding:0; font:inherit; color:inherit; cursor:${alreadyLiked ? 'default' : 'pointer'}; opacity:${alreadyLiked ? 0.5 : 1};" data-action="like" data-id="${esc(item.docId)}" data-author="${esc(item.authorUid || '')}">❤️ ${Number(item.likes || 0)}</button>` : ''}
      </div>
    </div>`;
  }).join('');
  wall.querySelectorAll('[data-action]').forEach(btn =>
    btn.addEventListener('click', () => wallAction(btn.dataset.action, btn.dataset.id, btn.dataset.author)));
}

async function wallAction(action, docId, authorUid) {
  const post = state.posts.find(p => p.docId === docId);
  if (!post) return;
  try {
    if (action === 'delete') {
      if (confirm('確定刪除嗎？')) await db.collection('wall_9').doc(docId).delete();
    } else if (action === 'edit') {
      const newText = prompt('修改改寫 (5分鐘內)：', post.text);
      if (newText && newText.trim() && newText.trim() !== post.text) {
        await db.collection('wall_9').doc(docId).update({ text: newText.trim() });
      }
    } else if (action === 'like') {
      if (likedSet().has(docId)) return;
      markLiked(docId);
      const postRef = db.collection('wall_9').doc(docId);
      const authorRef = db.collection('users').doc(authorUid);
      const inc = (n) => firebase.firestore.FieldValue.increment(n);
      if (isTeacher()) {
        await postRef.update({ teacherLiked: true });
        await authorRef.update({ score: inc(20), coins: inc(20) });
        alert('已送出「老師讚好」，作者 +20 分！');
      } else {
        await postRef.update({ likes: inc(1) });
        if (authorUid && authorUid !== user().uid) {
          await authorRef.update({ score: inc(2), coins: inc(2) });
        }
      }
    }
  } catch (e) {
    console.warn('sandbox wall action failed', e);
    alert('操作失敗，請稍後再試。');
  }
}

function feedback(html, ok) {
  const fb = document.getElementById('sandbox-feedback');
  if (!fb) return;
  fb.classList.remove('hidden');
  fb.className = `feedback ${ok ? 'success' : 'error'}`;
  fb.innerHTML = html;
}

async function submit() {
  if (!user()) return alert('請先登入！');
  const input = document.getElementById('sandbox-input');
  const text = input.value.trim();
  if (text.length < 10) return alert('請寫最少 10 字，讓改寫更完整！');
  const btn = document.getElementById('sandbox-submit');
  btn.disabled = true;
  const post = {
    name: isTeacher() ? `👑 ${user().displayName}` : user().displayName,
    nameEmoji: window.equippedEmoji || '',
    authorUid: user().uid,
    text,
    prompt: `${state.prompt.technique}：${state.prompt.task}`,
    likes: 0,
    teacherLiked: false,
    timestampMs: Date.now()
  };
  const firstToday = state.isDaily && !hasSubmittedToday();
  try {
    await db.collection('wall_9').add(post);
    if (firstToday) markSubmittedToday();
    input.value = '';
    if (firstToday && typeof window.addPoints === 'function') window.addPoints(15);
    feedback(firstToday
      ? '🎉 提交成功，+15 積分/金幣！觀摩區已解鎖。'
      : '🎉 提交成功！（今日挑戰積分已領取，練習提交不另計分）', true);
    render();
  } catch (e) {
    // Manual-login accounts may be rejected by Firestore rules:
    // keep the work locally so the student can still participate.
    console.warn('sandbox cloud submit failed, saving locally', e);
    saveLocalPost({ ...post, localOnly: true });
    if (firstToday) markSubmittedToday();
    input.value = '';
    if (firstToday && typeof window.addPoints === 'function') window.addPoints(15);
    feedback('🎉 提交成功（已保存在本機）！觀摩區已解鎖。', true);
    render();
  } finally {
    const b = document.getElementById('sandbox-submit');
    if (b) b.disabled = false;
  }
}

window.initSandbox = initSandbox;
window.setupSandbox = initSandbox;
export { initSandbox };
