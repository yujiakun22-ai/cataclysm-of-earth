import { useState } from 'react';
import { BookOpen, Flame, Mountain, ShieldAlert, Users, X } from 'lucide-react';
import {
  DARE_CONTRACTS,
  FINALE_META,
  ROLE_DEFINITIONS,
  type RoleId,
} from '@cataclysm/shared';

interface RuleGuideModalProps {
  open: boolean;
  onClose: () => void;
}

type GuideTab = 'quick' | 'roles' | 'mechanics' | 'finale';

export function RuleGuideModal({ open, onClose }: RuleGuideModalProps) {
  const [tab, setTab] = useState<GuideTab>('quick');

  if (!open) return null;

  const roleList = Object.keys(ROLE_DEFINITIONS) as RoleId[];

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6">
      <div className="wood-panel flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border-2 border-amber-400/60 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-amber-500/20 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-lg font-black text-amber-100">📖 陆展博玩法图鉴 · 新手速查手册</h2>
              <p className="text-[11px] text-stone-400">随时打开查看，不会中断当前对局</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl border border-stone-600 p-1.5 text-stone-300 hover:bg-stone-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap border-b border-amber-500/20 bg-black/30 px-3 pt-2">
          {(
            [
              ['quick', '🎯 30秒上手'],
              ['roles', '🎭 7大职业图鉴'],
              ['mechanics', '🃏 核心缝合机制'],
              ['finale', '🏔️ 创界山终局'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`rounded-t-xl px-4 py-2 text-xs font-black transition ${
                tab === id
                  ? 'border-b-2 border-amber-400 bg-amber-500/15 text-amber-200'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs leading-relaxed text-stone-200">
          {tab === 'quick' && (
            <>
              <div className="rounded-2xl border border-amber-400/35 bg-amber-950/35 p-4">
                <h3 className="text-sm font-black text-amber-200">🏆 怎么赢？（一句话目标）</h3>
                <p className="mt-1.5 text-amber-100/90">
                  这是一款<strong>「跑图竞速 + 隐藏身份推理 + 混装卡牌互坑 + 跨界小游戏决胜」</strong>的多人桌游。
                  通过白天掷 20 面骰攀登 60 格凛冬史诗【创界山】（黑松苔谷 ➔ 峭壁古堡 ➔ 黑曜熔隙 ➔ 寒霜冰脊 ➔ 凛冬雪巅），率先登顶（或达到房主自设的回合上限）就会触发<strong>【飞跃创界山】跨界决胜小游戏</strong>，赢下决赛即可加冕冠军！默认不限制轮数，可安心跑到终点！
                </p>
              </div>

              <div className="rounded-2xl border border-teal-300/25 bg-teal-950/40 p-4">
                <h3 className="font-black text-teal-200">身份指认 · 点对手头像查看情报</h3>
                <p className="mt-1">所有职业开局 5 血、4 张起手牌（不再区分种族）。正式局采用<strong>萌新友好渐进节奏</strong>：前 2 轮固定白天热身，第 3 轮开启首个黑桃黑夜，第 4 轮起每 3 轮开启 1 次轮间密室。</p>
                <p className="mt-1">每个白天自己的回合可花 2 元宝点对手头像指认身份（系统会根据公开真心话自动标灰已排除项）。猜对后仅你确认并获 1 枚碎片，两枚合成【登顶印记 + 护盾 + 精选牌】。猜错则公开你下一层真实情报。</p>
                <p className="mt-1">印记在终局依然生效：梭哈增加 10 筹码与 2 次换牌，UNO 起手 4 张，冰锐盲猜可偷看 2 次。</p>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-cyan-500/30 bg-black/35 p-3.5">
                  <div className="text-sm font-black text-cyan-300">第 1 步 · 白天行动</div>
                  <p className="mt-1 text-stone-300">
                    轮到你时，先选<strong>【掷 D20 跑图】</strong>（摇出 20 点暴击连击！）或<strong>【摸 2 牌】</strong>，再最多打出 2 张混装手牌坑人，最后点<strong>【结束回合】</strong>。
                  </p>
                </div>
                <div className="rounded-2xl border border-indigo-500/30 bg-black/35 p-3.5">
                  <div className="text-sm font-black text-indigo-300">第 2 步 · 黑桃黑夜</div>
                  <p className="mt-1 text-stone-300">
                    翻到黑桃进入停电黑夜！所有存活玩家暗箱发动<strong>各自职业专属夜间技能</strong>（如杀手暗杀、长老查验、妖侠潜行），完成还能白拿 +2 张手牌。
                  </p>
                </div>
                <div className="rounded-2xl border border-purple-500/30 bg-black/35 p-3.5">
                  <div className="text-sm font-black text-purple-300">第 3 步 · 轮间密室</div>
                  <p className="mt-1 text-stone-300">
                    每轮结束开启轮间密室（不限时，全员就绪后推进）：可花元宝<strong>暗拍贿赂 AI 展博</strong>走后门，或逆风时在祭坛签署<strong>【神鬼契约】</strong>拿免死庇护与 2 张隐藏暗牌！
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-stone-700 bg-black/30 p-3.5">
                <div className="font-black text-amber-200">🧩 棋盘常见图标与状态速查</div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-3">
                  <span>❤️ 血量（归0变场外幽灵）</span>
                  <span>💰 金元宝（5个发动大冒险）</span>
                  <span>🛡️ 护盾（抵消1次伤害）</span>
                  <span>🍾 微醺（下次掷骰点数-3）</span>
                  <span>🎲 异种骰（下次只能走0/1/2）</span>
                  <span>🧱 迷宫高墙（撞墙停步弃1牌）</span>
                  <span>🕳️ 暗黑裂隙（踩中扣1血停步）</span>
                  <span>⛩️ 神鬼契约（免死+2暗牌）</span>
                  <span>🏔️ 第60格（凛冬雪巅开启决赛）</span>
                </div>
              </div>
            </>
          )}

          {tab === 'roles' && (
            <div className="grid gap-3 sm:grid-cols-2">
              {roleList.map((rid) => {
                const r = ROLE_DEFINITIONS[rid];
                return (
                  <div
                    key={rid}
                    className="rounded-2xl border border-amber-500/20 bg-black/35 p-3.5"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className="rounded-md px-2 py-0.5 text-xs font-black text-white"
                        style={{ backgroundColor: r.badgeColor }}
                      >
                        {r.name} · {r.title}
                      </span>
                      <span className="text-[11px] font-bold text-rose-300">
                        初始 ❤️{r.initialHp} · 黑夜顺位 #{r.nightOrder}
                      </span>
                    </div>
                    <div className="mt-2 space-y-1 text-[11px]">
                      <div>
                        <strong className="text-indigo-300">🌙 夜间【{r.nightSkillName}】：</strong>
                        {r.nightSkillDesc}
                      </div>
                      <div>
                        <strong className="text-amber-300">☀️ 被动【{r.dayPassiveName}】：</strong>
                        {r.dayPassiveDesc}
                      </div>
                      <div>
                        <strong className="text-emerald-300">🎯 秘密任务：</strong>
                        {r.questDesc}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'mechanics' && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-rose-500/35 bg-rose-950/30 p-3.5">
                <div className="flex items-center gap-1.5 text-sm font-black text-rose-300">
                  <ShieldAlert className="h-4 w-4" /> 1. 受击防御二选一（+ 瞒天过海彩蛋）
                </div>
                <p className="mt-1">
                  被扑克/UNO炸弹/暴击攻击时只能二选一：<strong>① 弃光全部手牌</strong>（需 ≥2 张牌）保秘密；或 <strong>② 说出真心话</strong>免伤并拿 <strong>+2 元宝</strong>，逐层公开你的职业系别（暗夜奇袭系/控场破局系）、底牌、排除职业等真实情报！若手里有<strong>【瞒天过海】</strong>，还能发动第 3 隐藏项<strong>伪造假真心话骗过全场</strong>！
                </p>
              </div>

              <div className="rounded-2xl border border-red-500/40 bg-red-950/35 p-3.5">
                <div className="text-sm font-black text-red-300">🚨 2. “不准说为什么”红警报灯</div>
                <p className="mt-1">
                  聊天室发出<strong>「为什么 / 为啥 / 凭什么 / why」</strong>，或在对手打出【灵魂拷问】QTE 时手滑点错，立刻拉响红警报并灌下百加得冰锐（扣 1 血 + 下轮微醺），同时场上的<strong>魔王自动回血摸牌</strong>！
                </p>
              </div>

              <div className="rounded-2xl border border-amber-500/35 bg-amber-950/30 p-3.5">
                <div className="flex items-center gap-1.5 text-sm font-black text-amber-300">
                  <Flame className="h-4 w-4" /> 3. 5 元宝「3 选 1 强制大冒险」（盗贼仅需 4 元宝）
                </div>
                <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
                  {Object.values(DARE_CONTRACTS).map((d) => (
                    <div key={d.id} className="rounded-xl bg-black/35 px-2.5 py-1.5 text-[11px]">
                      <strong className="text-amber-200">{d.name}：</strong>
                      {d.description}
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-purple-500/35 bg-purple-950/30 p-3.5">
                <div className="text-sm font-black text-purple-200">⛩️ 4. 暗拍贿赂 & 神鬼契约（第 4 轮起每 3 轮开启 1 次）</div>
                <p className="mt-1">
                  每 3 轮开启一次轮间密室（不限时，全员就绪后推进）：可出价 1–5 元宝贿赂 AI 展博（偷窥未来两轮昼夜 / 定向砸迷宫 / 下轮保底发锦囊，结算时统一扣款、流拍返一半元宝）；踩过祭坛或血量 ≤3 或第 3 轮起可签<strong>神鬼契约</strong>——放弃直登终点优先权，换取 <strong>1 次免死庇护 + 12 种传说隐藏攻击 4 选 2</strong>！
                </p>
              </div>
            </div>
          )}

          {tab === 'finale' && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-amber-400/40 bg-amber-950/30 p-4">
                <div className="flex items-center gap-1.5 text-sm font-black text-amber-200">
                  <Mountain className="h-4 w-4" /> 晋级规则与场外幽灵
                </div>
                <p className="mt-1">
                  首位未签契约者登上第 60 格【凛冬创界山巅】（若全员均已签约则自动解除门禁，或到达房主自设的回合上限）时，领跑的 2–4 名存活玩家晋级决赛圈；<strong>其余所有未晋级和前期阵亡玩家化作【场外捣乱幽灵】</strong>，每人手握 2 张专属捣乱卡实时搅局！
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                {(['showdown', 'uno_bomb', 'bacardi_guess'] as const).map((fid) => (
                  <div
                    key={fid}
                    className="rounded-2xl border border-amber-500/25 bg-black/40 p-3.5"
                  >
                    <div className="text-sm font-black text-amber-200">{FINALE_META[fid].name}</div>
                    <p className="mt-1.5 text-[11px] text-stone-300">{FINALE_META[fid].tagline}</p>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-950/30 px-3.5 py-2.5 text-[11px] text-cyan-200">
                <Users className="h-4 w-4 shrink-0" />
                提示：在【单人新手教学局】或开启【沙盒模式】后，点击顶部 🛠️ 沙盒栏里的按钮可以一键直达任意一款创界山终局小游戏提前练手！
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-amber-500/20 px-5 py-3">
          <button
            onClick={onClose}
            className="rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-2 text-xs font-black text-stone-950 hover:brightness-110"
          >
            懂了，回到牌桌！
          </button>
        </div>
      </div>
    </div>
  );
}
