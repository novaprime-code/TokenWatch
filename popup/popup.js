// popup/popup.js
// Drives the popup UI. Fetches data from background via messages,
// renders provider rows and recent calls.

(async function () {
  "use strict";

  // ─── State ──────────────────────────────────────────────────────────────
  let activeTab = "today"; // "today" | "alltime"
  let showRecents = false;

  // ─── DOM refs ────────────────────────────────────────────────────────────
  const totalCostEl    = document.getElementById("totalCost");
  const totalTokensEl  = document.getElementById("totalTokens");
  const breakdownEl    = document.getElementById("breakdown");
  const emptyStateEl   = document.getElementById("emptyState");
  const recentsSec     = document.getElementById("recentsSection");
  const recentsListEl  = document.getElementById("recentsList");
  const recentsCountEl = document.getElementById("recentsCount");
  const btnReset       = document.getElementById("btnReset");
  const btnToggle      = document.getElementById("btnToggleRecents");

  // ─── Init ─────────────────────────────────────────────────────────────
  await render();
  bindEvents();

  // ─── Render ──────────────────────────────────────────────────────────────

  async function render() {
    const msgType = activeTab === "today" ? "GET_DAILY_TOTALS" : "GET_ALL_TOTALS";
    const totals = await sendMessage({ type: msgType });

    renderHero(totals);
    renderBreakdown(totals);

    if (showRecents) await renderRecents();
  }

  function renderHero(totals) {
    const providers = Object.values(totals);
    const totalCost   = providers.reduce((s, p) => s + (p.cost || 0), 0);
    const totalTokens = providers.reduce((s, p) => s + (p.inputTokens || 0) + (p.outputTokens || 0), 0);

    totalCostEl.textContent   = `$${totalCost.toFixed(4)}`;
    totalTokensEl.textContent = `${formatTokens(totalTokens)} tokens`;
  }

  function renderBreakdown(totals) {
    const providers = Object.entries(totals);

    // Remove old rows (keep empty state node)
    [...breakdownEl.querySelectorAll(".provider-row, .provider-bar-wrap")].forEach(n => n.remove());

    if (providers.length === 0) {
      emptyStateEl.style.display = "";
      return;
    }
    emptyStateEl.style.display = "none";

    const maxCost = Math.max(...providers.map(([, p]) => p.cost || 0), 0.000001);

    providers
      .sort(([, a], [, b]) => (b.cost || 0) - (a.cost || 0))
      .forEach(([provider, data]) => {
        const row = document.createElement("div");
        row.className = "provider-row";
        row.innerHTML = `
          <span class="provider-dot dot--${provider}"></span>
          <span class="provider-name">${provider}</span>
          <span class="provider-tokens">${formatTokens(data.inputTokens + data.outputTokens)}t · ${data.calls} calls</span>
          <span class="provider-cost">$${(data.cost || 0).toFixed(4)}</span>
        `;
        breakdownEl.appendChild(row);

        // Cost bar
        const barWrap = document.createElement("div");
        barWrap.className = "provider-bar-wrap";
        const fill = document.createElement("div");
        fill.className = "provider-bar-fill";
        fill.style.width = `${((data.cost || 0) / maxCost) * 100}%`;
        fill.style.background = providerColor(provider);
        barWrap.appendChild(fill);
        breakdownEl.appendChild(barWrap);
      });
  }

  async function renderRecents() {
    const records = await sendMessage({ type: "GET_RECENT_RECORDS" });
    if (!records || records.length === 0) {
      recentsCountEl.textContent = "none";
      recentsListEl.innerHTML = '<div style="padding:12px 14px;color:var(--muted);font-size:11px;">No calls yet.</div>';
      return;
    }

    recentsCountEl.textContent = `${records.length} most recent`;
    recentsListEl.innerHTML = "";

    records.slice(0, 30).forEach(r => {
      const item = document.createElement("div");
      item.className = "recent-item";
      const ts = new Date(r.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      item.innerHTML = `
        <span class="provider-dot recent-dot dot--${r.provider}" style="width:6px;height:6px;margin-top:4px;"></span>
        <div>
          <div class="recent-model">${r.model}</div>
          <div class="recent-meta">${formatTokens(r.inputTokens)}↑ · ${formatTokens(r.outputTokens)}↓ · ${ts}</div>
        </div>
        <span class="recent-cost">$${(r.cost || 0).toFixed(5)}</span>
      `;
      recentsListEl.appendChild(item);
    });
  }

  // ─── Events ──────────────────────────────────────────────────────────────

  function bindEvents() {
    // Tab switching
    document.querySelectorAll(".tab").forEach(tab => {
      tab.addEventListener("click", async () => {
        document.querySelectorAll(".tab").forEach(t => t.classList.remove("tab--active"));
        tab.classList.add("tab--active");
        activeTab = tab.dataset.tab;
        await render();
      });
    });

    // Toggle recent calls
    btnToggle.addEventListener("click", async () => {
      showRecents = !showRecents;
      btnToggle.textContent = showRecents ? "Hide Calls" : "Show Calls";
      recentsSec.style.display = showRecents ? "" : "none";
      if (showRecents) await renderRecents();
    });

    // Reset
    btnReset.addEventListener("click", async () => {
      if (!confirm("Reset all tracked data?")) return;
      await sendMessage({ type: "RESET_DATA" });
      await render();
    });
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────

  function formatTokens(n = 0) {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000)     return `${(n / 1_000).toFixed(1)}k`;
    return String(n);
  }

  function providerColor(provider) {
    const colors = {
      anthropic: "#da7756",
      openai:    "#74aa9c",
      google:    "#4285f4"
    };
    return colors[provider] || "#5a5a5a";
  }

  async function sendMessage(msg) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(msg, (response) => {
        if (chrome.runtime.lastError) {
          console.warn("[Popup] sendMessage error:", chrome.runtime.lastError);
          resolve({});
        } else {
          resolve(response || {});
        }
      });
    });
  }
})();
