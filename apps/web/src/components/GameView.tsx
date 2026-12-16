import { useEffect, useRef, useState } from 'react';
import {
  BellRing,
  Dice5,
  Flame,
  Ghost,
  Lightbulb,
  LogOut,
  Moon,
  SkipForward,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  DARE_CONTRACTS,
  HIDDEN_ATTACK_POOL,
  ROLE_DEFINITIONS,
  type CardActionTag,
  type CardInstance,
  type ClientGameView,
  type HiddenAttackId,
  type PersonalHpEvent,
  type PlayerPublicView,
} from '@cataclysm/shared';
import { IsometricBoard } from '../canvas/IsometricBoard';
import { InterruptModals } from './InterruptModals';
import { BribePactModal } from './BribePactModal';
import { FinaleArenaModal } from './FinaleArenaModal';
import { soundEngine } from '../audio/soundEngine';
import { useGameStore } from '../stores/gameStore';

import { Feed, Roster, TableMenu } from './TablePanels';
import { TABLE_THEMES, type TableTheme } from '../canvas/themes';

interface GameViewProps {
  view: ClientGameView;
}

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

function actionTagMeta(card: CardInstance): { label: string; cls: string } {
  const tag: CardActionTag =
    card.actionTag ?? (card.isAttack ? 'attack' : card.requiresTarget ? 'position' : 'utility');
  if (tag === 'attack') {
    return { label: '⚔️ 攻击逼话', cls: 'bg-rose-500/85 text-white' };
  }
  if (tag === 'position') {
    return { label: '🏃 抢位控场', cls: 'bg-sky-500/85 text-slate-950' };
  }
  return { label: '🛡️ 发育解控', cls: 'bg-emerald-400/90 text-slate-950' };
}

export function GameView({ view }: GameViewProps) {
  const {
    sendAction,
    leaveRoom,
    selectedCardUid,
    setSelectedCardUid,
    selectedHiddenAttack,
    setSelectedHiddenAttack,
    selectingGoldDare,
    setSelectingGoldDare,
    selectedDareId,
    setSelectedDareId,
    showCoach,
    toggleCoach,
  } = useGameStore();

  const [theme, setTheme] = useState<TableTheme>(() => {
    try {
      const key = localStorage.getItem('table-theme');
      if (key && Object.hasOwn(TABLE_THEMES, key)) return key as TableTheme;
    } catch { /* Private browsing */ }
    return 'ember';
  });
  const [showRoleCard, setShowRoleCard] = useState(true);
  const [muted, setMuted] = useState(() => soundEngine.isMuted());
  const [now, setNow] = useState(() => Date.now());
  const lastSeenHpEventIdRef = useRef<string | null>(null);
  const [damageAlert, setDamageAlert] = useState<{
    event: PersonalHpEvent;
    expiresAt: number;
  } | null>(null);

  const latestHpEvent =
    view.me && view.me.recentHpEvents.length > 0
      ? view.me.recentHpEvents[view.me.recentHpEvents.length - 1]
      : null;

  useEffect(() => {
    if (!latestHpEvent) {
      lastSeenHpEventIdRef.current = null;
      setDamageAlert(null);
      return;
    }
    if (lastSeenHpEventIdRef.current === latestHpEvent.id) return;
    const isInitialSync = lastSeenHpEventIdRef.current === null;
    lastSeenHpEventIdRef.current = latestHpEvent.id;
    if (isInitialSync && Date.now() - latestHpEvent.timestamp > 4000) return;
    if (latestHpEvent.delta < 0) {
      soundEngine.playDamage();
      setDamageAlert({ event: latestHpEvent, expiresAt: Date.now() + 5200 });
    }
  }, [latestHpEvent]);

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
  const isMyDayTurn = Boolean(me?.canPlayDayAction);
  const isAlarmFlashing = view.alarmFlashUntilMs > now;
  const selectedCard = me?.hand.find((c) => c.uid === selectedCardUid) ?? null;
  const selectedHiddenDef = selectedHiddenAttack ? HIDDEN_ATTACK_POOL[selectedHiddenAttack] : null;
  const dareCost = me?.roleId === 'thief' ? 4 : 5;
  const canAffordDare = Boolean(isMyDayTurn && myPublic && myPublic.gold >= dareCost);
  const aliveOpponents = view.players.filter((p) => p.isAlive && p.id !== me?.playerId);
  const activePickLabel = selectedDareId
    ? `大冒险·${DARE_CONTRACTS[selectedDareId].name}`
    : selectedHiddenDef?.name ?? selectedCard?.name ?? null;
  const shouldHighlightEndTurn = Boolean(
    isMyDayTurn &&
      me?.dayHasActedPrimary &&
      (me.cardsPlayedThisTurn >= 2 || me.hand.length === 0 || myPublic?.isSilencedCards),
  );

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

  const activePlayer = view.players.find((p) => p.id === view.activePlayerId);
  const paused = view.config.botSpeed === 'paused' && (activePlayer?.isBot || !activePlayer?.isConnected);
  const left = Math.max(0, Math.ceil(((view.phaseDeadlineMs ?? now) - now) / 1000));
  const latestLog = view.logs[view.logs.length - 1] ?? null;
  const showBigBroadcast = Boolean(latestLog && now - latestLog.timestamp < 5500);
  const showDamageAlert = Boolean(damageAlert && damageAlert.expiresAt > now);
  const isDamageFlashing = Boolean(damageAlert && damageAlert.expiresAt - now > 4200);

  // Context-aware Coach Hint
  const coachTip = (() => {
    if (view.isSpectator) return '👀 观战中：点击菜单中的玩法图鉴可随时熟悉规则。';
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
      return `当前是 ${activePlayer?.name ?? '其他玩家'} 的回合。点头像查阅情报、记录推理，轮到你时可花 2 元宝指认身份。`;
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
      return '掷骰前进或摸 2 张牌。想验证推理？点对手头像，花 2 元宝指认身份。';
    }
    if (canAffordDare) {
      return `💰 你攒够 ${dareCost} 颗金元宝了！可以点【${dareCost}元宝大冒险】强行惩罚领跑对手，或者继续出牌 / 点【结束回合】。`;
    }
    return '✅ 本回合跑图/摸牌已完成！你还可以点击下方手牌继续互坑（每回合最多出 2 张），不想出就点右下角【结束回合】。';
  })();

  return (
    <div
      data-theme={theme}
      className={`game-table relative flex min-h-screen flex-col ${
        isAlarmFlashing ? 'alarm-strobe-overlay' : ''
      }`}
    >
      {/* TOP ORNATE CELESTIAL DIAL BAR */}
      <header className="wood-panel flex flex-wrap items-center justify-between gap-3 border-x-0 border-t-0 px-4 py-2">
        <div className="flex items-center gap-2.5">
          <div className="rounded-lg border border-amber-400/55 bg-gradient-to-b from-amber-500/25 to-amber-950/60 px-2.5 py-1 font-mono text-xs font-black text-amber-200 shadow-inner">
            房号 {view.roomCode}
          </div>

          {/* Ornate Day/Night Celestial Dial */}
          <div className="flex items-center gap-2 rounded-full border border-amber-300/40 bg-black/50 px-2.5 py-1 shadow-inner">
            <div className="flex items-center gap-1 rounded-full bg-black/45 p-0.5 text-[11px] font-black">
              <span
                className={`flex items-center gap-1 rounded-full px-2 py-0.5 transition ${
                  view.timeOfDay === 'DAY'
                    ? 'bg-gradient-to-r from-amber-400 to-orange-400 text-stone-950 shadow'
                    : 'text-stone-500'
                }`}
              >
                <Sun className="h-3 w-3" /> 红桃白天
              </span>
              <span
                className={`flex items-center gap-1 rounded-full px-2 py-0.5 transition ${
                  view.timeOfDay === 'NIGHT'
                    ? 'bg-gradient-to-r from-indigo-500 to-purple-500 text-white shadow'
                    : 'text-stone-500'
                }`}
              >
                <Moon className="h-3 w-3" /> 黑桃黑夜
              </span>
            </div>
            <span className="pr-1 text-xs font-black text-amber-200">
              第 {view.round}/{view.maxRounds} 轮
            </span>
          </div>

          <div className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-black/40 px-3 py-1 text-xs text-stone-300 xl:flex">
            <span>牌堆 {view.deckCount}</span>
            <span>·</span>
            <span>{view.turnDirection === 1 ? '↻ 顺时针' : '↺ 逆时针'}</span>
          </div>
        </div>

        <div className="flex min-w-0 items-center gap-3 text-sm font-bold text-amber-100">
          {view.phase === 'DAY_TURN_MAIN' && activePlayer ? <>
            <span className="max-w-[28vw] truncate drop-shadow">{isMyDayTurn ? '⚔️ 轮到你行动' : `${activePlayer.name} 行动中`}</span>
            <span role="timer" aria-label="白天行动剩余时间"
              className={`rounded-lg border px-3 py-0.5 font-mono text-base font-black tabular-nums shadow-inner ${
                left <= 10 && !paused
                  ? 'border-rose-300 bg-rose-600 text-white animate-pulse'
                  : 'border-amber-300/40 bg-black/50 text-amber-300'
              }`}>
              {paused ? 'AI 暂停' : `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`}
            </span>
          </> : <span className="max-w-[30vw] truncate">{view.lastZhanboLine}</span>}
        </div>
        <div className="flex items-center gap-2">
          <TableMenu view={view} theme={theme} setTheme={value => {
            setTheme(value);
            try { localStorage.setItem('table-theme', value); } catch { /* Session only */ }
          }}/>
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

      {/* Personal Ghost Death Summary Banner (Self-only) */}
      {myPublic && !myPublic.isAlive && me?.deathSummary && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-rose-400/40 bg-rose-950/85 px-4 py-1.5 text-xs text-rose-100">
          <span className="font-black text-rose-200">
            💀 你已在第 {me.deathSummary.round} 轮阵亡化作场外幽灵 · 致命一击：{me.deathSummary.source}（HP{' '}
            {me.deathSummary.prevHp} → 0）
          </span>
          {me.recentHpEvents.length > 0 && (
            <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-rose-200/90">
              <span className="opacity-75">生命轨迹：</span>
              {me.recentHpEvents.map((ev) => (
                <span
                  key={ev.id}
                  className="rounded-md border border-rose-300/25 bg-black/35 px-1.5 py-0.5 font-mono"
                >
                  R{ev.round} {ev.source} {ev.prevHp}→{ev.newHp}
                </span>
              ))}
            </span>
          )}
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
      <div className="table-layout">
        <Roster view={view} pick={handlePlayerCardClick}
          prompt={needsPlayerPick ? (selectedDareId ? DARE_CONTRACTS[selectedDareId].name : selectedHiddenDef?.name ?? selectedCard?.name ?? null) : null}/>
        <main
          className={`relative min-w-0 transition-shadow ${
            isDamageFlashing ? 'ring-2 ring-inset ring-rose-500/80' : ''
          }`}
        >
          <IsometricBoard
            view={view}
            theme={theme}
            canPickPlayer={needsPlayerPick}
            onPickPlayer={handlePlayerCardClick}
          />

          {view.phase === 'NIGHT_ACTION' && me && !me.canActNight && (
            <div className="absolute inset-x-0 bottom-5 mx-auto w-fit rounded-full border border-indigo-400/50 bg-indigo-950/90 px-4 py-1.5 text-xs font-bold text-indigo-200 shadow-lg">
              🌙 你已提交夜间行动，等待其他玩家完成黑夜暗箱操作……
            </div>
          )}

          {/* Top Floating Broadcast & Personal HP-Drop Alert Stack */}
          {(showDamageAlert || (showBigBroadcast && latestLog)) && (
            <div className="pointer-events-none absolute inset-x-0 top-2 z-20 flex flex-col items-center gap-2 px-3">
              {showDamageAlert && damageAlert && (
                <div
                  role="status"
                  aria-live="assertive"
                  className="w-max max-w-[85%] rounded-2xl border-2 border-rose-400 bg-rose-950/95 px-4 py-2 text-center text-xs font-black text-rose-100 shadow-[0_0_24px_rgba(244,63,94,0.65)] backdrop-blur-md"
                >
                  💔 你的生命 {damageAlert.event.delta}（HP {damageAlert.event.prevHp} →{' '}
                  {damageAlert.event.newHp}）· 来源：{damageAlert.event.source}
                </div>
              )}

              {showBigBroadcast && latestLog && (
                <div
                  className={`line-clamp-2 w-max max-w-[65%] rounded-2xl border px-4 py-2 text-center text-xs font-bold shadow-2xl backdrop-blur-md transition-all ${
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

        <Feed view={view}/>
      </div>

      {/* BOTTOM DOCK */}
      <footer className="wood-panel border-x-0 border-b-0 px-4 py-3">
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

            {/* Cross-screen Floating Target Quick-Bar (Mobile + 8-Player Friendly!) */}
            {needsPlayerPick && activePickLabel && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border-2 border-rose-400 bg-rose-950/85 px-3 py-2 text-xs shadow-lg">
                <span className="font-black text-rose-100">
                  🎯 选择目标释放【{activePickLabel}】（也可直接点棋盘棋子）：
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {aliveOpponents.map((opp) => (
                    <button
                      key={opp.id}
                      onClick={() => handlePlayerCardClick(opp)}
                      className="flex items-center gap-1.5 rounded-lg border border-rose-300/60 bg-black/45 px-2.5 py-1 font-bold text-amber-100 transition hover:bg-rose-600 hover:text-white"
                    >
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: opp.colorHex }}
                      />
                      <span>{opp.name}</span>
                      <span className="text-[10px] opacity-80">
                        {opp.position + 1}格 · {opp.health}
                      </span>
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => {
                    setSelectedCardUid(null);
                    setSelectedHiddenAttack(null);
                    setSelectingGoldDare(false);
                  }}
                  className="ml-auto rounded-lg border border-stone-500 px-2 py-1 text-[11px] text-stone-200 hover:bg-stone-800"
                >
                  取消
                </button>
              </div>
            )}

            {/* Regular-Phase Ghost Prank Bar for Eliminated Players */}
            {myPublic && !myPublic.isAlive && me && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-purple-400/45 bg-purple-950/55 px-3 py-2 text-xs text-purple-100">
                <div className="flex items-center gap-2">
                  <Ghost className="h-4 w-4 text-purple-300" />
                  <span>
                    <strong>场外幽灵互动：</strong>拒绝挂机！每轮可在领跑者前方投放 1 团【恶作剧鬼火】搅局，进入终局后还将解锁 2 张专属捣乱卡！
                  </span>
                </div>
                <button
                  disabled={!me.canPlaceGhostPrank}
                  onClick={() => sendAction({ type: 'GHOST_PLACE_PRANK' })}
                  className="rounded-lg bg-gradient-to-r from-purple-500 to-fuchsia-500 px-3 py-1.5 font-black text-white shadow hover:brightness-110 disabled:opacity-40"
                >
                  {me.canPlaceGhostPrank ? '👻 投放幽灵恶作剧格（本轮1次）' : '本轮已投放，等待下轮'}
                </button>
              </div>
            )}

            <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              {/* Secret Identity Mini Card (Simplified: Role + Archetype only, no Race clutter) */}
              {me && myRole && (
                <div className="w-full shrink-0 rounded-2xl border border-amber-400/35 bg-black/45 p-3 lg:w-56 xl:w-72">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className="rounded-md px-2 py-0.5 text-xs font-black text-white"
                        style={{ backgroundColor: showRoleCard ? myRole.badgeColor : undefined }}
                      >
                        {showRoleCard ? myRole.name : '已隐藏身份'}
                      </span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-200/90">
                        {showRoleCard ? myRole.archetypeLabel : '***'}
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
                        {myRole.dayPassiveDesc}
                      </div>
                      <div className="text-amber-200">
                        {myPublic?.hasSummitMark ? '◆ 已获登顶印记' : `◇ 印记碎片 ${me.markFragments}/2`}
                        {me.nightArmorReady && ' · 夜袭减伤可用'}
                        {isMyDayTurn && ` · 剩余出牌 ${2 - me.cardsPlayedThisTurn}`}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Fanned 3D Hearthstone-Style Mixed Hand Cards */}
              <div className="hand-fan-container flex min-w-0 flex-1 items-end justify-start gap-2.5 overflow-x-auto px-2 pb-2 pt-4 lg:justify-center">
                {me && me.hand.length === 0 && (
                  <div className="w-full py-6 text-center text-xs text-stone-400">当前手牌为空</div>
                )}
                {me?.hand.map((card, idx) => {
                  const isSelected = selectedCardUid === card.uid;
                  const tag = actionTagMeta(card);
                  const mid = (me.hand.length - 1) / 2;
                  const fanDeg = Math.max(-8, Math.min(8, (idx - mid) * 2.4));
                  const archY = Math.round(Math.abs(idx - mid) * 3.5);
                  return (
                    <button
                      key={card.uid}
                      disabled={!isMyDayTurn || myPublic?.isSilencedCards || me.cardsPlayedThisTurn >= 2}
                      title={card.description}
                      onClick={() => handleCardClick(card)}
                      style={{
                        transform: `rotate(${fanDeg}deg) translateY(${archY}px)`,
                      }}
                      className={`tactile-card group relative flex h-34 w-28 shrink-0 flex-col justify-between rounded-xl border-2 p-2 text-left disabled:opacity-55 ${cardStyleByFamily(
                        card,
                      )} ${isMyDayTurn ? 'cursor-pointer' : 'opacity-75'} ${
                        isSelected ? 'tactile-card-selected ring-2 ring-amber-300' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[9px] font-black">
                        <span className={`rounded px-1 py-0.5 leading-none shadow-sm ${tag.cls}`}>{tag.label}</span>
                        {card.requiresTarget && <span>🎯</span>}
                      </div>
                      <div className="text-xs font-black leading-tight drop-shadow-sm">{card.name}</div>
                      <div className="rounded-md bg-black/20 px-1.5 py-1 text-[10px] font-bold leading-snug">
                        {card.shortDesc ?? card.description}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 2-Step Guided Physical 2.5D Action Controls */}
              <div className="flex shrink-0 flex-col items-stretch gap-2">
                <div className="flex gap-2">
                  <button
                    disabled={!isMyDayTurn || me?.dayHasActedPrimary || myPublic?.isRooted}
                    onClick={() => sendAction({ type: 'DAY_ROLL_D20' })}
                    className={`btn-tactile btn-tactile-cyan flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-black disabled:opacity-35 ${
                      isMyDayTurn && !me?.dayHasActedPrimary && !myPublic?.isRooted
                        ? 'ring-2 ring-amber-300 ring-offset-2 ring-offset-stone-950'
                        : ''
                    }`}
                  >
                    <Dice5 className="h-4 w-4" />
                    {isMyDayTurn && !me?.dayHasActedPrimary ? '① ' : ''}
                    {myPublic?.isCursedDice ? '掷 0/1/2 异种骰' : '掷 D20 跑图'}
                  </button>
                  <button
                    disabled={!isMyDayTurn || me?.dayHasActedPrimary}
                    onClick={() => sendAction({ type: 'DAY_DRAW_AND_PASS' })}
                    className="btn-tactile btn-tactile-amber flex items-center justify-center gap-1 rounded-xl px-3 py-2.5 text-xs font-black disabled:opacity-35"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> 摸 2 牌
                  </button>
                </div>

                <div className="text-center text-[10px] text-amber-200/70">
                  D20 刻度：1摔倒 · 2~19走2~6格 · 20暴击连打
                </div>

                <div className="flex gap-2">
                  <button
                    disabled={!canAffordDare}
                    onClick={() => setSelectingGoldDare(!selectingGoldDare)}
                    className={`btn-tactile flex flex-1 items-center justify-center gap-1 rounded-xl px-3 py-2 text-xs font-black disabled:opacity-35 ${
                      selectingGoldDare ? 'btn-tactile-rose' : 'btn-tactile-amber'
                    }`}
                  >
                    <Flame className="h-3.5 w-3.5" /> {dareCost}元宝大冒险
                  </button>
                  <button
                    disabled={!isMyDayTurn}
                    onClick={() => sendAction({ type: 'END_DAY_TURN' })}
                    className={`btn-tactile flex items-center justify-center gap-1 rounded-xl px-3.5 py-2 text-xs font-black disabled:opacity-35 ${
                      shouldHighlightEndTurn
                        ? 'btn-tactile-emerald ring-2 ring-emerald-200'
                        : 'btn-tactile-slate'
                    }`}
                  >
                    <SkipForward className="h-3.5 w-3.5" /> {isMyDayTurn && me?.dayHasActedPrimary ? '② 结束回合' : '结束回合'}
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
