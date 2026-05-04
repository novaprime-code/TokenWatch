// background/service-worker.js
// Central aggregation hub. Receives token events from content scripts,
// persists them via storage.js, and answers popup queries.
//
// Why a service worker instead of a background page?
//   MV3 mandates it on Chrome. It can be killed at any time by the browser,
//   so ALL state must be flushed to chrome.storage — never held in memory only.

import browser from "webextension-polyfill";
import { saveUsageRecord, getDailyTotals, getAllTotals, resetData } from "../lib/storage.js";
import { calculateCost } from "../lib/costCalculator.js";

// ─── Message Router ────────────────────────────────────────────────────────

browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  // Return true to keep the message channel open for async responses
  handleMessage(message).then(sendResponse).catch((err) => {
    console.error("[TokenTracker] background error:", err);
    sendResponse({ error: err.message });
  });
  return true;
});

async function handleMessage(message) {
  switch (message.type) {
    // Content script detected a completed API call with token counts
    case "TOKEN_USAGE": {
      const { provider, model, inputTokens, outputTokens, url } = message.payload;
      const cost = calculateCost(provider, model, inputTokens, outputTokens);

      await saveUsageRecord({
        provider,
        model,
        inputTokens,
        outputTokens,
        cost,
        url,
        timestamp: Date.now()
      });

      // Update the badge so the user always sees a live count
      await updateBadge();
      return { ok: true };
    }

    // Popup asking for display data
    case "GET_DAILY_TOTALS":
      return getDailyTotals();

    case "GET_ALL_TOTALS":
      return getAllTotals();

    case "RESET_DATA":
      await resetData();
      await updateBadge();
      return { ok: true };

    default:
      return { error: `Unknown message type: ${message.type}` };
  }
}

// ─── Badge ─────────────────────────────────────────────────────────────────

// Show today's total cost on the extension icon badge (e.g. "$0.12")
async function updateBadge() {
  try {
    const totals = await getDailyTotals();
    const totalCost = Object.values(totals).reduce((sum, p) => sum + (p.cost || 0), 0);

    const label = totalCost < 0.01
      ? (totalCost > 0 ? "<1¢" : "")
      : `$${totalCost.toFixed(2)}`;

    await browser.action.setBadgeText({ text: label });
    await browser.action.setBadgeBackgroundColor({ color: "#1a1a2e" });
  } catch (e) {
    // Badge update failing shouldn't crash anything
    console.warn("[TokenTracker] badge update failed:", e);
  }
}

// ─── Daily Reset Alarm ────────────────────────────────────────────────────

// Clear daily counters at midnight local time using the Alarms API.
// Why alarms instead of a setTimeout? Service workers can be killed and
// revived — alarms persist across those lifecycle events.
browser.alarms.create("daily-reset", {
  when:        getMidnightTimestamp(),
  periodInMinutes: 24 * 60
});

browser.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "daily-reset") {
    // Only reset "daily" bucket; preserve all-time totals
    const { resetDailyData } = await import("../lib/storage.js");
    await resetDailyData();
    await updateBadge();
  }
});

function getMidnightTimestamp() {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0); // next midnight
  return midnight.getTime();
}
