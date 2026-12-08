/**
 * 取引データの集計と「集計範囲（何を・どこを・いつの分を集計したか）」の算出。
 * fetch-reinfolib.mjs（集計）と generate-areas.mjs（表示）の両方から使う。
 * 期間・市区町村・種類は、取得リクエストの条件ではなく、集計した取引そのものから算出する。
 */

// "2024年第3四半期" → 20243（新しいほど大きい）。読めなければ 0
export function periodToNum(s) {
  const m = String(s || "").match(/(\d+)年第([1-4])四半期/);
  return m ? Number(m[1]) * 10 + Number(m[2]) : 0;
}

// 20243 → "2024年第3四半期"
export function numToPeriod(n) {
  return `${Math.floor(n / 10)}年第${n % 10}四半期`;
}

// 取引の時期の最小〜最大。読める時期が1件も無ければ null（推測で埋めない）
export function periodRange(records) {
  let min = Infinity, max = -Infinity;
  for (const r of records || []) {
    const n = periodToNum(r.Period);
    if (!n) continue;
    if (n < min) min = n;
    if (n > max) max = n;
  }
  if (!Number.isFinite(min)) return null;
  return { start: numToPeriod(min), end: numToPeriod(max) };
}

// 価格が入っている取引だけ
export function pricedRecords(records) {
  return (records || []).filter((r) => {
    const p = Number(r.TradePrice);
    return Number.isFinite(p) && p > 0;
  });
}

function percentile(sorted, p) {
  if (sorted.length === 0) return null;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] * (hi - idx) + sorted[hi] * (idx - lo);
}

// 値ごとの件数（多い順）
function countBy(records, key) {
  const m = new Map();
  for (const r of records) {
    const v = r[key];
    if (!v) continue;
    m.set(v, (m.get(v) || 0) + 1);
  }
  return Object.fromEntries([...m].sort((a, b) => b[1] - a[1]));
}

/**
 * 価格の集計＋集計範囲。価格のある取引が0件なら null。
 * meta: { request_period, fetched_at } は参考情報として残す（表示の期間には使わない）
 */
export function summarize(records, meta = {}) {
  const priced = pricedRecords(records);
  if (priced.length === 0) return null;
  const sorted = priced.map((r) => Number(r.TradePrice)).sort((a, b) => a - b);
  const range = periodRange(priced);
  return {
    count: sorted.length,
    low: Math.round(percentile(sorted, 0.10)),
    high: Math.round(percentile(sorted, 0.90)),
    median: Math.round(percentile(sorted, 0.50)),
    period_start: range ? range.start : null,
    period_end: range ? range.end : null,
    municipalities: countBy(priced, "Municipality"),
    types: countBy(priced, "Type"),
    request_period: meta.request_period || null,
    fetched_at: meta.fetched_at || null,
  };
}

/* ---------- 表示用 ---------- */

// cities.json の1都市 → "千葉市（6区）" のような収集範囲の名前
export function scopeLabel(city) {
  const n = String(city.wards || "").split(",").filter(Boolean).length;
  return n > 1 && !city.name.endsWith("区") ? `${city.name}（${n}区）` : city.name;
}

/**
 * ページに出す集計範囲。
 *   stats: transactions-stats.json の1項目（無ければ null）
 *   file:  data/transactions/*.json（無ければ null）
 *   scopeCities: このページのデータを取得した cities.json の都市
 * 分からない項目は null のまま返す（推測しない）。
 */
export function describeCoverage({ stats, file, scopeCities }) {
  if (!stats) return null;

  // 市区町村：集計データに記録があればそれ、無ければ取得した都市（cities.json）
  const municipalities = stats.municipalities && Object.keys(stats.municipalities).length
    ? Object.keys(stats.municipalities).join("・")
    : (scopeCities || []).map(scopeLabel).join("・") || null;

  // 物件の種類：記録があれば件数つき、無ければ「絞り込みなしで合算」（取得処理に種類の絞り込みが無いため）
  const types = stats.types && Object.keys(stats.types).length
    ? Object.entries(stats.types).map(([t, n]) => `${t} ${n.toLocaleString()}件`).join("・")
    : "種類で絞り込まず全取引を合算（土地のみ・土地と建物・中古マンション等・農地・林地などを含む）";

  // 取引時期：集計データに記録があればそれ。無ければ保存済みの取引から最新四半期だけ
  let period = null;
  if (stats.period_start && stats.period_end) {
    period = `${stats.period_start}〜${stats.period_end}`;
  } else {
    const r = periodRange(file && file.records);
    if (r) period = `最新 ${r.end}（開始の四半期は未記録）`;
  }

  const fetchedRaw = stats.fetched_at || (file && file.fetched_at) || null;
  const fetched = fetchedRaw ? String(fetchedRaw).slice(0, 10) : null;

  return {
    municipalities,
    types,
    period,
    count: Number.isFinite(stats.count) ? stats.count : null,
    fetched,
  };
}
