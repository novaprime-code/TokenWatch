// lib/storage.js
// Thin wrapper around chrome.storage.local.
// All extension state lives here — the service worker is stateless by design.
//
// Storage schema:
//   "records"        → UsageRecord[]          (capped ring buffer, max 1000 entries)
//   "dailyTotals"    → { [provider]: Totals } (reset at midnight)
//   "allTimeTotals"  → { [provider]: Totals } (never reset)
//   "settings"       → Settings object

import browser from "webextension-polyfill";

const MAX_RECORDS = 1000; // oldest records are dropped when cap is reached

// ─── Types (JSDoc) ──────────────────────────────────────────────────────────
/**
 * @typedef {{ inputTokens: number, outputTokens: number, cost: number, calls: number }} Totals
 * @typedef {{ provider: string, model: string, inputTokens: number, outputTokens: number, cost: number, url: string, timestamp: number }} UsageRecord
 */

// ─── Write ──────────────────────────────────────────────────────────────────

/**
 * Persist a new usage record and update running totals.
 * @param {UsageRecord} record
 */
export async function saveUsageRecord(record) {
  const { records = [], dailyTotals = {}, allTimeTotals = {} } = await browser.storage.local.get([
    "records", "dailyTotals", "allTimeTotals"
  ]);

  // Append and trim to cap
  records.push(record);
  if (records.length > MAX_RECORDS) records.splice(0, records.length - MAX_RECORDS);

  // Update both total buckets
  updateTotals(dailyTotals,   record);
  updateTotals(allTimeTotals, record);

  await browser.storage.local.set({ records, dailyTotals, allTimeTotals });
}

function updateTotals(totals, record) {
  const p = totals[record.provider] ?? { inputTokens: 0, outputTokens: 0, cost: 0, calls: 0 };
  p.inputTokens  += record.inputTokens;
  p.outputTokens += record.outputTokens;
  p.cost         += record.cost;
  p.calls        += 1;
  totals[record.provider] = p;
}

// ─── Read ───────────────────────────────────────────────────────────────────

/** @returns {Promise<{ [provider]: Totals }>} */
export async function getDailyTotals() {
  const { dailyTotals = {} } = await browser.storage.local.get("dailyTotals");
  return dailyTotals;
}

/** @returns {Promise<{ [provider]: Totals }>} */
export async function getAllTotals() {
  const { allTimeTotals = {} } = await browser.storage.local.get("allTimeTotals");
  return allTimeTotals;
}

/** @returns {Promise<UsageRecord[]>} */
export async function getRecentRecords(limit = 50) {
  const { records = [] } = await browser.storage.local.get("records");
  return records.slice(-limit).reverse(); // most recent first
}

// ─── Reset ──────────────────────────────────────────────────────────────────

/** Reset only today's counters (called by midnight alarm). */
export async function resetDailyData() {
  await browser.storage.local.set({ dailyTotals: {} });
}

/** Wipe everything (called by "Reset All" button in popup). */
export async function resetData() {
  await browser.storage.local.set({
    records:       [],
    dailyTotals:   {},
    allTimeTotals: {}
  });
}

// ─── Settings ────────────────────────────────────────────────────────────────

const DEFAULT_SETTINGS = {
  currency:       "USD",
  showBadge:      true,
  trackAnonymous: true // track even when not logged in
};

export async function getSettings() {
  const { settings = {} } = await browser.storage.local.get("settings");
  return { ...DEFAULT_SETTINGS, ...settings };
}

export async function saveSettings(partial) {
  const current = await getSettings();
  await browser.storage.local.set({ settings: { ...current, ...partial } });
}
