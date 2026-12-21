import {
  GameRoomEngine as PortableGameRoomEngine,
  type EngineActionResult,
} from '@cataclysm/shared';
import { logMatchAudit, logOps } from '../logger.js';

export type { EngineActionResult };

export class GameRoomEngine extends PortableGameRoomEngine {
  constructor(
    roomCode: string,
    hostName: string,
    hostSocketId: string | null,
    rng: () => number = Math.random,
    hostAvatarUrl: string | null = null,
  ) {
    super(roomCode, hostName, hostSocketId, rng, { logOps, logMatchAudit }, hostAvatarUrl);
  }
}
