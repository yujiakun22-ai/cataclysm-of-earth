import type { ClientGameView, PlayerPublicView } from '@cataclysm/shared';

export type TurnHighlightTone = 'me' | 'day' | 'interrupt' | 'night' | 'bribe' | 'finale' | 'idle';

export interface TurnHighlight {
  /** All players currently expected to submit an action. */
  operatingIds: string[];
  operatingSet: Set<string>;
  /** Single primary player to spotlight (avatar, 3D/2.5D board beacon), or null when waiting on multiple players simultaneously. */
  primaryOperator: PlayerPublicView | null;
  /** True when the local viewer is among the players currently expected to act. */
  isMyActionRequired: boolean;
  /** True when progression is currently paused on bot speed = paused. */
  isPausedAi: boolean;
  tone: TurnHighlightTone;
  headerTitle: string;
  headerSub: string;
  /** Compact status pill shown on the header spotlight (e.g. "你的回合" / "不限时" / "AI 暂停"). */
  headerChip: string;
  /** Short badge text shown on an operating player's roster card, or null if not operating. */
  seatBadge: (playerId: string) => string | null;
  accentHex: string;
  /** Stable key used to trigger a subtle pop animation when the active actor or phase changes. */
  transitionKey: string;
}

export function formatOperatorNames(
  players: PlayerPublicView[],
  ids: string[],
  meId: string | null,
  limit = 2,
): string {
  const byId = new Map(players.map((p) => [p.id, p]));
  const names = ids.map((id) => {
    if (meId && id === meId) return '你';
    return byId.get(id)?.name ?? '未知玩家';
  });
  if (names.length === 0) return '';
  if (names.length <= limit) return names.join('、');
  return `${names.slice(0, limit).join('、')} 等 ${names.length} 人`;
}

export function getTurnHighlight(view: ClientGameView): TurnHighlight {
  const meId = view.me?.playerId ?? null;
  const byId = new Map(view.players.map((p) => [p.id, p]));
  const myPublic = meId ? byId.get(meId) ?? null : null;
  const emptyBadge = () => null;
  const timeoutLabel =
    view.phaseTimeoutSec && view.phaseDeadlineMs
      ? `限 ${view.phaseTimeoutSec} 秒`
      : '不限时';
  const myChipDefault =
    view.phaseTimeoutSec && view.phaseDeadlineMs
      ? `${view.phaseTimeoutSec}秒倒计时`
      : '不限时';

  if (view.phase === 'SETUP_DEAL') {
    const waiting = view.players.filter((p) => !p.hasSubmittedTabooKeyword);
    const operatingIds = waiting.map((p) => p.id);
    const operatingSet = new Set(operatingIds);
    const isMine = Boolean(view.me?.canSubmitTabooKeyword);
    const primaryOperator = isMine ? myPublic : waiting.length === 1 ? waiting[0] : null;
    const headerTitle = isMine
      ? '请输入你的开局禁词！'
      : waiting.length === 1
        ? `等待 ${waiting[0].name} 设定禁词`
        : waiting.length > 1
          ? `等待设词：${formatOperatorNames(view.players, operatingIds, meId)}`
          : '全员禁词已锁定…';
    const headerSub = isMine
      ? `暗设 ≥3 字全局禁词 · ${timeoutLabel}`
      : `剩 ${waiting.length} 人未提交 · 全员完成后开启第 1 轮`;
    return {
      operatingIds,
      operatingSet,
      primaryOperator,
      isMyActionRequired: isMine,
      isPausedAi: false,
      tone: isMine ? 'me' : 'interrupt',
      headerTitle,
      headerSub,
      headerChip: isMine ? myChipDefault : `剩 ${waiting.length} 人`,
      seatBadge: (id) => (operatingSet.has(id) ? '设词中' : null),
      accentHex: isMine ? '#fde047' : '#f87171',
      transitionKey: `SETUP:${isMine ? 'me' : waiting.length}`,
    };
  }

  if (view.phase === 'DAY_TURN_MAIN') {
    const active = view.activePlayerId ? byId.get(view.activePlayerId) ?? null : null;
    const operator = active && active.isAlive ? active : null;
    const operatingIds = operator ? [operator.id] : [];
    const operatingSet = new Set(operatingIds);
    const isMine = Boolean(meId && operator?.id === meId);
    const isPausedAi = Boolean(
      view.config.botSpeed === 'paused' && operator && (operator.isBot || !operator.isConnected),
    );
    const headerTitle = isMine
      ? '轮到你操作！'
      : operator
        ? `当前操作：${operator.name}`
        : '正在切换回合…';
    const headerSub = isMine
      ? !view.me?.dayHasActedPrimary
        ? `先掷骰或摸 2 牌 · ${timeoutLabel}`
        : `可出牌或点结束回合 · ${timeoutLabel}`
      : !operator
        ? '请稍候'
        : isPausedAi
          ? 'AI 调速已暂停（可在菜单恢复）'
          : !operator.isConnected
            ? '对方已离线 · 自动托管中'
            : operator.isBot
              ? 'AI 正在思考出牌…'
              : `等待对方操作 · ${timeoutLabel}`;
    return {
      operatingIds,
      operatingSet,
      primaryOperator: operator,
      isMyActionRequired: isMine,
      isPausedAi,
      tone: isMine ? 'me' : 'day',
      headerTitle,
      headerSub,
      headerChip: isMine ? myChipDefault : isPausedAi ? 'AI 暂停' : '操作中',
      seatBadge: (id) => (id === operator?.id ? (id === meId ? '你的回合' : '操作中') : null),
      accentHex: isMine ? '#fde047' : operator?.colorHex ?? '#fbbf24',
      transitionKey: `DAY:${view.round}:${operator?.id ?? 'none'}`,
    };
  }

  if (view.phase === 'INTERRUPT_RESPONSE' && view.activeInterrupt) {
    const intr = view.activeInterrupt;
    if (intr.kind === 'DEFEND_CHOICE') {
      const target = byId.get(intr.defenderId) ?? null;
      const operatingIds = target ? [target.id] : [intr.defenderId];
      const operatingSet = new Set(operatingIds);
      const isMine = meId === intr.defenderId;
      const isPausedAi = Boolean(view.config.botSpeed === 'paused' && target && target.isBot && target.isConnected);
      return {
        operatingIds,
        operatingSet,
        primaryOperator: target,
        isMyActionRequired: isMine,
        isPausedAi,
        tone: isMine ? 'me' : 'interrupt',
        headerTitle: isMine ? '轮到你防御！' : `等待 ${intr.defenderName} 防御`,
        headerSub: isMine
          ? '弃光手牌或说真心话 · 不限时'
          : isPausedAi
            ? 'AI 调速已暂停（请在弹窗内恢复）'
            : target && !target.isConnected
              ? '对方已离线 · 自动托管中'
              : '防御二选一抉择中 · 不限时',
        headerChip: isMine ? '需响应' : isPausedAi ? 'AI 暂停' : '防御中',
        seatBadge: (id) => (id === intr.defenderId ? '防御中' : null),
        accentHex: isMine ? '#fde047' : '#fb7185',
        transitionKey: `DEF:${intr.defenderId}:${intr.remainingHits}`,
      };
    }

    const target = byId.get(intr.targetId) ?? null;
    const operatingIds = target ? [target.id] : [intr.targetId];
    const operatingSet = new Set(operatingIds);
    const isMine = meId === intr.targetId;
    const isPausedAi = Boolean(view.config.botSpeed === 'paused' && target && target.isBot && target.isConnected);
    return {
      operatingIds,
      operatingSet,
      primaryOperator: target,
      isMyActionRequired: isMine,
      isPausedAi,
      tone: isMine ? 'me' : 'interrupt',
      headerTitle: isMine ? '轮到你作答！' : `等待 ${intr.targetName} 作答`,
      headerSub: isMine
        ? '别点含本局禁词的选项 · 不限时'
        : isPausedAi
          ? 'AI 调速已暂停（请在弹窗内恢复）'
          : target && !target.isConnected
            ? '对方已离线 · 自动托管中'
            : '灵魂拷问作答中 · 不限时',
      headerChip: isMine ? '需作答' : isPausedAi ? 'AI 暂停' : '作答中',
      seatBadge: (id) => (id === intr.targetId ? '作答中' : null),
      accentHex: isMine ? '#fde047' : '#f87171',
      transitionKey: `WHY:${intr.targetId}`,
    };
  }

  if (view.phase === 'NIGHT_ACTION') {
    const waiting = view.players.filter((p) => p.isAlive && !p.hasSubmittedNight);
    const operatingIds = waiting.map((p) => p.id);
    const operatingSet = new Set(operatingIds);
    const isMine = Boolean(meId && operatingSet.has(meId));
    const primaryOperator = isMine ? myPublic : waiting.length === 1 ? waiting[0] : null;
    const headerTitle = isMine
      ? '轮到你夜间行动！'
      : waiting.length === 1
        ? `等待 ${waiting[0].name} 夜间行动`
        : waiting.length > 1
          ? `等待操作：${formatOperatorNames(view.players, operatingIds, meId)}`
          : '黑夜结算中…';
    const headerSub =
      waiting.length === 0
        ? '即将公布黎明战报'
        : isMine
          ? `黑桃黑夜 · 剩 ${waiting.length} 人未提交 · ${timeoutLabel}`
          : `剩 ${waiting.length} 人未提交 · 全员完成后天亮`;
    return {
      operatingIds,
      operatingSet,
      primaryOperator,
      isMyActionRequired: isMine,
      isPausedAi: false,
      tone: isMine ? 'me' : 'night',
      headerTitle,
      headerSub,
      headerChip: isMine ? myChipDefault : `剩 ${waiting.length} 人`,
      seatBadge: (id) => (operatingSet.has(id) ? '思考中' : null),
      accentHex: isMine ? '#fde047' : '#818cf8',
      transitionKey: `NIGHT:${view.round}:${isMine ? 'me' : waiting.length}`,
    };
  }

  if (view.phase === 'BRIBE_AND_PACT_WINDOW') {
    const waiting = view.players.filter((p) => p.isAlive && !p.hasSkippedWindow);
    const operatingIds = waiting.map((p) => p.id);
    const operatingSet = new Set(operatingIds);
    const isMine = Boolean(meId && operatingSet.has(meId));
    const primaryOperator = isMine ? myPublic : waiting.length === 1 ? waiting[0] : null;
    const headerTitle = isMine
      ? '轮到你密室决策！'
      : waiting.length === 1
        ? `等待 ${waiting[0].name} 决策`
        : waiting.length > 1
          ? `等待决策：${formatOperatorNames(view.players, operatingIds, meId)}`
          : '密室结算中…';
    const headerSub =
      waiting.length === 0
        ? '即将进入下一轮'
        : isMine
          ? `暗拍、签约或点跳过 · ${timeoutLabel}`
          : `剩 ${waiting.length} 人未就绪 · 全员就绪后推进`;
    return {
      operatingIds,
      operatingSet,
      primaryOperator,
      isMyActionRequired: isMine,
      isPausedAi: false,
      tone: isMine ? 'me' : 'bribe',
      headerTitle,
      headerSub,
      headerChip: isMine ? myChipDefault : `剩 ${waiting.length} 人`,
      seatBadge: (id) => (operatingSet.has(id) ? '决策中' : null),
      accentHex: isMine ? '#fde047' : '#c084fc',
      transitionKey: `BRIBE:${view.round}:${isMine ? 'me' : waiting.length}`,
    };
  }

  if (view.phase === 'FINALE_MINIGAME' && view.finale) {
    const finale = view.finale;
    const allBotsPaused = (ids: string[]) =>
      view.config.botSpeed === 'paused' &&
      ids.length > 0 &&
      ids.every((id) => {
        const p = byId.get(id);
        return !p || p.isBot || !p.isConnected;
      });

    if (finale.id === 'uno_bomb') {
      const active = finale.finalists.find(
        (f) => f.playerId === finale.activeFinalistId && !f.eliminated,
      );
      const operator = active ? byId.get(active.playerId) ?? null : null;
      const operatingIds = active ? [active.playerId] : [];
      const operatingSet = new Set(operatingIds);
      const isMine = Boolean(meId && active?.playerId === meId);
      const isPausedAi = !isMine && allBotsPaused(operatingIds);
      return {
        operatingIds,
        operatingSet,
        primaryOperator: operator,
        isMyActionRequired: isMine,
        isPausedAi,
        tone: isMine ? 'me' : 'finale',
        headerTitle: isMine
          ? '轮到你出 UNO 牌！'
          : active
            ? `当前操作：${active.name}`
            : 'UNO 决赛结算中…',
        headerSub: isPausedAi
          ? 'AI 调速已暂停（可在菜单恢复）'
          : isMine
            ? '不限时思考 · 清手牌夺冠'
            : 'UNO 炸弹大逃杀 · 不限时',
        headerChip: isMine ? '不限时' : isPausedAi ? 'AI 暂停' : '出牌中',
        seatBadge: (id) => (id === active?.playerId ? (id === meId ? '你的回合' : '出牌中') : null),
        accentHex: isMine ? '#fde047' : active?.colorHex ?? '#fb923c',
        transitionKey: `FIN:UNO:${active?.playerId ?? 'none'}`,
      };
    }

    if (finale.id === 'showdown') {
      if (finale.stage === 'REVEAL') {
        return {
          operatingIds: [],
          operatingSet: new Set(),
          primaryOperator: null,
          isMyActionRequired: false,
          isPausedAi: false,
          tone: 'finale',
          headerTitle: '极速梭哈 · 亮牌揭晓！',
          headerSub: '正在公布最终冠军',
          headerChip: '亮牌中',
          seatBadge: emptyBadge,
          accentHex: '#fbbf24',
          transitionKey: 'FIN:SHOW:REVEAL',
        };
      }
      const waitingIds = finale.finalists.filter((f) => !f.locked).map((f) => f.playerId);
      const operatingSet = new Set(waitingIds);
      const isMine = Boolean(meId && operatingSet.has(meId));
      const isPausedAi = !isMine && allBotsPaused(waitingIds);
      const primaryOperator = isMine
        ? myPublic
        : waitingIds.length === 1
          ? byId.get(waitingIds[0]) ?? null
          : null;
      return {
        operatingIds: waitingIds,
        operatingSet,
        primaryOperator,
        isMyActionRequired: isMine,
        isPausedAi,
        tone: isMine ? 'me' : 'finale',
        headerTitle: isMine
          ? '轮到你换牌 / 锁牌！'
          : waitingIds.length > 0
            ? `等待锁牌：${formatOperatorNames(view.players, waitingIds, meId)}`
            : '准备亮牌摊牌…',
        headerSub: isPausedAi ? 'AI 调速已暂停' : '不限时 · 全员锁牌后自动摊牌',
        headerChip: isMine ? '不限时' : isPausedAi ? 'AI 暂停' : `剩 ${waitingIds.length} 人`,
        seatBadge: (id) => (operatingSet.has(id) ? '锁牌中' : null),
        accentHex: isMine ? '#fde047' : '#fbbf24',
        transitionKey: `FIN:SHOW:${isMine ? 'me' : waitingIds.length}`,
      };
    }

    // bacardi_guess
    if (finale.stage === 'REVEAL') {
      return {
        operatingIds: [],
        operatingSet: new Set(),
        primaryOperator: null,
        isMyActionRequired: false,
        isPausedAi: false,
        tone: 'finale',
        headerTitle: '冰锐盲猜 · 开盖揭晓！',
        headerSub: '正在统计最终得分',
        headerChip: '开盖中',
        seatBadge: emptyBadge,
        accentHex: '#38bdf8',
        transitionKey: 'FIN:BAC:REVEAL',
      };
    }
    const isPeek = finale.stage === 'PEEK_AND_BLUFF';
    const waitingIds = finale.finalists
      .filter((f) => (isPeek ? !f.hasFinishedPeek : f.claimedBottleIndex === null))
      .map((f) => f.playerId);
    const operatingSet = new Set(waitingIds);
    const isMine = Boolean(meId && operatingSet.has(meId));
    const isPausedAi = !isMine && allBotsPaused(waitingIds);
    const primaryOperator = isMine
      ? myPublic
      : waitingIds.length === 1
        ? byId.get(waitingIds[0]) ?? null
        : null;
    const verb = isPeek ? '偷看' : '抢瓶';
    return {
      operatingIds: waitingIds,
      operatingSet,
      primaryOperator,
      isMyActionRequired: isMine,
      isPausedAi,
      tone: isMine ? 'me' : 'finale',
      headerTitle: isMine
        ? `轮到你${verb}酒瓶！`
        : waitingIds.length > 0
          ? `等待${verb}：${formatOperatorNames(view.players, waitingIds, meId)}`
          : `准备进入${isPeek ? '抢瓶' : '开盖'}阶段…`,
      headerSub: isPausedAi
        ? 'AI 调速已暂停'
        : `不限时 · 全员${verb}后自动推进`,
      headerChip: isMine ? '不限时' : isPausedAi ? 'AI 暂停' : `剩 ${waitingIds.length} 人`,
      seatBadge: (id) => (operatingSet.has(id) ? `${verb}中` : null),
      accentHex: isMine ? '#fde047' : '#38bdf8',
      transitionKey: `FIN:BAC:${finale.stage}:${isMine ? 'me' : waitingIds.length}`,
    };
  }

  return {
    operatingIds: [],
    operatingSet: new Set(),
    primaryOperator: null,
    isMyActionRequired: false,
    isPausedAi: false,
    tone: 'idle',
    headerTitle: view.phase === 'GAME_OVER' ? '本局已结束' : view.lastZhanboLine || '准备中…',
    headerSub: view.phase === 'GAME_OVER' ? '飞跃创界山 · 终局结算' : '',
    headerChip: '',
    seatBadge: emptyBadge,
    accentHex: '#fbbf24',
    transitionKey: `IDLE:${view.phase}`,
  };
}
