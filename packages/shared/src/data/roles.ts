import type { RaceId, RoleAlignment, RoleArchetype, RoleId } from '../types/game.js';
import { SUMMIT_TILE_INDEX } from './boardMap.js';

export function getMidwayQuestTileIndex(goalTileIndex = SUMMIT_TILE_INDEX): number {
  return Math.ceil(goalTileIndex * 0.5);
}

export function formatRoleQuestDesc(roleId: RoleId, goalTileIndex = SUMMIT_TILE_INDEX): string {
  const stepNum = getMidwayQuestTileIndex(goalTileIndex) + 1;
  if (roleId === 'demon_ranger') {
    return `率先踏入山腰禁区（第 ${stepNum} 格及以上）。`;
  }
  if (roleId === 'kunlun_slave') {
    return `以满 3 血以上状态坚持进入第 ${stepNum} 格及以上或触发点卡逆转。`;
  }
  return ROLE_DEFINITIONS[roleId].questDesc;
}

export const ROLE_ARCHETYPE_LABELS: Record<RoleArchetype, string> = {
  shadow_raid: '暗夜奇袭系',
  control_rush: '控场破局系',
};

export interface RoleDefinition {
  id: RoleId;
  name: string;
  title: string;
  campLabel: string;
  alignment: RoleAlignment;
  archetype: RoleArchetype;
  archetypeLabel: string;
  initialHp: number;
  nightOrder: number;
  nightSkillName: string;
  nightSkillDesc: string;
  dayPassiveName: string;
  dayPassiveDesc: string;
  questDesc: string;
  questTarget: number;
  badgeColor: string;
  /** Keywords used for progressive Tier 4 truth clues */
  clueKeyword: string;
}

export const ROLE_DEFINITIONS: Record<RoleId, RoleDefinition> = {
  immortal_elder: {
    id: 'immortal_elder',
    name: '神仙长老',
    title: '天眼执法官',
    campLabel: '正道执法',
    alignment: 'righteous',
    archetype: 'control_rush',
    archetypeLabel: ROLE_ARCHETYPE_LABELS.control_rush,
    initialHp: 5,
    nightOrder: 6,
    nightSkillName: '天眼查验',
    nightSkillDesc: '黑夜查验 1 名玩家身份（邪道受 1 点震慑）；也可发动【天雷诛杀】（1 个黑夜冷却）重创邪道（杀手/魔王）3 血并破盾曝光；劈中中立灰道（盗贼）仅记下身份且免受误劈反噬；误劈正道好人则弃光手牌且微醺。',
    dayPassiveName: '道心稳固',
    dayPassiveDesc: '首次触发“为什么”警报时免疫冰锐眩晕，仅响警报不扣血。',
    questDesc: '通过黑夜查验找出 1 名杀手或魔王。',
    questTarget: 1,
    badgeColor: '#eab308',
    clueKeyword: '执掌天眼，专门盯防黑夜行凶者',
  },
  mage: {
    id: 'mage',
    name: '法师',
    title: '奥术控场师',
    campLabel: '控场奥术',
    alignment: 'righteous',
    archetype: 'control_rush',
    archetypeLabel: ROLE_ARCHETYPE_LABELS.control_rush,
    initialHp: 5,
    nightOrder: 3,
    nightSkillName: '法力护盾',
    nightSkillDesc: '黑夜为自己或 1 名玩家施加法力护盾（抵消下次伤害）并摸 1 张牌。',
    dayPassiveName: '锦囊增幅',
    dayPassiveDesc: '白天打出三国锦囊牌时额外获得 +1 金元宝。',
    questDesc: '累计打出或触发 3 次锦囊/法力护盾效果。',
    questTarget: 3,
    badgeColor: '#3b82f6',
    clueKeyword: '精通法术护盾，极其依赖手牌锦囊',
  },
  assassin: {
    id: 'assassin',
    name: '杀手',
    title: '暗夜行刑人',
    campLabel: '暗影刺客',
    alignment: 'evil',
    archetype: 'shadow_raid',
    archetypeLabel: ROLE_ARCHETYPE_LABELS.shadow_raid,
    initialHp: 5,
    nightOrder: 1,
    nightSkillName: '夜袭暗杀',
    nightSkillDesc: '黑夜暗袭 1 名玩家，造成 2 点伤害（有护盾则破盾）。',
    dayPassiveName: '白天禁杀铁律',
    dayPassiveDesc: '白天若主动以技能/大冒险/暗牌直接击杀任意玩家，身份将立刻向全场曝光（契约反噬等被动反伤不触发曝光）。',
    questDesc: '在黑夜中成功重创 2 名不同玩家或击倒 1 名玩家。',
    questTarget: 2,
    badgeColor: '#ef4444',
    clueKeyword: '黑夜顺位第一，令所有人胆寒的刀刃',
  },
  demon_ranger: {
    id: 'demon_ranger',
    name: '妖侠',
    title: '疾风闯山客',
    campLabel: '灵动游侠',
    alignment: 'righteous',
    archetype: 'control_rush',
    archetypeLabel: ROLE_ARCHETYPE_LABELS.control_rush,
    initialHp: 5,
    nightOrder: 2,
    nightSkillName: '侠影潜行',
    nightSkillDesc: '黑夜向前潜行 2 格（会被迷宫墙阻挡并触发暗黑裂隙），或发动【疾风换位】越墙与 1 名玩家互换位置；两项夜间身法共享 1 个黑夜冷却。',
    dayPassiveName: '游侠疾步',
    dayPassiveDesc: '掷出 19 或 20 点即可触发【暴击连击】！',
    questDesc: '率先踏入山腰禁区（第 31 格及以上）。',
    questTarget: 1,
    badgeColor: '#10b981',
    clueKeyword: '脚力惊人，黑夜也会悄悄往前挪步子',
  },
  thief: {
    id: 'thief',
    name: '盗贼',
    title: '妙手探囊手',
    campLabel: '中立灰道',
    alignment: 'neutral',
    archetype: 'shadow_raid',
    archetypeLabel: ROLE_ARCHETYPE_LABELS.shadow_raid,
    initialHp: 5,
    nightOrder: 4,
    nightSkillName: '妙手空空',
    nightSkillDesc: '黑夜从 1 名目标处顺走 1 个金元宝与 1 张手牌。',
    dayPassiveName: '灰道黑市',
    dayPassiveDesc: '属中立灰道，不被长老天雷误劈反噬；发动【强制大冒险】只需 4 元宝，暗拍贿赂享 7 折（流拍按实付退还一半）。',
    questDesc: '累计持有过 6 个金元宝或成功发动 1 次大冒险。',
    questTarget: 1,
    badgeColor: '#a855f7',
    clueKeyword: '最爱金元宝，半夜总有人发现钱包轻了',
  },
  demon_lord: {
    id: 'demon_lord',
    name: '魔王',
    title: '裂变支配者',
    campLabel: '终极反派',
    alignment: 'evil',
    archetype: 'shadow_raid',
    archetypeLabel: ROLE_ARCHETYPE_LABELS.shadow_raid,
    initialHp: 5,
    nightOrder: 5,
    nightSkillName: '暗黑裂隙',
    nightSkillDesc: '黑夜在领跑者前方格子（第 2 格至终点前 1 格）埋下暗黑裂隙（他人踩中扣 1 血且停步；魔王免疫自身裂隙并可安然穿行汲取 +1 元宝）。',
    dayPassiveName: '混乱汲取',
    dayPassiveDesc: '首次遭夜袭少受 1 点伤害。其他人触发警报时回复 1 血并摸 1 张牌。',
    questDesc: '让他人触发 2 次暗黑裂隙，或让场上至少 2 人陷入警报/阵亡混乱。',
    questTarget: 2,
    badgeColor: '#f97316',
    clueKeyword: '能从混乱中汲取生命，别人越慌乱他越强',
  },
  kunlun_slave: {
    id: 'kunlun_slave',
    name: '昆仑奴',
    title: '沉默点卡客',
    campLabel: '孤狼奇兵',
    alignment: 'righteous',
    archetype: 'control_rush',
    archetypeLabel: ROLE_ARCHETYPE_LABELS.control_rush,
    initialHp: 5,
    nightOrder: 7,
    nightSkillName: '无声潜修',
    nightSkillDesc: '黑夜免疫长老查验与盗贼偷窃，并静默获得 +2 金元宝。',
    dayPassiveName: '哑巴铁律',
    dayPassiveDesc: '全局文字禁言（仅能发表情，天然免疫聊天“为什么”警报！）。',
    questDesc: '以满 3 血以上状态坚持进入山腰或触发点卡逆转。',
    questTarget: 1,
    badgeColor: '#06b6d4',
    clueKeyword: '一言不发，绝不可能在聊天室说出禁词',
  },
};

export const RACE_DEFINITIONS: Record<RaceId, { id: RaceId; name: string; bonusDesc: string }> = {
  human: { id: 'human', name: '人族', bonusDesc: '开局额外多带 1 个金元宝' },
  demon: { id: 'demon', name: '妖族', bonusDesc: '首次撞到迷宫墙时不扣牌' },
  immortal: { id: 'immortal', name: '仙族', bonusDesc: '手牌上限 +1（共 7 张）' },
  fiend: { id: 'fiend', name: '魔族', bonusDesc: '攻击迫使对手选真心话时额外 +1 元宝' },
};

export const PLAYER_COLORS = [
  '#f43f5e',
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#a855f7',
  '#06b6d4',
  '#ec4899',
  '#84cc16',
];
