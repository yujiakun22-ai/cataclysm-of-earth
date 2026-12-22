import { ROLE_IDS } from './game.js';
import { z } from 'zod';

const SERVER_AVATAR_URL_RE = /^\/api\/avatars\/[a-f0-9]{16,64}\.(webp|png|jpg)$/;
const DATA_AVATAR_URL_RE = /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/;

export function isValidAvatarUrl(value: string): boolean {
  if (SERVER_AVATAR_URL_RE.test(value)) return true;
  if (value.length <= 32_000 && DATA_AVATAR_URL_RE.test(value)) return true;
  return false;
}

export const AvatarUrlSchema = z
  .string()
  .trim()
  .max(32_000)
  .refine(isValidAvatarUrl, '头像格式无效或体积过大')
  .nullable()
  .optional();

export const RoomCreateSchema = z.object({
  playerName: z.string().trim().min(1).max(16),
  avatarUrl: AvatarUrlSchema,
});

export const SoloPracticeCreateSchema = z.object({
  playerName: z.string().trim().min(1).max(16),
  lesson: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  avatarUrl: AvatarUrlSchema,
});

export const RoomJoinSchema = z.object({
  roomCode: z.string().trim().min(4).max(8).transform((s) => s.toUpperCase()),
  playerName: z.string().trim().min(1).max(16),
  reconnectToken: z.string().optional(),
  asSpectator: z.boolean().optional(),
  avatarUrl: AvatarUrlSchema,
});

export const PlayerAvatarUpdateSchema = z.object({
  avatarUrl: AvatarUrlSchema,
});

export const FinaleMinigamePreferenceSchema = z.enum([
  'random',
  'showdown',
  'uno_bomb',
  'bacardi_guess',
]);

export const BotSpeedSchema = z.enum(['paused', 'slow', 'normal', 'fast']);

export const TurnTimeoutSecSchema = z.union([z.literal(0), z.literal(45), z.literal(60)]);

export const RoomConfigUpdateSchema = z.object({
  maxPlayers: z.number().int().min(4).max(8).optional(),
  enableKunlunSlave: z.boolean().optional(),
  enablePartyTruthDare: z.boolean().optional(),
  enableSandbox: z.boolean().optional(),
  botSpeed: BotSpeedSchema.optional(),
  preferredFinale: FinaleMinigamePreferenceSchema.optional(),
  maxRounds: z.union([z.literal(0), z.number().int().min(5).max(99)]).optional(),
  turnTimeoutSec: TurnTimeoutSecSchema.optional(),
  progressivePacing: z.boolean().optional(),
});

export const NightSkillActionSchema = z.object({
  type: z.literal('NIGHT_SKILL'),
  skillAction: z.enum(['PRIMARY', 'SECONDARY', 'SKIP']),
  targetPlayerId: z.string().optional(),
  targetTileIndex: z.number().int().min(1).max(58).optional(),
});

export const HiddenAttackIdSchema = z.enum([
  'dim_strike',
  'swap_pos',
  'sky_maze',
  'steal_copy',
  'double_why',
  'force_bacardi',
  'extend_night',
  'gold_siphon',
  'pact_reflect',
  'uno_storm',
  'card_seal',
  'earth_cataclysm',
]);

export const DareContractIdSchema = z.enum([
  'heavy_burden',
  'open_hand',
  'duel_showdown',
  'vow_of_silence',
]);

export const BribeDemandSchema = z.enum([
  'CONTROL_MAZE',
  'PEEK_NEXT_PHASE',
  'RIG_DRAW',
]);

export const GameActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('SUBMIT_TABOO_KEYWORD'),
    keyword: z.string().trim().min(1).max(16),
  }),
  z.object({
    type: z.literal('DAY_ROLL_D20'),
  }),
  z.object({
    type: z.literal('DAY_DRAW_AND_PASS'),
  }),
  z.object({
    type: z.literal('PLAY_CARD'),
    cardUid: z.string().min(1),
    targetPlayerId: z.string().optional(),
    proxyPlayerId: z.string().optional(),
    secondaryTargetId: z.string().optional(),
  }),
  z.object({
    type: z.literal('ACCUSE_ROLE'),
    targetPlayerId: z.string().min(1),
    roleId: z.enum(ROLE_IDS),
  }),
  z.object({
    type: z.literal('END_DAY_TURN'),
  }),
  z.object({
    type: z.literal('TILE_CHOICE'),
    choice: z.enum(['buy', 'skip']),
  }),
  z.object({
    type: z.literal('DISCARD_HAND_CARD'),
    cardUids: z.array(z.string().min(1)).min(1),
  }),
  z.object({
    type: z.literal('DEFEND_CHOICE'),
    choice: z.enum(['DISCARD_ALL', 'TRUTH', 'FAKE_TRUTH']),
  }),
  z.object({
    type: z.literal('WHY_QTE_ANSWER'),
    optionId: z.string().min(1),
  }),
  z.object({
    type: z.literal('TRIGGER_GOLD_DARE'),
    targetPlayerId: z.string().min(1),
    dareId: DareContractIdSchema.optional(),
  }),
  z.object({
    type: z.literal('BRIBE_BID'),
    amount: z.number().int().min(1).max(5),
    demand: BribeDemandSchema,
    targetPlayerId: z.string().optional(),
  }),
  z.object({
    type: z.literal('OPEN_PACT_ALTAR'),
  }),
  z.object({
    type: z.literal('SIGN_PACT_PICK'),
    chosenAttacks: z.array(HiddenAttackIdSchema).length(2),
  }),
  z.object({
    type: z.literal('PLAY_HIDDEN_ATTACK'),
    attackId: HiddenAttackIdSchema,
    targetPlayerId: z.string().optional(),
  }),
  z.object({
    type: z.literal('KUNLUN_CASH_POWER'),
    mode: z.enum(['BOOST_SELF', 'KNOCK_LEADER']),
  }),
  z.object({
    type: z.literal('SKIP_WINDOW'),
  }),
  z.object({
    type: z.literal('SET_BOT_SPEED'),
    speed: BotSpeedSchema,
  }),
  z.object({
    type: z.literal('SANDBOX_CMD'),
    cmd: z.enum(['ADD_GOLD', 'FORCE_NIGHT', 'OPEN_BRIBE_PACT', 'TRIGGER_FINALE']),
    finaleId: FinaleMinigamePreferenceSchema.optional(),
  }),
  z.object({
    type: z.literal('SANDBOX_JUMP_TILE'),
    tileIndex: z.number().int().min(0).max(59),
  }),
  z.object({
    type: z.literal('SANDBOX_SWITCH_ROLE'),
    roleId: z.enum(ROLE_IDS),
  }),
  z.object({
    type: z.literal('FINALE_ACTION'),
    action: z.enum([
      'SHOWDOWN_SWAP',
      'SHOWDOWN_RAISE',
      'SHOWDOWN_PEEK',
      'SHOWDOWN_LOCK',
      'UNO_PLAY',
      'UNO_DRAW',
      'UNO_GOLD_DEFUSE',
      'BACARDI_PEEK',
      'BACARDI_BLUFF',
      'BACARDI_CLAIM',
      'BACARDI_SEAL_BOTTLE',
    ]),
    cardUid: z.string().optional(),
    chosenColor: z.enum(['red', 'blue', 'green', 'yellow']).optional(),
    bottleIndex: z.number().int().min(0).max(4).optional(),
    bottleId: z.number().int().min(0).max(4).optional(),
    targetPlayerId: z.string().optional(),
    bluffText: z.string().trim().max(40).optional(),
  }),
  z.object({
    type: z.literal('GHOST_INTERFERE'),
    ghostCardUid: z.string().min(1),
    targetPlayerId: z.string().optional(),
    chosenColor: z.enum(['red', 'blue', 'green', 'yellow']).optional(),
    bottleIndex: z.number().int().min(0).max(4).optional(),
    secondBottleIndex: z.number().int().min(0).max(4).optional(),
    hintText: z.string().trim().max(40).optional(),
  }),
  z.object({
    type: z.literal('GHOST_PLACE_PRANK'),
    targetTileIndex: z.number().int().min(1).max(58).optional(),
  }),
  NightSkillActionSchema,
]);

export const ChatSendSchema = z.object({
  text: z.string().trim().min(1).max(120),
});

export type RoomCreatePayload = z.infer<typeof RoomCreateSchema>;
export type SoloPracticeCreatePayload = z.infer<typeof SoloPracticeCreateSchema>;
export type RoomJoinPayload = z.infer<typeof RoomJoinSchema>;
export type PlayerAvatarUpdatePayload = z.infer<typeof PlayerAvatarUpdateSchema>;
export type RoomConfigUpdatePayload = z.infer<typeof RoomConfigUpdateSchema>;
export type GameActionPayload = z.infer<typeof GameActionSchema>;
export type ChatSendPayload = z.infer<typeof ChatSendSchema>;
