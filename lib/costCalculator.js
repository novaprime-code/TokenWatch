// lib/costCalculator.js
// Translates token counts into USD cost estimates.
//
// Pricing is stored as { inputPer1M, outputPer1M } per model string.
// To update prices: edit the PRICING map below — no other code changes needed.
// Prices sourced from pricing.md (USD per 1M tokens).

/** @type {Map<string, { inputPer1M: number, outputPer1M: number }>} */
const PRICING = new Map([
  // ── Anthropic ────────────────────────────────────────────────────────────
  ["claude-opus-4-6",   { inputPer1M: 15.00, outputPer1M: 75.00  }],
  ["claude-sonnet-4-6", { inputPer1M:  3.00, outputPer1M: 15.00  }],
  ["claude-haiku-4-5",  { inputPer1M:  0.80, outputPer1M:  4.00  }],

  // ── OpenAI ───────────────────────────────────────────────────────────────
  ["gpt-4o",            { inputPer1M:  2.50, outputPer1M: 10.00  }],
  ["gpt-4o-mini",       { inputPer1M:  0.15, outputPer1M:  0.60  }],
  ["gpt-4-turbo",       { inputPer1M: 10.00, outputPer1M: 30.00  }],
  ["gpt-3.5-turbo",     { inputPer1M:  0.50, outputPer1M:  1.50  }],

  // ── Google ───────────────────────────────────────────────────────────────
  ["gemini-1.5-pro",   { inputPer1M:  1.25, outputPer1M:  5.00  }],
  ["gemini-1.5-flash", { inputPer1M:  0.075,outputPer1M:  0.30  }],
]);

/**
 * Fuzzy-match a model string returned by the API to a key in PRICING.
 * APIs sometimes return versioned suffixes like "claude-sonnet-4-6-20250514".
 * We strip date suffixes and try progressively shorter prefixes.
 *
 * @param {string} rawModel
 * @returns {string|null} matched key or null
 */
function resolveModel(rawModel) {
  if (!rawModel) return null;

  const normalised = rawModel.toLowerCase().trim();

  // Exact match first
  if (PRICING.has(normalised)) return normalised;

  // Strip trailing date stamps (e.g. "-20250514")
  const stripped = normalised.replace(/-\d{8}$/, "");
  if (PRICING.has(stripped)) return stripped;

  // Prefix match — find the longest known key that is a prefix of the model name
  let bestKey = null;
  let bestLen = 0;
  for (const key of PRICING.keys()) {
    if (normalised.startsWith(key) && key.length > bestLen) {
      bestKey = key;
      bestLen = key.length;
    }
  }
  return bestKey;
}

/**
 * Calculate the USD cost for a single API call.
 *
 * @param {string} provider   e.g. "anthropic"
 * @param {string} model      raw model string from the API response
 * @param {number} inputTokens
 * @param {number} outputTokens
 * @returns {number} cost in USD (may be 0 if model is unknown)
 */
export function calculateCost(provider, model, inputTokens, outputTokens) {
  const key = resolveModel(model);

  if (!key) {
    // Unknown model — return 0 rather than crashing; cost column will show "?"
    console.debug(`[TokenTracker] No pricing found for model: ${model} (provider: ${provider})`);
    return 0;
  }

  const { inputPer1M, outputPer1M } = PRICING.get(key);
  const cost = (inputTokens / 1_000_000) * inputPer1M
             + (outputTokens / 1_000_000) * outputPer1M;

  return cost;
}

/**
 * Return a copy of all known pricing entries, e.g. for display in settings.
 * @returns {Array<{ model: string, inputPer1M: number, outputPer1M: number }>}
 */
export function getAllPricing() {
  return Array.from(PRICING.entries()).map(([model, prices]) => ({
    model,
    ...prices
  }));
}

/**
 * Allow runtime price overrides (e.g. user sets custom pricing in settings).
 *
 * @param {string} model
 * @param {{ inputPer1M: number, outputPer1M: number }} prices
 */
export function setPricing(model, prices) {
  PRICING.set(model.toLowerCase(), prices);
}
