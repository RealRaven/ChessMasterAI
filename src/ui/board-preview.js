/* ================================================================
   board-preview.js — deterministic 2D chessboard preview.

   Uses locally bundled Staunton-style SVG artwork instead of font
   glyphs, and reads its square/frame colours from the same theme
   definitions used by the Three.js board.
   ================================================================ */

import { events } from '../core/events.js';
import { state } from '../core/state.js';
import { getTheme } from '../three/themes.js';
import { qs } from '../utils/dom.js';

const PIECE_NAMES = {
  p: 'pawn',
  r: 'rook',
  n: 'knight',
  b: 'bishop',
  q: 'queen',
  k: 'king',
};

const PIECE_IMAGES = Object.fromEntries(
  ['white', 'black'].flatMap((side) =>
    Object.entries(PIECE_NAMES).map(([type, name]) => [
      `${side}-${type}`,
      new URL(`../assets/chess-pieces/${side}-${name}.svg`, import.meta.url).href,
    ])
  )
);

const toHex = (value) => `#${Number(value).toString(16).padStart(6, '0')}`;

/**
 * @param {{ getBoard: () => Array<Array<{type:string,color:string}|null>>, getTurn: () => string }} deps
 */
export function mountBoardPreview({ getBoard, getTurn }) {
  const boardElement = qs('#board-preview');
  const statusElement = qs('#board-preview-status');
  let lastMove = null;

  function applyTheme(themeId = state.theme) {
    const theme = getTheme(themeId);
    boardElement.style.setProperty('--preview-square-light', toHex(theme.tiles.light));
    boardElement.style.setProperty('--preview-square-dark', toHex(theme.tiles.dark));
    boardElement.style.setProperty('--preview-frame', toHex(theme.frame.color));
  }

  function render() {
    const matrix = getBoard();
    const fragment = document.createDocumentFragment();

    for (let rank = 0; rank < 8; rank += 1) {
      for (let file = 0; file < 8; file += 1) {
        const piece = matrix[rank][file];
        const squareName = `${String.fromCharCode(97 + file)}${8 - rank}`;
        const square = document.createElement('div');
        const isLight = (rank + file) % 2 === 0;

        square.className = `preview-square ${isLight ? 'is-light' : 'is-dark'}`;
        square.dataset.square = squareName;
        square.setAttribute('role', 'gridcell');
        square.setAttribute(
          'aria-label',
          piece
            ? `${piece.color === 'w' ? 'White' : 'Black'} ${PIECE_NAMES[piece.type]}, ${squareName}`
            : `Empty ${squareName}`
        );

        if (lastMove && (lastMove.from === squareName || lastMove.to === squareName)) {
          square.classList.add(lastMove.to === squareName ? 'last-move-to' : 'last-move-from');
        }

        if (piece) {
          const side = piece.color === 'w' ? 'white' : 'black';
          const image = document.createElement('img');
          image.className = `preview-piece ${side}-piece`;
          image.src = PIECE_IMAGES[`${side}-${piece.type}`];
          image.alt = `${side} ${PIECE_NAMES[piece.type]}`;
          image.draggable = false;
          image.decoding = 'async';
          square.append(image);
        }

        if (file === 0) {
          const rankLabel = document.createElement('span');
          rankLabel.className = 'preview-coordinate rank-coordinate';
          rankLabel.textContent = String(8 - rank);
          rankLabel.setAttribute('aria-hidden', 'true');
          square.append(rankLabel);
        }
        if (rank === 7) {
          const fileLabel = document.createElement('span');
          fileLabel.className = 'preview-coordinate file-coordinate';
          fileLabel.textContent = String.fromCharCode(97 + file);
          fileLabel.setAttribute('aria-hidden', 'true');
          square.append(fileLabel);
        }

        fragment.append(square);
      }
    }

    boardElement.replaceChildren(fragment);
    statusElement.textContent = `${getTurn() === 'w' ? 'White' : 'Black'} to move`;
  }

  events.on('move:committed', (move) => {
    lastMove = move;
    render();
  });

  events.on('game:reset', () => {
    lastMove = null;
    render();
  });

  events.on('state:theme', ({ next }) => applyTheme(next));

  applyTheme();
  render();

  return { render, applyTheme };
}
