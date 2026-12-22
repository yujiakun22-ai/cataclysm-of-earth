# 《开天辟地之大地的裂变》多人在线全栈技术架构方案

> **技术选型原则**：TypeScript 全栈类型共享（Zero-Drift Schema）、服务端绝对权威防作弊、纯函数核心引擎易测试、**Three.js 真 3D 沙盘 + 纯 SVG 2.5D 轻享双模切换**与首屏异步分包，兼顾桌面质感与移动端流畅度。

---

## 1. 总体系统架构

```mermaid
flowchart LR
    subgraph Client ["Web 客户端（桌面 + 移动自适应）"]
        UI["React 19 + Tailwind CSS v4\n2.5D 实体 HUD / 3D 扇形手牌 / 自动排雷 / 弹窗"]
        Canvas["Three.js (WebGL + CSS2DRenderer)\n真 3D 乐高沙盘 + 纯 SVG 2.5D 轻享兜底"]
        Store["Zustand 客户端状态镜像\n+ 自动重连 / sessionStorage 笔记"]
        NetC["Socket.IO Client\n断线无感重连 / 历史拉取 / 观战流"]
    end

    subgraph Shared ["packages/shared（前后端共享）"]
        Types["TS 类型 & Zod 校验协议"]
        Defs["职业系别 / 96 卡牌 / 60格五重海拔地图静态配置表"]
        Rules["纯函数确定性规则与禁词校验器"]
    end

    subgraph Server ["Node.js 权威游戏服务端"]
        Gateway["Fastify + Socket.IO Gateway\n房间码 / 限流 / 静态资源托管"]
        RoomMgr["RoomManager & 房间实例\n独立 FSM / 房主移交 / 动态回合计时"]
        Engine["Authoritative Game Engine\n渐进昼夜引擎 / 三部曲教学 / 3款终局小游戏"]
        Projector["View Projector（视野裁剪器）\n防作弊：血量/元宝/身份/假话脱敏单播"]
        Audit["结构化审计日志\njournalctl + 单局 JSONL 滚动落盘"]
    end

    UI <--> Store
    Canvas <--> Store
    Store <--> NetC
    NetC <-->|WebSocket JSON| Gateway
    Gateway --> RoomMgr --> Engine
    Engine --> Projector --> Gateway
    Engine --> Audit
    Shared -.-> Client
    Shared -.-> Server
```

---

## 2. 技术栈选型与当前实装架构

| 层级 | 当前实装方案 | 选型理由 |
| :--- | :--- | :--- |
| **工程管理** | **npm workspaces Monorepo** (`apps/web`, `apps/server`, `packages/shared`) | 前后端共用同一套卡牌/职业/地图数据与 Zod 协议 Schema，缓存隔离于 `./.npm-cache` |
| **前端 UI 框架** | **React 19 + Vite 6 + TypeScript + Tailwind CSS v4 + Zustand** | `React.lazy` 拆分牌桌视图与 `three` 独立 chunk，大厅首屏仅 `~380 kB (gzip ~115 kB)`；CSS 3D 扇形手牌与 2.5D 物理厚按键零额外动效库开销 |
| **3D / 2.5D 棋盘引擎** | **Three.js (`WebGLRenderer` + `PMREMGenerator` IBL + `InstancedMesh` + `OrbitControls` + `CSS2DRenderer`) + 纯 SVG `LiteBoard25D`** | 59 块石阶/石座/栏柱/桥栏与 8×8 `2048×2048` 格面图集全量 `InstancedMesh` 批渲染，动态棋子/高墙/聚合胶囊按键增量 Diff 复用；程序化 IBL 提亮白天，`ResizeObserver` 零黑闪，切后台/弹窗暂停 rAF，支持 `webglcontextlost`/`restored` 恢复；移动端默认 2.5D 且 WebGL 异常仅会话级降级 |
| **音效与氛围** | **原生 Web Audio API 零依赖合成引擎** (`soundEngine.ts`) | 首次用户手势后懒初始化 `AudioContext`，静音持久化至 `localStorage`，主控 `GainNode` + `DynamicsCompressorNode` 限幅防爆音（16 路并发上限） |
| **后端运行时** | **Node.js 22 + Fastify + Socket.IO** | 点对点下发经 `ViewProjector` 裁剪的隐私快照、内置单 IP 连接上限与事件频率限制 |
| **状态校验与序列化** | **Zod** | 严格校验客户端发来的每一个出牌/指认/幽灵恶作剧/贿赂/夜间技能 Action |
| **状态与运维日志** | **权威内存房态 + `AVATAR_DIR` 持久化头像存储 + `journalctl` / `MATCH_LOG_DIR/<ROOM>.jsonl` 审计** | 零外部数据库依赖即可轻量部署；玩家上传头像经魔数校验落盘去重并按昵称持久绑定，单局审计滚动保留最近 50 局 |

---

## 3. Monorepo 目录规划

```text
case-yjk/
├── .github/workflows/
│   └── deploy-pages.yml            # GitHub Pages 静态试玩版自动构建与发布
├── docs/
│   ├── game-design-document.md     # 完整游戏策划案
│   ├── technical-architecture.md   # 本技术架构文档
│   └── assets/                     # 风格概念图与原型素材
├── packages/
│   └── shared/
│       ├── src/
│       │   ├── types/              # RoomState, PlayerPublic, PlayerPrivate, Action 协议
│       │   ├── data/               # roles.ts, cards.ts, boardMap.ts, hiddenAttacks.ts, dares.ts
│       │   ├── rules/              # 纯函数校验（合法出牌、D20映射、克制判定）
│       │   ├── rules/              # 确定性规则、开局 ≥3 字全局禁词校验与匹配检测
│       │   └── runtime/            # 跨端单一真源核心引擎、ViewProjector、3 款终局小游戏与 BrowserHostCoordinator
├── apps/
│   ├── server/
│   │   ├── src/
│   │   │   ├── gateway/            # Socket.IO 事件路由、限流与静态托管
│   │   │   ├── engine/             # 复用 shared/runtime 并注入服务端业务/JSONL 审计日志
│   │   │   └── ops/                # 运维流水与单局 JSONL 滚动审计日志器
└── apps/
    └── web/
        ├── src/
        │   ├── canvas/             # ThreeLegoBoard (Three.js 3D 沙盘) + LiteBoard25D (SVG 2.5D)
        │   ├── net/                # P2PClientTransport (浏览器本地单人 + PeerJS WebRTC P2P)
        │   ├── components/         # LobbyView, GameTable, TablePanels, NightModal, BribeDrawer 等
        │   ├── minigames/          # 3 套跨界小游戏前端视图
        │   └── stores/             # Zustand 状态镜像（支持 server / p2p 双模无缝切换）
```

---

## 4. 核心安全架构：隐藏信息隔离与视野裁剪（Anti-Cheat）

这款游戏包含**秘密职业、手牌、黑夜行动、暗拍贿赂、神鬼契约暗牌、冰锐盲猜标签**大量隐藏信息。若直接把完整 `RoomState` 广播给前端，玩家按 F12 打开 DevTools 就能看到所有人身份！

因此必须实行 **Server-Authoritative + Per-Socket View Projection** 机制：

1. **服务端唯一真相（`FullGameState`）**：仅存活于服务端内存/Redis，包含全员真实职业、牌堆顺序、暗拍出价与黑夜队列。
2. **专属视图投影（`projectStateForViewer(fullState, viewerId)`）**：每次状态变更后，服务端为房间内每位连接（玩家 / 幽灵 / 观战者）单独生成裁剪后的 `ClientGameView` 并单播推送：
   - **公共视野**：棋盘、迷宫墙（含强化耐久 `TileDynamicState.mazeWallDurability`，`maze_slot` 为 `2`、普通格为 `1`）/暗黑裂隙（`darkRiftOwnerId` 严禁暴露给非放置者，仅对放置该裂隙的魔王本人或 `GAME_OVER` 时下发）/幽灵鬼火格、本局公开职业配置表（`roleComposition`，如 8 人局 `杀手 ×2`，不含归属）、他人的**健康档位与财富档位**（对局中严禁向他人下发精确 `hp`/`maxHp` 与精确 `gold`）、手牌张数、已公开的真心话情报（严格剥离 `isFake` 标记）、中断态防御提示（`DefendInterruptView` 中的 `proxyPlayerId`/`proxyPlayerName` 与 `willDealRealDamage` 破防预警）、弃牌堆、昼夜与可选软超时倒计时（`phaseDeadlineMs` / `phaseTimeoutSec`）与警报状态。
   - **个人私有视野（`me: PlayerPrivateView`）**：仅包含**自己**的真实职业（已彻底移除废弃的 4 种族 `raceId`/`RaceId`/`RACE_DEFINITIONS`/`usedDemonMazeImmunity` 死代码）、精确血量与个人生命变动轨迹（`recentHpEvents` / `deathSummary`）、秘密任务进度、手牌明文与溢出计数（`maxHandSize` / `excessHandCount`）、夜间冷却状态（`elderThunderCooldown` / `rangerNightSkillCooldown`）、密室独立提交标记（`hasSubmittedBribe` / `hasSubmittedPact`，绝不泄露给他人防暴露暗拍出价者）、大冒险本回合使用标记（`daredThisTurn`）、鬼火减益（`dicePenalty` / `isChatMuted`）、隐藏攻击底牌、自己已查验/指认到的他方身份，以及梭哈 `SHOWDOWN_PEEK` 偷看到的单张对手暗牌。
   - **结算复盘视野（仅 `GAME_OVER`）**：仅在 `phase === 'GAME_OVER'` 时公开全员真实身份、精确血量/元宝、`debrief` 黑幕复盘清单（【瞒天过海】假话、暗拍成交记录与动态缩放后的秘密任务完成记录）、按名次排序的 `gameOverStandings?: GameOverStandingEntry[]`（Champion ➔ Finalist ➔ Alive Ghost ➔ Eliminated，含 `statusTag` 与全员秘密任务详情）以及由服务端 9 项真实遥测计数（`totalGoldEarned`, `whyTrapsTriggered`, `thunderMisjudgeCount`, `truthDefensesCount`, `cardsPlayedCount`, `damageDealt`, `mazeWallsPlaced`, `eliminatedRound`, `reachedFinale`）动态评选出的 3–6 个 `matchAwards?: MatchAwardEntry[]` 趣味派对称号；对局未结束前以上字段严格为 `undefined` 绝不下发。
   - **黑夜隐私隔离**：黑夜阶段所有操作以加密意图提交至服务端，结算完毕后仅广播**脱敏黎明战报**（例如：“昨夜风声鹤唳，某位玩家血量 -2；有人悄悄潜行了 2 格”）。
   - **防作弊与零破绽加固**：`WHY_QTE` 选项 ID 使用服务端随机不透明令牌（`qte_<hex>`，绝不下发 `trapOptionId`）；暗拍贿赂延迟至密室结算瞬间统一扣款且 `hasSubmittedBribe` 仅本人可见，防止中途暴露财富档位或谁在出价；【瞒天过海】发动后立即补摸 1 张维持 `handCount` 不变、生成完整 1–4 层假情报与假明牌，并与真真心话严格共享 `computeTruthGoldReward`（满层/公开后同为 `+0 元宝`）及破防实伤判定（在变更手牌/情报前检查 `hand.length < 2 && hasExhaustedAllTruthTiers(truthDisclosures)`，两者破防扣血与日志文案 100% 一致）。

---

## 5. 核心状态机与同步协议设计

### 5.1 服务端分层状态机（Hierarchical FSM）

主状态机结合**中断响应栈（Response Stack）**处理“受击二选一”“无懈可击”“灵魂拷问 QTE”“5 元宝大冒险”等即时打断事件：

```typescript
type GamePhase =
  | 'LOBBY'                  // 大厅选配置、加机器人、准备
  | 'SETUP_DEAL'             // 开局秘密发牌并收集全员 ≥3 字暗设全局禁词（AI 自动补齐，全员提交后进第 1 轮）
  | 'DAY_NIGHT_FLIP'         // AI展博翻判定牌（含防连黑/连白保底）
  | 'NIGHT_ACTION'           // 黑夜：不限时并行提交各自职业暗箱行动（全员提交后结算）
  | 'NIGHT_RESOLVE'          // 按固定优先级结算夜间行动并播报黎明战报
  | 'DAY_TURN_MAIN'          // 白天当前玩家回合：二选一（摸牌出牌 vs 掷D20跑图）
  | 'INTERRUPT_RESPONSE'     // 中断栈：防御二选一 / 无懈可击 / 灵魂拷问QTE / 迷宫摆放
  | 'BRIBE_AND_PACT_WINDOW'  // 每轮末密室（不限时，全员就绪后推进）：暗拍贿赂AI展博 & 神鬼契约窗口
  | 'FINALE_INTRO'           // 创界山决赛圈入场 & 幽灵席位分配 & 抽选小游戏
  | 'FINALE_MINIGAME'        // 插件化跨界决胜子状态机运行中
  | 'GAME_OVER';             // 胜负结算、真相全揭晓（全员身份复盘）、称号颁奖
```

### 5.2 核心 WebSocket 事件协议

| 方向 | 事件名 | 载荷示例 / 说明 |
| :---: | :--- | :--- |
| C → S | `room:create` / `room:join` | 创建/通过 6 位房间码加入，支持携带 `reconnectToken` 恢复会话与 `avatarUrl` 自定义头像 |
| C → S | `room:avatar` | 玩家在大厅或局内实时上传/更换/重置自定义头像（服务端自动同步广播给全房） |
| C → S | `room:config` | 房主配置：人数上限、可选回合上限（默认不限）、可选软超时 `turnTimeoutSec` (`0 \| 45 \| 60`，默认 `0` 不限时)、是否启用隐藏昆仑奴、是否开启【真人真心话整活词库】、沙盒开关、AI 速度与终局偏好 |
| C → S | `game:action` | 统一 Zod 强校验动作入口：`DAY_ROLL_D20` / `DAY_DRAW_AND_PASS` / `PLAY_CARD`（【借刀杀人】支持可选 `proxyPlayerId` 指定第三方工具人） / `ACCUSE_ROLE` / `END_DAY_TURN` / `TILE_CHOICE` (`buy` \| `skip`) / `DISCARD_HAND_CARD` / `NIGHT_SKILL` / `DEFEND_CHOICE` (`DISCARD_ALL` \| `TRUTH` \| `FAKE_TRUTH`) / `WHY_QTE_ANSWER` / `TRIGGER_GOLD_DARE` / `BRIBE_BID` / `OPEN_PACT_ALTAR` / `SIGN_PACT_PICK` / `SKIP_WINDOW` / `PLAY_HIDDEN_ATTACK` / `KUNLUN_CASH_POWER` / `GHOST_PLACE_PRANK` / `FINALE_ACTION`（含 `SHOWDOWN_PEEK` / `UNO_GOLD_DEFUSE` / `BACARDI_SEAL_BOTTLE`）/ `GHOST_INTERFERE` / `SANDBOX_CMD` / `SANDBOX_JUMP_TILE` / `SANDBOX_SWITCH_ROLE` |
| C → S | `chat:send` | 发送文字/快捷表情；服务端实时过全局禁词检测 `detectTabooKeywords`（昆仑奴与被幽灵鬼火封口 1 轮者禁发文字；命中全局任意玩家暗设的 ≥3 字禁词立刻向引擎注入红警报处罚！） |
| S → C | `state:snapshot` | 经 `ViewProjector` 按连接独立裁剪后的全量 `ClientGameView`（含 `roleComposition`、`dayFirstPlayerId`、`phaseDeadlineMs`、`phaseTimeoutSec`、`pendingTileChoice`、`finaleGhostWindowUntilMs`、`tiles[i].mazeWallDurability`、中断 `proxyPlayerId`/`proxyPlayerName`/`willDealRealDamage`，以及 `GAME_OVER` 专属 `gameOverStandings` / `matchAwards`） |
| S → C | `state:events` | 增量动画事件流（如 `DICE_ROLLED`, `ALARM_FLASH`, `MAZE_DROPPED`, `ZHANBO_SPEAK`），前端按序播放动画避免画面瞬移 |

---

## 6. 关键工程子系统设计

### 6.1 断线自动无感重连、房主移交、头像持久化与托管机制
- 玩家创建/加入房间时，服务端签发 `reconnectToken` 存入浏览器 `localStorage`；网页刷新或手机切后台恢复连接时，前端自动携带 `reconnectToken` 静默回座，且本机推理笔记通过 `sessionStorage` 持久化不丢失。
- **自定义头像双层持久化**：客户端上传任意图片后经 Canvas 自动 1:1 居中裁切至 `128×128` 并压缩为 WebP/JPEG（≤ 28 KB），同步写入本机 `localStorage`（`cataclysm_player_profile_v1`，退房不清除）；在权威服模式下同时 `POST /api/avatar` 经魔数与大小校验落盘至 `AVATAR_DIR`（内容哈希去重 + `profiles.json` 绑定昵称），下次登录或换端输入同昵称自动恢复并对外通过不可变缓存 `/api/avatars/:filename` 分发；P2P 模式下直接透传压缩 Data URL 跨端同步。
- 原房主断线时，引擎自动将 `isHost` 移交至下一位在线真人玩家，杜绝大厅或结算页卡死；断线玩家的行动轮次由服务端温和托管兜底，回归后立即无缝接管。

### 6.2 跨界终局小游戏插件接口（Pluggable Minigame）
为保证 3 款跨界决胜小游戏解耦且完整支持「登顶先手 + 登顶印记叠加、结余元宝策略兑换、1 张/幽灵搅局平衡与真人幽灵 ≥8 秒窗口」，统一在 `packages/shared/src/runtime/minigames/` 中实现 `FinaleSession` 插件协议：

```typescript
export interface FinaleActionInput {
  action:
    | 'SHOWDOWN_SWAP' | 'SHOWDOWN_RAISE' | 'SHOWDOWN_PEEK' | 'SHOWDOWN_LOCK'
    | 'UNO_PLAY' | 'UNO_DRAW' | 'UNO_GOLD_DEFUSE'
    | 'BACARDI_PEEK' | 'BACARDI_BLUFF' | 'BACARDI_CLAIM' | 'BACARDI_SEAL_BOTTLE';
  cardUid?: string;
  chosenColor?: 'red' | 'blue' | 'green' | 'yellow';
  bottleIndex?: number;
  bottleId?: number;
  targetPlayerId?: string;
  bluffText?: string;
}

export interface FinaleSession {
  id: 'showdown' | 'uno_bomb' | 'bacardi_guess';
  finalistIds: string[];
  ghostIds: string[];
  ghostHands: Record<string, GhostCardInstance[]>; // 每位终局幽灵精确发 1 张高光搅局卡
  handleAction(playerId: string, input: FinaleActionInput): FinaleActionResult;
  handleGhostInterfere(ghostId: string, input: GhostInterfereInput): FinaleActionResult;
  tick(now: number, playersById: Map<string, ServerPlayerState>): { changed: boolean; logs: string[] };
  projectView(viewerPlayerId: string | null, isSpectator: boolean): ClientFinaleView;
  getCompletion(now?: number): { done: boolean; winnerIds: string[]; summary: string } | null;
}
```

- **可选软超时与真人幽灵窗口**：主引擎 `GameRoomEngine.tick(now)` 统一驱动多人房软超时（`turnTimeoutSec: 0 | 45 | 60`，中断响应期间自动挂起并恢复白天回合剩余时间）与终局真人幽灵保护窗口（进入 `FINALE_MINIGAME` 且有真人处于幽灵席时自动将 `fast` 降至 `normal` 并在 `finaleGhostWindowUntilMs` 到期或真人出卡前暂缓 AI 步进）。

### 6.3 AI 补位机器人与 AI 展博主持
- **AI 展博上帝（Narrative Host）**：状态驱动的规则播报机，内置 100+ 条贴合《爱情公寓》口吻的事件台词模板（如掷出 1 点、触发为什么警报、有人贿赂、诺澜式逆袭登顶）。
- **AI 补位玩家（Utility AI）**：
  - 维护一张局部**身份怀疑度矩阵**（结合别人选“真心话”暴露的线索、神仙长老公开信息、白天谁攻击谁来更新概率权重）。
  - 依据自身职业任务计算动作收益（例如：血量 ≤2 且落后者高权重签署神鬼契约；妖侠高权重掷骰修步；盗贼积极囤元宝放 4 元宝大冒险）。
  - 模拟人类思考延迟（1.2–2.8 秒），避免瞬间出牌压迫真人。

### 6.4 真 3D 凛冬铁峰创界山、性能优化、移动端一屏化与音频工程（Phase 3）
- **程序化 `PMREMGenerator` IBL 提亮与 `InstancedMesh` 批渲染**：`spireSceneBuilder.ts` 构造无外部 HDR 依赖的高山晴空/日光/冰川程序化环境光贴图（`createAlpineEnvironmentMap`，白天 `envMapIntensity = 1.0` / `toneMappingExposure = 1.32` / `hemiLight = 1.42` / `sunLight = 3.35–3.80`，黑夜平滑降至 `0.24` / `0.95` / `0.34` / `0.55`），并从首帧初始 `seasonSpec` 与 `timeOfDay` 起绘；将 59 块石阶、59 块底座/牛腿、30 根栏柱、58 根桥栏合并为 `THREE.InstancedMesh`，60 格格面纹理打包为 1 张 8×8 `2048×2048` 棋盘图集 Mesh（`spireTextures.ts`），同时保持精确 `instanceId` 射线拾取与 `spire.setGoalTileIndex(goalIdx)` 短图越界格压暗。
- **增量棋子 Diff、零黑闪 Resize、rAF 暂停与 WebGL 上下文恢复**：`ThreeLegoBoard.tsx` 将动态层拆解为按 `playerId`/格号索引的增量 Diff 记录（`pawnRecords`、`tileEntityMap`、`reachableRingMap`、`clusterRecords`），避免每次快照重造 3D 几何体与 CSS2D DOM 并确保材质/贴图安全 `dispose()`；`ResizeObserver` 仅在宽高或 DPR 真实变化时调用 `setSize` 并立即同步渲染一帧消除黑闪；在 `document.hidden || paused || contextLost` 时暂停 60fps `requestAnimationFrame` 循环（`IsometricBoardProps.paused` 由 `GameView.tsx` 在黑夜/密室/终局/结算/图鉴全屏弹窗期间透传）；监听 `webglcontextlost`（`preventDefault()`）与 `webglcontextrestored` 自动重建 PMREM IBL 恢复渲染。
- **拥挤同格名牌、会话级 2.5D 降级与移动端 `100dvh` 一屏布局**：
  - `ThreeLegoBoard.tsx` 与 `LiteBoard25D.tsx` 均始终渲染真实玩家昵称（3–4 字截断，绝不显示模型名）：同格 2–3 人径向扇形错位展开，4+ 人自动聚合为可悬停/点击展开的 `第 X 格 · N 人 ▾` 胶囊（支持在选目标时直接点选对手），并保留本人与当前行动者清晰可见。
  - `IsometricBoard.tsx` 在移动端/粗指针（`innerWidth < 768` 或 `(pointer: coarse)`）且无显式偏好时默认开启零 WebGL 开销的 **2.5D 史诗画卷**（保留一键切 `3D`）；WebGL 初始化异常时的自动降级仅作用于当前会话并弹出可关闭的「重试 3D」提示，绝不写入 `localStorage` 锁死用户选择；`<sm` 端 3D 相机工具栏收拢至右下角悬浮 `视角` 胶囊，触控提示文案自动移除键鼠措辞。
  - `GameView.tsx`、`TablePanels.tsx`、`index.css` 与 4 大弹窗共同实现 **`390×844` 零横向溢出**：手机端 `<lg` 为 `44px` 单行顶栏 + `44px` 横滑迷你榜 + 全弹性棋盘 + `MobileFeedDrawer` 浮动抽屉 + 吸底操作坞（折叠 `h-8` 身份/技能/教练条 + 单横滑手牌带 + `2×2` `≥44px` 触控按钮）；桌面端 `>=lg` 固定 `.game-table > footer` `2px` 顶边框与高度、`58px` 顶栏及 `18% / 63% / 19%` 布局，杜绝回合切换导致的画布抖动。
- **Web Audio 合成引擎工程化（`soundEngine.ts`）**：静音偏好持久化至 `localStorage`；`AudioContext` 严格延迟至首次用户交互手势后懒创建；所有合成声部统一汇入主 `GainNode` ➔ `DynamicsCompressorNode` ➔ `destination`，实施 16 并发声道上限，消除连击/多事件叠加爆音。

### 6.5 双模通信与 GitHub Pages 零后端 P2P 架构
- **单一真源跨端引擎（`packages/shared/src/runtime/`）**：主状态机 `CataclysmGameEngine`、3 款终局小游戏插件及 `projectRoomForViewer` 视野裁剪器完全剥离 Node 专属依赖（随机数统一改用 `globalThis.crypto.getRandomValues`，日志通过可选 `EngineLogger` 接口注入），由 `apps/server` 与浏览器端共享同一份规则实现，彻底消除双份维护漂移。
- **双模客户端传输（`transportMode: 'server' | 'p2p'`）**：
  - **`server` 模式**（本地开发与云主机默认）：多人联机通过 `Socket.IO` 连接 Fastify 权威服务端，支持服务端审计日志、独立房主断线容灾与**空房短 TTL 自动回收**（无在线真人的已结束房立刻/60 秒清理，断线单人/多人房 3–4 分钟回收并在 `MAX_ROOMS` 触顶时优先驱逐空置旧房）；单人教学三部曲与沙盒练习优先走浏览器内置本地引擎，0ms 响应且不占公服房槽。
  - **`p2p` 模式**（`github.io` 域名或 `VITE_DEPLOY_TARGET=gh-pages` 构建下自动激活，也可在大厅一键切换）：单人教学/沙盒直接在本地零网络延迟运行 `BrowserHostCoordinator`；多人联机通过动态按需加载的 `peerjs`（独立 Vite chunk，不增大首屏）建立 WebRTC DataChannel，由房主浏览器统一运行 Zod 协议校验、引擎结算与 **Per-Peer `projectRoomForViewer` 防作弊裁剪**，嘉宾通过 6 位房间码或 `?room=XXXXXX` 邀请链接直连入座。
- **双目标构建隔离**：`vite.config.ts` 仅在 `VITE_DEPLOY_TARGET=gh-pages` 时输出 `/cataclysm-of-earth/` 静态前缀，常规本地与自建云主机部署保持根路径 `/`。

---

## 7. 分阶段开发里程碑规划

| 阶段 | 目标与核心交付 | 验收标准 |
| :---: | :--- | :--- |
| **M1：核心引擎与极简联机原型** | 搭建 pnpm Monorepo、Shared 规则层、Socket.IO 房间与断线重连、基础 42 格跑图 + D20 + 昼夜轮转 + 防御二选一 | 浏览器开 6 个标签页（或 1 真人 + 5 AI）可完整跑通发牌 → 昼夜 → 跑图 → 受击二选一全流程，无状态不同步 |
| **M2：完整 7 职业、缝合机制与 AI 展博** | 上线全部 7 职业技能与秘密任务、96 张混装牌库、迷宫卡、5 元宝大冒险、红警报“为什么”检测 + 灵魂拷问、暗拍贿赂、神鬼契约 12 隐藏技能 | 完整 6–8 人局逻辑闭环，视野裁剪经 DevTools 抓包验证零泄密 |
| **M3：真 3D/2.5D 创界山视觉与终局小游戏** | Three.js 真 3D 凛冬铁峰与 2.5D 史诗画卷双模棋盘落地；实现 3 款跨界决胜小游戏 + 场外幽灵捣乱系统 + Web Audio 音效与展博台词 | 桌面与移动体验流畅，端到端还原剧版“客厅杂货铺 + 飞跃创界山”精髓 |
| **M4 / P0–P2：全面平衡、3D 性能优化与全端打磨** | 完成 P0 防作弊/规则热修、P1 昼夜/经济/三终局联动与桌面布局、P2 死代码清理/迷宫槽位/绝壁/破防实伤/借刀杀人/搞笑颁奖台、3D IBL + `InstancedMesh` + 增量 Diff、移动端 `390×844` `100dvh` 零溢出与阿里云/GitHub Pages 双模部署 | 70+ 项单测与联机测试全绿，6–8 人连开无死锁无内存泄漏，移动端一屏流畅游玩 |
