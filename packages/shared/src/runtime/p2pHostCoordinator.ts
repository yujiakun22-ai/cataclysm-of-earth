import {
  ChatSendSchema,
  GameActionSchema,
  PlayerAvatarUpdateSchema,
  RoomConfigUpdateSchema,
  RoomJoinSchema,
} from '../types/protocol.js';
import type { ClientGameView, SoloLessonId } from '../types/game.js';
import { GameRoomEngine, type EngineLogger } from './gameEngine.js';
import { projectRoomForViewer } from './viewProjector.js';

export type HostClientEvent =
  | 'room:join'
  | 'room:ready'
  | 'room:avatar'
  | 'room:config'
  | 'room:add_bot'
  | 'room:fill_bots'
  | 'room:remove_bot'
  | 'room:start'
  | 'room:restart'
  | 'game:action'
  | 'chat:send'
  | 'room:history';

export interface PeerSessionEntry {
  playerId: string | null;
  isSpectator: boolean;
}

export interface SnapshotDispatch {
  targetConnId: 'HOST' | string;
  view: ClientGameView;
}

export class BrowserHostCoordinator {
  public readonly engine: GameRoomEngine;
  public readonly hostPlayerId: string;
  private readonly peers = new Map<string, PeerSessionEntry>();

  constructor(
    roomCode: string,
    hostName: string,
    rng: () => number = Math.random,
    logger: EngineLogger = {},
    hostAvatarUrl: string | null = null,
  ) {
    this.engine = new GameRoomEngine(roomCode.toUpperCase(), hostName, 'HOST', rng, logger, hostAvatarUrl);
    this.hostPlayerId = this.engine.state.players[0].id;
    this.peers.set('HOST', { playerId: this.hostPlayerId, isSpectator: false });
  }

  public static createSolo(
    roomCode: string,
    playerName: string,
    lesson?: SoloLessonId,
    rng: () => number = Math.random,
    hostAvatarUrl: string | null = null,
  ): BrowserHostCoordinator {
    const coord = new BrowserHostCoordinator(roomCode, playerName, rng, {}, hostAvatarUrl);
    if (lesson) {
      coord.engine.configureSoloLesson(lesson);
    } else {
      coord.engine.updateConfig(coord.hostPlayerId, {
        maxPlayers: 4,
        enableKunlunSlave: false,
        enableSandbox: true,
        botSpeed: 'slow',
      });
    }
    coord.engine.fillBots(coord.hostPlayerId);
    coord.engine.startGame(coord.hostPlayerId);
    return coord;
  }

  public getHostCredentials(): { roomCode: string; playerId: string; reconnectToken: string } {
    const host = this.engine.state.players[0];
    return {
      roomCode: this.engine.state.roomCode,
      playerId: host.id,
      reconnectToken: host.reconnectToken,
    };
  }

  public handlePeerRequest(
    connId: string,
    event: HostClientEvent,
    rawPayload: unknown = {},
  ): { response: Record<string, unknown> | null; changed: boolean } {
    if (event === 'room:join') {
      const parsed = RoomJoinSchema.safeParse(rawPayload);
      if (!parsed.success) {
        return { response: { ok: false, error: '房间码或昵称格式不正确' }, changed: false };
      }
      if (parsed.data.roomCode !== this.engine.state.roomCode) {
        return { response: { ok: false, error: `房间码 ${parsed.data.roomCode} 不匹配` }, changed: false };
      }
      const res = this.engine.joinPlayer(
        parsed.data.playerName,
        connId,
        parsed.data.reconnectToken,
        parsed.data.asSpectator,
        parsed.data.avatarUrl,
      );
      if (!res.ok) {
        return { response: { ok: false, error: res.error }, changed: false };
      }
      this.peers.set(connId, {
        playerId: res.player?.id ?? null,
        isSpectator: Boolean(res.isSpectator),
      });
      return {
        response: {
          ok: true,
          roomCode: this.engine.state.roomCode,
          playerId: res.player?.id,
          reconnectToken: res.player?.reconnectToken,
          isSpectator: Boolean(res.isSpectator),
        },
        changed: true,
      };
    }

    const session = this.peers.get(connId);
    if (event === 'room:history') {
      if (!session) return { response: null, changed: false };
      return {
        response: {
          logs: this.engine.state.logs,
          chat: this.engine.state.chat,
        },
        changed: false,
      };
    }

    if (!session || session.isSpectator || !session.playerId) {
      return { response: { ok: false, error: '你当前不在可操作的游戏席位中' }, changed: false };
    }

    const pid = session.playerId;
    switch (event) {
      case 'room:ready': {
        const res = this.engine.toggleReady(pid);
        return { response: { ...res }, changed: res.ok };
      }
      case 'room:avatar': {
        const parsed = PlayerAvatarUpdateSchema.safeParse(rawPayload);
        if (!parsed.success) {
          return { response: { ok: false, error: '头像格式无效或体积过大' }, changed: false };
        }
        const res = this.engine.updatePlayerAvatar(pid, parsed.data.avatarUrl ?? null);
        return { response: { ...res }, changed: res.ok };
      }
      case 'room:config': {
        const parsed = RoomConfigUpdateSchema.safeParse(rawPayload);
        if (!parsed.success) {
          return { response: { ok: false, error: '房间配置参数无效' }, changed: false };
        }
        const res = this.engine.updateConfig(pid, parsed.data);
        return { response: { ...res }, changed: res.ok };
      }
      case 'room:add_bot': {
        const res = this.engine.addBot(pid);
        return { response: { ...res }, changed: res.ok };
      }
      case 'room:fill_bots': {
        const res = this.engine.fillBots(pid);
        return { response: { ...res }, changed: res.ok };
      }
      case 'room:remove_bot': {
        const res = this.engine.removeBot(pid);
        return { response: { ...res }, changed: res.ok };
      }
      case 'room:start': {
        const res = this.engine.startGame(pid);
        return { response: { ...res }, changed: res.ok };
      }
      case 'room:restart': {
        const res = this.engine.restartToLobby(pid);
        return { response: { ...res }, changed: res.ok };
      }
      case 'game:action': {
        const parsed = GameActionSchema.safeParse(rawPayload);
        if (!parsed.success) {
          return { response: { ok: false, error: '游戏操作指令格式无效' }, changed: false };
        }
        const res = this.engine.handleAction(pid, parsed.data);
        return { response: { ...res }, changed: res.ok };
      }
      case 'chat:send': {
        const parsed = ChatSendSchema.safeParse(rawPayload);
        if (!parsed.success) {
          return { response: { ok: false, error: '聊天消息不能为空且不超过 120 字' }, changed: false };
        }
        const res = this.engine.handleChat(pid, parsed.data.text);
        return { response: { ...res }, changed: res.ok };
      }
      default:
        return { response: { ok: false, error: '不支持的指令' }, changed: false };
    }
  }

  public handlePeerDisconnect(connId: string): boolean {
    if (connId === 'HOST') return false;
    if (!this.peers.has(connId)) return false;
    this.peers.delete(connId);
    this.engine.handleDisconnect(connId);
    return true;
  }

  public tick(now: number = Date.now()): boolean {
    return this.engine.tick(now);
  }

  public buildSnapshots(): SnapshotDispatch[] {
    const out: SnapshotDispatch[] = [];
    for (const [connId, session] of this.peers.entries()) {
      out.push({
        targetConnId: connId,
        view: projectRoomForViewer(
          this.engine.state,
          session.isSpectator ? null : session.playerId,
          session.isSpectator,
        ),
      });
    }
    return out;
  }
}
