import { afterEach, describe, expect, it } from 'vitest';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import type { ClientGameView } from '@cataclysm/shared';
import { createAppServer } from '../index.js';

function waitForSnapshot(
  socket: ClientSocket,
  predicate: (view: ClientGameView) => boolean,
  timeoutMs = 3000,
): Promise<ClientGameView> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('state:snapshot', onSnap);
      reject(new Error('Timed out waiting for state:snapshot'));
    }, timeoutMs);

    const onSnap = (view: ClientGameView) => {
      if (predicate(view)) {
        clearTimeout(timer);
        socket.off('state:snapshot', onSnap);
        resolve(view);
      }
    };
    socket.on('state:snapshot', onSnap);
  });
}

function emitAck<T = Record<string, unknown>>(
  socket: ClientSocket,
  event: string,
  payload: unknown = {},
): Promise<T> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res: T) => resolve(res));
  });
}

describe('Socket.IO Multiplayer & Reconnection Integration', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it('supports room create, second player join, AI fill, anti-cheat snapshot isolation, D20 roll, and reconnectToken restore', async () => {
    const { fastify } = await createAppServer();
    await fastify.listen({ port: 0, host: '127.0.0.1' });
    const addr = fastify.server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 3001;
    const url = `http://127.0.0.1:${port}`;

    cleanups.push(async () => {
      await fastify.close();
    });

    const hostSock = ioClient(url, { transports: ['websocket'] });
    const p2Sock = ioClient(url, { transports: ['websocket'] });
    cleanups.push(async () => {
      hostSock.disconnect();
      p2Sock.disconnect();
    });

    await Promise.all([
      new Promise<void>((r) => hostSock.once('connect', r)),
      new Promise<void>((r) => p2Sock.once('connect', r)),
    ]);

    const createRes = await emitAck<{
      ok: boolean;
      roomCode: string;
      playerId: string;
      reconnectToken: string;
    }>(hostSock, 'room:create', { playerName: '展博房主' });
    expect(createRes.ok).toBe(true);
    expect(createRes.roomCode).toHaveLength(6);

    const joinRes = await emitAck<{
      ok: boolean;
      playerId: string;
      reconnectToken: string;
    }>(p2Sock, 'room:join', {
      roomCode: createRes.roomCode,
      playerName: '诺澜挑战者',
    });
    expect(joinRes.ok).toBe(true);

    // Player 2 readies up, host fills remaining 4 slots with AI bots and starts
    await emitAck(p2Sock, 'room:ready');
    await emitAck(hostSock, 'room:fill_bots');

    const hostStartSnap = waitForSnapshot(hostSock, (v) => v.phase === 'DAY_TURN_MAIN');
    const p2StartSnap = waitForSnapshot(p2Sock, (v) => v.phase === 'DAY_TURN_MAIN');

    const startRes = await emitAck<{ ok: boolean }>(hostSock, 'room:start');
    expect(startRes.ok).toBe(true);

    const [hView, p2View] = await Promise.all([hostStartSnap, p2StartSnap]);
    expect(hView.players).toHaveLength(6);
    expect(hView.me?.playerId).toBe(createRes.playerId);
    expect(p2View.me?.playerId).toBe(joinRes.playerId);
    // Anti-cheat: players have distinct private hands and cannot see each other's roles
    expect(hView.me?.hand[0].uid).not.toBe(p2View.me?.hand[0].uid);
    expect(hView.players.every((p) => p.revealedRoleId === undefined)).toBe(true);

    expect(hView.players[0].hp).toBe(5);
    expect(p2View.players[0]).not.toHaveProperty('hp');
    expect(p2View.players[0].health).toBe('健康');
    const history = await emitAck<Pick<ClientGameView, 'logs' | 'chat'>>(hostSock, 'room:history');
    expect(history.logs).toEqual(hView.logs);
    expect(history.chat).toEqual(hView.chat);
    expect(Object.keys(history).sort()).toEqual(['chat', 'logs']);

    // Host rolls D20 on turn 1
    const afterRollPromise = waitForSnapshot(hostSock, (v) => v.lastDiceRoll !== null);
    const rollRes = await emitAck<{ ok: boolean }>(hostSock, 'game:action', {
      type: 'DAY_ROLL_D20',
    });
    expect(rollRes.ok).toBe(true);
    const afterRoll = await afterRollPromise;
    expect(afterRoll.lastDiceRoll?.rawRoll).toBeGreaterThanOrEqual(1);
    expect(afterRoll.lastDiceRoll?.rawRoll).toBeLessThanOrEqual(20);

    // Disconnect Player 2 and reconnect via a brand-new socket using reconnectToken!
    p2Sock.disconnect();
    const p2RejoinSock = ioClient(url, { transports: ['websocket'] });
    cleanups.push(async () => {
      p2RejoinSock.disconnect();
    });
    await new Promise<void>((r) => p2RejoinSock.once('connect', r));

    const rejoinSnapPromise = waitForSnapshot(p2RejoinSock, (v) => v.me?.playerId === joinRes.playerId);
    const rejoinRes = await emitAck<{ ok: boolean; playerId: string }>(p2RejoinSock, 'room:join', {
      roomCode: createRes.roomCode,
      playerName: '诺澜挑战者',
      reconnectToken: joinRes.reconnectToken,
    });
    expect(rejoinRes.ok).toBe(true);
    expect(rejoinRes.playerId).toBe(joinRes.playerId);

    const rejoinedView = await rejoinSnapPromise;
    expect(rejoinedView.me?.roleId).toBe(p2View.me?.roleId);
    expect(rejoinedView.me?.hand.length).toBe(p2View.me?.hand.length);
  });
});
