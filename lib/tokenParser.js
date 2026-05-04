// lib/tokenParser.js
// Utility helpers for token data normalisation.
// The actual provider-specific parsing lives in content/injector.js
// (close to the network layer); this module handles post-capture cleanup.

/**
 * Normalise a raw token record arriving from the content script.
 * Ensures all fields exist and have sane types before storage.
 *
 * @param {object} raw
 * @returns {object}
 */
export function normaliseRecord(raw) {
  return {
    provider:     String(raw.provider    || "unknown"),
    model:        String(raw.model       || "unknown"),
    inputTokens:  toInt(raw.inputTokens),
    outputTokens: toInt(raw.outputTokens),
    cost:         toFloat(raw.cost),
    url:          String(raw.url         || ""),
    timestamp:    toInt(raw.timestamp    || Date.now())
  };
}

/**
 * Summarise an array of records into per-provider totals.
 *
 * @param {object[]} records
 * @returns {{ [provider]: { inputTokens, outputTokens, cost, calls } }}
 */
export function summariseByProvider(records) {
  return records.reduce((acc, r) => {
    const p = acc[r.provider] || { inputTokens: 0, outputTokens: 0, cost: 0, calls: 0 };
    p.inputTokens  += r.inputTokens;
    p.outputTokens += r.outputTokens;
    p.cost         += r.cost;
    p.calls        += 1;
    acc[r.provider] = p;
    return acc;
  }, {});
}

/**
 * Summarise an array of records into per-model totals.
 */
export function summariseByModel(records) {
  return records.reduce((acc, r) => {
    const key = `${r.provider}/${r.model}`;
    const m = acc[key] || { provider: r.provider, model: r.model, inputTokens: 0, outputTokens: 0, cost: 0, calls: 0 };
    m.inputTokens  += r.inputTokens;
    m.outputTokens += r.outputTokens;
    m.cost         += r.cost;
    m.calls        += 1;
    acc[key] = m;
    return acc;
  }, {});
}

// ─── Helpers ─────────────────────────────────────────────────────────────

function toInt(v)   { const n = parseInt(v, 10);  return isNaN(n) ? 0 : n; }
function toFloat(v) { const n = parseFloat(v);     return isNaN(n) ? 0 : n; }
