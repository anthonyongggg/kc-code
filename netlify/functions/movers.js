// 短炒掃描: 每隻股票攞 (a) 今日1分鐘K線(包盤前盤後) 同 (b) 4個月日線，
// 計出今日升跌%、近60日日波幅σ、Z分數。前端會分批叫呢個 function。
const { json } = require("./_lib");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

async function yget(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

// 標準常態分佈一邊尾部機率 P(Z > z), z >= 0 (大Z用漸近式，避免精度不足)
function tailProb(z) {
  const d = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
  if (z >= 3) return (d / z) * (1 - 1 / (z * z) + 3 / Math.pow(z, 4));
  const t = 1 / (1 + 0.2316419 * z);
  return d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
}

async function oneTicker(sym) {
  const base = "https://query1.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(sym);
  const [intra, daily] = await Promise.all([
    yget(base + "?range=1d&interval=1m&includePrePost=true"),
    yget(base + "?range=4mo&interval=1d"),
  ]);

  // ---- 今日1分鐘K線 ----
  const ir = intra.chart && intra.chart.result && intra.chart.result[0];
  if (!ir || !ir.timestamp) throw new Error("冇分鐘數據");
  const meta = ir.meta || {};
  const ts = ir.timestamp, q = ir.indicators.quote[0];
  let lastIdx = -1;
  for (let i = ts.length - 1; i >= 0; i--) { if (q.close[i] != null) { lastIdx = i; break; } }
  if (lastIdx < 0) throw new Error("冇有效分鐘價");
  const last = q.close[lastIdx], lastT = ts[lastIdx];
  const prevClose = meta.chartPreviousClose != null ? meta.chartPreviousClose : meta.previousClose;
  if (!prevClose) throw new Error("搵唔到上日收市價");

  // 盤前 / 正常 / 盤後 時段
  const tp = meta.tradingPeriods;
  let pre = tp && tp.pre && tp.pre[0] && tp.pre[0][0];
  let reg = tp && tp.regular && tp.regular[0] && tp.regular[0][0];
  let post = tp && tp.post && tp.post[0] && tp.post[0][0];
  if (!reg && meta.currentTradingPeriod) {
    pre = meta.currentTradingPeriod.pre; reg = meta.currentTradingPeriod.regular; post = meta.currentTradingPeriod.post;
  }
  const inP = (t, p) => !!p && t >= p.start && t < p.end;
  let session = "closed";
  if (inP(lastT, pre)) session = "pre";
  else if (inP(lastT, reg)) session = "regular";
  else if (inP(lastT, post)) session = "post";
  // 期貨 / 加密貨幣差唔多24小時交易，冇盤前盤後之分
  if (/=F$|-USD$/.test(sym) || /FUTURE|CRYPTO/i.test(meta.instrumentType || "")) session = "continuous";

  let preVolume = 0, postVolume = 0;
  for (let i = 0; i < ts.length; i++) {
    const v = q.volume && q.volume[i];
    if (!v) continue;
    if (inP(ts[i], pre)) preVolume += v;
    else if (inP(ts[i], post)) postVolume += v;
  }

  // ---- 日線: 近60日日回報標準差 ----
  const dr = daily.chart && daily.chart.result && daily.chart.result[0];
  const dc = (dr && dr.indicators.quote[0].close || []).filter((x) => x != null);
  // 盤前: 日線最後一條係昨日 (完整)，全部用；其他時段最後一條係今日 (已包含今日升跌)，要剔走
  const closes = session === "pre" ? dc : dc.slice(0, -1);
  const rets = [];
  for (let i = 1; i < closes.length; i++) rets.push(closes[i] / closes[i - 1] - 1);
  const recent = rets.slice(-60);
  let sigma = null, z = null, prob = null;
  if (recent.length >= 20) {
    const m = recent.reduce((a, b) => a + b, 0) / recent.length;
    const v = recent.reduce((a, b) => a + (b - m) * (b - m), 0) / (recent.length - 1);
    sigma = Math.sqrt(v);
  }
  const move = last / prevClose - 1;
  if (sigma) { z = move / sigma; prob = tailProb(Math.abs(z)); }

  return {
    ticker: sym, session, last, prevClose,
    movePct: move * 100,
    sigmaPct: sigma == null ? null : sigma * 100,
    z, probOneSided: prob,
    preVolume, postVolume,
    lastTime: new Date(lastT * 1000).toISOString(),
  };
}

// ---- 市值: Yahoo 報價接口要 cookie + crumb。攞唔到就回傳空 (前端會顯示「—」，並照樣列出) ----
let yAuth = null;   // 暖機期間重用 (約30分鐘)
async function getYahooAuth() {
  if (yAuth && Date.now() - yAuth.t < 30 * 60 * 1000) return yAuth;
  const r1 = await fetch("https://fc.yahoo.com", { headers: { "User-Agent": UA }, redirect: "manual" });
  let parts = [];
  if (r1.headers.getSetCookie) parts = r1.headers.getSetCookie();
  else { const raw = r1.headers.get("set-cookie") || ""; parts = raw.match(/(?:^|,\s*)(A\d?=[^;]+)/g) || []; parts = parts.map((x) => x.replace(/^,\s*/, "")); }
  const cookie = parts.map((c) => c.split(";")[0]).filter(Boolean).join("; ");
  if (!cookie) throw new Error("攞唔到 Yahoo cookie");
  const r2 = await fetch("https://query1.finance.yahoo.com/v1/test/getcrumb", { headers: { "User-Agent": UA, Cookie: cookie } });
  const crumb = await r2.text();
  if (!r2.ok || !crumb || crumb.includes("<")) throw new Error("攞唔到 crumb");
  yAuth = { cookie, crumb, t: Date.now() };
  return yAuth;
}

async function fetchMarketCaps(symbols) {
  try {
    const a = await getYahooAuth();
    const url = "https://query1.finance.yahoo.com/v7/finance/quote?symbols=" + encodeURIComponent(symbols.join(",")) +
      "&crumb=" + encodeURIComponent(a.crumb) + "&fields=marketCap";
    const r = await fetch(url, { headers: { "User-Agent": UA, Cookie: a.cookie, Accept: "application/json" } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    const out = {};
    ((j.quoteResponse && j.quoteResponse.result) || []).forEach((q) => { out[q.symbol] = q.marketCap == null ? null : q.marketCap; });
    return out;
  } catch (e) {
    yAuth = null;      // 下次重新驗證
    return {};
  }
}

exports.handler = async (event) => {
  const raw = ((event.queryStringParameters || {}).tickers || "");
  const list = raw.split(",").map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z0-9.\-^=]{1,12}$/.test(s)).slice(0, 20);
  if (!list.length) return json({ error: "冇提供股票代號" });
  const results = [], errors = [];
  let idx = 0;
  async function worker() {
    while (idx < list.length) {
      const sym = list[idx++];
      try { results.push(await oneTicker(sym)); }
      catch (e) { errors.push(sym + ": " + e.message); }
    }
  }
  const [, caps] = await Promise.all([Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]), fetchMarketCaps(list)]);
  results.forEach((r) => { r.marketCap = caps[r.ticker] == null ? null : caps[r.ticker]; });
  return json({ results, errors });
};
