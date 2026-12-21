import type { Server as IOServer, Socket } from 'socket.io';
import type {
  GameActionPayload,
  RoomConfigUpdatePayload,
  SoloLessonId,
} from '@cataclysm/shared';
import { GameRoomEngine } from '../engine/gameEngine.js';
import { projectRoomForViewer } from '../projector/viewProjector.js';
import { getProfileAvatar } from '../avatarStore.js';
import { logOps } from '../logger.js';

interface SocketSession {
  roomCode: string;
  playerId: string | null;
  isSpectator: boolean;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DEFAULT_EMPTY_GAME_OVER_TTL_MS = 60 * 1000; // 1 min after everyone leaves a finished room
const DEFAULT_EMPTY_SOLO_TTL_MS = 3 * 60 * 1000; // 3 min for disconnected solo/AI-only practice rooms
const DEFAULT_EMPTY_MATCH_TTL_MS = 4 * 60 * 1000; // 4 min for disconnected multiplayer matches

export class RoomManager {
  private rooms = new Map<string, GameRoomEngine>();
  private lastHumanActiveAt = new Map<string, number>();
  private sessions = new Map<string, SocketSession>();
  private io: IOServer;
  private tickTimer: NodeJS.Timeout | null = null;

  constructor(io: IOServer) {
    this.io = io;
    this.tickTimer = setInterval(() => this.tickAllRooms(), 350);
  }

  public dispose(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return `R${Date.now().toString(36).slice(-5).toUpperCase()}`;
  }

  public createRoom(socket: Socket, playerName: string, avatarUrl?: string | null): {
    ok: boolean;
    roomCode?: string;
    playerId?: string;
    reconnectToken?: string;
    error?: string;
  } {
    const now = Date.now();
    this.reclaimStaleRooms(now);

    const maxRooms = Number(process.env.MAX_ROOMS ?? 25);
    if (this.rooms.size >= maxRooms) {
      // Last-resort eviction: clear the oldest completely disconnected GAME_OVER or LOBBY room
      let evictCode: string | null = null;
      let oldestTs = Infinity;
      for (const [code, eng] of this.rooms.entries()) {
        if (!this.hasConnectedHuman(eng) && (eng.state.phase === 'GAME_OVER' || eng.state.phase === 'LOBBY')) {
          const ts = this.lastHumanActiveAt.get(code) ?? eng.state.createdAt;
          if (ts < oldestTs) {
            oldestTs = ts;
            evictCode = code;
          }
        }
      }
      if (evictCode) {
        this.deleteRoom(evictCode, 'capacity_evict');
      }
    }
    if (this.rooms.size >= maxRooms) {
      return { ok: false, error: `当前服务器房间数已达上限（${maxRooms}），请稍后再试或加入已有房间` };
    }

    this.leaveCurrentRoom(socket);

    const code = this.generateRoomCode();
    const resolvedAvatar = avatarUrl !== undefined ? avatarUrl : getProfileAvatar(playerName);
    const engine = new GameRoomEngine(code, playerName, socket.id, Math.random, resolvedAvatar);
    this.rooms.set(code, engine);
    this.lastHumanActiveAt.set(code, now);

    const host = engine.state.players[0];
    this.sessions.set(socket.id, {
      roomCode: code,
      playerId: host.id,
      isSpectator: false,
    });
    socket.join(code);
    this.broadcastRoom(code);

    logOps('ROOM:CREATE', {
      room: code,
      host: playerName,
      ip: (socket.data.clientIp as string | undefined) ?? 'unknown',
      activeRooms: this.rooms.size,
    });

    return {
      ok: true,
      roomCode: code,
      playerId: host.id,
      reconnectToken: host.reconnectToken,
    };
  }

  public createSoloPracticeRoom(
    socket: Socket,
    playerName: string,
    lesson?: SoloLessonId,
    avatarUrl?: string | null,
  ): {
    ok: boolean;
    roomCode?: string;
    playerId?: string;
    reconnectToken?: string;
    error?: string;
  } {
    const created = this.createRoom(socket, playerName, avatarUrl);
    if (!created.ok || !created.roomCode || !created.playerId) return created;
    const engine = this.rooms.get(created.roomCode);
    if (!engine) return { ok: false, error: '创建教学局失败' };

    if (lesson) {
      engine.configureSoloLesson(lesson);
    } else {
      engine.updateConfig(created.playerId, {
        maxPlayers: 4,
        enableKunlunSlave: false,
        enableSandbox: true,
        botSpeed: 'slow',
      });
    }
    engine.fillBots(created.playerId);
    engine.startGame(created.playerId);
    this.broadcastRoom(created.roomCode);
    logOps('ROOM:SOLO_START', {
      room: created.roomCode,
      player: playerName,
      lesson: lesson ?? 'sandbox',
      ip: (socket.data.clientIp as string | undefined) ?? 'unknown',
      players: engine.state.players.length,
    });
    return created;
  }

  public joinRoom(
    socket: Socket,
    roomCode: string,
    playerName: string,
    reconnectToken?: string,
    asSpectator = false,
    avatarUrl?: string | null,
  ): {
    ok: boolean;
    roomCode?: string;
    playerId?: string;
    reconnectToken?: string;
    isSpectator?: boolean;
    error?: string;
  } {
    const code = roomCode.toUpperCase();
    const engine = this.rooms.get(code);
    if (!engine) {
      return { ok: false, error: `找不到房间 ${code}，请检查房间码` };
    }

    this.leaveCurrentRoom(socket);

    const wasExisting = Boolean(
      reconnectToken && engine.state.players.some((p) => p.reconnectToken === reconnectToken),
    );
    const resolvedAvatar =
      avatarUrl !== undefined ? avatarUrl : wasExisting ? undefined : getProfileAvatar(playerName);
    const res = engine.joinPlayer(playerName, socket.id, reconnectToken, asSpectator, resolvedAvatar);
    if (!res.ok) return { ok: false, error: res.error };

    this.sessions.set(socket.id, {
      roomCode: code,
      playerId: res.player?.id ?? null,
      isSpectator: Boolean(res.isSpectator),
    });
    this.lastHumanActiveAt.set(code, Date.now());
    socket.join(code);
    this.broadcastRoom(code);

    logOps(
      res.isSpectator ? 'ROOM:SPECTATE' : wasExisting ? 'ROOM:RECONNECT' : 'ROOM:JOIN',
      {
        room: code,
        user: res.player?.name ?? playerName,
        ip: (socket.data.clientIp as string | undefined) ?? 'unknown',
        players: engine.state.players.length,
        spectators: engine.state.spectators.length,
      },
    );

    return {
      ok: true,
      roomCode: code,
      playerId: res.player?.id,
      reconnectToken: res.player?.reconnectToken,
      isSpectator: Boolean(res.isSpectator),
    };
  }

  public leaveCurrentRoom(socket: Socket): void {
    const session = this.sessions.get(socket.id);
    if (!session) return;

    const engine = this.rooms.get(session.roomCode);
    socket.leave(session.roomCode);
    this.sessions.delete(socket.id);

    if (engine) {
      const leavingPlayer = session.playerId
        ? engine.state.players.find((p) => p.id === session.playerId)
        : null;
      engine.handleDisconnect(socket.id);
      logOps('ROOM:DISCONNECT', {
        room: session.roomCode,
        user: leavingPlayer?.name ?? (session.isSpectator ? 'spectator' : 'unknown'),
        phase: engine.state.phase,
      });
      const anyConnectedHuman = this.hasConnectedHuman(engine);
      if (!anyConnectedHuman && (engine.state.phase === 'LOBBY' || engine.state.phase === 'GAME_OVER')) {
        this.deleteRoom(session.roomCode, engine.state.phase === 'GAME_OVER' ? 'game_over_empty' : 'lobby_empty');
      } else {
        if (!anyConnectedHuman) {
          this.lastHumanActiveAt.set(session.roomCode, Date.now());
        }
        this.broadcastRoom(session.roomCode);
      }
    }
  }

  public handleToggleReady(socket: Socket) {
    return this.withPlayerRoom(socket, (engine, playerId) => engine.toggleReady(playerId));
  }

  public handleUpdateAvatar(socket: Socket, avatarUrl: string | null) {
    return this.withPlayerRoom(socket, (engine, playerId) => engine.updatePlayerAvatar(playerId, avatarUrl));
  }

  public handleUpdateConfig(socket: Socket, patch: RoomConfigUpdatePayload) {
    return this.withPlayerRoom(socket, (engine, playerId) => engine.updateConfig(playerId, patch));
  }

  public handleAddBot(socket: Socket) {
    return this.withPlayerRoom(socket, (engine, playerId) => engine.addBot(playerId));
  }

  public handleFillBots(socket: Socket) {
    return this.withPlayerRoom(socket, (engine, playerId) => engine.fillBots(playerId));
  }

  public handleRemoveBot(socket: Socket) {
    return this.withPlayerRoom(socket, (engine, playerId) => engine.removeBot(playerId));
  }

  public handleStartGame(socket: Socket) {
    return this.withPlayerRoom(socket, (engine, playerId) => engine.startGame(playerId));
  }

  public handleRestartToLobby(socket: Socket) {
    return this.withPlayerRoom(socket, (engine, playerId) => engine.restartToLobby(playerId));
  }

  public handleGameAction(socket: Socket, action: GameActionPayload) {
    return this.withPlayerRoom(socket, (engine, playerId) => engine.handleAction(playerId, action));
  }

  public getHistory(socket: Socket) {
    const session = this.sessions.get(socket.id);
    const state = session && this.rooms.get(session.roomCode)?.state;
    if (!state) return null;
    // Only public events, requested on demand instead of rebroadcast on every action.
    return { logs: state.logs, chat: state.chat };
  }

  public handleChat(socket: Socket, text: string) {
    return this.withPlayerRoom(socket, (engine, playerId) => engine.handleChat(playerId, text));
  }

  public getRoomSummaryCount(): number {
    return this.rooms.size;
  }

  private withPlayerRoom(
    socket: Socket,
    fn: (engine: GameRoomEngine, playerId: string) => { ok: boolean; error?: string },
  ): { ok: boolean; error?: string } {
    const session = this.sessions.get(socket.id);
    if (!session || session.isSpectator || !session.playerId) {
      return { ok: false, error: '你当前不在可操作的游戏席位中' };
    }
    const engine = this.rooms.get(session.roomCode);
    if (!engine) return { ok: false, error: '房间不存在' };

    const res = fn(engine, session.playerId);
    if (res.ok) {
      this.lastHumanActiveAt.set(session.roomCode, Date.now());
      this.broadcastRoom(session.roomCode);
    }
    return res;
  }

  public broadcastRoom(roomCode: string): void {
    const engine = this.rooms.get(roomCode);
    if (!engine) return;

    // Individually project per connected player (Anti-cheat isolation!)
    for (const p of engine.state.players) {
      if (p.socketId && p.isConnected) {
        const view = projectRoomForViewer(engine.state, p.id, false);
        this.io.to(p.socketId).emit('state:snapshot', view);
      }
    }

    // Spectators get sanitized public-only view
    if (engine.state.spectators.length > 0) {
      const specView = projectRoomForViewer(engine.state, null, true);
      for (const spec of engine.state.spectators) {
        this.io.to(spec.socketId).emit('state:snapshot', specView);
      }
    }
  }

  private hasConnectedHuman(engine: GameRoomEngine): boolean {
    return (
      engine.state.players.some((p) => !p.isBot && p.isConnected) ||
      engine.state.spectators.length > 0
    );
  }

  private deleteRoom(code: string, reason: string): void {
    this.rooms.delete(code);
    this.lastHumanActiveAt.delete(code);
    logOps('ROOM:CLOSE_EMPTY', { room: code, reason, activeRooms: this.rooms.size });
  }

  public reclaimStaleRooms(now: number = Date.now()): number {
    const emptyGameOverTtlMs = Number(process.env.EMPTY_GAME_OVER_TTL_MS ?? DEFAULT_EMPTY_GAME_OVER_TTL_MS);
    const emptySoloTtlMs = Number(process.env.EMPTY_SOLO_TTL_MS ?? DEFAULT_EMPTY_SOLO_TTL_MS);
    const emptyMatchTtlMs = Number(process.env.EMPTY_MATCH_TTL_MS ?? DEFAULT_EMPTY_MATCH_TTL_MS);

    let removed = 0;
    for (const [code, engine] of this.rooms.entries()) {
      if (this.hasConnectedHuman(engine)) {
        this.lastHumanActiveAt.set(code, now);
        continue;
      }
      const lastActive = this.lastHumanActiveAt.get(code) ?? engine.state.createdAt;
      const idleMs = now - lastActive;
      const humanCount = engine.state.players.filter((p) => !p.isBot).length;
      const ttlMs =
        engine.state.phase === 'LOBBY' || engine.state.phase === 'GAME_OVER'
          ? emptyGameOverTtlMs
          : humanCount <= 1
            ? emptySoloTtlMs
            : emptyMatchTtlMs;

      if (idleMs >= ttlMs) {
        this.deleteRoom(code, `stale_${engine.state.phase.toLowerCase()}`);
        removed += 1;
      }
    }
    return removed;
  }

  private tickAllRooms(): void {
    const now = Date.now();
    this.reclaimStaleRooms(now);
    for (const [code, engine] of this.rooms.entries()) {
      if (engine.tick(now)) {
        this.broadcastRoom(code);
      }
    }
  }
}
