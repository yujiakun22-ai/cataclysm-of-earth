import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Bot, Camera, CheckCircle2, Copy, Crown, Globe, GraduationCap, Link2, Play, RefreshCw, Server, ShieldAlert, Sparkles, Timer, Trash2, Upload, UserPlus, Users, Wrench } from 'lucide-react';
import {
  ROLE_DEFINITIONS,
  ROLE_IDS,
  type RoleCompositionEntry,
  type RoleId,
  type SoloLessonId,
  type TurnTimeoutSec,
} from '@cataclysm/shared';
import { useGameStore } from '../stores/gameStore';

const BASE_6_ROLES: RoleId[] = [
  'immortal_elder',
  'mage',
  'assassin',
  'demon_ranger',
  'thief',
  'demon_lord',
];

function computePreviewRoleComposition(
  playerCount: number,
  enableKunlunSlave: boolean,
): RoleCompositionEntry[] {
  const count = Math.max(4, Math.min(8, playerCount));
  let pool: RoleId[];
  if (count === 4) {
    pool = ['immortal_elder', 'assassin', 'demon_ranger', 'demon_lord'];
  } else if (count === 5) {
    pool = ['immortal_elder', 'mage', 'assassin', 'demon_ranger', 'demon_lord'];
  } else if (count === 6) {
    pool = enableKunlunSlave
      ? ['immortal_elder', 'mage', 'assassin', 'demon_ranger', 'demon_lord', 'kunlun_slave']
      : [...BASE_6_ROLES];
  } else if (count === 7) {
    pool = [...BASE_6_ROLES, 'kunlun_slave'];
  } else {
    pool = [...BASE_6_ROLES, 'kunlun_slave', 'assassin'];
  }
  return ROLE_IDS.map((roleId) => ({
    roleId,
    count: pool.filter((r) => r === roleId).length,
  })).filter((entry) => entry.count > 0);
}

const LESSONS_KEY = 'cataclysm_lessons_done_v1';

function loadCompletedLessons(): number[] {
  try {
    const raw = localStorage.getItem(LESSONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((n) => typeof n === 'number') : [];
  } catch {
    return [];
  }
}

const SOLO_LESSONS: Array<{
  id: SoloLessonId;
  badge: string;
  title: string;
  duration: string;
  summary: string;
  finale: string;
}> = [
  {
    id: 1,
    badge: '第 1 课 · 新手必玩',
    title: '跑图互坑与红警报',
    duration: '约 3 分钟 · 20格短途',
    summary: '仅开放掷 D20 跑图、混装手牌、真心话防御与“全局暗设禁词”陷阱，无黑夜与密室干扰',
    finale: '终局：🍾 百加得冰锐盲猜',
  },
  {
    id: 2,
    badge: '第 2 课 · 进阶推理',
    title: '黑桃停电夜与识人',
    duration: '约 4 分钟 · 26格进阶',
    summary: '解锁黑夜职业技能、自动排雷情报板与 2 元宝主动指认，合成【登顶印记】赢护盾',
    finale: '终局：💣 UNO 炸弹大逃杀',
  },
  {
    id: 3,
    badge: '第 3 课 · 完全体毕业',
    title: '神鬼契约与 6 人掀桌',
    duration: '约 5 分钟 · 30格混战',
    summary: '全机制解锁！体验 5 元宝大冒险、贿赂 AI 展博、神鬼契约暗牌与场外幽灵捣乱',
    finale: '终局：🃏 极速创界梭哈',
  },
];

export function LobbyView() {
  const {
    transportMode,
    p2pRole,
    switchTransportMode,
    connected,
    view,
    savedSession,
    profileName,
    avatarUrl,
    avatarUploading,
    setProfileName,
    uploadAvatar,
    clearAvatar,
    syncServerProfileAvatar,
    createRoom,
    startSoloPractice,
    joinRoom,
    attemptReconnect,
    leaveRoom,
    toggleReady,
    updateConfig,
    addBot,
    fillBots,
    removeBot,
    startGame,
    showToast,
    setShowGuideModal,
  } = useGameStore();

  const [roomCodeInput, setRoomCodeInput] = useState(() => {
    try {
      const fromUrl = new URLSearchParams(window.location.search).get('room');
      return fromUrl ? fromUrl.trim().toUpperCase().slice(0, 8) : '';
    } catch {
      return '';
    }
  });
  const [busyAction, setBusyAction] = useState(false);
  const [customRoundsInput, setCustomRoundsInput] = useState('');
  const [avatarImgBroken, setAvatarImgBroken] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const playerName = profileName;

  useEffect(() => {
    setAvatarImgBroken(false);
  }, [avatarUrl]);

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await uploadAvatar(file, playerName);
  };
  const completedLessons = loadCompletedLessons();
  const nextRecommended: SoloLessonId = !completedLessons.includes(1)
    ? 1
    : !completedLessons.includes(2)
      ? 2
      : 3;

  const lobbyPreviewCount = view
    ? view.players.length >= 4
      ? view.players.length
      : view.config.maxPlayers
    : 6;
  const lobbyRoleComposition = useMemo<RoleCompositionEntry[]>(() => {
    if (!view) return [];
    if (view.roleComposition.length > 0) return view.roleComposition;
    return computePreviewRoleComposition(lobbyPreviewCount, view.config.enableKunlunSlave);
  }, [view, lobbyPreviewCount]);

  // Entry Screen (No Room Yet)
  if (!view) {
    return (
      <div className="mx-auto flex min-h-screen w-full max-w-5xl flex-col items-center justify-center overflow-x-hidden px-3 py-6 sm:px-4 sm:py-8">
        <div className="mb-5 w-full text-center sm:mb-6">
          <div className="mb-2.5 inline-flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-full border border-[#b8925e]/50 bg-[#142030]/80 px-3 py-1 text-[11px] font-semibold text-[#e8c688] shadow sm:px-4 sm:text-xs">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-sky-300" />
            <span>凛冬铁峰 · 60 格五重史诗创界山 · 4–8 人在线策略派对桌游</span>
          </div>
          <h1 className="bg-gradient-to-r from-sky-100 via-[#edd3a4] to-[#c4924c] bg-clip-text text-3xl font-black tracking-tight text-transparent drop-shadow sm:text-5xl">
            开天辟地之大地的裂变
          </h1>
          <p className="mx-auto mt-2.5 max-w-2xl text-xs text-slate-300 sm:text-sm">
            10 分钟打完下方 3 节单人速成短局即可吃透全部机制，与好友并肩攀登 60 格凛冬雪巅！
          </p>
        </div>

        {/* 3-Step Progressive Solo Onboarding Campaign */}
        <div className="wood-panel mb-6 w-full max-w-4xl rounded-3xl border border-emerald-400/35 p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <GraduationCap className="h-5 w-5 text-emerald-300" />
              <div>
                <h2 className="text-sm font-black text-emerald-200 sm:text-base">
                  展博速成三部曲 · 3 局从萌新变 8 人局老手（已通关 {completedLessons.length}/3）
                </h2>
                <p className="text-[11px] text-stone-300">
                  每局 3–5 分钟、只教一层新机制并解锁 1 款不同的创界山终局小游戏
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                disabled={!playerName.trim()}
                onClick={() => startSoloPractice(playerName.trim())}
                className="flex items-center gap-1 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-45"
              >
                <Wrench className="h-3.5 w-3.5" /> 自由沙盒练习局
              </button>
              <button
                onClick={() => setShowGuideModal(true)}
                className="flex items-center gap-1 rounded-xl border border-amber-400/45 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
              >
                <BookOpen className="h-3.5 w-3.5" /> 玩法图鉴
              </button>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {SOLO_LESSONS.map((lesson, idx) => {
              const done = completedLessons.includes(lesson.id);
              const recommended = !done && lesson.id === nextRecommended;
              const roman = ['壹', '贰', '叁'][idx];
              return (
                <button
                  key={lesson.id}
                  disabled={!playerName.trim()}
                  onClick={() => startSoloPractice(playerName.trim(), lesson.id)}
                  className={`btn-tactile flex flex-col justify-between rounded-2xl border p-4 text-left disabled:opacity-45 ${
                    recommended
                      ? 'border-emerald-300 bg-gradient-to-b from-emerald-900/80 via-emerald-950/90 to-slate-950 shadow-[0_5px_0_#064e3b,0_0_26px_rgba(52,211,153,0.3)]'
                      : done
                        ? 'border-amber-300/55 bg-gradient-to-b from-amber-950/65 to-stone-950/95 shadow-[0_4px_0_#451a03]'
                        : 'border-[#b8925e]/30 bg-gradient-to-b from-[#1a2432]/90 to-[#0e141e]/95 shadow-[0_4px_0_#090d14] hover:border-sky-300/50'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-black ${recommended ? 'bg-emerald-300 text-slate-950' : 'bg-amber-500/20 text-amber-200'}`}>
                        <span className="opacity-80">{roman} ·</span> {lesson.badge}
                      </span>
                      {done && (
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" /> 已通关
                        </span>
                      )}
                    </div>
                    <div className="mt-2 text-sm font-black text-amber-50">{lesson.title}</div>
                    <div className="mt-0.5 text-[11px] font-semibold text-cyan-300">{lesson.duration}</div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-stone-300">{lesson.summary}</p>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2 text-[11px]">
                    <span className="font-bold text-amber-300">{lesson.finale}</span>
                    <span className="font-black text-emerald-300">{done ? '再玩一次 →' : '立即开局 →'}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid w-full max-w-4xl min-w-0 gap-5 md:grid-cols-2">
          {/* Create Room Card */}
          <div className="wood-panel min-w-0 rounded-2xl p-4 sm:p-6">
            <h2 className="flex items-center gap-2 text-lg font-bold text-amber-200">
              <Crown className="h-5 w-5 text-amber-400" />
              开设客厅牌局
            </h2>
            <p className="mt-1 text-xs text-amber-100/65">
              创建 6 位房间码，可邀请 4–8 名好友联机，也支持 1 人建房 + AI 展博机器人补位立刻体验！
            </p>

            <div className="mt-4 flex items-center gap-3.5 rounded-2xl border border-amber-500/25 bg-black/35 p-3">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleAvatarFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={avatarUploading}
                onClick={() => avatarInputRef.current?.click()}
                title="点击上传自定义头像"
                className="group relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-amber-400/70 bg-gradient-to-br from-amber-600/80 to-stone-900 text-lg font-black text-amber-50 shadow-lg transition hover:border-amber-200 disabled:opacity-60"
              >
                {avatarUrl && !avatarImgBroken ? (
                  <img
                    src={avatarUrl}
                    alt="我的头像"
                    onError={() => setAvatarImgBroken(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span>{(playerName.trim() || '玩').slice(0, 1)}</span>
                )}
                <span className="absolute inset-0 flex items-center justify-center bg-black/55 opacity-0 transition group-hover:opacity-100">
                  <Camera className="h-5 w-5 text-amber-200" />
                </span>
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={avatarUploading}
                    onClick={() => avatarInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {avatarUploading ? '处理上传中…' : avatarUrl ? '更换头像' : '上传头像'}
                  </button>
                  {avatarUrl && (
                    <button
                      type="button"
                      disabled={avatarUploading}
                      onClick={() => void clearAvatar(playerName)}
                      className="inline-flex items-center gap-1 rounded-lg border border-stone-600/70 bg-stone-900/70 px-2 py-1 text-[11px] font-semibold text-stone-300 transition hover:bg-stone-800 disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3" /> 恢复默认
                    </button>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-stone-400">
                  支持 JPG/PNG/WebP，自动裁切压缩并持久化保存，下次登录自动保持
                </p>
              </div>
            </div>

            <label className="mt-4 block text-xs font-semibold text-amber-200/80">你的游戏昵称</label>
            <input
              value={playerName}
              onChange={(e) => setProfileName(e.target.value)}
              onBlur={() => void syncServerProfileAvatar(playerName)}
              maxLength={16}
              placeholder="输入昵称..."
              className="mt-1.5 w-full rounded-xl border border-amber-500/30 bg-black/40 px-3.5 py-2.5 text-sm text-amber-50 outline-none focus:border-amber-400"
            />

            <button
              disabled={!connected || busyAction || !playerName.trim()}
              onClick={async () => {
                setBusyAction(true);
                await createRoom(playerName.trim());
                setBusyAction(false);
              }}
              className="btn-tactile btn-tactile-amber mt-4 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-black disabled:opacity-45"
            >
              <Play className="h-4 w-4" />
              {busyAction ? '正在建立房间通道…' : '创建房间（我是房主）'}
            </button>

            {savedSession &&
              ((transportMode === 'p2p' && savedSession.mode === 'p2p-guest') ||
                (transportMode === 'server' && (!savedSession.mode || savedSession.mode === 'server'))) && (
              <button
                disabled={!connected}
                onClick={() => attemptReconnect()}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-4 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                断线重连至上次房间：{savedSession.roomCode}（{savedSession.playerName}）
              </button>
            )}
          </div>

          {/* Join Room Card */}
          <div className="wood-panel min-w-0 rounded-2xl p-4 sm:p-6">
            <h2 className="flex items-center gap-2 text-lg font-bold text-amber-200">
              <UserPlus className="h-5 w-5 text-emerald-400" />
              加入好友房间
            </h2>
            <p className="mt-1 text-xs text-amber-100/65">
              输入房主分享的 6 位房间码即可上桌，开局后也可以作为观战者围观战局。
            </p>

            <label className="mt-5 block text-xs font-semibold text-amber-200/80">房间码</label>
            <input
              value={roomCodeInput}
              onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
              maxLength={8}
              placeholder="例如：AB3K9X"
              className="mt-1.5 w-full rounded-xl border border-amber-500/30 bg-black/40 px-3.5 py-2.5 font-mono text-sm uppercase tracking-widest text-amber-50 outline-none focus:border-emerald-400"
            />

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                disabled={!connected || busyAction || !playerName.trim() || roomCodeInput.trim().length < 4}
                onClick={async () => {
                  setBusyAction(true);
                  await joinRoom(roomCodeInput.trim(), playerName.trim(), false);
                  setBusyAction(false);
                }}
                className="btn-tactile btn-tactile-emerald rounded-xl px-3 py-2.5 text-sm font-black disabled:opacity-45"
              >
                {busyAction ? '连接中…' : '上桌参战'}
              </button>
              <button
                disabled={!connected || busyAction || !playerName.trim() || roomCodeInput.trim().length < 4}
                onClick={async () => {
                  setBusyAction(true);
                  await joinRoom(roomCodeInput.trim(), playerName.trim(), true);
                  setBusyAction(false);
                }}
                className="rounded-xl border border-amber-400/30 bg-white/5 px-3 py-2.5 text-sm font-semibold text-amber-200 transition hover:bg-white/10 disabled:opacity-45"
              >
                观战围观
              </button>
            </div>

            <div className="mt-5 rounded-xl border border-rose-500/30 bg-rose-950/35 p-3 text-xs text-rose-200/90">
              <div className="flex items-center gap-1.5 font-bold text-rose-300">
                <ShieldAlert className="h-4 w-4" />
                展博牌桌铁律提醒
              </div>
              <p className="mt-1 leading-relaxed">
                开局每位玩家暗中设定 1 个<strong>至少 3 个字</strong>的全局关键词（保密）！聊天室触发任意玩家的禁词立刻红警报响起并罚喝百加得冰锐（扣血+微醺）！
              </p>
            </div>
          </div>
        </div>

        <div className="mt-6 flex w-full max-w-4xl flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-[#b8925e]/30 bg-[#0d141e]/85 px-3 py-2.5 text-center text-xs text-amber-100/75 shadow-lg sm:gap-3 sm:px-4">
          <span className="inline-flex items-center gap-1.5">
            <span>连接状态：</span>
            {transportMode === 'p2p' ? (
              <span className="font-bold text-cyan-300">
                ● 纯浏览器 P2P 引擎就绪（单人秒开 · 6位房号 WebRTC 直连）
              </span>
            ) : (
              <span className={connected ? 'font-bold text-emerald-400' : 'font-bold text-rose-400'}>
                {connected ? '● 已连接权威游戏服' : '○ 正在连接权威游戏服...'}
              </span>
            )}
          </span>
          <div
            role="group"
            aria-label="联机运行模式切换"
            className="inline-flex items-center rounded-xl border border-amber-400/30 bg-black/50 p-0.5"
          >
            <button
              type="button"
              aria-pressed={transportMode === 'server'}
              onClick={() => switchTransportMode('server')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                transportMode === 'server'
                  ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/60'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Server className="h-3 w-3" /> 权威服模式
            </button>
            <button
              type="button"
              aria-pressed={transportMode === 'p2p'}
              onClick={() => switchTransportMode('p2p')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                transportMode === 'p2p'
                  ? 'bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/60'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Globe className="h-3 w-3" /> 纯浏览器 P2P
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Waiting Lobby Inside Room
  const myPublic = view.players.find((p) => p.id === view.me?.playerId);
  const isHost = Boolean(myPublic?.isHost);
  const readyCount = view.players.filter((p) => p.isReady).length;
  const emptySeatCount = Math.max(0, Math.min(view.config.maxPlayers, 8) - view.players.length);

  const applyCustomRounds = () => {
    const trimmed = customRoundsInput.trim();
    if (!trimmed || trimmed === '0') {
      setCustomRoundsInput('');
      updateConfig({ maxRounds: 0 });
      return;
    }
    const parsed = Number.parseInt(trimmed, 10);
    if (Number.isInteger(parsed) && parsed >= 5 && parsed <= 99) {
      updateConfig({ maxRounds: parsed });
    } else {
      showToast('自定义回合上限需为 5–99 的整数，留空或填 0 表示不限制', 'error');
    }
  };

  const copyCode = () => {
    navigator.clipboard?.writeText(view.roomCode);
    showToast(`房间码 ${view.roomCode} 已复制到剪贴板！`, 'info');
  };

  const copyInviteLink = () => {
    const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${view.roomCode}`;
    navigator.clipboard?.writeText(inviteUrl);
    showToast('一键邀请链接已复制，发给好友点开即可直接填入房号！', 'info');
  };

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col justify-center overflow-x-hidden px-2.5 py-3 sm:px-4 sm:py-4">
      <div className="wood-panel w-full min-w-0 rounded-2xl p-3.5 sm:rounded-3xl sm:p-5">
        {/* Compact Waiting Room Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/20 pb-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div>
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                <span>客厅等待大厅 · 4–8 人策略桌游</span>
                <span className="rounded-full border border-white/15 bg-black/35 px-2 py-[1px] text-[10px] font-bold text-slate-300">
                  {transportMode === 'p2p' ? '🌐 P2P 直连' : '🖥️ 权威服'}
                </span>
              </div>
              <h1 className="mt-0.5 text-xl font-black text-amber-100 sm:text-2xl">
                开天辟地之大地的裂变
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={copyCode}
              title="点击复制 6 位房间码"
              className="flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3 py-1.5 font-mono text-base font-black tracking-widest text-amber-300 transition hover:bg-amber-500/25"
            >
              <span>{view.roomCode}</span>
              <Copy className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={copyInviteLink}
              className="btn-tactile btn-tactile-cyan flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black"
            >
              <Link2 className="h-3.5 w-3.5" /> 复制邀请链接
            </button>
            <button
              type="button"
              onClick={() => setShowGuideModal(true)}
              className="flex items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-500/10 px-2.5 py-1.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/20"
            >
              <BookOpen className="h-3.5 w-3.5" /> 图鉴
            </button>
            <button
              onClick={leaveRoom}
              className="rounded-xl border border-stone-600 px-3 py-1.5 text-xs text-stone-300 hover:bg-stone-800"
            >
              离开房间
            </button>
          </div>
        </div>

        {transportMode === 'p2p' && p2pRole === 'host' && (
          <div className="mt-2.5 rounded-xl border border-cyan-400/35 bg-cyan-950/40 px-3 py-1.5 text-[11px] text-cyan-100">
            🌐 <strong>P2P 主机模式：</strong>当前由你的浏览器担任房主主机，请保持本标签页开启直至对局结束；把邀请链接发给好友即可跨网直连。
          </div>
        )}

        {/* Balanced 2-Column Workspace (Zero Dead Void, Fits 1280x768 & 1440x900 Above the Fold) */}
        <div className="mt-3.5 grid items-stretch gap-4 lg:grid-cols-12">
          {/* Left: Player Roster + Finale Minigame Selector */}
          <div className="flex min-w-0 flex-col justify-between gap-3 lg:col-span-7">
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-xs font-black text-amber-200 sm:text-sm">
                  <Users className="h-4 w-4 text-amber-400" />
                  已入座玩家（{view.players.length} / {view.config.maxPlayers}）
                  <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold text-stone-300">
                    已就绪 {readyCount}/{view.players.length}
                  </span>
                </h2>
                {isHost && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      onClick={addBot}
                      disabled={view.players.length >= view.config.maxPlayers}
                      className="flex items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-40"
                    >
                      <Bot className="h-3.5 w-3.5" /> +1 AI
                    </button>
                    <button
                      onClick={fillBots}
                      disabled={view.players.length >= view.config.maxPlayers}
                      className="rounded-lg bg-cyan-500 px-2.5 py-1 text-xs font-bold text-stone-950 hover:bg-cyan-400 disabled:opacity-40"
                    >
                      一键补满 AI
                    </button>
                    <button
                      onClick={removeBot}
                      className="rounded-lg border border-stone-600 px-2.5 py-1 text-xs text-stone-300 hover:bg-stone-800"
                    >
                      移走 AI
                    </button>
                  </div>
                )}
              </div>

              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleAvatarFileChange}
                className="hidden"
              />
              <div className="grid gap-2 sm:grid-cols-2">
                {view.players.map((p) => {
                  const isSelfRow = p.id === view.me?.playerId;
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/20 bg-black/35 px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div
                          className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/25 text-xs font-black text-white shadow"
                          style={{ backgroundColor: p.colorHex }}
                        >
                          {p.avatarUrl ? (
                            <img
                              src={p.avatarUrl}
                              alt={p.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span>{p.isBot ? '🤖' : p.name.slice(0, 1)}</span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 text-xs font-bold text-amber-50 sm:text-sm">
                            <span className="truncate">{p.name}</span>
                            {p.isHost && (
                              <span className="shrink-0 rounded bg-amber-500/25 px-1 py-0.5 text-[10px] text-amber-300">
                                房主
                              </span>
                            )}
                            {isSelfRow && (
                              <span className="shrink-0 rounded bg-emerald-500/25 px-1 py-0.5 text-[10px] text-emerald-300">
                                你
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] text-stone-400">
                            <span className="truncate">
                              {p.isBot ? 'AI 补位' : p.isConnected ? '在线' : '重连中...'}
                            </span>
                            {isSelfRow && (
                              <>
                                <button
                                  type="button"
                                  disabled={avatarUploading}
                                  onClick={() => avatarInputRef.current?.click()}
                                  className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-amber-300 hover:text-amber-200 disabled:opacity-50"
                                >
                                  <Camera className="h-2.5 w-2.5" />
                                  {avatarUploading ? '上传中' : p.avatarUrl ? '换头像' : '设头像'}
                                </button>
                                {p.avatarUrl && (
                                  <button
                                    type="button"
                                    disabled={avatarUploading}
                                    onClick={() => void clearAvatar(p.name)}
                                    className="shrink-0 text-stone-400 hover:text-stone-200 disabled:opacity-50"
                                  >
                                    重置
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          p.isReady
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-stone-700/60 text-stone-400'
                        }`}
                      >
                        {p.isReady ? '已准备' : '未准备'}
                      </span>
                    </div>
                  );
                })}
                {Array.from({ length: emptySeatCount }).map((_, idx) => (
                  <div
                    key={`empty_${idx}`}
                    className="flex h-[54px] items-center justify-between rounded-xl border border-dashed border-amber-500/15 bg-black/15 px-3 text-[11px] text-stone-500"
                  >
                    <span>空席位 #{view.players.length + idx + 1} · 等待好友加入</span>
                    {isHost && (
                      <button
                        type="button"
                        onClick={addBot}
                        className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-bold text-cyan-300 hover:bg-cyan-500/20"
                      >
                        + 补 AI
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Finale Minigame Selector + Exact Role Pool Preview cleanly tucked below Player Roster */}
            <div className="space-y-2 rounded-2xl border border-amber-500/20 bg-black/30 px-3.5 py-2.5">
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-amber-200">🏔️ 创界山终局跨界小游戏</label>
                  <span className="text-[10px] text-stone-400">登顶或达轮次上限时触发决赛</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {(
                    [
                      ['random', '🎲 随机惊喜'],
                      ['showdown', '🃏 极速梭哈'],
                      ['uno_bomb', '💣 UNO炸弹'],
                      ['bacardi_guess', '🍾 冰锐盲猜'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      disabled={!isHost}
                      onClick={() => updateConfig({ preferredFinale: id })}
                      className={`rounded-lg py-1.5 text-xs font-bold transition ${
                        view.config.preferredFinale === id
                          ? 'bg-amber-500 text-stone-950 shadow'
                          : 'bg-stone-800/90 text-stone-300 hover:bg-stone-700'
                      } disabled:opacity-60`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {lobbyRoleComposition.length > 0 && (
                <div className="border-t border-white/10 pt-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                    <span className="shrink-0 font-bold text-amber-200/90">
                      🎭 本局职业池（{lobbyPreviewCount}人）：
                    </span>
                    {lobbyRoleComposition.map((entry) => {
                      const def = ROLE_DEFINITIONS[entry.roleId];
                      return (
                        <span
                          key={entry.roleId}
                          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-[1px] font-bold ${
                            entry.count > 1
                              ? 'border-rose-300/75 bg-rose-500/25 text-rose-100 ring-1 ring-rose-400/40'
                              : 'border-white/15 bg-black/35 text-slate-200'
                          }`}
                        >
                          <span
                            className="inline-block h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: def.badgeColor }}
                          />
                          <span>{def.name}</span>
                          {entry.count > 1 && (
                            <span className="font-mono text-[10px] font-black text-amber-200">
                              ×{entry.count}
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Compact Room Rules Config with 2x2 Checkbox Grid */}
          <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-amber-500/20 bg-black/30 p-3.5 lg:col-span-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-amber-200">房间规则设定</h3>
                {!isHost && <span className="text-[10px] text-stone-400">仅房主可调整</span>}
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="text-[11px] font-semibold text-stone-300">人数上限</label>
                  <div className="mt-1 grid grid-cols-4 gap-1">
                    {[4, 6, 7, 8].map((n) => (
                      <button
                        key={n}
                        disabled={!isHost}
                        onClick={() => updateConfig({ maxPlayers: n })}
                        className={`rounded-lg py-1.5 text-xs font-bold transition ${
                          view.config.maxPlayers === n
                            ? 'bg-amber-500 text-stone-950'
                            : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
                        } disabled:opacity-60`}
                      >
                        {n}人
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-300"
                    title="多人联机防挂机软超时：超时后自动帮挂机玩家托管跳过/行动"
                  >
                    <Timer className="h-3 w-3 text-sky-300" /> 回合软超时
                  </label>
                  <div className="mt-1 grid grid-cols-3 gap-1">
                    {([0, 45, 60] as readonly TurnTimeoutSec[]).map((sec) => (
                      <button
                        key={sec}
                        disabled={!isHost}
                        onClick={() => updateConfig({ turnTimeoutSec: sec })}
                        className={`rounded-lg py-1.5 text-[11px] font-bold transition ${
                          view.config.turnTimeoutSec === sec
                            ? 'bg-sky-400 text-slate-950'
                            : 'bg-[#17212e] text-slate-300 hover:bg-[#223042]'
                        } disabled:opacity-60`}
                      >
                        {sec === 0 ? '不限时' : `${sec}秒`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold text-slate-300">
                    对局回合上限
                  </label>
                  <span className="text-[11px] font-bold text-amber-300">
                    {view.config.maxRounds > 0 ? `当前：${view.config.maxRounds} 轮` : '当前：不限制'}
                  </span>
                </div>
                <div className="mt-1 grid grid-cols-4 gap-1.5">
                  {([0, 18, 22, 26] as const).map((r) => (
                    <button
                      key={r}
                      disabled={!isHost}
                      onClick={() => {
                        setCustomRoundsInput(r > 0 ? String(r) : '');
                        updateConfig({ maxRounds: r });
                      }}
                      className={`rounded-lg py-1.5 text-[11px] font-bold transition ${
                        view.config.maxRounds === r
                          ? 'bg-[#c89748] text-slate-950'
                          : 'bg-[#17212e] text-slate-300 hover:bg-[#223042]'
                      } disabled:opacity-60`}
                    >
                      {r === 0 ? '不限制' : `${r} 轮`}
                    </button>
                  ))}
                </div>
                {isHost && (
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <input
                      type="number"
                      min={5}
                      max={99}
                      value={customRoundsInput}
                      onChange={(e) => setCustomRoundsInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') applyCustomRounds();
                      }}
                      placeholder="自定义 5–99 轮（留空不限制）"
                      className="min-w-0 flex-1 rounded-lg border border-slate-600/50 bg-[#0f1722] px-2.5 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={applyCustomRounds}
                      className="rounded-lg bg-[#223042] px-2.5 py-1 text-[11px] font-bold text-slate-200 transition hover:bg-[#2d4057]"
                    >
                      应用
                    </button>
                  </div>
                )}
              </div>

              {/* Compact 2x2 Rule Checkboxes */}
              <div>
                <div className="mb-1 text-[11px] font-semibold text-stone-300">特色规则开关</div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex cursor-pointer flex-col justify-between gap-1 rounded-xl border border-amber-500/15 bg-black/30 p-2.5 transition hover:border-amber-400/35">
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-xs font-bold leading-tight text-amber-100">隐藏职业【昆仑奴】</span>
                      <input
                        type="checkbox"
                        disabled={!isHost}
                        checked={view.config.enableKunlunSlave}
                        onChange={(e) => updateConfig({ enableKunlunSlave: e.target.checked })}
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-amber-500"
                      />
                    </div>
                    <span className="text-[10px] leading-snug text-stone-400">禁言免警报 · 免疫查验</span>
                  </label>

                  <label className="flex cursor-pointer flex-col justify-between gap-1 rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-2.5 transition hover:border-emerald-400/45">
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-xs font-bold leading-tight text-emerald-200">🌱 萌新渐进节奏</span>
                      <input
                        type="checkbox"
                        disabled={!isHost}
                        checked={view.config.progressivePacing}
                        onChange={(e) => updateConfig({ progressivePacing: e.target.checked })}
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-emerald-400"
                      />
                    </div>
                    <span className="text-[10px] leading-snug text-slate-400">前2轮白天 · 第3轮开夜</span>
                  </label>

                  <label className="flex cursor-pointer flex-col justify-between gap-1 rounded-xl border border-amber-500/15 bg-black/30 p-2.5 transition hover:border-amber-400/35">
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-xs font-bold leading-tight text-amber-100">聚会整活词库</span>
                      <input
                        type="checkbox"
                        disabled={!isHost}
                        checked={view.config.enablePartyTruthDare}
                        onChange={(e) => updateConfig({ enablePartyTruthDare: e.target.checked })}
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-amber-500"
                      />
                    </div>
                    <span className="text-[10px] leading-snug text-stone-400">真心话附加聚会整活题</span>
                  </label>

                  <label className="flex cursor-pointer flex-col justify-between gap-1 rounded-xl border border-cyan-500/20 bg-cyan-950/20 p-2.5 transition hover:border-cyan-400/45">
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-xs font-bold leading-tight text-cyan-200">🛠️ 沙盒练习工具</span>
                      <input
                        type="checkbox"
                        disabled={!isHost}
                        checked={view.config.enableSandbox}
                        onChange={(e) => updateConfig({ enableSandbox: e.target.checked })}
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-cyan-400"
                      />
                    </div>
                    <span className="text-[10px] leading-snug text-stone-400">领元宝 · 切黑夜 · 跳终局</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="mt-3 rounded-xl border border-rose-500/25 bg-rose-950/25 px-2.5 py-1.5 text-[10px] leading-relaxed text-rose-200/85">
              🚨 <strong>牌桌铁律：</strong>开局每人暗设 1 个 ≥3 字全局禁词，聊天室触发任意禁词即响红警报并罚喝冰锐！
            </div>
          </div>
        </div>

        {/* Full-Width Above-the-Fold Primary Action Bar */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-amber-500/20 pt-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-stone-300">
            <span className="font-bold text-amber-200">
              {view.players.length >= 4
                ? `✅ 已满 ${view.players.length} 人，随时可以开局！`
                : `⏳ 还差 ${4 - view.players.length} 人开局（可点「一键补满 AI」立刻开玩）`}
            </span>
          </div>

          <div className="w-full sm:w-auto sm:min-w-[270px]">
            {isHost ? (
              <button
                onClick={startGame}
                disabled={view.players.length < 4}
                className="btn-tactile btn-tactile-amber flex w-full items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-sm font-black disabled:opacity-45"
              >
                <Play className="h-4 w-4" />
                开始大地的裂变！（{view.players.length}/{view.config.maxPlayers}）
              </button>
            ) : (
              !view.isSpectator && (
                <button
                  onClick={toggleReady}
                  className={`w-full rounded-xl px-6 py-2.5 text-sm font-black transition ${
                    myPublic?.isReady
                      ? 'bg-stone-700 text-stone-200 hover:bg-stone-600'
                      : 'bg-emerald-500 text-stone-950 hover:bg-emerald-400'
                  }`}
                >
                  {myPublic?.isReady ? '取消准备' : '点击准备'}
                </button>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
