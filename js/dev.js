// Extra settings rows. They render for the signed developer account, and on localhost.
// Push another object here to add a tool. Set toggle and on(game) for an on/off row.

import { SIZE } from './bits.js';

function inRun(game) {
  return game.view.mode === 'play' && game.run && !game.over && !game.ended;
}

function wipeCells(game) {
  for (let i = 0; i < SIZE * SIZE; i++) {
    const cell = game.cells[i];
    cell.id = -1;
    cell.sleep = 0;
    cell.landAt = 0;
    cell.hopAt = 0;
  }
}

export const devTools = [
  {
    id: 'dev-clear',
    icon: 'close',
    en: 'Clear board',
    ru: 'Очистить поле',
    pillEn: 'CLEAR',
    pillRu: 'СБРОС',
    run(game) {
      if (!inRun(game)) return;
      game.board.clear();
      wipeCells(game);
      game.rows = [];
      game.cols = [];
      game.refreshFits();
      game.capture();
    },
  },
  {
    id: 'dev-score',
    icon: 'crown',
    en: 'Add 1000',
    ru: 'Плюс 1000',
    pillEn: '+1000',
    pillRu: '+1000',
    run(game, layout) {
      if (!inRun(game)) return;
      game.addScore(layout, 1000);
      game.capture();
    },
  },
  {
    id: 'dev-over',
    icon: 'flame',
    en: 'End run',
    ru: 'Конец игры',
    pillEn: 'END',
    pillRu: 'КОНЕЦ',
    run(game) {
      if (!inRun(game)) return;
      game.closeSettings();
      game.gameOver();
    },
  },
];
