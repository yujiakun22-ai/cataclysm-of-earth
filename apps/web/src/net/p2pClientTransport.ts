import type { DataConnection, Peer } from 'peerjs';
import {
  BrowserHostCoordinator,
  type ClientGameView,
  type HostClientEvent,
  type SoloLessonId,
} from '@cataclysm/shared';

const PEER_PREFIX = 'cataclysm-earth-v1-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
];

type WireMessage =
  | { kind: 'req'; reqId: string; event: HostClientEvent; payload?: unknown }
  | { kind: 'ack'; reqId: string; res: Record<string, unknown> | null }
  | { kind: 'snapshot'; view: ClientGameView };

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

export interface P2PTransportCallbacks {
  onSnapshot: (view: ClientGameView) => void;
  onStatusChange?: (info: { role: 'idle' | 'solo' | 'host' | 'guest'; roomCode?: string }) => void;
  onDisconnect?: (reason: string) => void;
}

export class P2PClientTransport {
  private callbacks: P2PTransportCallbacks;
  private role: 'idle' | 'solo' | 'host' | 'guest' = 'idle';
  private hostCoordinator: BrowserHostCoordinator | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private peer: Peer | null = null;
  private guestConns = new Map<string, DataConnection>();
  private hostConn: DataConnection | null = null;
  private pendingAcks = new Map<
    string,
    { resolve: (res: Record<string, unknown> | null) => void; timer: ReturnType<typeof setTimeout> }
  >();
  private reqSeq = 0;
  private resetEpoch = 0;
  private unloadHandler: ((e: BeforeUnloadEvent) => void) | null = null;

  constructor(callbacks: P2PTransportCallbacks) {
    this.callbacks = callbacks;
  }

  public getRole(): 'idle' | 'solo' | 'host' | 'guest' {
    return this.role;
  }

  public reset(): void {
    this.resetEpoch += 1;
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    for (const { resolve, timer } of this.pendingAcks.values()) {
      clearTimeout(timer);
      resolve({ ok: false, error: '连接已断开' });
    }
    this.pendingAcks.clear();

    for (const conn of this.guestConns.values()) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.guestConns.clear();

    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {
        // ignore
      }
      this.hostConn = null;
    }

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }

    if (this.unloadHandler) {
      window.removeEventListener('beforeunload', this.unloadHandler);
      this.unloadHandler = null;
    }

    this.hostCoordinator = null;
    this.role = 'idle';
    this.callbacks.onStatusChange?.({ role: 'idle' });
  }

  private startHostTickLoop(): void {
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.tickTimer = setInterval(() => {
      if (!this.hostCoordinator) return;
      if (this.hostCoordinator.tick(Date.now())) {
        this.broadcastFromHost();
      }
    }, 350);
  }

  private broadcastFromHost(): void {
    if (!this.hostCoordinator) return;
    for (const dispatch of this.hostCoordinator.buildSnapshots()) {
      if (dispatch.targetConnId === 'HOST') {
        this.callbacks.onSnapshot(dispatch.view);
      } else {
        const conn = this.guestConns.get(dispatch.targetConnId);
        if (conn?.open) {
          conn.send({ kind: 'snapshot', view: dispatch.view } satisfies WireMessage);
        }
      }
    }
  }

  /**
   * 0ms zero-network local browser solo game (Solo Trilogy Lessons 1-3 or Sandbox)
   */
  public startSoloPractice(
    playerName: string,
    lesson?: SoloLessonId,
    avatarUrl?: string | null,
  ): { ok: true; roomCode: string; playerId: string; reconnectToken: string } {
    this.reset();
    const code = generateRoomCode();
    const coord = BrowserHostCoordinator.createSolo(code, playerName, lesson, Math.random, avatarUrl ?? null);
    this.hostCoordinator = coord;
    this.role = 'solo';
    this.callbacks.onStatusChange?.({ role: 'solo', roomCode: code });
    this.startHostTickLoop();
    this.broadcastFromHost();
    return { ok: true, ...coord.getHostCredentials() };
  }

  /**
   * Host an online 4-8 player WebRTC P2P room with a deterministic 6-character room code.
   */
  public async createHostRoom(playerName: string, avatarUrl?: string | null): Promise<{
    ok: boolean;
    roomCode?: string;
    playerId?: string;
    reconnectToken?: string;
    error?: string;
  }> {
    this.reset();
    const epoch = this.resetEpoch;
    const { Peer: PeerCtor } = await import('peerjs');
    if (epoch !== this.resetEpoch) {
      return { ok: false, error: '连接模式已切换' };
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      if (epoch !== this.resetEpoch) {
        return { ok: false, error: '连接模式已切换' };
      }
      const code = generateRoomCode();
      const peerId = `${PEER_PREFIX}${code}`;

      const opened = await new Promise<{ ok: boolean; peer?: Peer; error?: string; retry?: boolean }>((resolve) => {
        const peer = new PeerCtor(peerId, {
          debug: 0,
          config: { iceServers: ICE_SERVERS },
        });
        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          peer.destroy();
          resolve({ ok: false, error: '连接 P2P 公共信令超时，请检查网络或稍后重试' });
        }, 9000);

        peer.on('open', () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve({ ok: true, peer });
        });

        peer.on('error', (err: { type?: string; message?: string }) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          peer.destroy();
          if (err?.type === 'unavailable-id') {
            resolve({ ok: false, retry: true });
          } else {
            resolve({
              ok: false,
              error: `P2P 建房失败（${err?.type ?? '网络异常'}），单人三部曲仍可随时秒开`,
            });
          }
        });
      });

      if (opened.retry) continue;
      if (!opened.ok || !opened.peer) {
        return { ok: false, error: opened.error ?? '创建 P2P 房间失败' };
      }
      if (epoch !== this.resetEpoch) {
        try {
          opened.peer.destroy();
        } catch {
          // ignore
        }
        return { ok: false, error: '连接模式已切换' };
      }

      const peer = opened.peer;
      const coord = new BrowserHostCoordinator(code, playerName, Math.random, {}, avatarUrl ?? null);
      this.peer = peer;
      this.hostCoordinator = coord;
      this.role = 'host';
      this.callbacks.onStatusChange?.({ role: 'host', roomCode: code });

      this.unloadHandler = (e: BeforeUnloadEvent) => {
        if (this.guestConns.size > 0) {
          e.preventDefault();
          e.returnValue = '';
        }
      };
      window.addEventListener('beforeunload', this.unloadHandler);

      peer.on('connection', (conn) => {
        const connId = `peer_${conn.peer}_${Date.now()}_${Math.floor(Math.random() * 999)}`;
        this.guestConns.set(connId, conn);

        conn.on('data', (raw) => {
          const msg = raw as WireMessage;
          if (!msg || msg.kind !== 'req' || !this.hostCoordinator) return;
          const { response, changed } = this.hostCoordinator.handlePeerRequest(
            connId,
            msg.event,
            msg.payload,
          );
          if (conn.open) {
            conn.send({ kind: 'ack', reqId: msg.reqId, res: response } satisfies WireMessage);
          }
          if (changed) {
            this.broadcastFromHost();
          }
        });

        conn.on('close', () => {
          this.guestConns.delete(connId);
          if (this.hostCoordinator?.handlePeerDisconnect(connId)) {
            this.broadcastFromHost();
          }
        });

        conn.on('error', () => {
          this.guestConns.delete(connId);
          if (this.hostCoordinator?.handlePeerDisconnect(connId)) {
            this.broadcastFromHost();
          }
        });
      });

      this.startHostTickLoop();
      this.broadcastFromHost();
      return { ok: true, ...coord.getHostCredentials() };
    }

    return { ok: false, error: '生成房间码冲突，请重试一次' };
  }

  /**
   * Join an existing P2P room hosted in a friend's browser by 6-char room code.
   */
  public async joinRoom(
    roomCode: string,
    playerName: string,
    reconnectToken?: string,
    asSpectator = false,
    avatarUrl?: string | null,
  ): Promise<{
    ok: boolean;
    roomCode?: string;
    playerId?: string;
    reconnectToken?: string;
    isSpectator?: boolean;
    error?: string;
  }> {
    this.reset();
    const epoch = this.resetEpoch;
    const cleanCode = roomCode.trim().toUpperCase();
    const { Peer: PeerCtor } = await import('peerjs');
    if (epoch !== this.resetEpoch) {
      return { ok: false, error: '连接模式已切换' };
    }

    const connected = await new Promise<{
      ok: boolean;
      peer?: Peer;
      conn?: DataConnection;
      error?: string;
    }>((resolve) => {
      const peer = new PeerCtor({
        debug: 0,
        config: { iceServers: ICE_SERVERS },
      });
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        peer.destroy();
        resolve({
          ok: false,
          error: `连接房间 ${cleanCode} 超时，请核对房间码或确认房主未关闭网页`,
        });
      }, 9000);

      peer.on('open', () => {
        const conn = peer.connect(`${PEER_PREFIX}${cleanCode}`, { reliable: true });
        conn.on('open', () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve({ ok: true, peer, conn });
        });
        conn.on('error', () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          peer.destroy();
          resolve({ ok: false, error: `找不到房间 ${cleanCode}，或房主已离开` });
        });
      });

      peer.on('error', (err: { type?: string }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        peer.destroy();
        resolve({
          ok: false,
          error:
            err?.type === 'peer-unavailable'
              ? `找不到房间 ${cleanCode}，请确认房主在 GitHub 页面已开房`
              : `P2P 连接失败（${err?.type ?? '网络异常'}）`,
        });
      });
    });

    if (!connected.ok || !connected.peer || !connected.conn) {
      return { ok: false, error: connected.error ?? '加入房间失败' };
    }
    if (epoch !== this.resetEpoch) {
      try {
        connected.conn.close();
        connected.peer.destroy();
      } catch {
        // ignore
      }
      return { ok: false, error: '连接模式已切换' };
    }

    this.peer = connected.peer;
    this.hostConn = connected.conn;
    this.role = 'guest';
    this.callbacks.onStatusChange?.({ role: 'guest', roomCode: cleanCode });

    connected.conn.on('data', (raw) => {
      const msg = raw as WireMessage;
      if (!msg) return;
      if (msg.kind === 'snapshot') {
        this.callbacks.onSnapshot(msg.view);
      } else if (msg.kind === 'ack') {
        const pending = this.pendingAcks.get(msg.reqId);
        if (pending) {
          clearTimeout(pending.timer);
          this.pendingAcks.delete(msg.reqId);
          pending.resolve(msg.res);
        }
      }
    });

    connected.conn.on('close', () => {
      if (this.role === 'guest') {
        this.callbacks.onDisconnect?.('与房主浏览器的 P2P 连接已断开');
      }
    });

    const joinRes = (await this.sendRequest('room:join', {
      roomCode: cleanCode,
      playerName,
      reconnectToken,
      asSpectator,
      ...(avatarUrl !== undefined ? { avatarUrl } : {}),
    })) as {
      ok?: boolean;
      roomCode?: string;
      playerId?: string;
      reconnectToken?: string;
      isSpectator?: boolean;
      error?: string;
    } | null;

    if (!joinRes?.ok) {
      this.reset();
      return { ok: false, error: joinRes?.error ?? '加入房间失败' };
    }

    return {
      ok: true,
      roomCode: joinRes.roomCode,
      playerId: joinRes.playerId,
      reconnectToken: joinRes.reconnectToken,
      isSpectator: joinRes.isSpectator,
    };
  }

  public async sendRequest(
    event: HostClientEvent,
    payload: unknown = {},
  ): Promise<Record<string, unknown> | null> {
    if ((this.role === 'solo' || this.role === 'host') && this.hostCoordinator) {
      const { response, changed } = this.hostCoordinator.handlePeerRequest('HOST', event, payload);
      if (changed) {
        this.broadcastFromHost();
      }
      return response;
    }

    if (this.role === 'guest' && this.hostConn?.open) {
      const reqId = `r_${++this.reqSeq}_${Date.now()}`;
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          this.pendingAcks.delete(reqId);
          resolve({ ok: false, error: '请求房主超时，请重试' });
        }, 6000);
        this.pendingAcks.set(reqId, { resolve, timer });
        this.hostConn!.send({ kind: 'req', reqId, event, payload } satisfies WireMessage);
      });
    }

    return { ok: false, error: '当前未连接到房间' };
  }
}
