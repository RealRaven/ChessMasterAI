/* ================================================================
   ollama-client.js — the ONLY module that talks to Ollama over the
   network. Wraps /api/chat, enforces format:'json', delegates to the
   response parser, and emits structured diagnostics for the HUD.
   ================================================================ */

import { CONFIG } from '../config.js';
import { events } from '../core/events.js';
import { parseResponse } from './response-parser.js';
import { createAbortController } from './retry-policy.js';

/**
 * Send a chat request to Ollama and return the parsed JSON object.
 *
 * @param {object} opts
 * @param {string} opts.model                    — e.g. 'qwen3.5:9b'
 * @param {Array<object>} opts.messages          — from prompt-builder
 * @param {string} [opts.endpoint=CONFIG.ollamaEndpoint]
 * @param {number} [opts.timeoutMs=120000]
 * @param {number} [opts.temperature=0.8]
 * @param {{side?:string, attempt?:number}} [opts.context] — HUD metadata
 * @returns {Promise<{move:string, speech:string, emotion:string}>}
 * @throws if the HTTP call fails or the response cannot be parsed
 */
export async function chat({
  model,
  messages,
  endpoint = CONFIG.ollamaEndpoint,
  timeoutMs = 120000,
  temperature = 0.8,
  context = {},
}) {
  if (!model) throw new Error('ollama-client: model is required');
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error('ollama-client: messages array is required');
  }

  const { controller, clear, didTimeout } = createAbortController(timeoutMs);
  const startedAt = Date.now();
  const userPrompt = messages.find((message) => message.role === 'user');
  const promptPreview = typeof userPrompt?.content === 'string'
    ? userPrompt.content.slice(0, 700)
    : '';

  events.emit('ai:request', {
    model,
    side: context.side || null,
    attempt: context.attempt || 1,
    messageCount: messages.length,
    includesImage: messages.some((message) => Array.isArray(message.images) && message.images.length > 0),
    promptPreview,
  });

  try {
    let response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages,
          stream: false,
          format: 'json',
          options: {
            temperature,
            top_p: 0.9,
          },
        }),
        signal: controller.signal,
      });
    } catch (err) {
      if (didTimeout()) {
        throw new Error(`Ollama request timed out after ${timeoutMs}ms`);
      }
      throw new Error(
        `Ollama request failed: ${err.message}. ` +
          `Is Ollama running on ${endpoint}? ` +
          `Did you set OLLAMA_ORIGINS? (see README)`
      );
    }

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(
        `Ollama HTTP ${response.status}: ${body.slice(0, 300) || '(no body)'}`
      );
    }

    const data = await response.json();
    const content = data?.message?.content;

    if (!content) {
      throw new Error('Ollama returned an empty message.content');
    }

    const parsed = parseResponse(content);
    if (!parsed) {
      throw new Error(
        `Ollama response was not parseable as JSON: ${content.slice(0, 200)}`
      );
    }

    events.emit('ai:response', {
      model,
      side: context.side || null,
      attempt: context.attempt || 1,
      elapsedMs: Date.now() - startedAt,
      rawResponse: content,
      parsed,
      doneReason: data?.done_reason || null,
      tokenCount: Number.isFinite(data?.eval_count) ? data.eval_count : null,
    });

    return parsed;
  } catch (err) {
    events.emit('ai:error', {
      model,
      side: context.side || null,
      attempt: context.attempt || 1,
      elapsedMs: Date.now() - startedAt,
      message: err?.message || String(err),
    });
    throw err;
  } finally {
    clear();
  }
}

/**
 * Quick liveness probe — GET /api/tags on the same host.
 * Returns true if Ollama is reachable, false otherwise.
 */
export async function isAvailable(endpoint = CONFIG.ollamaEndpoint) {
  try {
    const base = endpoint.replace(/\/api\/.*$/, '');
    const r = await fetch(`${base}/api/tags`, { method: 'GET' });
    return r.ok;
  } catch {
    return false;
  }
}

/**
 * List locally-pulled model tags. Returns [] if Ollama isn't reachable.
 */
export async function listModels(endpoint = CONFIG.ollamaEndpoint) {
  try {
    const base = endpoint.replace(/\/api\/.*$/, '');
    const r = await fetch(`${base}/api/tags`, { method: 'GET' });
    if (!r.ok) return [];
    const data = await r.json();
    return Array.isArray(data?.models) ? data.models : [];
  } catch {
    return [];
  }
}
