import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import { Server as IOServer } from 'socket.io';
import {
  ChatSendSchema,
  GameActionSchema,
  PlayerAvatarUpdateSchema,
  RoomConfigUpdateSchema,
  RoomCreateSchema,
  RoomJoinSchema,
  SoloPracticeCreateSchema,
} from '@cataclysm/shared';
import {
  clearProfileAvatar,
  getProfileAvatar,
  readAvatarFile,
  saveAvatarFile,
} from './avatarStore.js';
import { RoomManager } from './room/roomManager.js';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

export async function createAppServer() {
  const fastify = Fastify({ logger: false, bodyLimit: 128 * 1024 });
  await fastify.register(cors, { origin: true });

  // Basic security headers on all HTTP responses
  fastify.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('X-Robots-Tag', 'noindex, nofollow');
  });

  const maxConnPerIp = Number(process.env.MAX_CONN_PER_IP ?? 16);
  const ipConnCount = new Map<string, number>();

  const io = new IOServer(fastify.server, {
    cors: { origin: true, credentials: true },
    maxHttpBufferSize: 64 * 1024, // 64KB max payload per WebSocket message
  });

  const roomManager = new RoomManager(io);

  fastify.get('/health', async () => ({
    status: 'ok',
    game: '开天辟地之大地的裂变',
    activeRooms: roomManager.getRoomSummaryCount(),
    timestamp: Date.now(),
  }));

  // Persistent custom player avatar APIs
  fastify.post('/api/avatar', async (req, reply) => {
    const body = (req.body ?? {}) as { dataUrl?: unknown; playerName?: unknown };
    if (typeof body.dataUrl !== 'string') {
      return reply.code(400).send({ ok: false, error: '缺少头像图片数据' });
    }
    const playerName = typeof body.playerName === 'string' ? body.playerName : undefined;
    const saved = saveAvatarFile(body.dataUrl, playerName);
    if (!saved.ok) {
      return reply.code(400).send({ ok: false, error: saved.error });
    }
    return { ok: true, avatarUrl: saved.avatarUrl };
  });

  fastify.get('/api/avatars/:filename', async (req, reply) => {
    const params = req.params as { filename?: string };
    const found = params.filename ? readAvatarFile(params.filename) : null;
    if (!found) {
      return reply.code(404).send({ ok: false, error: '头像不存在' });
    }
    reply.type(found.contentType);
    reply.header('Cache-Control', 'public, max-age=31536000, immutable');
    return found.buffer;
  });

  fastify.get('/api/profile/avatar', async (req) => {
    const query = (req.query ?? {}) as { name?: unknown };
    const name = typeof query.name === 'string' ? query.name : '';
    return { ok: true, avatarUrl: getProfileAvatar(name) };
  });

  fastify.delete('/api/profile/avatar', async (req) => {
    const query = (req.query ?? {}) as { name?: unknown };
    const name = typeof query.name === 'string' ? query.name : '';
    clearProfileAvatar(name);
    return { ok: true };
  });

  // Optional production static file serving (when WEB_DIST_DIR is provided)
  const webDistDir = process.env.WEB_DIST_DIR ? path.resolve(process.env.WEB_DIST_DIR) : null;
  if (webDistDir && fs.existsSync(path.join(webDistDir, 'index.html'))) {
    fastify.get('/*', async (req, reply) => {
      const rawUrl = (req.url || '/').split('?')[0];
      if (rawUrl.startsWith('/socket.io') || rawUrl.startsWith('/api/')) {
        return reply.callNotFound();
      }
      const cleanRel = rawUrl === '/' ? 'index.html' : rawUrl.replace(/^\/+/, '');
      const candidate = path.resolve(webDistDir, cleanRel);
      const safePath =
        candidate.startsWith(webDistDir) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()
          ? candidate
          : path.join(webDistDir, 'index.html');

      const ext = path.extname(safePath).toLowerCase();
      reply.type(MIME_TYPES[ext] ?? 'application/octet-stream');
      if (safePath.includes(`${path.sep}assets${path.sep}`)) {
        reply.header('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        reply.header('Cache-Control', 'no-cache');
      }
      return fs.createReadStream(safePath);
    });
  }

  // Per-IP connection cap & simple per-socket event rate limit
  io.use((socket, next) => {
    const forwarded = socket.handshake.headers['x-real-ip'] || socket.handshake.headers['x-forwarded-for'];
    const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim() || socket.handshake.address;
    const count = ipConnCount.get(ip) ?? 0;
    if (count >= maxConnPerIp) {
      return next(new Error('Too many connections from this IP'));
    }
    ipConnCount.set(ip, count + 1);
    socket.data.clientIp = ip;
    next();
  });

  io.on('connection', (socket) => {
    let eventWindowStart = Date.now();
    let eventCount = 0;

    const allowEvent = (): boolean => {
      const now = Date.now();
      if (now - eventWindowStart > 5000) {
        eventWindowStart = now;
        eventCount = 0;
      }
      eventCount += 1;
      return eventCount <= 45;
    };

    socket.on('room:create', (raw, ack?: (res: unknown) => void) => {
      if (!allowEvent()) {
        ack?.({ ok: false, error: '操作过于频繁，请稍后再试' });
        return;
      }
      const parsed = RoomCreateSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, error: '请输入 1-16 字的昵称' });
        return;
      }
      ack?.(roomManager.createRoom(socket, parsed.data.playerName, parsed.data.avatarUrl));
    });

    socket.on('room:start_solo_practice', (raw, ack?: (res: unknown) => void) => {
      if (!allowEvent()) {
        ack?.({ ok: false, error: '操作过于频繁，请稍后再试' });
        return;
      }
      const parsed = SoloPracticeCreateSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, error: '请输入 1-16 字的昵称' });
        return;
      }
      ack?.(
        roomManager.createSoloPracticeRoom(
          socket,
          parsed.data.playerName,
          parsed.data.lesson,
          parsed.data.avatarUrl,
        ),
      );
    });

    socket.on('room:join', (raw, ack?: (res: unknown) => void) => {
      if (!allowEvent()) {
        ack?.({ ok: false, error: '操作过于频繁，请稍后再试' });
        return;
      }
      const parsed = RoomJoinSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, error: '房间码或昵称格式不正确' });
        return;
      }
      ack?.(
        roomManager.joinRoom(
          socket,
          parsed.data.roomCode,
          parsed.data.playerName,
          parsed.data.reconnectToken,
          parsed.data.asSpectator,
          parsed.data.avatarUrl,
        ),
      );
    });

    socket.on('room:ready', (_raw, ack?: (res: unknown) => void) => {
      if (!allowEvent()) return;
      ack?.(roomManager.handleToggleReady(socket));
    });

    socket.on('room:avatar', (raw, ack?: (res: unknown) => void) => {
      if (!allowEvent()) return;
      const parsed = PlayerAvatarUpdateSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, error: '头像格式无效或体积过大' });
        return;
      }
      ack?.(roomManager.handleUpdateAvatar(socket, parsed.data.avatarUrl ?? null));
    });

    socket.on('room:config', (raw, ack?: (res: unknown) => void) => {
      if (!allowEvent()) return;
      const parsed = RoomConfigUpdateSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, error: '房间配置参数无效' });
        return;
      }
      ack?.(roomManager.handleUpdateConfig(socket, parsed.data));
    });

    socket.on('room:add_bot', (_raw, ack?: (res: unknown) => void) => {
      if (!allowEvent()) return;
      ack?.(roomManager.handleAddBot(socket));
    });

    socket.on('room:fill_bots', (_raw, ack?: (res: unknown) => void) => {
      if (!allowEvent()) return;
      ack?.(roomManager.handleFillBots(socket));
    });

    socket.on('room:remove_bot', (_raw, ack?: (res: unknown) => void) => {
      if (!allowEvent()) return;
      ack?.(roomManager.handleRemoveBot(socket));
    });

    socket.on('room:start', (_raw, ack?: (res: unknown) => void) => {
      if (!allowEvent()) return;
      ack?.(roomManager.handleStartGame(socket));
    });

    socket.on('room:restart', (_raw, ack?: (res: unknown) => void) => {
      if (!allowEvent()) return;
      ack?.(roomManager.handleRestartToLobby(socket));
    });

    socket.on('game:action', (raw, ack?: (res: unknown) => void) => {
      if (!allowEvent()) {
        ack?.({ ok: false, error: '操作过于频繁' });
        return;
      }
      const parsed = GameActionSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, error: '游戏操作指令格式无效' });
        return;
      }
      ack?.(roomManager.handleGameAction(socket, parsed.data));
    });

    socket.on('room:history', (_raw, ack?: (res: unknown) => void) => {
      if (typeof ack === 'function') ack(allowEvent() ? roomManager.getHistory(socket) : null);
    });

    socket.on('chat:send', (raw, ack?: (res: unknown) => void) => {
      if (!allowEvent()) {
        ack?.({ ok: false, error: '发言太快啦，缓一缓' });
        return;
      }
      const parsed = ChatSendSchema.safeParse(raw);
      if (!parsed.success) {
        ack?.({ ok: false, error: '聊天消息不能为空且不超过 120 字' });
        return;
      }
      ack?.(roomManager.handleChat(socket, parsed.data.text));
    });

    socket.on('disconnect', () => {
      const ip = socket.data.clientIp as string | undefined;
      if (ip) {
        const cur = ipConnCount.get(ip) ?? 1;
        if (cur <= 1) ipConnCount.delete(ip);
        else ipConnCount.set(ip, cur - 1);
      }
      roomManager.leaveCurrentRoom(socket);
    });
  });

  fastify.addHook('onClose', async () => {
    roomManager.dispose();
    io.close();
  });

  return { fastify, io, roomManager };
}

const isMain = process.argv[1]?.endsWith('index.ts') || process.argv[1]?.endsWith('index.js');
if (isMain) {
  const port = Number(process.env.PORT ?? 3001);
  const host = process.env.HOST ?? '0.0.0.0';
  const { fastify } = await createAppServer();
  await fastify.listen({ port, host });
  console.log(`🌋 《开天辟地之大地的裂变》权威服务端已启动: http://${host}:${port}`);
}
