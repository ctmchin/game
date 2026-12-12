// ========================================================
// MODULE: pet.js （靈獸進化圖鑑 100 級系統）
// ========================================================

const PREFIXES = ['見習', '尚學', '勤奮', '通達', '睿智', '超凡', '入聖', '登峰', '造極', '傳說'];
const NOUNS = ['書童', '墨客', '秀才', '舉人', '探花', '榜眼', '狀元', '大師', '宗師', '泰斗'];
const STAGES = [
  { from: 1, to: 9, emoji: '🌱', name: '文字幼苗' },
  { from: 10, to: 19, emoji: '🌿', name: '青葉靈芽' },
  { from: 20, to: 29, emoji: '📚', name: '書卷精靈' },
  { from: 30, to: 39, emoji: '✍️', name: '妙筆生花' },
  { from: 40, to: 49, emoji: '🖋️', name: '墨韻靈獸' },
  { from: 50, to: 59, emoji: '🦄', name: '獨角文獸' },
  { from: 60, to: 69, emoji: '🦅', name: '凌雲文鷹' },
  { from: 70, to: 79, emoji: '🎓', name: '博學鴻儒' },
  { from: 80, to: 89, emoji: '📜', name: '典籍守護者' },
  { from: 90, to: 99, emoji: '🐉', name: '中文神龍' },
  { from: 100, to: 100, emoji: '👑', name: '中文宇宙真神' }
];

function requiredScore(lv) {
  return 20 * Math.pow(Math.min(lv, 100) - 1, 2); // Lv.100 = 196,020
}

function titleOf(lv) {
  if (lv >= 100) return '🌟 中文宇宙真神';
  return PREFIXES[Math.floor((lv - 1) / 10)] + NOUNS[(lv - 1) % 10];
}

function stageOf(lv) {
  return STAGES.find(s => lv >= s.from && lv <= s.to) || STAGES[0];
}

function petInfo(score) {
  if (typeof window.getPetInfo === 'function') return window.getPetInfo(score);
  const lv = Math.min(100, Math.floor(Math.sqrt(Math.max(0, score) / 20)) + 1);
  if (lv >= 100) return { lv: 100, name: '🌟 中文宇宙真神', emoji: '👑', nextScore: 196020 };
  return { lv, name: titleOf(lv), emoji: stageOf(lv).emoji, nextScore: 20 * Math.pow(lv, 2) };
}

function initPet() {
  const el = document.getElementById('pet-container');
  if (!el) return;
  const isAdmin = window.currentUser && window.currentUser.role === 'teacher';
  const score = isAdmin ? 196020 : Number(window.userScore || 0);
  const pet = petInfo(score);
  const stage = stageOf(pet.lv);
  const currentReq = requiredScore(pet.lv);
  const nextReq = pet.lv >= 100 ? 196020 : requiredScore(pet.lv + 1);
  const remaining = Math.max(0, nextReq - score);
  const progress = pet.lv >= 100 ? 100
    : Math.min(100, Math.max(0, (score - currentReq) / (nextReq - currentReq) * 100));

  const stageCards = STAGES.map(s => {
    const unlocked = pet.lv >= s.from;
    const current = s === stage;
    return `<div class="pet-stage${current ? ' current' : ''}${unlocked ? '' : ' locked'}">
      <div style="font-size:2.6rem;">${unlocked ? s.emoji : '❓'}</div>
      <strong>${unlocked ? s.name : '未解鎖'}</strong>
      <small>Lv.${s.from}${s.to > s.from ? '–' + s.to : ''} · ${requiredScore(s.from).toLocaleString()} 分</small>
      ${current ? '<span class="pet-current-badge">目前形態</span>' : ''}
    </div>`;
  }).join('');

  const rows = Array.from({ length: 100 }, (_, i) => i + 1).map(lv => {
    const req = requiredScore(lv);
    const status = lv === pet.lv ? '⭐ 目前' : score >= req ? '✅ 已達成' : '🔒';
    return `<tr${lv === pet.lv ? ' style="background:#e3f2fd; font-weight:bold;"' : ''}>
      <td>Lv.${lv}</td><td>${stageOf(lv).emoji} ${titleOf(lv)}</td>
      <td>${req.toLocaleString()}</td><td>${status}</td></tr>`;
  }).join('');

  el.innerHTML = `
    <div id="big-pet-emoji" style="font-size:6rem; margin:10px 0;">${pet.emoji}</div>
    <h2 id="big-pet-name" style="color:#1976d2; margin-bottom:8px;">${pet.name} (Lv.${pet.lv})</h2>
    <p style="color:#888; margin-bottom:15px;">進化形態：${stage.emoji} ${stage.name}${isAdmin ? '（老師帳號）' : ''}</p>
    <p style="color:#555; font-weight:bold;">總積分：<span style="color:#1976d2;">${isAdmin ? '∞' : score.toLocaleString()}</span>
      ${pet.lv >= 100 ? '· 已達最高等級！' : `· 🔥 距離 Lv.${pet.lv + 1} 還差：<span id="next-level-req" style="color:#d32f2f;">${remaining.toLocaleString()}</span> 積分`}</p>
    <div class="boss-hpbar" style="max-width:520px;"><div class="boss-hpfill" style="width:${progress}%; background:linear-gradient(90deg,#43a047,#8bc34a);"></div></div>
    <p style="color:#888; font-size:0.9rem;">${pet.lv >= 100 ? '👑 滿級' : `Lv.${pet.lv} 進度 ${Math.floor(progress)}%（${score.toLocaleString()} / ${nextReq.toLocaleString()}）`}</p>
    <hr style="margin:25px 0; border:0; border-top:1px solid #eee;">
    <h4 style="color:#555; margin-bottom:15px; text-align:left;">🧬 進化圖鑑（11 個形態）</h4>
    <div class="pet-stages">${stageCards}</div>
    <h4 style="color:#555; margin:25px 0 15px; text-align:left;">📖 1–100 級所需積分對照表</h4>
    <div style="max-height:360px; overflow-y:auto; background:#f9f9f9; border-radius:8px; border:1px solid #ddd; text-align:left;">
      <table class="leaderboard" id="level-table">
        <tr><th style="background:#eee;">等級</th><th style="background:#eee;">稱號</th><th style="background:#eee;">所需總積分</th><th style="background:#eee;">狀態</th></tr>
        <tbody id="level-table-body">${rows}</tbody>
      </table>
    </div>`;
  const currentRow = el.querySelector('#level-table-body tr[style]');
  if (currentRow) currentRow.scrollIntoView({ block: 'center' });
}

window.initPet = initPet;
window.renderLevelTable = initPet;
export { initPet };
