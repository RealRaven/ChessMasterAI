/* ================================================================
   log-panel.js — referee, moves, chat, AI request/JSON diagnostics,
   plus a live elapsed-time badge while a model is thinking.
   ================================================================ */

import { events } from '../core/events.js';
import { state } from '../core/state.js';
import { qs, el, escapeHtml } from '../utils/dom.js';

const REFEREE_MAX = 60;
const MOVES_MAX = 200;
const CHAT_MAX = 40;
const AI_MAX = 24;

export function mountLogPanel() {
  const refereePane = qs('#referee-log');
  const movesPane = qs('#move-history');
  const chatPane = qs('#chat-transcript');
  const aiPane = qs('#ai-debug-log');
  const statusBadge = qs('#status-badge');

  let moveNumber = 1;
  let thinkingSide = null;
  let thinkingStartedAt = 0;
  let thinkingAttempt = 1;
  let thinkingInterval = null;

  function modelLabel(side) {
    const tag = state.models?.[side] || (side === 'white' ? 'White AI' : 'Black AI');
    return String(tag).split(':')[0];
  }

  function setStatus(text, thinking = false) {
    statusBadge.textContent = text;
    statusBadge.classList.toggle('thinking', thinking);
  }

  function stopThinking() {
    if (thinkingInterval !== null) {
      clearInterval(thinkingInterval);
      thinkingInterval = null;
    }
    thinkingSide = null;
    thinkingStartedAt = 0;
  }

  function updateThinkingStatus() {
    if (!thinkingSide) return;
    const seconds = Math.floor((Date.now() - thinkingStartedAt) / 1000);
    const retry = thinkingAttempt > 1 ? ` · retry ${thinkingAttempt}` : '';
    setStatus(`${modelLabel(thinkingSide)} is thinking… (${seconds}s${retry})`, true);
  }

  function startThinking({ side, attempt = 1 }) {
    if (!side) return;
    // Retries are part of the same AI turn: keep the original start time.
    if (thinkingSide !== side || !thinkingStartedAt) {
      stopThinking();
      thinkingSide = side;
      thinkingStartedAt = Date.now();
      thinkingInterval = setInterval(updateThinkingStatus, 250);
    }
    thinkingAttempt = attempt;
    updateThinkingStatus();
  }

  function pushLog(pane, html, kind = '', max = 60) {
    if (!pane) return;
    const div = el('div', { class: kind ? `log-${kind}` : '' });
    div.innerHTML = html;
    pane.prepend(div);
    while (pane.children.length > max) pane.removeChild(pane.lastChild);
  }

  function pushAIEntry(kind, heading, detail, disclosure = null) {
    if (!aiPane) return;
    const row = el('article', { class: `ai-debug-entry ai-debug-${kind}` });
    const title = el('div', { class: 'ai-debug-heading', textContent: heading });
    const message = el('div', { class: 'ai-debug-detail', textContent: detail || '' });
    row.append(title, message);

    if (disclosure) {
      const details = el('details', { class: 'ai-debug-details' });
      const summary = el('summary', { textContent: disclosure.label || 'Details' });
      const pre = el('pre', { textContent: disclosure.text || '' });
      details.append(summary, pre);
      row.append(details);
    }

    aiPane.prepend(row);
    while (aiPane.children.length > AI_MAX) aiPane.removeChild(aiPane.lastChild);
  }

  /* --- Referee Log --- */
  events.on('referee:attempt', ({ attempt, maxRetries }) => {
    pushLog(refereePane, `attempt ${attempt}/${maxRetries}…`, '', REFEREE_MAX);
  });
  events.on('referee:legal', ({ san, attempt }) => {
    pushLog(refereePane, `✅ legal ${escapeHtml(san)} (try ${attempt})`, 'legal', REFEREE_MAX);
  });
  events.on('referee:illegal', ({ move, reason, attempt }) => {
    pushLog(refereePane, `❌ illegal "${escapeHtml(String(move))}" (${escapeHtml(reason)}) try ${attempt}`, 'illegal', REFEREE_MAX);
  });
  events.on('referee:override', ({ move, attempts }) => {
    pushLog(refereePane, `⚠️ override → ${escapeHtml(move)} after ${attempts} attempts`, 'override', REFEREE_MAX);
  });
  events.on('referee:error', ({ attempt, message }) => {
    pushLog(refereePane, `❗ API error (try ${attempt}): ${escapeHtml(message)}`, 'illegal', REFEREE_MAX);
  });
  events.on('game:error', ({ message }) => {
    pushLog(refereePane, `❗ ${escapeHtml(message)}`, 'illegal', REFEREE_MAX);
    stopThinking();
  });

  /* --- Move History --- */
  events.on('move:committed', (moveData) => {
    if (moveData.color === 'w') {
      pushLog(movesPane, `${moveNumber}. ${escapeHtml(moveData.san)}`, 'legal', MOVES_MAX);
    } else {
      pushLog(movesPane, `${moveNumber}… ${escapeHtml(moveData.san)}`, 'legal', MOVES_MAX);
      moveNumber++;
    }
  });

  /* --- Click-to-replay Chat Transcript --- */
  events.on('state:lastSpeech', ({ side, value }) => {
    if (!value || !chatPane) return;
    const model = modelLabel(side);
    const button = el('button', {
      class: `chat-replay-entry ${side}`,
      type: 'button',
      title: `Replay ${model}'s speech`,
      'aria-label': `Replay ${side} player's line: ${value}`,
    });
    const speaker = el('strong', { class: side, textContent: `${model}: ` });
    const speech = el('span', { textContent: value });
    const replay = el('span', { class: 'chat-replay-icon', textContent: '▶' });
    button.append(replay, speaker, speech);
    button.addEventListener('click', () => {
      events.emit('speech:replay', { side, value, source: 'transcript' });
    });
    chatPane.prepend(button);
    while (chatPane.children.length > CHAT_MAX) chatPane.removeChild(chatPane.lastChild);
  });

  /* --- AI request / response diagnostics --- */
  events.on('ai:request', (data) => {
    const sideLabel = data.side ? `${data.side.toUpperCase()} · ` : '';
    const attempt = data.attempt > 1 ? ` · attempt ${data.attempt}` : '';
    const detail = `${data.includesImage ? 'Vision snapshot attached' : 'Text-only request'} · ${data.messageCount} messages${attempt}`;
    pushAIEntry('request', `${sideLabel}${data.model} · REQUEST`, detail, data.promptPreview
      ? { label: 'Prompt preview', text: data.promptPreview }
      : null);
  });

  events.on('ai:response', (data) => {
    const sideLabel = data.side ? `${data.side.toUpperCase()} · ` : '';
    const elapsed = (data.elapsedMs / 1000).toFixed(1);
    const tokens = Number.isFinite(data.tokenCount) ? ` · ${data.tokenCount} tokens` : '';
    const raw = String(data.rawResponse || '');
    const truncated = raw.length > 2400;
    const output = truncated ? `${raw.slice(0, 2400)}\n… response preview truncated` : raw;
    pushAIEntry('response', `${sideLabel}${data.model} · RESPONSE`, `${elapsed}s${tokens}`, {
      label: 'Model JSON response',
      text: output || JSON.stringify(data.parsed, null, 2),
    });
  });

  events.on('ai:error', (data) => {
    const sideLabel = data.side ? `${data.side.toUpperCase()} · ` : '';
    pushAIEntry('error', `${sideLabel}${data.model} · ERROR`, `${(data.elapsedMs / 1000).toFixed(1)}s · ${data.message}`);
  });

  /* --- Status Badge + live thinking timer --- */
  events.on('ai:thinking', startThinking);

  events.on('state:turn', ({ next }) => {
    stopThinking();
    const nextSide = next === 'w' ? 'white' : 'black';
    setStatus(`${modelLabel(nextSide)}'s turn`);
  });

  events.on('game:over', ({ message }) => {
    stopThinking();
    setStatus(message);
  });

  events.on('game:reset', () => {
    stopThinking();
    setStatus('Ready. Press Play.');
    refereePane.innerHTML = '';
    movesPane.innerHTML = '';
    chatPane.innerHTML = '';
    if (aiPane) aiPane.innerHTML = '';
    moveNumber = 1;
  });
}
