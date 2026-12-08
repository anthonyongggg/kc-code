// 1 分鐘 K 線 (含盤前盤後): /api/candles?ticker=NVDA
const { json } = require("./_lib");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

exports.handler = async (event) => {
  const ticker = ((event.queryStringParameters || {}).ticker || "").trim().toUpperCase();
  if (!/^[A-Z0-9.\-^=]{1,12}$/.test(ticker)) return json({ error: "代號格式不正確" });
  try {
    const url = "https://query1.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(ticker) +
      "?range=1d&interval=1m&includePrePost=true";
    const resp = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
    if (!resp.ok) throw new Error("Yahoo 回應 HTTP " + resp.status);
    const j = await resp.json();
    const r = j.chart && j.chart.result && j.chart.result[0];
    if (!r || !r.timestamp) throw new Error("冇分鐘數據");
    const q = r.indicators.quote[0], off = (r.meta && r.meta.gmtoffset) || 0;   // 交易所時區偏移 (美東 = -14400 / -18000 秒)
    const candles = [];
    for (let i = 0; i < r.timestamp.length; i++) {
      if (q.close[i] == null || q.high[i] == null || q.low[i] == null || q.open[i] == null) continue;
      const local = r.timestamp[i] + off;
      candles.push({
        t: r.timestamp[i],
        m: Math.floor(((local % 86400) + 86400) % 86400 / 60),     // 當地時間嘅「第幾分鐘」(04:00 = 240)
        o: +q.open[i].toFixed(4), h: +q.high[i].toFixed(4), l: +q.low[i].toFixed(4), c: +q.close[i].toFixed(4),
        v: q.volume[i] || 0,
      });
    }
    if (!candles.length) throw new Error("冇有效分鐘數據");
    const prev = r.meta.chartPreviousClose != null ? r.meta.chartPreviousClose : r.meta.previousClose;
    const continuous = /=F$|-USD$/.test(ticker) || /FUTURE|CRYPTO/i.test(r.meta.instrumentType || "");
    return json({ ticker, mode: continuous ? "24h" : "session", gmtoffset: off, prevClose: prev == null ? null : prev, date: new Date((r.timestamp[0] + off) * 1000).toISOString().slice(0, 10), candles });
  } catch (e) {
    return json({ error: e.message });
  }
};
