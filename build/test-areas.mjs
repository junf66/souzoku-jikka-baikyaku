// 地域ページの相場表示テスト:  node --test build/test-areas.mjs
// 先に node build/generate-areas.mjs で areas/ を生成しておくこと
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { summarize, periodRange, describeCoverage, scopeLabel } from "./lib-coverage.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf-8");
const json = (p) => JSON.parse(read(p));

/* ---------- 集計ロジック ---------- */

test("期間・市区町村・種類は取引データそのものから算出する", () => {
  const recs = [
    { Period: "2024年第2四半期", TradePrice: "1000", Municipality: "A区", Type: "宅地(土地)" },
    { Period: "2025年第4四半期", TradePrice: "3000", Municipality: "B区", Type: "中古マンション等" },
    { Period: "2025年第1四半期", TradePrice: "2000", Municipality: "A区", Type: "宅地(土地)" },
    { Period: "2026年第1四半期", TradePrice: "", Municipality: "C区", Type: "林地" }, // 価格なし→集計外
  ];
  const s = summarize(recs, { request_period: "2024年〜2026年", fetched_at: "2026-05-08T00:00:00Z" });
  assert.equal(s.count, 3);
  assert.equal(s.period_start, "2024年第2四半期");
  assert.equal(s.period_end, "2025年第4四半期"); // リクエストの「2026年」ではない
  assert.deepEqual(s.municipalities, { "A区": 2, "B区": 1 });
  assert.deepEqual(s.types, { "宅地(土地)": 2, "中古マンション等": 1 });
  assert.equal(s.median, 2000);
});

test("データが空なら期間も相場も埋めない", () => {
  assert.equal(summarize([]), null);
  assert.equal(summarize([{ Period: "2025年第1四半期", TradePrice: "" }]), null);
  assert.equal(periodRange([]), null);
  assert.equal(describeCoverage({ stats: null, file: null, scopeCities: [] }), null);
  // 期間の記録が無い古い集計＋取引ファイルなし → 期間は null（推測しない）
  const cov = describeCoverage({ stats: { count: 10 }, file: null, scopeCities: [] });
  assert.equal(cov.period, null);
  assert.equal(cov.municipalities, null);
});

test("収集範囲の名前", () => {
  assert.equal(scopeLabel({ name: "千葉市", wards: "12101,12102,12103,12104,12105,12106" }), "千葉市（6区）");
  assert.equal(scopeLabel({ name: "東京23区", wards: "13101,13102" }), "東京23区");
  assert.equal(scopeLabel({ name: "青森市" }), "青森市");
});

/* ---------- 生成されたページ ---------- */

function areaPages(dir = "areas", out = []) {
  for (const name of readdirSync(join(ROOT, dir))) {
    const p = `${dir}/${name}`;
    if (statSync(join(ROOT, p)).isDirectory()) areaPages(p, out);
    else if (name === "index.html") out.push(p);
  }
  return out;
}
const pages = areaPages();

test("地域ページは60枚", () => assert.equal(pages.length, 60));

test("JSONリンクの件数はファイルの実件数と一致し、「全件」と書かない", () => {
  for (const p of pages) {
    const html = read(p);
    assert.ok(!html.includes("全件JSON"), p);
    const m = html.match(/href="\/(data\/transactions\/[^"]+\.json)" download>最新([\d,]+)件のJSONをダウンロード/);
    if (!m) continue; // 取引データが無いページはリンク自体が無い
    const n = Number(m[2].replace(/,/g, ""));
    assert.equal(n, json(m[1]).records.length, p);
  }
});

test("相場のそばに集計範囲を出し、取得リクエストの期間は出さない", () => {
  for (const p of pages) {
    const html = read(p);
    if (!html.includes("stats-scope")) continue;
    for (const label of ["集計した市区町村", "対象物件の種類", "取引時期", "価格集計に使った件数", "データ取得日"]) {
      assert.ok(html.includes(`<dt>${label}</dt>`), `${p}: ${label}`);
    }
    assert.ok(!/対象期間：\d{4}年〜\d{4}年/.test(html), p);
    assert.ok(!html.includes("売却参考相場"), p);
  }
});

test("千葉県：千葉市6区のみ、最新は元データの最新四半期", () => {
  const html = read("areas/chiba/index.html");
  assert.match(html, /千葉県全体ではなく、千葉市（6区）の取引だけを集計/);
  assert.match(html, /<dt>集計した市区町村<\/dt><dd>千葉市（6区）<\/dd>/);
  const latest = periodRange(json("data/transactions/pref-12.json").records).end;
  assert.equal(latest, "2025年第4四半期");
  assert.match(html, new RegExp(`<dt>取引時期</dt><dd>[^<]*${latest}`));
  assert.match(html, /最新500件のJSONをダウンロード/);
  assert.match(html, /<title>千葉県の[^<]*千葉市の取引データ/);
});

test("神奈川県：横浜市・川崎市のみ", () => {
  const html = read("areas/kanagawa/index.html");
  assert.match(html, /神奈川県全体ではなく、横浜市（18区）・川崎市（7区）の取引だけを集計/);
  assert.match(html, /<dt>集計した市区町村<\/dt><dd>横浜市（18区）・川崎市（7区）<\/dd>/);
});
