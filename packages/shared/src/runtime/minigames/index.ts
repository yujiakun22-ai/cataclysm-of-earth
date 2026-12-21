import type { FinaleMinigameId } from '../../types/minigame.js';
import type { ServerPlayerState } from '../types.js';
import type { FinaleSession } from './types.js';
import { ShowdownFinaleSession } from './showdownPlugin.js';
import { UnoBombFinaleSession } from './unoBombPlugin.js';
import { BacardiGuessFinaleSession } from './bacardiGuessPlugin.js';

export * from './types.js';
export { evaluatePokerHand, ShowdownFinaleSession } from './showdownPlugin.js';
export { UnoBombFinaleSession } from './unoBombPlugin.js';
export { BacardiGuessFinaleSession } from './bacardiGuessPlugin.js';

const ALL_FINALE_IDS: FinaleMinigameId[] = ['showdown', 'uno_bomb', 'bacardi_guess'];

export function createFinaleSession(
  preferred: FinaleMinigameId | 'random',
  finalists: ServerPlayerState[],
  ghosts: ServerPlayerState[],
  summitLeaderId: string | null,
  rng: () => number = Math.random,
): FinaleSession {
  const chosen: FinaleMinigameId =
    preferred === 'random'
      ? ALL_FINALE_IDS[Math.floor(rng() * ALL_FINALE_IDS.length)]
      : preferred;

  switch (chosen) {
    case 'showdown':
      return new ShowdownFinaleSession(finalists, ghosts, summitLeaderId, rng);
    case 'uno_bomb':
      return new UnoBombFinaleSession(finalists, ghosts, summitLeaderId, rng);
    case 'bacardi_guess':
      return new BacardiGuessFinaleSession(finalists, ghosts, summitLeaderId, rng);
  }
}
