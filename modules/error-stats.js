// ========================================================
// MODULE: error-stats.js （常錯題目排行榜）
// 答錯時把題目記入 Firestore error_stats 集合，教師後台
// （modules/admin.js）按 count 排序讀取，顯示欄位為 q
// （題目文字，渲染時已跳脫）與 count。此處寫入相同欄位
// 名稱，另加 lastSeen。文件 ID 為題目文字的穩定雜湊，
// 同一題在不同模式答錯會累計在同一文件。
//
// 手動帳號（stu01-stu10）在 Anonymous 登入未啟用時寫入會
// 被 Firestore 拒絕：一律靜默失敗，永不阻擋或拋錯。
// ========================================================

// FNV-1a + djb2 雙雜湊，避免單一 32-bit 雜湊碰撞把兩條
// 不同題目併成一條紀錄。
export function hashQuestion(text) {
  const s = String(text || '');
  let fnv = 0x811c9dc5;
  let djb = 5381;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    fnv ^= c;
    fnv = Math.imul(fnv, 0x01000193) >>> 0;
    djb = (Math.imul(djb, 33) ^ c) >>> 0;
  }
  return 'q_' + fnv.toString(16).padStart(8, '0') + djb.toString(16).padStart(8, '0');
}

export function recordWrongAnswer(questionText) {
  try {
    const q = String(questionText || '').trim();
    if (!q) return;
    const db = (typeof window !== 'undefined' && window.db) || globalThis.db;
    const fv = (typeof window !== 'undefined' && window.firebase && window.firebase.firestore)
      ? window.firebase.firestore.FieldValue
      : (globalThis.firebase && globalThis.firebase.firestore
          ? globalThis.firebase.firestore.FieldValue : null);
    if (!db || !fv || typeof fv.increment !== 'function') return;
    const write = db.collection('error_stats').doc(hashQuestion(q)).set({
      q: q.slice(0, 500),
      count: fv.increment(1),
      lastSeen: Date.now()
    }, { merge: true });
    if (write && typeof write.catch === 'function') write.catch(() => {});
  } catch (e) { /* never block answering on stats */ }
}

if (typeof window !== 'undefined') window.recordWrongAnswer = recordWrongAnswer;
