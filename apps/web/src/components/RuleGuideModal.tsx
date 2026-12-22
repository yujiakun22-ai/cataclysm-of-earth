import { useEffect, useState } from 'react';
import { BookOpen, Flame, Mountain, ShieldAlert, Users, X } from 'lucide-react';
import {
  DARE_CONTRACTS,
  FINALE_META,
  formatRoleQuestDesc,
  ROLE_DEFINITIONS,
  SUMMIT_TILE_INDEX,
  TOTAL_BOARD_TILES,
  type RoleAlignment,
  type RoleId,
} from '@cataclysm/shared';
import { useGameStore } from '../stores/gameStore';

interface RuleGuideModalProps {
  open: boolean;
  onClose: () => void;
  goalSteps?: number;
}

type GuideTab = 'quick' | 'roles' | 'mechanics' | 'finale';

const ALIGNMENT_BADGE: Record<RoleAlignment, { label: string; className: string }> = {
  righteous: { label: '正道', className: 'border-sky-400/50 bg-sky-500/20 text-sky-200' },
  neutral: { label: '中立灰道', className: 'border-purple-400/50 bg-purple-500/20 text-purple-200' },
  evil: { label: '邪道', className: 'border-rose-400/50 bg-rose-500/20 text-rose-200' },
};

const ROLE_EXTRA_SKILLS: Partial<
  Record<RoleId, { icon: string; badge: string; name: string; desc: string }>
> = {
  demon_ranger: {
    icon: '⚡',
    badge: '夜间二选一',
    name: '疾风换位',
    desc: '黑夜可不发动【侠影潜行】（+2 格，会被迷宫墙阻挡并触发暗黑裂隙），改为越墙与任意 1 名存活对手互换棋盘位置（同时更新双方格数秘密任务）；两项夜间身法共享 1 个黑夜冷却。',
  },
  mage: {
    icon: '🔮',
    badge: '夜间二选一',
    name: '奥术洞察',
    desc: '黑夜可不发动【法力护盾】，改为自我洞察立刻摸取 2 张精选锦囊/功能牌并获得 +1 金元宝，同时推进秘密任务进度 +1。',
  },
  kunlun_slave: {
    icon: '💳',
    badge: '专属主动',
    name: '100元钞能力',
    desc: '开局自带 1 点点卡能量，每次黑夜【无声潜修】额外积蓄 +1 点（上限 3 点）；攒满 3 点可在自己白天回合二选一发动：「点卡冲刺」（自身前进 4 格并摸 1 张精选神卡）或「钞能力轰击」（将领跑对手强行击退 4 格并击碎其护盾），发动后能量清零并完成秘密任务。',
  },
};

export function RuleGuideModal({ open, onClose, goalSteps: goalStepsProp }: RuleGuideModalProps) {
  const [tab, setTab] = useState<GuideTab>('quick');
  const view = useGameStore((s) => s.view);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const inActiveGame = Boolean(view && view.phase !== 'LOBBY');
  const goalTileIndex =
    goalStepsProp !== undefined
      ? Math.max(0, goalStepsProp - 1)
      : inActiveGame
        ? (view?.config.goalTileIndex ?? SUMMIT_TILE_INDEX)
        : SUMMIT_TILE_INDEX;
  const goalSteps = Math.max(1, goalTileIndex + 1);
  const isShortMap = goalSteps < TOTAL_BOARD_TILES;

  const roleList = Object.keys(ROLE_DEFINITIONS) as RoleId[];

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-x-hidden bg-black/80 p-2 backdrop-blur-sm sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="rule-guide-title"
        className="wood-panel flex max-h-[90dvh] w-full max-w-[calc(100vw-16px)] flex-col overflow-hidden overflow-x-hidden rounded-2xl border-2 border-amber-400/60 shadow-2xl sm:max-w-3xl sm:rounded-3xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-500/20 px-3.5 py-3 sm:px-5 sm:py-4">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5">
            <BookOpen className="h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
            <div className="min-w-0">
              <h2 id="rule-guide-title" className="truncate text-base font-black text-amber-100 sm:text-lg">
                📖 陆展博玩法图鉴 · 速查手册
              </h2>
              <p className="text-[11px] text-stone-400">随时打开查看，不会中断当前对局</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="关闭玩法图鉴"
            onClick={onClose}
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-stone-600 text-stone-300 hover:bg-stone-800 hover:text-white sm:min-h-0 sm:min-w-0 sm:p-1.5"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs */}
        <div
          role="tablist"
          aria-label="玩法图鉴分类"
          className="grid shrink-0 grid-cols-2 gap-1 border-b border-amber-500/20 bg-black/30 p-2 sm:flex sm:flex-wrap sm:gap-0 sm:px-3 sm:pb-0 sm:pt-2"
        >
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
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`min-h-[44px] min-w-0 rounded-xl px-2.5 py-2 text-xs font-black transition sm:min-h-0 sm:rounded-b-none sm:rounded-t-xl sm:px-4 ${
                tab === id
                  ? 'border border-amber-400/70 bg-amber-500/20 text-amber-200 sm:border-x-0 sm:border-b-2 sm:border-t-0 sm:border-amber-400 sm:bg-amber-500/15'
                  : 'border border-transparent text-stone-400 hover:text-stone-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div
          role="tabpanel"
          className="min-h-0 min-w-0 flex-1 space-y-3.5 overflow-y-auto overflow-x-hidden break-words p-3.5 text-xs leading-relaxed text-stone-200 sm:space-y-4 sm:p-5"
        >
          {tab === 'quick' && (
            <>
              <div className="rounded-2xl border border-amber-400/35 bg-amber-950/35 p-4">
                <h3 className="text-sm font-black text-amber-200">🏆 怎么赢？（一句话目标）</h3>
                <p className="mt-1.5 text-amber-100/90">
                  这是一款<strong>「跑图竞速 + 隐藏身份推理 + 混装卡牌互坑 + 跨界小游戏决胜」</strong>的多人桌游。
                  {isShortMap ? (
                    <>
                      通过白天掷 20 面骰攀登当前对局的 <strong>{goalSteps} 格</strong>冲线赛道（标准正式局为 {TOTAL_BOARD_TILES} 格凛冬史诗【创界山】，依次跨越黑松苔谷 ➔ 峭壁古堡 ➔ 黑曜熔隙 ➔ 寒霜冰脊 ➔ 凛冬雪巅），率先冲线（或达到房主自设的回合上限）就会触发<strong>【飞跃创界山】跨界决胜小游戏</strong>，赢下决赛即可加冕冠军！
                    </>
                  ) : (
                    <>
                      通过白天掷 20 面骰攀登 {goalSteps} 格凛冬史诗【创界山】（黑松苔谷 ➔ 峭壁古堡 ➔ 黑曜熔隙 ➔ 寒霜冰脊 ➔ 凛冬雪巅），率先登顶（或达到房主自设的回合上限）就会触发<strong>【飞跃创界山】跨界决胜小游戏</strong>，赢下决赛即可加冕冠军！默认不限制轮数，多人房还可在大厅开启<strong>可选软超时（不限时 / 45秒 / 60秒）</strong>防挂机卡局！
                    </>
                  )}
                </p>
              </div>

              <div className="rounded-2xl border border-teal-300/25 bg-teal-950/40 p-4">
                <h3 className="font-black text-teal-200">身份指认 · 点对手头像查看情报</h3>
                <p className="mt-1">7 大职业开局均为 5 血、4 张起手牌。正式局采用<strong>萌新友好渐进节奏</strong>：前 2 轮固定白天热身，第 3 轮开启首个黑桃黑夜，第 4 轮起每 3 轮开启 1 次轮间密室；热身期后基础黑夜概率下调至 <strong>34%</strong>，且强制<strong>黑夜后必接白天</strong>（杜绝连续双黑夜拖沓）。</p>
                <p className="mt-1">每个白天自己的回合可花 2 元宝点对手头像指认身份（系统会根据公开真心话自动标灰已排除项）。猜对后仅你确认并获 1 枚碎片，两枚合成【登顶印记 + 护盾 + 精选牌】；<strong>已持有登顶印记后再指认正确，立即转为 +3 元宝 + 摸 1 牌</strong>！猜错则公开你下一层真实情报。</p>
                <p className="mt-1">印记与【登顶先手】在终局<strong>完全叠加</strong>（不再互相覆盖），结余元宝也能在三款终局小游戏中兑现筹码、拆弹/减牌与偷看/防鬼封条！</p>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-cyan-500/30 bg-black/35 p-3.5">
                  <div className="text-sm font-black text-cyan-300">第 1 步 · 白天行动</div>
                  <p className="mt-1 text-stone-300">
                    每轮白天<strong>顺时针轮转先手</strong>！轮到你时先选<strong>【掷 D20 跑图】</strong>（摇出 20 点暴击连击！）或<strong>【摸 2 牌】</strong>，再最多打出 2 张混装手牌坑人；踩中关隘/补给铺可<strong>自由选择买或跳过</strong>。回合中允许短暂超手牌上限，仅在<strong>结束回合</strong>时整理弃牌（自动修剪优先保留新奖励牌）。
                  </p>
                </div>
                <div className="rounded-2xl border border-indigo-500/30 bg-black/35 p-3.5">
                  <div className="text-sm font-black text-indigo-300">第 2 步 · 黑桃黑夜</div>
                  <p className="mt-1 text-stone-300">
                    基础概率 <strong>34%</strong> 且绝不连夜！翻到黑桃进入停电黑夜，存活玩家暗箱发动<strong>职业夜间技能</strong>（长老天雷与妖侠潜行/换位均设 1 个黑夜冷却），完成夜间行动天亮后额外奖励 +2 张手牌。
                  </p>
                </div>
                <div className="rounded-2xl border border-purple-500/30 bg-black/35 p-3.5">
                  <div className="text-sm font-black text-purple-300">第 3 步 · 轮间密室</div>
                  <p className="mt-1 text-stone-300">
                    轮间密室支持<strong>暗拍贿赂与神鬼契约同时操作</strong>（互不排斥）：先出价贿赂 AI 展博、需要时再签神鬼契约，全部完成后点击右上角【完成密室】推进下轮！
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-stone-700 bg-black/30 p-3.5">
                <div className="font-black text-amber-200">🧩 棋盘常见图标与状态速查</div>
                <div className="mt-2 grid grid-cols-1 gap-1.5 text-[11px] sm:grid-cols-3 sm:gap-2">
                  <span>❤️ 血量（归0变场外幽灵）</span>
                  <span>💰 金元宝（5个大冒险/终局兑现）</span>
                  <span>🛡️ 护盾（抵消1次伤害/大冒险减半）</span>
                  <span>🍾 微醺（下次掷骰点数-3）</span>
                  <span>🎲 异种骰（下次只能走0/1/2）</span>
                  <span>🧱 迷宫高墙（迷宫槽加固2耐久+过路费-1元宝）</span>
                  <span>⚠️ 绝壁裂隙（60%退2格/扣1血 · 40%进2格+2元宝）</span>
                  <span>🕳️ 暗黑裂隙（他人踩中-1血停步，魔王免疫）</span>
                  <span>⛩️ 神鬼契约（锁1血+盾免死 & 2暗牌）</span>
                  <span>🏔️ 第{goalSteps}格（{isShortMap ? '本局终点开启决赛' : '凛冬雪巅开启决赛'}）</span>
                </div>
              </div>
            </>
          )}

          {tab === 'roles' && (
            <div className="grid gap-3 sm:grid-cols-2">
              {roleList.map((rid) => {
                const r = ROLE_DEFINITIONS[rid];
                const extraSkill = ROLE_EXTRA_SKILLS[rid];
                const alignBadge = ALIGNMENT_BADGE[r.alignment];
                return (
                  <div
                    key={rid}
                    className="rounded-2xl border border-amber-500/20 bg-black/35 p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="rounded-md px-2 py-0.5 text-xs font-black text-white"
                          style={{ backgroundColor: r.badgeColor }}
                        >
                          {r.name} · {r.title}
                        </span>
                        <span
                          className={`rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${alignBadge.className}`}
                        >
                          {alignBadge.label}
                        </span>
                      </div>
                      <span className="text-[11px] font-bold text-rose-300">
                        初始 ❤️{r.initialHp} · 黑夜顺位 #{r.nightOrder}
                      </span>
                    </div>
                    <div className="mt-2 space-y-1 text-[11px]">
                      <div>
                        <strong className="text-indigo-300">🌙 夜间【{r.nightSkillName}】：</strong>
                        {r.nightSkillDesc}
                      </div>
                      {extraSkill && (
                        <div>
                          <strong className="text-cyan-300">
                            {extraSkill.icon} {extraSkill.badge}【{extraSkill.name}】：
                          </strong>
                          {extraSkill.desc}
                        </div>
                      )}
                      <div>
                        <strong className="text-amber-300">☀️ 被动【{r.dayPassiveName}】：</strong>
                        {r.dayPassiveDesc}
                      </div>
                      <div>
                        <strong className="text-emerald-300">🎯 秘密任务：</strong>
                        {formatRoleQuestDesc(rid, goalTileIndex)}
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
                  <ShieldAlert className="h-4 w-4" aria-hidden="true" /> 1. 受击防御二选一（+ 破防实伤 & 借刀杀人）
                </div>
                <p className="mt-1">
                  被扑克/UNO炸弹/暴击/借刀攻击时只能二选一：<strong>① 弃光全部手牌</strong>（需 ≥2 张牌）保秘密；或 <strong>② 说出真心话</strong>逐层公开你的职业系别、底牌、排除职业等真实情报——<strong>仅当揭露了全新层级且身份尚未公开时才获得 +2 元宝</strong>。若持有<strong>【瞒天过海】</strong>，可发动第 3 隐藏项伪造假真心话（元宝口径一致）。
                </p>
                <p className="mt-1.5 text-[11px] text-rose-100/90">
                  🩸 <strong>破防实伤规则：</strong>当防御方<strong>手牌少于 2 张且 4 层真实情报已全部曝光</strong>时，选真心话或瞒天过海无法再免伤，将直接承受 <strong>1 点真实血量伤害</strong>！
                </p>
                <p className="mt-1 text-[11px] text-cyan-200/95">
                  🗡️ <strong>【借刀杀人】挑拨离间：</strong>出牌时可指定（或自动选中）1 名存活对手作为「工具人 A」袭击目标 B——若目标 B 选择<strong>弃光全部手牌</strong>，工具人 A 将立刻白赚 <strong>+1 元宝并摸 1 张牌</strong>！
                </p>
              </div>

              <div className="rounded-2xl border border-red-500/40 bg-red-950/35 p-3.5">
                <div className="text-sm font-black text-red-300">🚨 2. 红警报灯 & 棋盘四大特色地形</div>
                <p className="mt-1">
                  开局每位玩家（含 AI）暗中设定 1 个<strong>至少 3 个字</strong>的全局关键词（对他人保密）；聊天室发出包含<strong>全局任意禁词</strong>的消息，或在【灵魂拷问】QTE 点错，立刻拉响红警报并灌冰锐（扣 1 血 + 下轮微醺），场上<strong>魔王自动回血摸牌</strong>！终局黑幕将揭晓全员禁词！
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] text-stone-200/95">
                  <li><strong>咽喉迷宫位（9 处）</strong>：踩中空迷宫槽免费获 <strong>1 张迷宫路障牌</strong>（手牌 ≥6 改为 +1 元宝）；在迷宫槽立墙会升级为 <strong>2 点耐久加固高墙</strong>，撞击 2 次才坍塌且每次额外收 <strong>-1 元宝</strong>过路费！</li>
                  <li><strong>绝壁裂隙带（高风险博弈）</strong>：<strong>60% 险情</strong>（30% 落石退 2 格 / 30% 失足扣 1 血）vs <strong>40% 奇遇</strong>（借风势冲刺 <strong>+2 格并获 +2 元宝</strong>）！</li>
                  <li><strong>关隘收租 / 营地补给铺</strong>：踩中弹出<strong>可选买/跳过</strong>提示，不再强扣元宝；阵亡房东停止收租。</li>
                </ul>
              </div>

              <div className="rounded-2xl border border-amber-500/35 bg-amber-950/30 p-3.5">
                <div className="flex items-center gap-1.5 text-sm font-black text-amber-300">
                  <Flame className="h-4 w-4" aria-hidden="true" /> 3. 5 元宝「3 选 1 强制大冒险」（盗贼 4 元宝 · 每回合限 1 次）
                </div>
                <p className="mt-1 text-[11px] text-amber-100/85">
                  合约池共收录 4 套惩罚合约，<strong>每轮从 4 套合约中随机抽取 3 套供 3 选 1</strong>（每回合限发动 1 次）。目标有护盾时会<strong>破盾并减半大冒险冲击</strong>（不再被 2 元宝护盾全额抵消）；【背水单挑】平手判发起者胜，目标胜出仅避险免罚、发起者不再倒贴元宝：
                </p>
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
                  暗拍与契约<strong>独立结算、可同时参与</strong>，全部操作后点击「完成/跳过」锁定就绪！暗拍可出价 1–5 元宝（盗贼享 7 折且流拍按实付返还一半，同价随机决胜；结算瞬间统一扣款不泄密）；踩过祭坛 / 血量 ≤3 / 第 3 轮起可签<strong>神鬼契约</strong>——放弃直登终点优先权，换取 <strong>1 次致死免死庇护（锁定 1 血 + 护盾，不反向回血）+ 12 种传说隐藏攻击 4 选 2</strong>！
                </p>
              </div>
            </div>
          )}

          {tab === 'finale' && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-amber-400/40 bg-amber-950/30 p-4">
                <div className="flex items-center gap-1.5 text-sm font-black text-amber-200">
                  <Mountain className="h-4 w-4" aria-hidden="true" /> 晋级规则、先手/印记叠加与场外幽灵
                </div>
                <p className="mt-1">
                  首位未签契约者登上第 {goalSteps} 格
                  {isShortMap
                    ? `（本局终点，标准正式局为第 ${TOTAL_BOARD_TILES} 格【凛冬创界山巅】）`
                    : '【凛冬创界山巅】'}
                  （若全员均已签约则自动解除门禁，或到达房主自设的回合上限）时，领跑的 2–4 名存活玩家晋级决赛圈；<strong>【登顶先手】与【登顶印记】优势完全叠加</strong>，且所有结余元宝均可兑现为终局战力！
                </p>
                <p className="mt-1.5 text-[11px] text-amber-100/85">
                  其余未晋级与阵亡玩家化作<strong>【场外捣乱幽灵】</strong>：终局每人限持 <strong>1 张</strong>高光捣乱卡（禁止篡改梭哈已锁牌选手、禁止 UNO 无炸弹时凭空加炸弹、禁止调包冰锐已锁定/贴封酒瓶）；有人类幽灵时系统自动将极速 AI 降回标准速度并预留 <strong>8 秒</strong>幽灵反应窗！常规期阵亡幽灵的【鬼火格】则改为纯轻度恶作剧（退 1 格 / 掉 1 元宝 / 下次掷骰 -2 / 禁言 1 轮，且不覆盖他人鬼火）。
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-amber-500/25 bg-black/40 p-3.5">
                  <div className="text-sm font-black text-amber-200">{FINALE_META.showdown.name}</div>
                  <p className="mt-1.5 text-[11px] text-stone-300">{FINALE_META.showdown.tagline}</p>
                  <p className="mt-1.5 text-[10px] text-amber-200/90">
                    💰 <strong>元宝与叠加：</strong>每 3 元宝 = +10 初始筹码；先手 +15 筹码 +1 换牌、印记 +10 筹码 +1 换牌（完全叠加）；可花 15 筹码加注换牌，或花 20 筹码发动【鹰眼窥牌】暗看对手底牌（限 2 次）。
                  </p>
                </div>

                <div className="rounded-2xl border border-amber-500/25 bg-black/40 p-3.5">
                  <div className="text-sm font-black text-amber-200">{FINALE_META.uno_bomb.name}</div>
                  <p className="mt-1.5 text-[11px] text-stone-300">{FINALE_META.uno_bomb.tagline}</p>
                  <p className="mt-1.5 text-[10px] text-amber-200/90">
                    💰 <strong>元宝与叠加：</strong>先手 -1 牌且先出、印记 -1 牌、满 5 元宝再 -1 牌（最低 3 张，溢出自动转为额外拆弹）；每 5 元宝兑换 1 次【拆弹免伤/改色】（压顶时炸弹减半，无炸弹时改色且保留回合）。
                  </p>
                </div>

                <div className="rounded-2xl border border-amber-500/25 bg-black/40 p-3.5">
                  <div className="text-sm font-black text-amber-200">{FINALE_META.bacardi_guess.name}</div>
                  <p className="mt-1.5 text-[11px] text-stone-300">{FINALE_META.bacardi_guess.tagline}</p>
                  <p className="mt-1.5 text-[10px] text-amber-200/90">
                    💰 <strong>元宝与叠加：</strong>先手 +1 偷看、印记 +1 偷看，每 5 元宝再 +1 额外偷看（上限 +2）并获 1 张【防鬼手锁定封条】（上限 2 张，贴封后免疫幽灵调包）。
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-purple-400/35 bg-purple-950/30 p-3.5 text-[11px] text-purple-100/90">
                <div className="text-xs font-black text-purple-200">🏅 终局大揭秘与趣味派对颁奖台</div>
                <p className="mt-1">
                  比赛结束后，终局结算会按真实名次（冠军 ➔ 决赛圈 ➔ 存活 ➔ 阵亡）揭晓全员隐藏身份与秘密任务达成情况，并依据本局真实统计数据颁发 <strong>3–6 项「本局趣味颁奖台」派对称号</strong>（如人形元宝库、红警报常客、天雷误伤王、真心话话痨、暗夜收割机、迷宫建筑师、冲锋卷王等）！
                </p>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-950/30 px-3.5 py-2.5 text-[11px] text-cyan-200">
                <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                提示：在【单人新手教学局】或开启【沙盒模式】后，点击棋盘上的 🛠️ 沙盒快捷条可以一键跳格、切换职业或直达任意终局小游戏提前练手！
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-end border-t border-amber-500/20 px-3.5 py-2.5 sm:px-5 sm:py-3">
          <button
            type="button"
            aria-label="关闭玩法图鉴并返回牌桌"
            onClick={onClose}
            className="min-h-[44px] w-full rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-2 text-xs font-black text-stone-950 hover:brightness-110 sm:min-h-0 sm:w-auto"
          >
            懂了，回到牌桌！
          </button>
        </div>
      </div>
    </div>
  );
}
