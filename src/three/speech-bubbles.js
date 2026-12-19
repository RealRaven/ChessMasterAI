/* ================================================================
   speech-bubbles.js — CSS2D anchored, keyboard-accessible speech
   bubbles. A visible bubble can be clicked to replay its exact line.
   ================================================================ */

/**
 * @param {THREE.Scene} scene
 * @param {(side:'white'|'black', text:string) => void} [onReplay]
 * @returns {{
 *   show: (side:'white'|'black', text:string, emotion?:string) => void,
 *   hide: (side:'white'|'black', expectedText?:string) => void,
 *   setAnchor: (side:'white'|'black', worldPos:THREE.Vector3) => void,
 *   clear: () => void,
 * }}
 */
export function createSpeechBubbles(scene, onReplay = null) {
  const entries = new Map();

  function ensure(side) {
    if (entries.has(side)) return entries.get(side);

    const div = document.createElement('div');
    div.className = 'speech-bubble' + (side === 'black' ? ' black-bubble' : '');
    div.setAttribute('role', 'button');
    div.setAttribute('tabindex', '0');
    div.setAttribute('aria-label', `${side} player's latest speech. Click to replay.`);
    div.title = 'Click to replay this line';

    const entry = { div, obj: null, text: '' };
    const replay = () => {
      if (!entry.text || !div.classList.contains('visible')) return;
      div.classList.remove('replay-pulse');
      // Restart the animation even when clicked repeatedly.
      void div.offsetWidth;
      div.classList.add('replay-pulse');
      onReplay?.(side, entry.text);
    };
    div.addEventListener('click', replay);
    div.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        replay();
      }
    });

    const obj = new THREE.CSS2DObject(div);
    obj.position.set(0, 2.2, side === 'white' ? -5.5 : 5.5);
    scene.add(obj);
    entry.obj = obj;
    entries.set(side, entry);
    return entry;
  }

  function show(side, text, emotion = 'confident') {
    const entry = ensure(side);
    entry.text = String(text || '');
    entry.div.textContent = entry.text;
    entry.div.dataset.emotion = emotion;
    entry.div.setAttribute('aria-label', `${side} player: ${entry.text}. Click to replay.`);
    entry.div.classList.remove('replay-pulse');
    entry.div.classList.add('visible');
  }

  function hide(side, expectedText = null) {
    const entry = entries.get(side);
    if (!entry) return;
    // Prevent an older playback timer from hiding a newer line.
    if (expectedText !== null && entry.text !== expectedText) return;
    entry.div.classList.remove('visible', 'replay-pulse');
  }

  function setAnchor(side, worldPos) {
    const entry = ensure(side);
    entry.obj.position.copy(worldPos);
  }

  function clear() {
    for (const side of entries.keys()) hide(side);
  }

  return { show, hide, setAnchor, clear };
}
