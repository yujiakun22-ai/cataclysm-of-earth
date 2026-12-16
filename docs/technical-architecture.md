# 《开天辟地之大地的裂变》多人在线全栈技术架构方案

> **技术选型原则**：TypeScript 全栈类型共享（Zero-Drift Schema）、服务端绝对权威防作弊、纯函数核心引擎易测试、轻量 2.5D Web 渲染兼顾桌面与移动端即开即玩。

---

## 1. 总体系统架构

```mermaid
flowchart LR
    subgraph Client ["Web 客户端（桌面 + 移动自适应）"]
        UI["React 19 + Tailwind CSS\nHUD / 手牌 / 推理笔记 / 弹窗"]
        Canvas["PixiJS v8 (WebGL/Canvas)\n2.5D 等距乐高棋盘 / 骰子 / 警报灯特效"]
        Store["Zustand 客户端状态镜像\n+ 乐观动画队列"]
        NetC["Socket.IO Client\n断线重连 / 心跳 / 观战流"]
    end

    subgraph Shared ["packages/shared（前后端共享）"]
        Types["TS 类型 & Zod 校验协议"]
        Defs["职业 / 卡牌 / 42格地图静态配置表"]
        Rules["纯函数确定性规则与校验器"]
    end

    subgraph Server ["Node.js 权威游戏服务端"]
        Gateway["Fastify + Socket.IO Gateway\n房间码 / 鉴权 / 限流"]
        RoomMgr["RoomManager & 房间实例\n每个房间独立 FSM + Timer"]
        Engine["Authoritative Game Engine\n昼夜引擎 / 终局小游戏插件"]
        Projector["View Projector（视野裁剪器）\n防作弊：按玩家身份脱敏下发状态"]
        BotAI["AI 展博 & 补位机器人引擎\nUtility AI + 推理黑板"]
        Filter["禁词检测器\n“为什么”正则/谐音实时拦截"]
    end

    subgraph Infra ["存储与部署"]
        Redis["Redis（房态快照 / 断线重连 Token）"]
        DB["SQLite / PostgreSQL\n对局战绩 / 自定义真心话词库"]
    end

    UI <--> Store
    Canvas <--> Store
    Store <--> NetC
    NetC <-->|WebSocket JSON / MsgPack| Gateway
    Gateway --> RoomMgr --> Engine
    Engine --> Projector --> Gateway
    Engine <--> BotAI
    Gateway --> Filter --> Engine
    RoomMgr <--> Redis
    RoomMgr <--> DB
    Shared -.-> Client
    Shared -.-> Server
```

---

## 2. 技术栈选型与理由

| 层级 | 推荐方案 | 选型理由 |
| :--- | :--- | :--- |
| **工程管理** | **pnpm Workspace Monorepo** (`apps/web`, `apps/server`, `packages/shared`) | 前后端共用同一套卡牌/职业/地图数据与协议 Schema，修改规则永不脱节 |
| **前端 UI 框架** | **React 19 + Vite + TypeScript + Tailwind CSS + Framer Motion** | 手牌扇形动效、弹窗、推理笔记、聊天气泡开发极快，响应式适配手机/平板轻松 |
| **2.5D 棋盘引擎** | **PixiJS v8**（等距投影 Sprite + 粒子/光影滤镜） | 比 Three.js 轻 10 倍，移动浏览器 60fps 丝滑渲染 2.5D 乐高积木、熔岩发光与红警报闪烁；支持等距坐标点击拾取与相机缩放拖拽 |
| **音效与氛围** | **Howler.js** | 轻量管理掷骰音效、红警报声、黑夜停电音效、冰锐开瓶声与 AI 展博播报 |
| **后端运行时** | **Node.js 22 + Fastify + Socket.IO**（备选：Colyseus） | Socket.IO 生态最稳、天然支持房间广播、私聊通道（点对点下发隐私快照）与断线自动恢复；事件驱动极其契合回合制桌游 |
| **状态校验与序列化** | **Zod** | 严格校验客户端发来的每一个出牌/贿赂/夜间技能 Action，杜绝非法参数攻击 |
| **状态持久化** | **Redis**（生产）+ **内存 Map 降级**（本地开发）+ **SQLite (Drizzle ORM)** | 本地零依赖一键 `pnpm dev` 启动；上线切 Redis 即可支持服务重启恢复房间与战绩存储 |

---

## 3. Monorepo 目录规划

```text
case-yjk/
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
│       │   └── taboo/              # “为什么”禁词与变体检测规则
├── apps/
│   ├── server/
│   │   ├── src/
│   │   │   ├── gateway/            # Socket.IO 事件路由与鉴权
│   │   │   ├── room/               # GameRoom, ReconnectManager, TurnTimer
│   │   │   ├── engine/             # 主 FSM、昼夜结算器、防御二选一栈、贿赂拍场
│   │   │   ├── minigames/          # 插件化终局小游戏（showdown / unoBomb / bacardiGuess）
│   │   │   ├── projector/          # 视野裁剪（防作弊核心模块）
│   │   │   └── ai/                 # AI展博主持台词机 + 补位玩家 Utility AI
└── apps/
    └── web/
        ├── src/
        │   ├── canvas/             # PixiJS 2.5D 等距棋盘、乐高地形、棋子缓动、粒子
        │   ├── components/         # HandFan, PlayerHUD, AlarmLamp, NightModal, BribeDrawer
        │   ├── minigames/          # 3套跨界小游戏前端视图
        │   ├── stores/             # Zustand 状态镜像 + 动画事件播放队列
        │   └── pages/              # Lobby(创建/加入房间) / Room(对局) / Replay(结算)
```

---

## 4. 核心安全架构：隐藏信息隔离与视野裁剪（Anti-Cheat）

这款游戏包含**秘密职业、手牌、黑夜行动、暗拍贿赂、神鬼契约暗牌、冰锐盲猜标签**大量隐藏信息。若直接把完整 `RoomState` 广播给前端，玩家按 F12 打开 DevTools 就能看到所有人身份！

因此必须实行 **Server-Authoritative + Per-Socket View Projection** 机制：

1. **服务端唯一真相（`FullGameState`）**：仅存活于服务端内存/Redis，包含全员真实职业、牌堆顺序、暗拍出价与黑夜队列。
2. **专属视图投影（`projectStateForViewer(fullState, viewerId)`）**：每次状态变更后，服务端为房间内每位连接（玩家 / 幽灵 / 观战者）单独生成裁剪后的 `ClientGameView` 并单播推送：
   - **公共视野**：棋盘、迷宫墙、所有人的血量/元宝/手牌**张数**/已通过“真心话”公开的情报标签、弃牌堆、昼夜状态、警报状态。
   - **个人私有视野**：仅包含**自己**的真实职业、秘密任务进度、手牌明文、隐藏攻击底牌、自己已查验到的他方身份（如神仙长老天眼记录）。
   - **黑夜隐私隔离**：黑夜阶段所有操作以加密意图提交至服务端，结算完毕后仅广播**脱敏黎明战报**（例如：“昨夜风声鹤唳，某位玩家血量 -2；有人悄悄前进了 3 格”）。
   - **观战者视野**：默认只能看到公共视野（防好友开麦透牌）；房主可在建房时勾选“允许观战上帝视角（延迟 30 秒或仅限好友互信局）”。

---

## 5. 核心状态机与同步协议设计

### 5.1 服务端分层状态机（Hierarchical FSM）

主状态机结合**中断响应栈（Response Stack）**处理“受击二选一”“无懈可击”“灵魂拷问 QTE”“5 元宝大冒险”等即时打断事件：

```typescript
type GamePhase =
  | 'LOBBY'                  // 大厅选配置、加机器人、准备
  | 'SETUP_DEAL'             // 秘密发职业/种族/手牌，3秒展示身份
  | 'DAY_NIGHT_FLIP'         // AI展博翻判定牌（含防连黑/连白保底）
  | 'NIGHT_ACTION'           // 黑夜：30秒并行提交各自职业暗箱行动
  | 'NIGHT_RESOLVE'          // 按固定优先级结算夜间行动并播报黎明战报
  | 'DAY_TURN_MAIN'          // 白天当前玩家回合：二选一（摸牌出牌 vs 掷D20跑图）
  | 'INTERRUPT_RESPONSE'     // 中断栈：防御二选一 / 无懈可击 / 灵魂拷问QTE / 迷宫摆放
  | 'BRIBE_AND_PACT_WINDOW'  // 每轮末15秒：暗拍贿赂AI展博 & 神鬼契约窗口
  | 'FINALE_INTRO'           // 创界山决赛圈入场 & 幽灵席位分配 & 抽选小游戏
  | 'FINALE_MINIGAME'        // 插件化跨界决胜子状态机运行中
  | 'GAME_OVER';             // 胜负结算、真相全揭晓（全员身份复盘）、称号颁奖
```

### 5.2 核心 WebSocket 事件协议

| 方向 | 事件名 | 载荷示例 / 说明 |
| :---: | :--- | :--- |
| C → S | `room:create` / `room:join` | 创建/通过 6 位房间码加入，支持携带 `reconnectToken` 恢复会话 |
| C → S | `room:config` | 房主配置：人数上限、是否启用隐藏昆仑奴、是否开启【真人真心话整活词库】、添加/移除 AI 机器人 |
| C → S | `game:action` | 统一强校验动作入口：`ROLL_D20` / `PLAY_CARD` / `NIGHT_SKILL` / `DEFEND_CHOICE` (`DISCARD_ALL` \| `TRUTH`) / `TRIGGER_DARE` / `BRIBE_BID` / `SIGN_PACT` / `QTE_ANSWER` / `GHOST_INTERFERE` |
| C → S | `chat:send` | 发送文字/快捷表情；服务端实时过 `TabooDetector`（昆仑奴禁发文字；命中“为什么”立刻向引擎注入 `ALARM_TRIGGERED` 事件！） |
| S → C | `state:snapshot` | 经 `ViewProjector` 裁剪后的全量状态（建连/重连时发送） |
| S → C | `state:events` | 增量动画事件流（如 `DICE_ROLLED`, `ALARM_FLASH`, `MAZE_DROPPED`, `ZHANBO_SPEAK`），前端按序播放动画避免画面瞬移 |

---

## 6. 关键工程子系统设计

### 6.1 断线重连与托管机制
- 玩家加入房间时，服务端签发 `reconnectToken` 存入浏览器 `localStorage` 与服务端 Redis（TTL 2 小时）。
- 断线后该玩家头像显示“掉线重连中”倒计时（30 秒）；超时未归则由 **AI 托管代打**（优先保命与自动跑图，不乱签契约），玩家任意时刻刷新页面或换设备输入房间码凭 Token 秒级无缝接管。

### 6.2 跨界终局小游戏插件接口（Pluggable Minigame）
为保证 3 款跨界决胜小游戏解耦且未来可扩展（如后续新增“电驴麻将”或“竖扑克平衡”），定义统一子状态机接口：

```typescript
export interface FinaleMinigamePlugin<TState = unknown> {
  id: 'showdown' | 'uno_bomb' | 'bacardi_guess';
  name: string;
  init(finalists: PlayerState[], ghosts: PlayerState[], rng: SeededRNG): TState;
  handleAction(state: TState, playerId: string, action: MinigameAction): MinigameStepResult<TState>;
  handleGhostInterfere(state: TState, ghostId: string, cardId: string, targetId?: string): TState;
  projectView(state: TState, viewerId: string): ClientMinigameView;
  isFinished(state: TState): { done: boolean; winnerIds: string[] };
}
```

### 6.3 AI 补位机器人与 AI 展博主持
- **AI 展博上帝（Narrative Host）**：状态驱动的规则播报机，内置 100+ 条贴合《爱情公寓》口吻的事件台词模板（如掷出 1 点、触发为什么警报、有人贿赂、诺澜式逆袭登顶）。
- **AI 补位玩家（Utility AI）**：
  - 维护一张局部**身份怀疑度矩阵**（结合别人选“真心话”暴露的线索、神仙长老公开信息、白天谁攻击谁来更新概率权重）。
  - 依据自身职业任务计算动作收益（例如：血量 ≤2 且落后者高权重签署神鬼契约；妖侠高权重掷骰修步；盗贼积极囤元宝放 4 元宝大冒险）。
  - 模拟人类思考延迟（1.2–2.8 秒），避免瞬间出牌压迫真人。

### 6.4 2.5D 等距棋盘前端实现要点（PixiJS）
- **等距坐标变换**：将 42 格逻辑拓扑映射到 `(isoX, isoY, elevationZ)`，通过 Z 轴抬升模拟乐高积木一层层螺旋垒上创界山的立体纵深。
- **渲染分层**：`WoodTableLayer` → `LegoBoardLayer` → `LavaGlowShader` → `MazeWallAndTokensLayer`（按 `y + z` 动态 Y-Sort 排序防止遮挡错乱）→ `VfxParticlesLayer`（红警报全屏红光渐变、金元宝抛物线飞入、3D 伪透视 D20 滚动帧动画）。
- **低成本高质量资产策略**：核心桌面、乐高格、创界山峰、卡牌边框与摆件先用精绘 2.5D PNG Sprite + Pixi 滤镜实现，无需沉重的 3D 模型管线，确保首屏加载 < 3MB。

---

## 7. 分阶段开发里程碑规划

| 阶段 | 目标与核心交付 | 验收标准 |
| :---: | :--- | :--- |
| **M1：核心引擎与极简联机原型** | 搭建 pnpm Monorepo、Shared 规则层、Socket.IO 房间与断线重连、基础 42 格跑图 + D20 + 昼夜轮转 + 防御二选一 | 浏览器开 6 个标签页（或 1 真人 + 5 AI）可完整跑通发牌 → 昼夜 → 跑图 → 受击二选一全流程，无状态不同步 |
| **M2：完整 7 职业、缝合机制与 AI 展博** | 上线全部 7 职业技能与秘密任务、96 张混装牌库、迷宫卡、5 元宝大冒险、红警报“为什么”检测 + 灵魂拷问、暗拍贿赂、神鬼契约 12 隐藏技能 | 完整 6–8 人局逻辑闭环，视野裁剪经 DevTools 抓包验证零泄密 |
| **M3：2.5D 客厅沙盘视觉与创界山终局** | PixiJS 2.5D 乐高创界山棋盘与桌边摆件特效落地；实现 3 款跨界决胜小游戏 + 场外幽灵捣乱系统 + 音效与展博中二台词 | 桌面端 16:9 与移动端自适应体验流畅，端到端体验还原剧版“客厅杂货铺 + 飞跃创界山”精髓 |
| **M4：平衡调优、整活模式与部署上线** | 接入【真人真心话/大冒险整活词库开关】、观战模式、结算战绩与趣味称号；Docker Compose 一键部署脚本与 6–8 人压力/并发测试 | 6–8 人连开多局无卡顿、无死锁，单局时长稳定落在 30–45 分钟 |
