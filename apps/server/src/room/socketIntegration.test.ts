import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import type { ClientGameView } from '@cataclysm/shared';
import { createAppServer } from '../index.js';

const SAMPLE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8XQAAAAASUVORK5CYII=';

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

    const hostSetupSnap = waitForSnapshot(hostSock, (v) => v.phase === 'SETUP_DEAL');
    const p2SetupSnap = waitForSnapshot(p2Sock, (v) => v.phase === 'SETUP_DEAL');

    const startRes = await emitAck<{ ok: boolean }>(hostSock, 'room:start');
    expect(startRes.ok).toBe(true);
    await Promise.all([hostSetupSnap, p2SetupSnap]);

    // Both human players submit >=3-char taboo keywords during SETUP_DEAL
    const hostStartSnap = waitForSnapshot(hostSock, (v) => v.phase === 'DAY_TURN_MAIN');
    const p2StartSnap = waitForSnapshot(p2Sock, (v) => v.phase === 'DAY_TURN_MAIN');
    expect(
      (await emitAck<{ ok: boolean }>(hostSock, 'game:action', {
        type: 'SUBMIT_TABOO_KEYWORD',
        keyword: '展博专属词',
      })).ok,
    ).toBe(true);
    expect(
      (await emitAck<{ ok: boolean }>(p2Sock, 'game:action', {
        type: 'SUBMIT_TABOO_KEYWORD',
        keyword: '诺澜秘密词',
      })).ok,
    ).toBe(true);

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

  it('uploads, persists, auto-restores custom player avatars on next login, and broadcasts live room:avatar updates', async () => {
    const tmpAvatarDir = path.resolve(process.cwd(), '../../data/test-avatars-int');
    const prevEnvDir = process.env.AVATAR_DIR;
    process.env.AVATAR_DIR = tmpAvatarDir;
    cleanups.push(async () => {
      if (prevEnvDir === undefined) delete process.env.AVATAR_DIR;
      else process.env.AVATAR_DIR = prevEnvDir;
      fs.rmSync(tmpAvatarDir, { recursive: true, force: true });
    });

    const { fastify } = await createAppServer();
    await fastify.listen({ port: 0, host: '127.0.0.1' });
    const addr = fastify.server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 3001;
    const url = `http://127.0.0.1:${port}`;
    cleanups.push(async () => {
      await fastify.close();
    });

    // 1. Upload avatar via HTTP and verify immutable fetch + profile lookup
    const uploadResp = await fetch(`${url}/api/avatar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerName: '黄四', dataUrl: SAMPLE_PNG_DATA_URL }),
    });
    expect(uploadResp.status).toBe(200);
    const uploadJson = (await uploadResp.json()) as { ok: boolean; avatarUrl: string };
    expect(uploadJson.ok).toBe(true);
    expect(uploadJson.avatarUrl).toMatch(/^\/api\/avatars\/[a-f0-9]{24}\.png$/);

    const imgResp = await fetch(`${url}${uploadJson.avatarUrl}`);
    expect(imgResp.status).toBe(200);
    expect(imgResp.headers.get('content-type')).toContain('image/png');

    const profileResp = await fetch(`${url}/api/profile/avatar?name=${encodeURIComponent('黄四')}`);
    const profileJson = (await profileResp.json()) as { ok: boolean; avatarUrl: string | null };
    expect(profileJson.avatarUrl).toBe(uploadJson.avatarUrl);

    // 2. Next login: creating a room with just playerName auto-restores server-persisted avatar!
    const sock = ioClient(url, { transports: ['websocket'] });
    cleanups.push(async () => {
      sock.disconnect();
    });
    await new Promise<void>((r) => sock.once('connect', r));

    const snapPromise = waitForSnapshot(sock, (v) => v.players.length === 1);
    const createRes = await emitAck<{ ok: boolean; roomCode: string }>(sock, 'room:create', {
      playerName: '黄四',
    });
    expect(createRes.ok).toBe(true);
    const snap = await snapPromise;
    expect(snap.players[0].avatarUrl).toBe(uploadJson.avatarUrl);

    // 3. Clearing avatar live via room:avatar broadcasts update to room
    const clearedSnapPromise = waitForSnapshot(sock, (v) => !v.players[0]?.avatarUrl);
    const clearRes = await emitAck<{ ok: boolean }>(sock, 'room:avatar', { avatarUrl: null });
    expect(clearRes.ok).toBe(true);
    const clearedSnap = await clearedSnapPromise;
    expect(clearedSnap.players[0].avatarUrl).toBeUndefined();
  });

  it('reclaims disconnected solo/finished rooms promptly so MAX_ROOMS is never exhausted by abandoned tabs (P0-9)', async () => {
    const prevMaxRooms = process.env.MAX_ROOMS;
    const prevSoloTtl = process.env.EMPTY_SOLO_TTL_MS;
    const prevGameOverTtl = process.env.EMPTY_GAME_OVER_TTL_MS;
    process.env.MAX_ROOMS = '2';
    process.env.EMPTY_SOLO_TTL_MS = '60';
    process.env.EMPTY_GAME_OVER_TTL_MS = '60';
    cleanups.push(async () => {
      if (prevMaxRooms === undefined) delete process.env.MAX_ROOMS;
      else process.env.MAX_ROOMS = prevMaxRooms;
      if (prevSoloTtl === undefined) delete process.env.EMPTY_SOLO_TTL_MS;
      else process.env.EMPTY_SOLO_TTL_MS = prevSoloTtl;
      if (prevGameOverTtl === undefined) delete process.env.EMPTY_GAME_OVER_TTL_MS;
      else process.env.EMPTY_GAME_OVER_TTL_MS = prevGameOverTtl;
    });

    const { fastify } = await createAppServer();
    await fastify.listen({ port: 0, host: '127.0.0.1' });
    const addr = fastify.server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 3001;
    const url = `http://127.0.0.1:${port}`;
    cleanups.push(async () => {
      await fastify.close();
    });

    // Spin up 3 sequential solo practice rooms on a server capped at MAX_ROOMS=2, disconnecting each tab
    for (let i = 1; i <= 3; i++) {
      const sock = ioClient(url, { transports: ['websocket'] });
      await new Promise<void>((r) => sock.once('connect', r));
      const res = await emitAck<{ ok: boolean; roomCode?: string; error?: string }>(
        sock,
        'room:start_solo_practice',
        { playerName: `学员${i}`, lesson: 1 },
      );
      expect(res.ok).toBe(true);
      sock.disconnect();
      // Wait just past the 60ms solo-empty TTL
      await new Promise((r) => setTimeout(r, 90));
    }

    // Wait one RoomManager tick interval (350ms) so the last disconnected room is garbage-collected automatically
    await new Promise((r) => setTimeout(r, 450));
    const healthResp = await fetch(`${url}/health`);
    const health = (await healthResp.json()) as { activeRooms: number };
    expect(health.activeRooms).toBe(0);
  });

  it('syncs turnTimeoutSec, roleComposition, and sandbox jump/role actions over Socket.IO (Phase 2)', async () => {
    const { fastify } = await createAppServer();
    await fastify.listen({ port: 0, host: '127.0.0.1' });
    const addr = fastify.server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 3001;
    const url = `http://127.0.0.1:${port}`;
    cleanups.push(async () => {
      await fastify.close();
    });

    const hostSock = ioClient(url, { transports: ['websocket'] });
    cleanups.push(async () => {
      hostSock.disconnect();
    });
    await new Promise<void>((r) => hostSock.once('connect', r));

    const created = await emitAck<{ ok: boolean; roomCode: string }>(hostSock, 'room:create', {
      playerName: '沙盒测试员',
    });
    expect(created.ok).toBe(true);

    const cfgRes = await emitAck<{ ok: boolean }>(hostSock, 'room:config', {
      maxPlayers: 8,
      enableSandbox: true,
      turnTimeoutSec: 60,
    });
    expect(cfgRes.ok).toBe(true);
    await emitAck(hostSock, 'room:fill_bots');

    const setupSnapPromise = waitForSnapshot(hostSock, (v) => v.phase === 'SETUP_DEAL');
    expect((await emitAck<{ ok: boolean }>(hostSock, 'room:start')).ok).toBe(true);
    await setupSnapPromise;

    const startSnapPromise = waitForSnapshot(hostSock, (v) => v.phase === 'DAY_TURN_MAIN');
    expect(
      (await emitAck<{ ok: boolean }>(hostSock, 'game:action', {
        type: 'SUBMIT_TABOO_KEYWORD',
        keyword: '沙盒禁词测试',
      })).ok,
    ).toBe(true);
    const startSnap = await startSnapPromise;

    expect(startSnap.config.turnTimeoutSec).toBe(60);
    expect(startSnap.phaseTimeoutSec).toBe(60);
    expect(startSnap.phaseDeadlineMs).not.toBeNull();
    expect(startSnap.roleComposition.find((r) => r.roleId === 'assassin')?.count).toBe(2);

    const jumpedSnapPromise = waitForSnapshot(hostSock, (v) => v.players[0]?.position === 18);
    expect(
      (await emitAck<{ ok: boolean }>(hostSock, 'game:action', { type: 'SANDBOX_JUMP_TILE', tileIndex: 18 })).ok,
    ).toBe(true);
    const jumped = await jumpedSnapPromise;
    expect(jumped.players[0].position).toBe(18);

    const roleSnapPromise = waitForSnapshot(hostSock, (v) => v.me?.roleId === 'demon_lord');
    expect(
      (
        await emitAck<{ ok: boolean }>(hostSock, 'game:action', {
          type: 'SANDBOX_SWITCH_ROLE',
          roleId: 'demon_lord',
        })
      ).ok,
    ).toBe(true);
    const switched = await roleSnapPromise;
    expect(switched.me?.roleId).toBe('demon_lord');
  });

  it('enforces >=3-char opening taboo keyword setup, hides keywords per viewer, and triggers alarm penalty on any player keyword in chat', async () => {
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

    const created = await emitAck<{ ok: boolean; roomCode: string; playerId: string }>(
      hostSock,
      'room:create',
      { playerName: '房主甲' },
    );
    expect(created.ok).toBe(true);
    const joined = await emitAck<{ ok: boolean; playerId: string }>(p2Sock, 'room:join', {
      roomCode: created.roomCode,
      playerName: '玩家乙',
    });
    expect(joined.ok).toBe(true);
    await emitAck(p2Sock, 'room:ready');
    await emitAck(hostSock, 'room:config', { maxPlayers: 4 });
    await emitAck(hostSock, 'room:fill_bots');

    const setupWait = waitForSnapshot(hostSock, (v) => v.phase === 'SETUP_DEAL');
    expect((await emitAck<{ ok: boolean }>(hostSock, 'room:start')).ok).toBe(true);
    const setupView = await setupWait;
    expect(setupView.me?.canSubmitTabooKeyword).toBe(true);
    // 2 bots already submitted, 2 humans still pending
    expect(setupView.activeTabooKeywordCount).toBe(2);

    // Reject <3-char keywords (including space-padded and punctuation-padded)
    expect(
      (await emitAck<{ ok: boolean; error?: string }>(hostSock, 'game:action', {
        type: 'SUBMIT_TABOO_KEYWORD',
        keyword: '哈哈',
      })).ok,
    ).toBe(false);
    expect(
      (await emitAck<{ ok: boolean; error?: string }>(hostSock, 'game:action', {
        type: 'SUBMIT_TABOO_KEYWORD',
        keyword: 'a b',
      })).ok,
    ).toBe(false);
    expect(
      (await emitAck<{ ok: boolean; error?: string }>(p2Sock, 'game:action', {
        type: 'SUBMIT_TABOO_KEYWORD',
        keyword: '哦！！',
      })).ok,
    ).toBe(false);

    // Host submits first -> stays in SETUP_DEAL until Player 2 also submits
    const hostSubmittedWait = waitForSnapshot(p2Sock, (v) => v.activeTabooKeywordCount === 3);
    expect(
      (await emitAck<{ ok: boolean }>(hostSock, 'game:action', {
        type: 'SUBMIT_TABOO_KEYWORD',
        keyword: '草莓奶昔',
      })).ok,
    ).toBe(true);
    const p2MidView = await hostSubmittedWait;
    expect(p2MidView.phase).toBe('SETUP_DEAL');
    expect(JSON.stringify(p2MidView)).not.toContain('草莓奶昔');

    // Player 2 submits -> transitions straight into DAY_TURN_MAIN
    const hostMatchStart = waitForSnapshot(hostSock, (v) => v.phase === 'DAY_TURN_MAIN');
    const p2MatchStart = waitForSnapshot(p2Sock, (v) => v.phase === 'DAY_TURN_MAIN');
    expect(
      (await emitAck<{ ok: boolean }>(p2Sock, 'game:action', {
        type: 'SUBMIT_TABOO_KEYWORD',
        keyword: '香蕉煎饼',
      })).ok,
    ).toBe(true);
    const [hStart, p2Start] = await Promise.all([hostMatchStart, p2MatchStart]);
    expect(hStart.activeTabooKeywordCount).toBe(4);
    expect(hStart.me?.myTabooKeyword).toBe('草莓奶昔');
    expect(p2Start.me?.myTabooKeyword).toBe('香蕉煎饼');
    expect(JSON.stringify(hStart)).not.toContain('香蕉煎饼');
    expect(JSON.stringify(p2Start)).not.toContain('草莓奶昔');

    // Typing legacy "为什么" must NOT trigger alarm!
    const safeChatWait = waitForSnapshot(hostSock, (v) => v.chat.some((c) => c.text.includes('为什么')));
    expect((await emitAck<{ ok: boolean }>(hostSock, 'chat:send', { text: '为什么今天天气真好' })).ok).toBe(true);
    const afterSafeChat = await safeChatWait;
    const safeMsg = afterSafeChat.chat.find((c) => c.text.includes('为什么'))!;
    expect(safeMsg.triggeredAlarm).toBe(false);
    expect(afterSafeChat.alarmFlashUntilMs).toBe(0);

    // Host typing Player 2's secret keyword triggers the red alarm penalty!
    const alarmWait = waitForSnapshot(
      hostSock,
      (v) => v.alarmFlashUntilMs > 0 && v.chat.some((c) => c.text.includes('香蕉煎饼')),
    );
    expect(
      (await emitAck<{ ok: boolean }>(hostSock, 'chat:send', { text: '中午想吃香蕉煎饼！' })).ok,
    ).toBe(true);
    const afterAlarm = await alarmWait;
    const alarmMsg = afterAlarm.chat.find((c) => c.text.includes('香蕉煎饼'))!;
    expect(alarmMsg.triggeredAlarm).toBe(true);
    const hostPubAfter = afterAlarm.players.find((p) => p.id === created.playerId)!;
    if (afterAlarm.me?.roleId !== 'immortal_elder') {
      expect(hostPubAfter.hp).toBe(4);
      expect(hostPubAfter.isTipsy).toBe(true);
    }

    // Player 2 typing Host's keyword with spaces also triggers alarm!
    const p2AlarmWait = waitForSnapshot(
      p2Sock,
      (v) => v.chat.some((c) => c.text.includes('草 莓 奶 昔') && c.triggeredAlarm),
    );
    expect(
      (await emitAck<{ ok: boolean }>(p2Sock, 'chat:send', { text: '来杯 草 莓 奶 昔 吧' })).ok,
    ).toBe(true);
    const afterP2Alarm = await p2AlarmWait;
    const p2PubAfter = afterP2Alarm.players.find((p) => p.id === joined.playerId)!;
    if (afterP2Alarm.me?.roleId !== 'immortal_elder') {
      expect(p2PubAfter.hp).toBe(4);
      expect(p2PubAfter.isTipsy).toBe(true);
    }
  });
});
