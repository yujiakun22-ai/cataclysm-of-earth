export type DareContractId =
  | 'heavy_burden'
  | 'open_hand'
  | 'duel_showdown'
  | 'vow_of_silence';

export interface DareContractDef {
  id: DareContractId;
  name: string;
  description: string;
  partyPrompt: string;
}

export const DARE_CONTRACTS: Record<DareContractId, DareContractDef> = {
  heavy_burden: {
    id: 'heavy_burden',
    name: '负重前行',
    description: '目标立刻后退 2 格，且下回合 D20 退化为 0/1/2 异种骰！',
    partyPrompt: '【整活附加】请用播音腔在麦里/聊天框念出：“我愿为创界山负重前行！”',
  },
  open_hand: {
    id: 'open_hand',
    name: '明牌裸奔',
    description: '强制公开目标当前全部手牌持续 2 轮，并令其承受 1 点精神伤害！',
    partyPrompt: '【整活附加】请向全场坦白你现在最怀疑谁是杀手，不能敷衍！',
  },
  duel_showdown: {
    id: 'duel_showdown',
    name: '背水单挑',
    description: '与发起者拼随机扑克点数（平局算发起者胜），若目标落败则 HP -1、弃 1 牌且后退 3 格；若目标点数更高则成功避险免罚！',
    partyPrompt: '【整活附加】输家必须在聊天框夸赞赢家一句 10 字以上的彩虹屁！',
  },
  vow_of_silence: {
    id: 'vow_of_silence',
    name: '沉默誓言',
    description: '强制令目标陷入【微醺眩晕】+ 弃掉 2 张手牌，且下回合禁止出牌！',
    partyPrompt: '【整活附加】接下来 1 整轮只能发 Emoji 表情，违者自罚一口饮料！',
  },
};

export const ALL_DARE_IDS = Object.keys(DARE_CONTRACTS) as DareContractId[];

export const PARTY_TRUTH_QUESTIONS: string[] = [
  '如果必须和爱情公寓里一个角色合租一年，你绝对不想和谁住？',
  '说出你最近一次熬夜到凌晨两点后在干嘛！',
  '在场玩家里，你觉得谁表面最老实其实心眼最多？',
  '说出你玩桌游最社死或者最坑队友的一次经历！',
  '如果突然中了 100 万但必须分给在场一位玩家一半，你分给谁？',
];
