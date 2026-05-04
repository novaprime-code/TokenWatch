// content/injector.js
// Runs in the MAIN world (same JS context as the page) so we can intercept
// fetch() and XMLHttpRequest before the page's own scripts do.
//
// Flow:
//   1. Wrap window.fetch and XMLHttpRequest.prototype.open/send
//   2. On response, detect if it's an LLM API call we care about
//   3. Parse token counts from JSON body OR SSE stream
//   4. Post a message to the extension background via chrome.runtime.sendMessage
//
// Why MAIN world?
//   Content scripts in ISOLATED world get their own fetch/XHR copies and can't
//   see the page's. MAIN world shares the page's globals, so our patches apply
//   to all fetch calls the page makes — including SDK calls.

(function () {
  "use strict";

  // Avoid double-injection if the script somehow runs twice
  if (window.__llmTrackerInjected) return;
  window.__llmTrackerInjected = true;

  // ─── URL Patterns ────────────────────────────────────────────────────────

  // Each provider entry: { pattern, provider, extractTokens(responseBody, url) }
  // extractTokens returns { model, inputTokens, outputTokens } or null
  const PROVIDERS = [
    {
      // Anthropic API — direct API calls from the page
      pattern: /api\.anthropic\.com\/v1\/messages/,
      provider: "anthropic",
      extractTokens: extractAnthropicTokens
    },
    {
      // Claude.ai internal UI calls — different response shape
      pattern: /\/api\/organizations\/[^/]+\/chat_conversations\/[^/]+\/completion/,
      provider: "anthropic",
      extractTokens: extractAnthropicTokens
    },
    {
      // OpenAI API
      pattern: /api\.openai\.com\/v1\/chat\/completions/,
      provider: "openai",
      extractTokens: extractOpenAITokens
    },
    {
      // ChatGPT web UI
      pattern: /chat\.openai\.com\/backend-api\/conversation|chatgpt\.com\/backend-api\/conversation/,
      provider: "openai",
      extractTokens: extractOpenAITokens
    },
    {
      // Google Gemini API
      pattern: /generativelanguage\.googleapis\.com.*generateContent/,
      provider: "google",
      extractTokens: extractGeminiTokens
    }
  ];

  // ─── Fetch Interceptor ───────────────────────────────────────────────────

  const _originalFetch = window.fetch;

  window.fetch = async function (input, init) {
    const url = typeof input === "string" ? input : input?.url || "";
    const matched = PROVIDERS.find(p => p.pattern.test(url));

    if (!matched) {
      // Not an LLM API we care about — pass through untouched
      return _originalFetch.apply(this, arguments);
    }

    const response = await _originalFetch.apply(this, arguments);

    // We must clone: response body can only be consumed once.
    // The page will read the original; we read the clone.
    const clone = response.clone();

    // Handle async without blocking the original response from returning
    extractAndReport(clone, matched, url).catch(e =>
      console.debug("[TokenTracker] fetch extract error:", e)
    );

    return response;
  };

  // ─── XHR Interceptor ────────────────────────────────────────────────────
  // Some older SDK versions and Claude's own UI still use XHR.

  const _originalOpen = XMLHttpRequest.prototype.open;
  const _originalSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__trackerUrl = url;
    return _originalOpen.apply(this, [method, url, ...rest]);
  };

  XMLHttpRequest.prototype.send = function (body) {
    const url = this.__trackerUrl || "";
    const matched = PROVIDERS.find(p => p.pattern.test(url));

    if (matched) {
      this.addEventListener("load", function () {
        try {
          const text = this.responseText;
          const isSSE = text.startsWith("data:");
          const tokens = isSSE
            ? parseSSEForTokens(text, matched.extractTokens)
            : matched.extractTokens(JSON.parse(text), url);

          if (tokens) {
            reportTokens(matched.provider, tokens, url);
          }
        } catch (e) {
          console.debug("[TokenTracker] XHR extract error:", e);
        }
      });
    }

    return _originalSend.apply(this, arguments);
  };

  // ─── Response Extraction ─────────────────────────────────────────────────

  async function extractAndReport(response, matched, url) {
    const contentType = response.headers.get("content-type") || "";

    if (contentType.includes("text/event-stream")) {
      // SSE streaming response — read chunks and look for the usage event
      await extractSSETokens(response, matched, url);
    } else {
      // Standard JSON response
      const text = await response.text();
      try {
        const json = JSON.parse(text);
        const tokens = matched.extractTokens(json, url);
        if (tokens) reportTokens(matched.provider, tokens, url);
      } catch (e) {
        console.debug("[TokenTracker] JSON parse error:", e);
      }
    }
  }

  async function extractSSETokens(response, matched, url) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
    }

    const tokens = parseSSEForTokens(buffer, matched.extractTokens);
    if (tokens) reportTokens(matched.provider, tokens, url);
  }

  // Parse a full SSE buffer string looking for the last usage data
  function parseSSEForTokens(sseText, extractFn) {
    const lines = sseText.split("\n");
    let lastTokens = null;

    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const dataStr = line.slice(5).trim();
      if (dataStr === "[DONE]") continue;

      try {
        const json = JSON.parse(dataStr);
        const tokens = extractFn(json, "");
        if (tokens) lastTokens = tokens; // Keep overwriting — we want the final usage event
      } catch (_) {
        // Many SSE chunks are partial — silently skip unparseable ones
      }
    }

    return lastTokens;
  }

  // ─── Provider-specific Parsers ────────────────────────────────────────────

  function extractAnthropicTokens(body) {
    // Anthropic sends usage in the top-level response and in SSE message_delta events
    const usage = body?.usage || body?.message?.usage;
    if (!usage) return null;

    const inputTokens  = usage.input_tokens  ?? 0;
    const outputTokens = usage.output_tokens ?? 0;
    if (!inputTokens && !outputTokens) return null;

    return {
      model:        body?.model || body?.message?.model || "claude-unknown",
      inputTokens,
      outputTokens
    };
  }

  function extractOpenAITokens(body) {
    // OpenAI sends usage in non-streaming responses and in the final SSE chunk
    // when stream_options.include_usage = true
    const usage = body?.usage;
    if (!usage) return null;

    return {
      model:        body?.model || "gpt-unknown",
      inputTokens:  usage.prompt_tokens     ?? 0,
      outputTokens: usage.completion_tokens ?? 0
    };
  }

  function extractGeminiTokens(body) {
    const meta = body?.usageMetadata;
    if (!meta) return null;

    return {
      model:        body?.modelVersion || "gemini-unknown",
      inputTokens:  meta.promptTokenCount     ?? 0,
      outputTokens: meta.candidatesTokenCount ?? 0
    };
  }

  // ─── Reporting ────────────────────────────────────────────────────────────

  function reportTokens(provider, tokens, url) {
    if (!tokens.inputTokens && !tokens.outputTokens) return;

    // chrome.runtime is available in MAIN world content scripts
    chrome.runtime.sendMessage({
      type: "TOKEN_USAGE",
      payload: {
        provider,
        model:        tokens.model,
        inputTokens:  tokens.inputTokens,
        outputTokens: tokens.outputTokens,
        url
      }
    }).catch(e => {
      // Extension context may be invalidated on hot reload — not a real error
      console.debug("[TokenTracker] sendMessage error:", e);
    });
  }
})();
