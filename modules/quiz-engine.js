// ========================================================
// MODULE: quiz-engine.js (cleaned & robust + 選項隨機+解析對應版)
// ========================================================

import * as allData from '../data/index.js';
import { recordWrongAnswer } from './error-stats.js';

// ========== 隨機打亂 + 解析標籤同步工具 ==========
// 日期種子隨機器：保證同一天的亂數結果完全一致
function seededRandom(seed) {
  let s = seed;
  return function () {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

// 同步解析裡的 A/B/C/D 標籤與新選項順序
// 解析中的選項標籤有多種寫法，例如「A 句」、「✅ A。」、「【A】」
// 「【B/C/D】」、「A 和 D」、「故選 A」和「選項B」，全部都要跟隨
// 選項的新位置，否則會出現「正確答案是 B，解析卻說 A」的矛盾。
function syncExplanationLabels(question, shuffledArr) {
  const newLabelByOriginalIndex = [];
  shuffledArr.forEach((item, newIdx) => {
    newLabelByOriginalIndex[item.originalIndex] = String.fromCharCode(65 + newIdx);
  });

  // 只替換獨立出現的 A-D（前後都不是英文字母），避免改動
  // AI、App、DSE、Instagram 等英文詞語裡的字母。
  // 一次過用對照表替換，不會出現 A→B 後又被改成 C 的連環誤改。
  return String(question.explanation || '').replace(
    /(^|[^A-Za-z])([A-D])(?![A-Za-z])/g,
    (match, prefix, oldLabel) =>
      prefix + (newLabelByOriginalIndex[oldLabel.charCodeAt(0) - 65] || oldLabel)
  );
}

// 每日固定打亂選項（同一天結果相同）+ 同步解析
function shuffleQuestionDaily(question, daySeed) {
  const random = seededRandom(daySeed);
  // 移除選項裡寫死的 A. / B. / C. / D. 前綴
  const optionsClean = question.options.map(opt => opt.replace(/^[A-D]\.\s*/, ''));
  // 標記每個選項的原索引與是否為正解
  const optionsWithFlag = optionsClean.map((text, idx) => ({
    text,
    isCorrect: idx === question.correctIndex,
    originalIndex: idx
  }));

  // 用當天種子打亂
  const arr = [...optionsWithFlag];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }

  // 返回新題目：選項、正確索引、解析標籤全部同步更新
  return {
    ...question,
    options: arr.map(item => item.text),
    correctIndex: arr.findIndex(item => item.isCorrect),
    explanation: syncExplanationLabels(question, arr)
  };
}

// 完全隨機打亂選項（給無限模式用）+ 同步解析
function shuffleQuestion(question) {
  const optionsClean = question.options.map(opt => opt.replace(/^[A-D]\.\s*/, ''));
  const optionsWithFlag = optionsClean.map((text, idx) => ({
    text,
    isCorrect: idx === question.correctIndex,
    originalIndex: idx
  }));

  const arr = [...optionsWithFlag];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }

  return {
    ...question,
    options: arr.map(item => item.text),
    correctIndex: arr.findIndex(item => item.isCorrect),
    explanation: syncExplanationLabels(question, arr)
  };
}
// ========== 工具結束 ==========

function getDaysSinceSept1() {
  const now = new Date();
  let currentYear = now.getFullYear();
  if (now.getMonth() < 8) currentYear--;
  const sept1 = new Date(currentYear, 8, 1);
  return Math.floor(Math.abs(now - sept1) / 86400000);
}

// ========== 每日一題完成紀錄（防刷新刷分） ==========
// 每位用戶、每條每日題一條紀錄，key 不含日期、每日覆寫，
// 紀錄內的 dayIndex 與題目選擇用同一邏輯，兩者同步換日，
// 舊紀錄不會累積。刷新後 renderDailyQuiz 會讀到紀錄並
// 直接顯示已完成狀態，不再派分。
function dailyUid() {
  return (window.currentUser && window.currentUser.uid) ? window.currentUser.uid : 'guest';
}
function dailyRecordKey(containerId) {
  return `daily_quiz_${dailyUid()}_${containerId}`;
}
function getDailyRecord(containerId, dayIndex) {
  try {
    const rec = JSON.parse(localStorage.getItem(dailyRecordKey(containerId)) || 'null');
    if (rec && rec.dayIndex === dayIndex) return rec;
  } catch (e) { /* ignore */ }
  return null;
}
// 回傳 true = 今次是首次完成（可派分）；false = 今日已答過
function recordDailyCompletion(containerId, dayIndex, chosenIndex, correct) {
  if (getDailyRecord(containerId, dayIndex)) return false;
  try {
    localStorage.setItem(dailyRecordKey(containerId),
      JSON.stringify({ dayIndex, chosenIndex, correct: !!correct }));
  } catch (e) { /* ignore */ }
  return true;
}

function htmlEscape(s = '') {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// 解析原文含有 <b>、<br> 和換行，顯示時要還原成真正的排版，
// 不要把標籤原字顯示給學生；其他 HTML 一律跳脫，避免注入。
function formatExplanationHtml(s = '') {
  return htmlEscape(s)
    .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
    .replace(/&lt;(\/?)(b|strong|i|em|u)&gt;/gi, '<$1$2>')
    .replace(/\r?\n/g, '<br>');
}

function encodeAttr(s = '') {
  return encodeURIComponent(String(s));
}

function decodeAttr(s = '') {
  try { return decodeURIComponent(s); } catch(e) { return String(s); }
}

function buildOptionsHtml(q, type, isInfinite, containerId = '', dayIndex = '') {
  if (!q || !Array.isArray(q.options)) return '';
  const correctIndex = Number(q.correctIndex ?? q.correct ?? 0);
  const expl = encodeAttr(q.explanation || '');
  const questionText = encodeAttr(q.question || q.ancient || '');
  return q.options.map((opt, i) => {
    const optText = htmlEscape(opt);
    // 動態加上 A. / B. / C. / D. 前綴
    const label = String.fromCharCode(65 + i);
    return `<button class="btn-option" data-idx="${i}" data-correct="${correctIndex}" data-expl="${expl}" data-type="${htmlEscape(type)}" data-infinite="${isInfinite ? '1' : '0'}" data-question="${questionText}" data-container="${htmlEscape(containerId)}" data-day="${dayIndex}">${label}. ${optText}</button>`;
  }).join('');
}

function attachOptionHandlers(container) {
  if (!container) return;
  const options = container.querySelectorAll('.btn-option');
  options.forEach(btn => {
    btn.replaceWith(btn.cloneNode(true));
  });
  container.querySelectorAll('.btn-option').forEach(btn => {
    btn.addEventListener('click', () => {
      const clickedIndex = Number(btn.getAttribute('data-idx'));
      const correctIndex = Number(btn.getAttribute('data-correct'));
      const explanation = decodeAttr(btn.getAttribute('data-expl') || '');
      const type = btn.getAttribute('data-type') || 'normal';
      const isInfinite = btn.getAttribute('data-infinite') === '1';
      const questionText = decodeAttr(btn.getAttribute('data-question') || '');
      if (typeof window.checkStaticAnswer === 'function') {
        window.checkStaticAnswer(btn, clickedIndex, correctIndex, explanation, type, isInfinite, questionText);
      }
    });
  });
}

function buildCompletedOptionsHtml(q, record) {
  const correctIndex = Number(q.correctIndex ?? q.correct ?? 0);
  return q.options.map((opt, i) => {
    const label = String.fromCharCode(65 + i);
    let style = '';
    if (i === correctIndex) style = 'background-color:#d4edda;border-color:#28a745;border-width:2px;';
    else if (i === record.chosenIndex) style = 'background-color:#f8d7da;border-color:#dc3545;';
    return `<button class="btn-option" disabled style="${style}">${label}. ${htmlEscape(opt)}</button>`;
  }).join('');
}

function renderDailyQuiz(containerId, dataArray, type = 'normal', isMeme = false) {
  const container = document.getElementById(containerId);
  if (!container) return;
  if (!dataArray || dataArray.length === 0) {
    container.innerHTML = `<div class="card"><p class="question">⏳ 題庫準備中...</p></div>`;
    return;
  }
  const dayIndex = getDaysSinceSept1();
  const questionIndex = dayIndex % dataArray.length;
  const rawQ = dataArray[questionIndex];
  const q = shuffleQuestionDaily(rawQ, dayIndex);

  const memeHtml = isMeme && q && q.emoji ? `<div style="font-size: 4rem; text-align: center; margin-bottom: 10px;">${htmlEscape(q.emoji)}</div>` : '';
  const questionText = htmlEscape(q.question || q.ancient || '');

  // 今日已答過：顯示已完成狀態（正確答案標示、解析），不可再答、無分派
  const record = getDailyRecord(containerId, dayIndex);
  if (record) {
    const correctIndex = Number(q.correctIndex ?? q.correct ?? 0);
    const resultLine = record.correct
      ? '🎉 你今日答對了！'
      : `❌ 你今日答錯了，✅ 正確答案是 <strong>${String.fromCharCode(65 + correctIndex)}</strong>。`;
    container.innerHTML = `<div class="card" style="margin-bottom:20px;">${memeHtml}<p class="question"><strong>📅 今日挑戰：</strong>${questionText}</p><div class="options">${buildCompletedOptionsHtml(q, record)}</div><div class="feedback ${record.correct ? 'success' : 'error'}">${resultLine}<br><br>💡 解析：${formatExplanationHtml(q.explanation || '')}<br><br><div style="padding:15px; background:#e3f2fd; color:#0d47a1; border-radius:8px; display:inline-block;">✅ 今日已完成，明天再來挑戰！</div></div></div>`;
    return;
  }

  const optionsHtml = buildOptionsHtml(q, type, false, containerId, dayIndex);
  container.innerHTML = `<div class="card" style="margin-bottom:20px;">${memeHtml}<p class="question"><strong>📅 今日挑戰：</strong>${questionText}</p><div class="options">${optionsHtml}</div><div class="feedback hidden"></div></div>`;
  attachOptionHandlers(container);
}

function renderInfiniteQuiz(containerId, dataArray, type = 'normal', isMeme = false) {
  const container = document.getElementById(containerId); if (!container) return;
  if (!dataArray || dataArray.length === 0) {
    container.innerHTML = `<div class="card"><p class="question">⏳ 題庫準備中...</p></div>`;
    return;
  }
  const qIndex = Math.floor(Math.random() * dataArray.length);
  // 取出題目後隨機打亂 + 同步解析
  const rawQ = dataArray[qIndex];
  const q = shuffleQuestion(rawQ);

  const memeHtml = isMeme && q && q.emoji ? `<div style="font-size: 4rem; text-align: center; margin-bottom: 10px;">${htmlEscape(q.emoji)}</div>` : '';
  const optionsHtml = buildOptionsHtml(q, type, true, containerId);
  const questionText = htmlEscape(q.question || q.ancient || '');
  container.innerHTML = `<div class="card" style="margin-bottom:20px;">${memeHtml}<p class="question">${questionText}</p><div class="options">${optionsHtml}</div><div class="feedback hidden"></div></div>`;
  attachOptionHandlers(container);
}

window.checkStaticAnswer = function(btn, clickedIndex, correctIndex, explanation = '', type = 'normal', isInfinite = false, questionText = '') {
  try {
    const parent = btn.parentElement; if(!parent) return;
    const feedback = parent.nextElementSibling;
    const allButtons = parent.querySelectorAll('.btn-option');
    allButtons.forEach(b => b.disabled = true);
    if (feedback) feedback.classList.remove('hidden');

    const labelText = (type === 'suggested') ? '💡 建議答案' : '✅ 正確答案';
    const nextContainer = btn.getAttribute('data-container') || '';
    const nextBtnHtml = isInfinite ? `<br><br><button class="btn-primary" onclick="window.renderNextQuiz('${nextContainer}')">做下一題 ➔</button>` : `<br><br><div style="padding:15px; background:#e3f2fd; color:#0d47a1; border-radius:8px; display:inline-block;">✅ 今日已完成，明天再來挑戰！</div>`;

    // 每日一題：先記錄完成，先到先得；今日已答過就不再派分
    // （防刷新重答、連按）。無限模式不受影響。
    let dailyFirstCompletion = true;
    if (!isInfinite) {
      const containerId = btn.getAttribute('data-container') || '';
      const dayAttr = btn.getAttribute('data-day');
      const dayIndex = (dayAttr === null || dayAttr === '') ? getDaysSinceSept1() : Number(dayAttr);
      if (containerId) {
        dailyFirstCompletion = recordDailyCompletion(containerId, dayIndex, clickedIndex, clickedIndex === correctIndex);
      }
    }

    if (clickedIndex === correctIndex) {
      btn.style.backgroundColor = '#d4edda';
      btn.style.borderColor = '#28a745';
      if (feedback) {
        feedback.className = 'feedback success';
        feedback.innerHTML = `🎉 選擇極佳！<br><br>💡 解析：${formatExplanationHtml(explanation)}<br><br>${dailyFirstCompletion ? '🌟 獲得 20 積分/金幣！' : '✅ 今日已完成，不再派分。'}${nextBtnHtml}`;
      }
      if (dailyFirstCompletion && typeof window.addPoints === 'function') window.addPoints(20);
    } else {
      if (typeof window.recordReviewWrong === 'function') {
        const sourceBySection = {'feature-1':'成語大挑戰','feature-2a':'語病通緝令','feature-2b':'錯別字偵探','feature-3':'古人表情包','feature-6':'古今異義找碴','feature-16':'題目立意偵探','feature-17':'記描抒取材判斷','feature-18':'議論文邏輯大法官'};
        const sectionEl = btn.closest ? btn.closest('section') : null;
        try { window.recordReviewWrong({question: questionText, options: Array.from(allButtons).map(b => b.textContent.replace(/^[A-D]\.\s*/, '')), correctIndex: Number(correctIndex), explanation, source: sourceBySection[sectionEl ? sectionEl.id : ''] || '每日／無限練習'}); } catch (e) { /* 統計失敗不可阻擋解析與下一題顯示 */ }
      } else recordWrongAnswer(questionText);
      btn.style.backgroundColor = '#f8d7da';
      btn.style.borderColor = '#dc3545';
      const correctBtn = Array.from(allButtons).find(b => Number(b.getAttribute('data-idx')) === Number(correctIndex));
      if (correctBtn) {
        correctBtn.style.backgroundColor = '#d4edda';
        correctBtn.style.borderColor = '#28a745';
        correctBtn.style.borderWidth = '2px';
      }
      if (feedback) {
        feedback.className = 'feedback error';
        feedback.innerHTML = `❌ 稍嫌遜色！${labelText}是 <strong>${String.fromCharCode(65 + Number(correctIndex))}</strong>。<br><br>💡 解析：${formatExplanationHtml(explanation)}${nextBtnHtml}`;
      }
    }

    if (!isInfinite) {
      const optContainer = parent.querySelector('.options');
      if (optContainer) optContainer.style.display = 'none';
    }
  } catch (e) {
    console.warn('checkStaticAnswer error', e);
  }
};

const INFINITE_BANKS = {
  'quiz-container-3': () => [allData.memeData, 'normal', true],
  'quiz-container-6': () => [allData.ancientModernData, 'normal', false],
  'quiz-container-16': () => [allData.themeData, 'suggested', false],
  'quiz-container-17': () => [allData.materialData, 'suggested', false],
  'quiz-container-18': () => [allData.logicData, 'suggested', false]
};
// 下一題只重繪自己所屬容器：以前按下一題會重繪全部 8 個
// 容器並共用一個 try/catch，任何一題資料出錯都會凍結
// 排在後面的版區，令下一題按鈕看似無反應。
export function renderNextQuiz(containerId) {
  const make = INFINITE_BANKS[containerId];
  if (!make) { renderQuizzes(); return; }
  const [data, type, isMeme] = make();
  if (data) renderInfiniteQuiz(containerId, data, type, isMeme);
}
if (typeof window !== 'undefined') window.renderNextQuiz = renderNextQuiz;

export function renderQuizzes() {
  const jobs = [
    () => renderDailyQuiz('quiz-container-1', allData.idiomsData, 'normal'),
    () => renderDailyQuiz('quiz-container-2a', allData.grammarData, 'normal'),
    () => renderDailyQuiz('quiz-container-2b', allData.typoData, 'normal'),
    ...Object.keys(INFINITE_BANKS).map(id => () => renderNextQuiz(id))
  ];
  // 每個容器獨立 try/catch：一區出錯不拖累其他版區
  jobs.forEach(job => {
    try { job(); } catch (e) { console.warn('renderQuizzes error', e); }
  });
}

export default { renderQuizzes };
