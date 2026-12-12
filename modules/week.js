// ========================================================
// MODULE: week.js （本週積分週別）
// 本週積分以 ISO 週（星期一為一週之始）為單位，週別
// 識別碼如 "2026-W50"，按本地日期計算。profile 的
// weeklyWeek 與今週不同（包括舊資料未有此欄位），
// weeklyScore 一律視為上週分數，重置為 0，不可被
// 登入合併「復活」。
// ========================================================

export function currentWeekId(date = new Date()) {
  // ISO 8601 week date, from the local calendar date.
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7; // Mon=1 .. Sun=7
  d.setUTCDate(d.getUTCDate() + 4 - day); // shift to this week's Thursday
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

// A profile's weekly score only counts if it was earned this week.
export function effectiveWeeklyScore(profile, weekId = currentWeekId()) {
  if (!profile || profile.weeklyWeek !== weekId) return 0;
  return Number(profile.weeklyScore || 0);
}

// Login merge: take the higher of cloud/local, but only from
// records stamped with the current week; stale records give 0.
export function mergeWeeklyScore(cloud, stored, date = new Date()) {
  const weeklyWeek = currentWeekId(date);
  return {
    weeklyWeek,
    weeklyScore: Math.max(
      effectiveWeeklyScore(cloud, weeklyWeek),
      effectiveWeeklyScore(stored, weeklyWeek)
    )
  };
}
