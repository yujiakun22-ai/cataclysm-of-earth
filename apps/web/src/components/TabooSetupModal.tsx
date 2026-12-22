import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Eye,
  Lock,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  BOT_TABOO_KEYWORDS,
  countTabooKeywordChars,
  MAX_TABOO_KEYWORD_LENGTH,
  MIN_TABOO_KEYWORD_LENGTH,
  type ClientGameView,
} from '@cataclysm/shared';
import { buildPawnStyleMap } from '../canvas/pawnStyles';
import { PawnPortraitSvg } from '../canvas/PawnAvatarSvg';
import { useGameStore } from '../stores/gameStore';

interface TabooSetupModalProps {
  view: ClientGameView;
}

export function TabooSetupModal({ view }: TabooSetupModalProps) {
  const sendAction = useGameStore((s) => s.sendAction);
  const [keyword, setKeyword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setKeyword('');
    setSubmitting(false);
  }, [view.roomCode, view.phase]);

  useEffect(() => {
    if (view.phase !== 'SETUP_DEAL' || !view.phaseDeadlineMs) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [view.phase, view.phaseDeadlineMs]);

  if (view.phase !== 'SETUP_DEAL') return null;

  const me = view.me;
  const styleMap = buildPawnStyleMap(view.players);
  const submittedCount = view.players.filter((p) => p.hasSubmittedTabooKeyword).length;
  const totalCount = view.players.length;
  const validCharCount = countTabooKeywordChars(keyword);
  const isKeywordValid = validCharCount >= MIN_TABOO_KEYWORD_LENGTH;
  const remainSec =
    view.phaseDeadlineMs !== null
      ? Math.max(0, Math.ceil((view.phaseDeadlineMs - now) / 1000))
      : null;

  const fillRandomSuggestion = () => {
    const picked = BOT_TABOO_KEYWORDS[Math.floor(Math.random() * BOT_TABOO_KEYWORDS.length)];
    setKeyword(picked);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isKeywordValid || submitting) return;
    setSubmitting(true);
    const ok = await sendAction({
      type: 'SUBMIT_TABOO_KEYWORD',
      keyword: keyword.trim(),
    });
    if (!ok) {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-x-hidden bg-black/80 p-2 backdrop-blur-sm sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="taboo-setup-title"
        className="wood-panel max-h-[92dvh] w-full max-w-[calc(100vw-16px)] overflow-y-auto overflow-x-hidden break-words rounded-2xl border-2 border-red-500/70 p-4 shadow-[0_0_60px_rgba(239,68,68,0.35)] sm:max-w-xl sm:rounded-3xl sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-red-400/50 bg-red-600/25 px-3 py-1 text-xs font-black text-red-200">
            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
            🚨 开局暗设全局禁词 · 仅自己可见
          </span>
          <div className="flex items-center gap-1.5">
            <span className="rounded-full border border-amber-400/35 bg-black/45 px-2.5 py-0.5 font-mono text-xs font-bold text-amber-200">
              已锁定 {submittedCount}/{totalCount}
            </span>
            {remainSec !== null && (
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-950/60 px-2.5 py-0.5 font-mono text-xs font-bold text-sky-200">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {remainSec}s
              </span>
            )}
          </div>
        </div>

        <h2 id="taboo-setup-title" className="mt-3.5 text-xl font-black text-amber-100 sm:text-2xl">
          埋下你的秘密禁忌词！
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-stone-300">
          每位玩家（含 AI）暗中设定 1 个<strong>至少 {MIN_TABOO_KEYWORD_LENGTH} 个字以上</strong>的关键词；其他人的禁词全程保密。对局中<strong>任何人</strong>在聊天框触发<strong>全局任意禁词</strong>，都将拉响红警报并罚喝百加得冰锐（HP -1 + 下轮微醺），场上魔王自动回血摸牌！
        </p>

        {/* Action Body */}
        {!view.isSpectator && me?.canSubmitTabooKeyword ? (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3 rounded-2xl border border-amber-400/30 bg-black/40 p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="taboo-keyword-input" className="text-xs font-bold text-amber-200">
                输入你的开局关键词（至少 {MIN_TABOO_KEYWORD_LENGTH} 个有效字，最多 {MAX_TABOO_KEYWORD_LENGTH} 字）
              </label>
              <button
                type="button"
                onClick={fillRandomSuggestion}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2 py-1 text-[11px] font-bold text-amber-200 transition hover:bg-amber-500/25"
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" /> 随机灵感
              </button>
            </div>

            <input
              id="taboo-keyword-input"
              data-testid="taboo-keyword-input"
              type="text"
              autoFocus
              maxLength={MAX_TABOO_KEYWORD_LENGTH}
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="例如：不要打我、绝对不是、谁是魔王…"
              className="w-full rounded-xl border-2 border-amber-500/40 bg-stone-950/85 px-3.5 py-2.5 text-sm font-bold text-amber-50 placeholder:font-normal placeholder:text-stone-500 focus:border-red-400 focus:outline-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span
                className={`inline-flex items-center gap-1 font-bold ${
                  isKeywordValid ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                {isKeywordValid ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    有效字数：{validCharCount} 字（已满足 ≥ {MIN_TABOO_KEYWORD_LENGTH} 字）
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    当前有效字数：{validCharCount} / 至少 {MIN_TABOO_KEYWORD_LENGTH} 字（空格与标点不计入）
                  </>
                )}
              </span>
              <span className="text-stone-400">🔒 全程保密，终局揭晓</span>
            </div>

            <button
              type="submit"
              data-testid="taboo-keyword-submit"
              disabled={!isKeywordValid || submitting}
              className="btn-tactile btn-tactile-amber flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black disabled:opacity-45"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              {submitting ? '正在锁定秘密禁词…' : '锁定我的秘密禁词，准备开战！'}
            </button>
          </form>
        ) : !view.isSpectator && me?.myTabooKeyword ? (
          <div className="mt-4 rounded-2xl border border-emerald-400/45 bg-emerald-950/35 p-4 text-center">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-black text-emerald-200">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> 你已暗中锁定开局禁词
            </div>
            <div className="mt-2.5 text-lg font-black tracking-wide text-amber-100">
              「{me.myTabooKeyword}」
            </div>
            <p className="mt-1 text-xs text-emerald-200/80">
              该关键词仅你可见（终局揭晓），正在等待其他玩家完成设词后自动开启第 1 轮……
            </p>
          </div>
        ) : (
          <div className="mt-4 flex items-center justify-center gap-2 rounded-2xl border border-amber-400/25 bg-black/35 p-4 text-xs font-bold text-amber-200">
            <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>观战中：正在等待所有玩家暗设开局禁词（{submittedCount}/{totalCount}）……</span>
          </div>
        )}

        {/* Roster Submission Status */}
        <div className="mt-4">
          <div className="mb-2 text-[11px] font-bold text-stone-300">
            本局玩家设词进度（全员就绪后自动开局）：
          </div>
          <div className="grid grid-cols-2 gap-2">
            {view.players.map((p) => {
              const style = styleMap.get(p.id);
              const isMe = p.id === me?.playerId;
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 ${
                    p.hasSubmittedTabooKeyword
                      ? 'border-emerald-400/35 bg-emerald-950/25'
                      : 'border-amber-500/25 bg-black/35'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-full border border-white/25 text-xs font-black text-white"
                      style={{ backgroundColor: p.colorHex }}
                    >
                      {style ? (
                        <PawnPortraitSvg
                          styleId={style.id}
                          colorHex={p.colorHex}
                          avatarUrl={p.avatarUrl}
                          className="h-[88%] w-[88%]"
                        />
                      ) : (
                        p.name.slice(0, 1)
                      )}
                    </span>
                    <span className="truncate text-xs font-bold text-amber-50">
                      {p.name}
                      {isMe && <span className="ml-1 text-[10px] text-emerald-300">(你)</span>}
                    </span>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black ${
                      p.hasSubmittedTabooKeyword
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-amber-500/20 text-amber-200'
                    }`}
                  >
                    {p.hasSubmittedTabooKeyword ? (
                      p.isBot ? (
                        <>
                          <Bot className="h-3 w-3" aria-hidden="true" /> 已暗设
                        </>
                      ) : (
                        <>
                          <Lock className="h-3 w-3" aria-hidden="true" /> 已锁定
                        </>
                      )
                    ) : (
                      '设词中…'
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
