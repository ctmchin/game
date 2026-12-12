// ========================================================
// MODULE: match-game.js （古今譯配對）
// 左邊古詞、右邊今譯，逐一配對；每局 10 組
// ========================================================

import { matchPairs } from '../data/match-pairs.js';

const ROUND_SIZE = 10;
let state = null;
let roundId = 0;

function esc(s = '') {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// 每局抽 10 組，古詞與今譯都不重複，避免出現兩個相同答案
function pickRound() {
  const picked = [];
  const usedAncient = new Set();
  const usedModern = new Set();
  for (const pair of shuffle(matchPairs)) {
    if (usedAncient.has(pair.ancient) || usedModern.has(pair.modern)) continue;
    picked.push(pair);
    usedAncient.add(pair.ancient);
    usedModern.add(pair.modern);
    if (picked.length === ROUND_SIZE) break;
  }
  return picked;
}

function container() { return document.getElementById('match-game-container'); }

function startRound() {
  roundId++;
  const pairs = pickRound();
  state = {
    pairs,
    left: shuffle(pairs),
    right: shuffle(pairs),
    selected: null,      // { side: 'ancient' | 'modern', pair }
    matched: new Set(),  // ancient strings already matched
    mistakes: 0,
    finished: false
  };
  render();
}

function statusText() {
  if (state.finished) return `🏁 完成！答錯 ${state.mistakes} 次`;
  return `已配對 ${state.matched.size} / ${state.pairs.length} · 答錯 ${state.mistakes} 次`;
}

function render() {
  const el = container(); if (!el || !state) return;
  const btn = (side, pair) => {
    const done = state.matched.has(pair.ancient);
    const selected = state.selected && state.selected.side === side &&
      state.selected.pair.ancient === pair.ancient;
    return `<button class="btn-match${done ? ' matched' : ''}${selected ? ' selected' : ''}"
      data-side="${side}" data-ancient="${esc(pair.ancient)}" ${done ? 'disabled' : ''}>${esc(side === 'ancient' ? pair.ancient : pair.modern)}</button>`;
  };
  el.innerHTML = `
    <p style="font-size:1.1rem; line-height:1.8;">點選左邊的古詞，再點選右邊對應的今譯（也可以先點右邊）。配對全部 ${state.pairs.length} 組即可過關。</p>
    <div class="reading-progress" id="match-status">${statusText()}</div>
    <div class="match-board">
      <div class="match-column"><h4>古詞</h4>${state.left.map(p => btn('ancient', p)).join('')}</div>
      <div class="match-column"><h4>今譯</h4>${state.right.map(p => btn('modern', p)).join('')}</div>
    </div>
    <div class="feedback hidden" id="match-feedback"></div>
    <button class="btn-primary" id="match-restart" style="width:100%; margin-top:20px;">🔄 換一局（重新抽題）</button>`;
  el.querySelectorAll('.btn-match').forEach(b =>
    b.addEventListener('click', () => pick(b.dataset.side, b.dataset.ancient, b)));
  el.querySelector('#match-restart').addEventListener('click', startRound);
}

function pick(side, ancient, btn) {
  if (!state || state.finished || state.matched.has(ancient)) return;
  const pair = state.pairs.find(p => p.ancient === ancient);
  if (!pair) return;

  // 未選任何一邊，或點了同一邊：改選這一格（再點一次取消）
  if (!state.selected || state.selected.side === side) {
    const same = state.selected && state.selected.side === side &&
      state.selected.pair.ancient === ancient;
    state.selected = same ? null : { side, pair };
    render();
    return;
  }

  // 已選另一邊：檢查是否配對
  if (state.selected.pair.ancient === ancient) {
    state.matched.add(ancient);
    state.selected = null;
    if (state.matched.size === state.pairs.length) finish();
    else render();
  } else {
    state.mistakes++;
    btn.classList.add('wrong');
    const status = document.getElementById('match-status');
    if (status) status.textContent = statusText();
    const thisRound = roundId;
    setTimeout(() => { if (roundId === thisRound) { state.selected = null; render(); } }, 700);
  }
}

function finish() {
  state.finished = true;
  const points = Math.max(10, 30 - state.mistakes * 2);
  if (typeof window.addPoints === 'function') window.addPoints(points);
  render();
  const fb = document.getElementById('match-feedback');
  if (fb) {
    fb.classList.remove('hidden');
    fb.className = 'feedback success';
    fb.innerHTML = `🎉 成功配對全部 ${state.pairs.length} 組！答錯 ${state.mistakes} 次，獲得 ${points} 積分/金幣！
      <br><br><button class="btn-primary" id="match-next">下一局 ➔</button>`;
    fb.querySelector('#match-next').addEventListener('click', startRound);
  }
}

function initMatchGame() { if (!state) startRound(); }
window.initMatchGame = initMatchGame;

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(initMatchGame, 50));
}

export { initMatchGame };
