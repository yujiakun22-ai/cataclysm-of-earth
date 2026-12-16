import { useEffect, useState } from 'react';
import {
  BellRing,
  BookOpen,
  Coins,
  Dice5,
  Eye,
  Flame,
  Heart,
  Lightbulb,
  LogOut,
  MessageSquare,
  Moon,
  Send,
  SkipForward,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  DARE_CONTRACTS,
  HIDDEN_ATTACK_POOL,
  RACE_DEFINITIONS,
  ROLE_DEFINITIONS,
  type BotSpeedMode,
  type CardInstance,
  type ClientGameView,
  type HiddenAttackId,
  type PlayerPublicView,
} from '@cataclysm/shared';
import { IsometricBoard } from '../canvas/IsometricBoard';
import { InterruptModals } from './InterruptModals';
import { BribePactModal } from './BribePactModal';
import { FinaleArenaModal } from './FinaleArenaModal';
import { soundEngine } from '../audio/soundEngine';
import { useGameStore } from '../stores/gameStore';

interface GameViewProps {
  view: ClientGameView;
}

const NOTE_PRESETS = ['', '疑似杀手', '疑似长老', '疑似魔王', '疑似盗贼', '可信好人'];

function cardStyleByFamily(card: CardInstance): string {
  switch (card.family) {
    case 'stratagem':
      return 'border-amber-400/70 bg-gradient-to-b from-amber-950/95 to-stone-950 text-amber-100';
    case 'uno':
      return 'border-rose-400/80 bg-gradient-to-b from-rose-900/95 to-indigo-950 text-rose-50';
    case 'poker':
      return 'border-slate-300/75 bg-gradient-to-b from-slate-100 to-slate-200 text-slate-900';
    case 'chaos':
      return 'border-orange-400/80 bg-gradient-to-b from-orange-900/95 to-purple-950 text-orange-50';
  }
}

function familyBadge(card: CardInstance): string {
  switch (card.family) {
    case 'stratagem':
      return '三国锦囊';
    case 'uno':
      return 'UNO';
    case 'poker':
      return '扑克攻防';
    case 'chaos':
      return '乐高整活';
  }
}

export function GameView({ view }: GameViewProps) {
  const {
    sendAction,
    sendChat,
    leaveRoom,
    selectedCardUid,
    setSelectedCardUid,
    selectedHiddenAttack,
    setSelectedHiddenAttack,
    selectingGoldDare,
    setSelectingGoldDare,
    selectedDareId,
    setSelectedDareId,
    playerNotes,
    setPlayerNote,
    showCoach,
    toggleCoach,
    setShowGuideModal,
  } = useGameStore();

  const [chatText, setChatText] = useState('');
  const [rightTab, setRightTab] = useState<'log' | 'chat'>('log');
  const [showRoleCard, setShowRoleCard] = useState(true);
  const [muted, setMuted] = useState(() => soundEngine.isMuted());
  const [now, setNow] = useState(() => Date.now());

  // Sound effect triggers on key game state transitions
  useEffect(() => {
    if (view.alarmFlashUntilMs > Date.now()) {
      soundEngine.playAlarm();
    }
  }, [view.alarmFlashUntilMs]);

  useEffect(() => {
    if (!view.lastDiceRoll) return;
    if (view.lastDiceRoll.isCrit) soundEngine.playCrit();
    else soundEngine.playDice();
  }, [view.lastDiceRoll?.timestamp]);

  useEffect(() => {
    if (view.phase === 'NIGHT_ACTION') soundEngine.playNight();
    else if (view.phase === 'DAY_TURN_MAIN' && view.round > 0) soundEngine.playDay();
    else if (view.phase === 'GAME_OVER') soundEngine.playVictory();
  }, [view.phase, view.round]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 400);
    return () => clearInterval(t);
  }, []);

  const me = view.me;
  const myPublic = view.players.find((p) => p.id === me?.playerId);
  const myRole = me ? ROLE_DEFINITIONS[me.roleId] : null;
  const myRace = me ? RACE_DEFINITIONS[me.raceId] : null;
  const isMyDayTurn = Boolean(me?.canPlayDayAction);
  const isAlarmFlashing = view.alarmFlashUntilMs > now;
  const selectedCard = me?.hand.find((c) => c.uid === selectedCardUid) ?? null;
  const selectedHiddenDef = selectedHiddenAttack ? HIDDEN_ATTACK_POOL[selectedHiddenAttack] : null;
  const dareCost = me?.roleId === 'thief' ? 4 : 5;
  const canAffordDare = Boolean(isMyDayTurn && myPublic && myPublic.gold >= dareCost);

  const needsPlayerPick = Boolean(
    isMyDayTurn &&
      ((selectedCard && selectedCard.requiresTarget) ||
        (selectedHiddenDef && selectedHiddenDef.requiresTarget) ||
        (selectingGoldDare && selectedDareId)),
  );

  const handlePlayerCardClick = (target: PlayerPublicView) => {
    if (!needsPlayerPick || !target.isAlive || target.id === me?.playerId) return;
    if (selectingGoldDare && selectedDareId) {
      sendAction({
        type: 'TRIGGER_GOLD_DARE',
        targetPlayerId: target.id,
        dareId: selectedDareId,
      });
      return;
    }
    if (selectedHiddenAttack) {
      sendAction({
        type: 'PLAY_HIDDEN_ATTACK',
        attackId: selectedHiddenAttack,
        targetPlayerId: target.id,
      });
      return;
    }
    if (selectedCard) {
      sendAction({ type: 'PLAY_CARD', cardUid: selectedCard.uid, targetPlayerId: target.id });
    }
  };

  const handleCardClick = (card: CardInstance) => {
    if (!isMyDayTurn) return;
    if (!card.requiresTarget) {
      sendAction({ type: 'PLAY_CARD', cardUid: card.uid });
      return;
    }
    setSelectedCardUid(selectedCardUid === card.uid ? null : card.uid);
  };

  const handleHiddenAttackClick = (id: HiddenAttackId) => {
    if (!isMyDayTurn) return;
    const def = HIDDEN_ATTACK_POOL[id];
    if (!def.requiresTarget) {
      sendAction({ type: 'PLAY_HIDDEN_ATTACK', attackId: id });
      return;
    }
    setSelectedHiddenAttack(selectedHiddenAttack === id ? null : id);
  };

  const submitChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    const ok = await sendChat(chatText.trim());
    if (ok) setChatText('');
  };

  const cycleNote = (pid: string) => {
    const cur = playerNotes[pid] ?? '';
    const nextIdx = (NOTE_PRESETS.indexOf(cur) + 1) % NOTE_PRESETS.length;
    setPlayerNote(pid, NOTE_PRESETS[nextIdx]);
  };

  const activePlayer = view.players.find((p) => p.id === view.activePlayerId);
  const hasAnyBots = view.players.some((p) => p.isBot);
  const isHost = Boolean(myPublic?.isHost);
  const latestLog = view.logs[view.logs.length - 1] ?? null;
  const showBigBroadcast = Boolean(latestLog && now - latestLog.timestamp < 5500);

  // Context-aware Coach Hint
  const coachTip = (() => {
    if (view.isSpectator) return '👀 观战中：点击右上角【📖 玩法图鉴】可随时熟悉规则。';
    if (view.phase === 'NIGHT_ACTION') {
      return '🌙 黑夜阶段：请在弹窗里发动你的职业夜间技能，完成后天亮自动白拿 +2 张混装手牌！';
    }
    if (view.phase === 'BRIBE_AND_PACT_WINDOW') {
      return '⛩️ 轮间密室：可以花元宝暗拍贿赂 AI 展博走后门，或签约拿免死+隐藏暗牌；不操作点【跳过直接进下轮】立刻继续！';
    }
    if (view.phase === 'INTERRUPT_RESPONSE') {
      return '⚡ 触发紧急中断！被攻击时手牌多怕泄密就【弃光手牌】，想攒 5 元宝放大冒险就选【说真心话】拿 +2 元宝！';
    }
    if (!isMyDayTurn) {
      return `⏳ 当前是 ${activePlayer?.name ?? '其他玩家'} 的回合。嫌 AI 行动太慢或太快？可在顶部切换 ⏸暂停 / 🐢慢速 / ⏩极速！`;
    }
    if (selectingGoldDare) {
      return selectedDareId
        ? `🔥 已选大冒险【${DARE_CONTRACTS[selectedDareId].name}】，现在点击左侧列表里的任意一名对手即可发动！`
        : '🔥 先从棋盘下方挑选 1 份大冒险合约，再点左侧对手目标！';
    }
    if (selectedCard && selectedCard.requiresTarget) {
      return `🎯 已选中【${selectedCard.name}】，现在点击左侧玩家列表中的目标即可打出！`;
    }
    if (selectedHiddenDef && selectedHiddenDef.requiresTarget) {
      return `🌑 已选中神鬼隐藏攻击【${selectedHiddenDef.name}】，现在点击左侧对手目标即可释放！`;
    }
    if (!me?.dayHasActedPrimary) {
      if (myPublic?.isRooted) {
        return '⛓️ 你本回合被定身无法跑图，请先点【摸 2 牌】再出牌或结束回合！';
      }
      return '🎲 第一步：点击右下角蓝色【掷 D20 跑图】冲向第 42 格创界山！（或先出牌坑对手，摇出 20 点还能触发连续暴击！）';
    }
    if (canAffordDare) {
      return `💰 你攒够 ${dareCost} 颗金元宝了！可以点【${dareCost}元宝大冒险】强行惩罚领跑对手，或者继续出牌 / 点【结束回合】。`;
    }
    return '✅ 本回合跑图/摸牌已完成！你还可以点击下方手牌继续互坑（每回合最多出 2 张），不想出就点右下角【结束回合】。';
  })();

  return (
    <div
      className={`relative flex min-h-screen flex-col ${
        isAlarmFlashing ? 'alarm-strobe-overlay' : ''
      }`}
    >
      {/* TOP BAR */}
      <header className="wood-panel z-20 flex flex-wrap items-center justify-between gap-3 border-x-0 border-t-0 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 font-mono text-xs font-black text-amber-300">
            房号 {view.roomCode}
          </div>

          <div
            className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black ${
              view.timeOfDay === 'NIGHT'
                ? 'bg-indigo-600/40 text-indigo-200 ring-1 ring-indigo-400/50'
                : 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/50'
            }`}
          >
            {view.timeOfDay === 'NIGHT' ? (
              <>
                <Moon className="h-3.5 w-3.5" /> 黑桃黑夜
              </>
            ) : (
              <>
                <Sun className="h-3.5 w-3.5" /> 红桃白天
              </>
            )}
            <span className="ml-1 opacity-80">
              第 {view.round}/{view.maxRounds} 轮
            </span>
          </div>

          <div className="hidden items-center gap-1.5 rounded-full bg-black/35 px-3 py-1 text-xs text-stone-300 sm:flex">
            <span>牌堆 {view.deckCount}</span>
            <span>·</span>
            <span>{view.turnDirection === 1 ? '↻ 顺时针' : '↺ 逆时针'}</span>
          </div>
        </div>

        {/* AI Zhanbo Live Speech Strip */}
        <div className="order-3 flex w-full items-center gap-2 rounded-xl border border-amber-400/25 bg-black/45 px-3 py-1.5 text-xs text-amber-100 lg:order-2 lg:w-auto lg:max-w-xl lg:flex-1">
          <span className="shrink-0 rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-black text-stone-950">
            AI 展博上帝
          </span>
          <span className="truncate">{view.lastZhanboLine}</span>
        </div>

        <div className="order-2 flex items-center gap-2 lg:order-3">
          {/* AI Bot Speed Controls (Visible to host when bots exist) */}
          {isHost && hasAnyBots && (
            <div
              className="flex items-center overflow-hidden rounded-xl border border-cyan-400/40 bg-black/50 text-[11px] font-bold"
              title="调节 AI 机器人行动节奏"
            >
              {(
                [
                  ['paused', '⏸', '暂停 AI'],
                  ['slow', '🐢', '慢速讲解 (2.5s)'],
                  ['normal', '▶', '标准 (1.2s)'],
                  ['fast', '⏩', '极速快进 AI (0.3s)'],
                ] as Array<[BotSpeedMode, string, string]>
              ).map(([mode, icon, label]) => (
                <button
                  key={mode}
                  title={label}
                  onClick={() => sendAction({ type: 'SET_BOT_SPEED', speed: mode })}
                  className={`px-2 py-1 transition ${
                    view.config.botSpeed === mode
                      ? 'bg-cyan-400 text-slate-950'
                      : 'text-cyan-200 hover:bg-cyan-500/20'
                  }`}
                >
                  {icon}
                </button>
              ))}
            </div>
          )}

          <button
            onClick={() => setShowGuideModal(true)}
            className="flex items-center gap-1 rounded-xl border border-amber-400/50 bg-amber-500/15 px-2.5 py-1 text-xs font-black text-amber-200 hover:bg-amber-500/25"
            title="打开 30 秒上手与 7 职业图鉴"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">玩法图鉴</span>
          </button>

          <div
            className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black transition ${
              isAlarmFlashing
                ? 'animate-pulse bg-red-600 text-white shadow-[0_0_20px_rgba(239,68,68,0.9)]'
                : 'border border-red-500/40 bg-red-950/50 text-red-300'
            }`}
            title="游戏全程禁止说出“为什么”，违者红警报响起并罚喝冰锐！"
          >
            <BellRing className="h-3.5 w-3.5" />
            {isAlarmFlashing ? '警报拉响!!' : '禁“为什么”'}
          </div>

          <button
            onClick={() => setMuted(soundEngine.toggleMute())}
            className="rounded-lg border border-stone-600 p-1.5 text-amber-200 hover:bg-stone-800"
            title={muted ? '开启桌游音效' : '静音'}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            onClick={leaveRoom}
            className="rounded-lg border border-stone-600 p-1.5 text-stone-300 hover:bg-stone-800"
            title="退出房间"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Optional Sandbox Testing Bar (Only when Sandbox enabled & requester is Host) */}
      {view.config.enableSandbox && isHost && view.phase !== 'GAME_OVER' && (
        <div className="flex flex-wrap items-center justify-center gap-2 border-b border-cyan-500/30 bg-slate-950/80 px-4 py-1.5 text-[11px]">
          <span className="inline-flex items-center gap-1 font-black text-cyan-300">
            <Wrench className="h-3.5 w-3.5" /> 沙盒直达体验：
          </span>
          <button
            onClick={() => sendAction({ type: 'SANDBOX_CMD', cmd: 'ADD_GOLD' })}
            className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 font-bold text-amber-200 hover:bg-amber-500/30"
          >
            💰 +5元宝(测大冒险)
          </button>
          <button
            onClick={() => sendAction({ type: 'SANDBOX_CMD', cmd: 'FORCE_NIGHT' })}
            className="rounded-lg border border-indigo-400/40 bg-indigo-500/20 px-2.5 py-0.5 font-bold text-indigo-200 hover:bg-indigo-500/35"
          >
            🌙 立刻进黑夜
          </button>
          <button
            onClick={() => sendAction({ type: 'SANDBOX_CMD', cmd: 'OPEN_BRIBE_PACT' })}
            className="rounded-lg border border-purple-400/40 bg-purple-500/20 px-2.5 py-0.5 font-bold text-purple-200 hover:bg-purple-500/35"
          >
            ⛩️ 开暗拍/神鬼契约
          </button>
          <button
            onClick={() =>
              sendAction({ type: 'SANDBOX_CMD', cmd: 'TRIGGER_FINALE', finaleId: 'showdown' })
            }
            className="rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-0.5 font-bold text-rose-200 hover:bg-rose-500/35"
          >
            🃏 试玩梭哈终局
          </button>
          <button
            onClick={() =>
              sendAction({ type: 'SANDBOX_CMD', cmd: 'TRIGGER_FINALE', finaleId: 'uno_bomb' })
            }
            className="rounded-lg border border-orange-400/40 bg-orange-500/20 px-2.5 py-0.5 font-bold text-orange-200 hover:bg-orange-500/35"
          >
            💣 试玩UNO终局
          </button>
          <button
            onClick={() =>
              sendAction({ type: 'SANDBOX_CMD', cmd: 'TRIGGER_FINALE', finaleId: 'bacardi_guess' })
            }
            className="rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-0.5 font-bold text-emerald-200 hover:bg-emerald-500/35"
          >
            🍾 试玩冰锐盲猜
          </button>
        </div>
      )}

      {/* Secret Bribe Peek Banner or Party Prompt Banner */}
      {(me?.peekedNextTimeOfDay || me?.activePartyPrompt) && (
        <div className="flex flex-wrap items-center justify-center gap-4 border-b border-purple-400/30 bg-purple-950/70 px-4 py-1.5 text-xs font-bold text-purple-100">
          {me.peekedNextTimeOfDay && (
            <span>
              🤫 贿赂密报：展博悄悄告诉你，下一轮必定是{' '}
              <strong className="text-amber-300">
                {me.peekedNextTimeOfDay === 'NIGHT' ? '🌙 黑桃黑夜' : '☀️ 红桃白天'}
              </strong>
              ！
            </span>
          )}
          {me.activePartyPrompt && (
            <span className="text-pink-200">🎉 {me.activePartyPrompt}</span>
          )}
        </div>
      )}

      {/* MAIN WORKSPACE */}
      <div className="grid flex-1 grid-cols-1 gap-3 p-3 lg:grid-cols-12">
        {/* LEFT: Players Roster & Truth Clues */}
        <aside className="flex flex-col gap-2 overflow-y-auto lg:col-span-3 lg:max-h-[calc(100vh-260px)]">
          {needsPlayerPick && (
            <div className="animate-pulse rounded-xl border border-amber-400 bg-amber-500/20 px-3 py-2 text-xs font-bold text-amber-200">
              🎯 请点击下方任意一名存活对手作为【
              {selectingGoldDare && selectedDareId
                ? `大冒险·${DARE_CONTRACTS[selectedDareId].name}`
                : selectedHiddenDef
                  ? `隐藏攻击·${selectedHiddenDef.name}`
                  : selectedCard?.name}
              】的目标！
            </div>
          )}

          {view.players.map((p) => {
            const isActive = view.activePlayerId === p.id;
            const isSelf = p.id === me?.playerId;
            const targetable = needsPlayerPick && p.isAlive && !isSelf;
            const inspectedRole = me?.inspectedRoles[p.id];
            const note = playerNotes[p.id];

            return (
              <div
                key={p.id}
                onClick={() => handlePlayerCardClick(p)}
                className={`wood-panel rounded-2xl p-3 transition ${
                  isActive ? 'ring-2 ring-amber-400' : ''
                } ${
                  targetable
                    ? 'cursor-pointer ring-2 ring-rose-400 hover:scale-[1.01] hover:bg-rose-950/40'
                    : ''
                } ${!p.isAlive ? 'opacity-55 grayscale' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-black text-white shadow"
                      style={{ backgroundColor: p.colorHex }}
                    >
                      {p.isAlive ? (p.isBot ? '🤖' : p.name.slice(0, 1)) : '👻'}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-1 text-xs font-black text-amber-50">
                        <span>{p.name}</span>
                        {isSelf && (
                          <span className="rounded bg-emerald-500/25 px-1 text-[10px] text-emerald-300">
                            你
                          </span>
                        )}
                        {isActive && (
                          <span className="rounded bg-amber-400 px-1 text-[10px] text-stone-950">
                            行动中
                          </span>
                        )}
                        {p.hasPact && (
                          <span className="rounded bg-purple-500/35 px-1 text-[10px] text-purple-200">
                            ⛩️契约
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone-300">
                        <span>格 {p.position + 1}/42</span>
                        <span>·</span>
                        <span>🃏{p.handCount}</span>
                        {p.hiddenAttackCount > 0 && (
                          <span className="text-purple-300">🌑{p.hiddenAttackCount}</span>
                        )}
                        {p.hasShield && <span className="text-sky-300">🛡️</span>}
                        {p.hasPactReflect && <span className="text-fuchsia-300">🔮反噬</span>}
                        {p.isTipsy && <span className="text-cyan-300">🍾微醺</span>}
                        {p.isCursedDice && <span className="text-orange-300">🎲异种骰</span>}
                        {p.isRooted && <span className="text-rose-300">⛓️定身</span>}
                        {p.isSilencedCards && <span className="text-red-300">🤐禁牌</span>}
                      </div>
                    </div>
                  </div>

                  <div className="text-right text-xs font-bold">
                    <div className="flex items-center justify-end gap-1 text-rose-400">
                      <Heart className="h-3.5 w-3.5 fill-rose-500" />
                      {p.hp}/{p.maxHp}
                    </div>
                    <div className="flex items-center justify-end gap-1 text-amber-300">
                      <Coins className="h-3.5 w-3.5" />
                      {p.gold}
                    </div>
                  </div>
                </div>

                {(inspectedRole || p.revealedRoleId) && (
                  <div className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-indigo-500/25 px-2 py-0.5 text-[10px] font-bold text-indigo-200">
                    <Eye className="h-3 w-3" />
                    已确认身份：{ROLE_DEFINITIONS[(inspectedRole ?? p.revealedRoleId)!].name}
                  </div>
                )}

                {p.truthDisclosures.length > 0 && (
                  <div className="mt-2 space-y-1 border-t border-amber-500/15 pt-1.5">
                    {p.truthDisclosures.slice(-2).map((d) => (
                      <div key={d.id} className="text-[10px] leading-snug text-amber-200/90">
                        {d.summary}
                      </div>
                    ))}
                  </div>
                )}

                {!isSelf && !targetable && (
                  <div className="mt-1.5 flex justify-end">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        cycleNote(p.id);
                      }}
                      className="rounded border border-amber-500/25 bg-black/30 px-2 py-0.5 text-[10px] text-stone-300 hover:border-amber-400 hover:text-amber-200"
                    >
                      {note ? `🏷️ ${note}` : '+ 贴推理标签'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </aside>

        {/* CENTER: PixiJS 2.5D Isometric Lego Chuangjie Mountain Board */}
        <main className="relative min-h-[360px] lg:col-span-6 lg:min-h-[470px]">
          <IsometricBoard view={view} />

          {view.phase === 'NIGHT_ACTION' && me && !me.canActNight && (
            <div className="absolute inset-x-0 bottom-5 mx-auto w-fit rounded-full border border-indigo-400/50 bg-indigo-950/90 px-4 py-1.5 text-xs font-bold text-indigo-200 shadow-lg">
              🌙 你已提交夜间行动，等待其他玩家完成黑夜暗箱操作……
            </div>
          )}

          {view.phase === 'DAY_TURN_MAIN' && activePlayer && (
            <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full border border-amber-400/50 bg-stone-950/85 px-4 py-1 text-xs font-bold text-amber-200 shadow backdrop-blur">
              {activePlayer.id === me?.playerId
                ? '✨ 轮到你的白天回合！掷 D20 跑图、出牌或释放隐藏攻击'
                : view.config.botSpeed === 'paused' && activePlayer.isBot
                  ? `⏸ AI 已暂停（轮到 ${activePlayer.name}），点顶部 ▶/⏩ 继续`
                  : `⏳ ${activePlayer.name} 正在思考行动……`}
            </div>
          )}

          {/* Big Center Action Broadcast Banner so player immediately sees what AI just did! */}
          {showBigBroadcast && latestLog && (
            <div
              className={`pointer-events-none absolute left-1/2 top-12 z-20 max-w-md -translate-x-1/2 rounded-2xl border px-4 py-2 text-center text-xs font-bold shadow-2xl backdrop-blur-md transition-all ${
                latestLog.tone === 'alarm'
                  ? 'border-red-400 bg-red-950/90 text-red-100'
                  : latestLog.tone === 'gold'
                    ? 'border-amber-400 bg-amber-950/90 text-amber-100'
                    : latestLog.tone === 'danger'
                      ? 'border-rose-400 bg-rose-950/90 text-rose-100'
                      : 'border-cyan-400/50 bg-slate-950/85 text-cyan-100'
              }`}
            >
              {latestLog.text}
            </div>
          )}

          {/* 3-of-4 Gold Dare Picker Floating Strip */}
          {selectingGoldDare && isMyDayTurn && (
            <div className="wood-panel absolute inset-x-3 bottom-3 z-30 rounded-2xl border-2 border-amber-400 p-3 shadow-2xl">
              <div className="mb-2 flex items-center justify-between text-xs font-black text-amber-200">
                <span>🔥 第 1 步：挑选 1 份大冒险合约（消耗 {dareCost} 元宝），再点击左侧对手目标！</span>
                <button
                  onClick={() => setSelectingGoldDare(false)}
                  className="text-stone-400 hover:text-white"
                >
                  取消
                </button>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                {view.availableDares.map((id) => {
                  const d = DARE_CONTRACTS[id];
                  const active = selectedDareId === id;
                  return (
                    <button
                      key={id}
                      onClick={() => setSelectedDareId(id)}
                      className={`rounded-xl border p-2 text-left text-xs transition ${
                        active
                          ? 'border-amber-300 bg-amber-500/30 text-white'
                          : 'border-amber-500/25 bg-black/45 text-stone-200 hover:border-amber-400'
                      }`}
                    >
                      <div className="font-black text-amber-200">{d.name}</div>
                      <div className="mt-0.5 text-[10px] opacity-85">{d.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </main>

        {/* RIGHT: Live Battle Log & Taboo-Monitored Chat */}
        <aside className="wood-panel flex flex-col rounded-2xl lg:col-span-3 lg:max-h-[calc(100vh-260px)]">
          <div className="flex border-b border-amber-500/20">
            <button
              onClick={() => setRightTab('log')}
              className={`flex-1 py-2.5 text-xs font-bold transition ${
                rightTab === 'log'
                  ? 'border-b-2 border-amber-400 text-amber-300'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              📜 展博战报 ({view.logs.length})
            </button>
            <button
              onClick={() => setRightTab('chat')}
              className={`flex-1 py-2.5 text-xs font-bold transition ${
                rightTab === 'chat'
                  ? 'border-b-2 border-rose-400 text-rose-300'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              <span className="inline-flex items-center gap-1">
                <MessageSquare className="h-3.5 w-3.5" /> 客厅聊天 ({view.chat.length})
              </span>
            </button>
          </div>

          {rightTab === 'log' ? (
            <div className="flex-1 space-y-2 overflow-y-auto p-3 text-xs">
              {[...view.logs].reverse().map((log) => (
                <div
                  key={log.id}
                  className={`rounded-xl border px-2.5 py-2 leading-relaxed ${
                    log.tone === 'alarm'
                      ? 'border-red-500/50 bg-red-950/45 text-red-200'
                      : log.tone === 'gold'
                        ? 'border-amber-400/40 bg-amber-950/35 text-amber-200'
                        : log.tone === 'night'
                          ? 'border-indigo-400/40 bg-indigo-950/40 text-indigo-200'
                          : log.tone === 'danger'
                            ? 'border-rose-500/35 bg-rose-950/35 text-rose-200'
                            : log.tone === 'victory'
                              ? 'border-yellow-400 bg-yellow-500/20 font-bold text-yellow-200'
                              : 'border-stone-700/60 bg-black/25 text-stone-200'
                  }`}
                >
                  <div className="mb-0.5 text-[10px] opacity-65">
                    {log.speaker === 'ZHANBO' ? '🎙️ AI展博' : '⚙️ 系统'} · 第 {log.round} 轮
                  </div>
                  {log.text}
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-1 flex-col overflow-hidden">
              <div className="bg-rose-950/40 px-3 py-1.5 text-[11px] text-rose-200">
                🚨 严禁说出「为什么 / 为啥 / why」——违者当场红警报罚喝冰锐！
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto p-3 text-xs">
                {view.chat.length === 0 && (
                  <div className="py-6 text-center text-stone-500">
                    客厅很安静，发句消息诱导对手说“为什么”吧！
                  </div>
                )}
                {view.chat.map((c) => (
                  <div
                    key={c.id}
                    className={`rounded-xl px-2.5 py-1.5 ${
                      c.triggeredAlarm
                        ? 'border border-red-500 bg-red-950/60 text-red-200'
                        : 'bg-black/30 text-stone-200'
                    }`}
                  >
                    <span className="font-bold text-amber-300">{c.senderName}：</span>
                    <span>{c.text}</span>
                    {c.triggeredAlarm && (
                      <span className="ml-1.5 rounded bg-red-600 px-1 text-[10px] font-black text-white">
                        触发警报!
                      </span>
                    )}
                  </div>
                ))}
              </div>
              {!view.isSpectator && (
                <form
                  onSubmit={submitChat}
                  className="flex gap-1.5 border-t border-amber-500/20 p-2"
                >
                  <input
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder={
                      me?.isMutedByRole ? '昆仑奴只能发表情如 😎🔥' : '发言（别说那三个字）...'
                    }
                    className="flex-1 rounded-lg border border-amber-500/25 bg-black/40 px-2.5 py-1.5 text-xs text-amber-50 outline-none focus:border-amber-400"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-amber-500 px-2.5 py-1.5 text-stone-950 hover:bg-amber-400"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* BOTTOM DOCK */}
      <footer className="wood-panel z-20 border-x-0 border-b-0 px-4 py-3">
        {view.isSpectator ? (
          <div className="py-2 text-center text-sm font-bold text-amber-200">
            👀 你当前处于【观战模式】，已自动隐藏所有玩家私密手牌、暗拍与暗身份防作弊。
          </div>
        ) : (
          <div className="mx-auto flex max-w-[1600px] flex-col gap-2.5">
            {/* Live Context-Aware Coach Hint Bar */}
            {showCoach ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-400/35 bg-emerald-950/40 px-3 py-1.5 text-xs text-emerald-100">
                <div className="flex items-center gap-2">
                  <Lightbulb className="h-4 w-4 shrink-0 text-amber-300" />
                  <span>
                    <strong className="text-amber-300">展博教练：</strong>
                    {coachTip}
                  </span>
                </div>
                <button
                  onClick={toggleCoach}
                  className="shrink-0 text-[10px] text-emerald-300/75 hover:text-white"
                >
                  收起指引
                </button>
              </div>
            ) : (
              <div className="flex justify-end">
                <button
                  onClick={toggleCoach}
                  className="flex items-center gap-1 text-[10px] text-emerald-300/80 hover:text-emerald-200"
                >
                  <Lightbulb className="h-3 w-3" /> 显示展博新手教练指引
                </button>
              </div>
            )}

            {/* Hidden Attack Slots & Kunlun Cash Power Bar */}
            {((me?.hiddenAttacks.length ?? 0) > 0 || me?.roleId === 'kunlun_slave') && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-purple-500/30 bg-purple-950/35 px-3 py-1.5 text-xs">
                {me && me.hiddenAttacks.length > 0 && (
                  <>
                    <span className="font-black text-purple-200">🌑 神鬼隐藏暗牌：</span>
                    {me.hiddenAttacks.map((atkId) => {
                      const def = HIDDEN_ATTACK_POOL[atkId];
                      const active = selectedHiddenAttack === atkId;
                      return (
                        <button
                          key={atkId}
                          disabled={!isMyDayTurn}
                          onClick={() => handleHiddenAttackClick(atkId)}
                          title={def.description}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                            active
                              ? 'border-fuchsia-300 bg-fuchsia-600 text-white'
                              : 'border-purple-400/60 bg-purple-900/70 text-purple-100 hover:bg-purple-800'
                          } disabled:opacity-45`}
                        >
                          [{def.code}] {def.name} {def.requiresTarget ? '🎯' : '🌐'}
                        </button>
                      );
                    })}
                  </>
                )}

                {me?.roleId === 'kunlun_slave' && (
                  <div className="ml-auto flex items-center gap-2">
                    <span className="font-bold text-cyan-300">
                      💳 点卡能量：{me.kunlunEnergy}/3
                    </span>
                    <button
                      disabled={!isMyDayTurn || me.kunlunEnergy < 3}
                      onClick={() => sendAction({ type: 'KUNLUN_CASH_POWER', mode: 'BOOST_SELF' })}
                      className="flex items-center gap-1 rounded-lg bg-cyan-500 px-2.5 py-1 text-xs font-black text-slate-950 disabled:opacity-35"
                    >
                      <Zap className="h-3 w-3" /> 钞能力冲4格
                    </button>
                    <button
                      disabled={!isMyDayTurn || me.kunlunEnergy < 3}
                      onClick={() => sendAction({ type: 'KUNLUN_CASH_POWER', mode: 'KNOCK_LEADER' })}
                      className="rounded-lg border border-cyan-400/60 bg-cyan-950 px-2.5 py-1 text-xs font-bold text-cyan-200 disabled:opacity-35"
                    >
                      钞能力击退头名
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              {/* Secret Identity Mini Card */}
              {me && myRole && myRace && (
                <div className="w-full shrink-0 rounded-2xl border border-amber-400/35 bg-black/45 p-3 xl:w-72">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className="rounded-md px-2 py-0.5 text-xs font-black text-white"
                        style={{ backgroundColor: myRole.badgeColor }}
                      >
                        {showRoleCard ? myRole.name : '已隐藏身份'}
                      </span>
                      <span className="text-[11px] text-amber-200/80">
                        {showRoleCard ? myRace.name : '***'}
                      </span>
                    </div>
                    <button
                      onClick={() => setShowRoleCard((v) => !v)}
                      className="text-[11px] text-stone-400 hover:text-amber-300"
                    >
                      {showRoleCard ? '遮挡防窥' : '查看底牌'}
                    </button>
                  </div>
                  {showRoleCard && (
                    <div className="mt-1.5 space-y-1 text-[11px] text-stone-300">
                      <div>
                        <span className="text-amber-300">秘密任务：</span>
                        {myRole.questDesc} ({me.questProgress}/{me.questTarget})
                        {me.questCompleted && <span className="ml-1 text-emerald-400">✔ 已完成</span>}
                      </div>
                      <div className="text-[10px] text-stone-400">
                        被动：{myRole.dayPassiveDesc}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Fanned Mixed Hand Cards */}
              <div className="flex flex-1 items-center gap-2 overflow-x-auto py-1">
                {me && me.hand.length === 0 && (
                  <div className="w-full text-center text-xs text-stone-400">当前手牌为空</div>
                )}
                {me?.hand.map((card) => {
                  const isSelected = selectedCardUid === card.uid;
                  return (
                    <button
                      key={card.uid}
                      disabled={!isMyDayTurn}
                      onClick={() => handleCardClick(card)}
                      className={`group relative flex h-32 w-28 shrink-0 flex-col justify-between rounded-xl border-2 p-2 text-left shadow-md transition ${cardStyleByFamily(
                        card,
                      )} ${
                        isMyDayTurn
                          ? 'cursor-pointer hover:-translate-y-2 hover:shadow-xl'
                          : 'opacity-70'
                      } ${isSelected ? '-translate-y-3 ring-2 ring-amber-300' : ''}`}
                    >
                      <div className="flex items-center justify-between text-[9px] font-bold opacity-80">
                        <span>{familyBadge(card)}</span>
                        {card.requiresTarget && <span>🎯</span>}
                      </div>
                      <div className="text-xs font-black leading-tight">{card.name}</div>
                      <div className="line-clamp-3 text-[10px] leading-tight opacity-85">
                        {card.description}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Action Controls */}
              <div className="flex shrink-0 flex-wrap items-center gap-2 xl:flex-col xl:items-stretch">
                <div className="flex gap-2">
                  <button
                    disabled={!isMyDayTurn || myPublic?.isRooted}
                    onClick={() => sendAction({ type: 'DAY_ROLL_D20' })}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 px-4 py-2.5 text-xs font-black text-slate-950 shadow-lg transition hover:brightness-110 disabled:opacity-35"
                  >
                    <Dice5 className="h-4 w-4" />
                    {myPublic?.isCursedDice ? '掷 0/1/2 异种骰' : '掷 D20 跑图'}
                  </button>
                  <button
                    disabled={!isMyDayTurn}
                    onClick={() => sendAction({ type: 'DAY_DRAW_AND_PASS' })}
                    className="flex items-center justify-center gap-1 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-35"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> 摸 2 牌
                  </button>
                </div>

                <div className="flex gap-2">
                  <button
                    disabled={!canAffordDare}
                    onClick={() => setSelectingGoldDare(!selectingGoldDare)}
                    className={`flex flex-1 items-center justify-center gap-1 rounded-xl px-3 py-2 text-xs font-black transition ${
                      selectingGoldDare
                        ? 'bg-rose-500 text-white'
                        : 'border border-amber-400/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                    } disabled:opacity-35`}
                  >
                    <Flame className="h-3.5 w-3.5" /> {dareCost}元宝大冒险
                  </button>
                  <button
                    disabled={!isMyDayTurn}
                    onClick={() => sendAction({ type: 'END_DAY_TURN' })}
                    className="flex items-center justify-center gap-1 rounded-xl border border-stone-500 bg-stone-800 px-3.5 py-2 text-xs font-bold text-stone-100 hover:bg-stone-700 disabled:opacity-35"
                  >
                    <SkipForward className="h-3.5 w-3.5" /> 结束回合
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </footer>

      {/* Bribe & Pact Window / Finale Arena / Interrupts / Night Modal / Game Over */}
      <BribePactModal view={view} />
      <FinaleArenaModal view={view} />
      <InterruptModals view={view} />
    </div>
  );
}
