import { create } from 'zustand';
import { io, type Socket } from 'socket.io-client';
import type {
  ClientGameView,
  DareContractId,
  GameActionPayload,
  HiddenAttackId,
  RoomConfigUpdatePayload,
} from '@cataclysm/shared';

interface SavedSession {
  roomCode: string;
  playerName: string;
  reconnectToken: string;
}

const SESSION_KEY = 'cataclysm_room_session_v1';

function loadSavedSession(): SavedSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SavedSession;
  } catch {
    return null;
  }
}

function saveSession(session: SavedSession | null): void {
  try {
    if (!session) localStorage.removeItem(SESSION_KEY);
    else localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

interface GameStoreState {
  socket: Socket | null;
  connected: boolean;
  view: ClientGameView | null;
  playerId: string | null;
  toast: { id: number; text: string; tone: 'error' | 'info' | 'alarm' } | null;
  selectedCardUid: string | null;
  selectedHiddenAttack: HiddenAttackId | null;
  selectingGoldDare: boolean;
  selectedDareId: DareContractId | null;
  playerNotes: Record<string, string>;
  savedSession: SavedSession | null;
  showCoach: boolean;
  showGuideModal: boolean;

  connect: () => void;
  showToast: (text: string, tone?: 'error' | 'info' | 'alarm') => void;
  createRoom: (playerName: string) => Promise<boolean>;
  startSoloPractice: (playerName: string) => Promise<boolean>;
  joinRoom: (roomCode: string, playerName: string, asSpectator?: boolean) => Promise<boolean>;
  attemptReconnect: () => Promise<boolean>;
  leaveRoom: () => void;
  toggleReady: () => void;
  updateConfig: (patch: RoomConfigUpdatePayload) => void;
  addBot: () => void;
  fillBots: () => void;
  removeBot: () => void;
  startGame: () => void;
  restartToLobby: () => void;
  sendAction: (action: GameActionPayload) => Promise<boolean>;
  sendChat: (text: string) => Promise<boolean>;
  setSelectedCardUid: (uid: string | null) => void;
  setSelectedHiddenAttack: (id: HiddenAttackId | null) => void;
  setSelectingGoldDare: (v: boolean) => void;
  setSelectedDareId: (id: DareContractId | null) => void;
  setPlayerNote: (playerId: string, note: string) => void;
  toggleCoach: () => void;
  setShowGuideModal: (v: boolean) => void;
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  socket: null,
  connected: false,
  view: null,
  playerId: null,
  toast: null,
  selectedCardUid: null,
  selectedHiddenAttack: null,
  selectingGoldDare: false,
  selectedDareId: null,
  playerNotes: {},
  savedSession: loadSavedSession(),
  showCoach: true,
  showGuideModal: false,

  connect: () => {
    if (get().socket) return;
    const socket = io({
      transports: ['websocket', 'polling'],
      autoConnect: true,
    });

    socket.on('connect', () => {
      set({ connected: true });
    });

    socket.on('disconnect', () => {
      set({ connected: false });
    });

    socket.on('state:snapshot', (snapshot: ClientGameView) => {
      const prev = get().view;
      if (snapshot.alarmFlashUntilMs > Date.now() && (!prev || snapshot.alarmFlashUntilMs !== prev.alarmFlashUntilMs)) {
        get().showToast('🚨 哔——哔——！有人触发了“为什么”红警报，百加得冰锐伺候！', 'alarm');
      }
      set({
        ...(snapshot.phase === 'LOBBY' || prev?.roomCode !== snapshot.roomCode
          ? { playerNotes: {}, selectedCardUid: null, selectedHiddenAttack: null, selectingGoldDare: false, selectedDareId: null }
          : {}),
        view: snapshot,
        playerId: snapshot.me?.playerId ?? get().playerId,
      });
    });

    set({ socket });
  },

  showToast: (text, tone = 'info') => {
    const id = Date.now();
    set({ toast: { id, text, tone } });
    setTimeout(() => {
      if (get().toast?.id === id) {
        set({ toast: null });
      }
    }, 3600);
  },

  createRoom: async (playerName) => {
    const socket = get().socket;
    if (!socket) return false;
    return new Promise((resolve) => {
      socket.emit('room:create', { playerName }, (res: {
        ok: boolean;
        roomCode?: string;
        playerId?: string;
        reconnectToken?: string;
        error?: string;
      }) => {
        if (!res?.ok) {
          get().showToast(res?.error ?? '创建房间失败', 'error');
          resolve(false);
          return;
        }
        if (res.roomCode && res.reconnectToken) {
          const sess = { roomCode: res.roomCode, playerName, reconnectToken: res.reconnectToken };
          saveSession(sess);
          set({ savedSession: sess, playerId: res.playerId ?? null });
        }
        resolve(true);
      });
    });
  },

  startSoloPractice: async (playerName) => {
    const socket = get().socket;
    if (!socket) return false;
    return new Promise((resolve) => {
      socket.emit('room:start_solo_practice', { playerName }, (res: {
        ok: boolean;
        roomCode?: string;
        playerId?: string;
        reconnectToken?: string;
        error?: string;
      }) => {
        if (!res?.ok) {
          get().showToast(res?.error ?? '启动单人教学局失败', 'error');
          resolve(false);
          return;
        }
        if (res.roomCode && res.reconnectToken) {
          const sess = { roomCode: res.roomCode, playerName, reconnectToken: res.reconnectToken };
          saveSession(sess);
          set({ savedSession: sess, playerId: res.playerId ?? null, showCoach: true });
        }
        resolve(true);
      });
    });
  },

  joinRoom: async (roomCode, playerName, asSpectator = false) => {
    const socket = get().socket;
    if (!socket) return false;
    const saved = get().savedSession;
    const token =
      !asSpectator && saved && saved.roomCode.toUpperCase() === roomCode.toUpperCase()
        ? saved.reconnectToken
        : undefined;

    return new Promise((resolve) => {
      socket.emit(
        'room:join',
        { roomCode, playerName, reconnectToken: token, asSpectator },
        (res: {
          ok: boolean;
          roomCode?: string;
          playerId?: string;
          reconnectToken?: string;
          isSpectator?: boolean;
          error?: string;
        }) => {
          if (!res?.ok) {
            get().showToast(res?.error ?? '加入房间失败', 'error');
            resolve(false);
            return;
          }
          if (res.roomCode && res.reconnectToken && !res.isSpectator) {
            const sess = { roomCode: res.roomCode, playerName, reconnectToken: res.reconnectToken };
            saveSession(sess);
            set({ savedSession: sess, playerId: res.playerId ?? null });
          }
          resolve(true);
        },
      );
    });
  },

  attemptReconnect: async () => {
    const saved = get().savedSession;
    if (!saved) return false;
    return get().joinRoom(saved.roomCode, saved.playerName, false);
  },

  leaveRoom: () => {
    const socket = get().socket;
    if (socket) {
      socket.disconnect();
      socket.connect();
    }
    saveSession(null);
    set({
      view: null,
      playerId: null,
      selectedCardUid: null,
      selectedHiddenAttack: null,
      selectingGoldDare: false,
      selectedDareId: null,
      savedSession: null,
    });
  },

  toggleReady: () => {
    get().socket?.emit('room:ready', {}, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok && res?.error) get().showToast(res.error, 'error');
    });
  },

  updateConfig: (patch) => {
    get().socket?.emit('room:config', patch, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok && res?.error) get().showToast(res.error, 'error');
    });
  },

  addBot: () => {
    get().socket?.emit('room:add_bot', {}, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok && res?.error) get().showToast(res.error, 'error');
    });
  },

  fillBots: () => {
    get().socket?.emit('room:fill_bots', {}, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok && res?.error) get().showToast(res.error, 'error');
    });
  },

  removeBot: () => {
    get().socket?.emit('room:remove_bot', {}, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok && res?.error) get().showToast(res.error, 'error');
    });
  },

  startGame: () => {
    get().socket?.emit('room:start', {}, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok && res?.error) get().showToast(res.error, 'error');
    });
  },

  restartToLobby: () => {
    get().socket?.emit('room:restart', {}, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok && res?.error) get().showToast(res.error, 'error');
    });
  },

  sendAction: async (action) => {
    const socket = get().socket;
    if (!socket) return false;
    return new Promise((resolve) => {
      socket.emit('game:action', action, (res: { ok: boolean; error?: string }) => {
        if (!res?.ok) {
          get().showToast(res?.error ?? '操作失败', 'error');
          resolve(false);
          return;
        }
        set({
          selectedCardUid: null,
          selectedHiddenAttack: null,
          selectingGoldDare: false,
          selectedDareId: null,
        });
        resolve(true);
      });
    });
  },

  sendChat: async (text) => {
    const socket = get().socket;
    if (!socket) return false;
    return new Promise((resolve) => {
      socket.emit('chat:send', { text }, (res: { ok: boolean; error?: string }) => {
        if (!res?.ok) {
          get().showToast(res?.error ?? '发送失败', 'error');
          resolve(false);
          return;
        }
        resolve(true);
      });
    });
  },

  setSelectedCardUid: (uid) =>
    set({ selectedCardUid: uid, selectedHiddenAttack: null, selectingGoldDare: false, selectedDareId: null }),
  setSelectedHiddenAttack: (id) =>
    set({ selectedHiddenAttack: id, selectedCardUid: null, selectingGoldDare: false, selectedDareId: null }),
  setSelectingGoldDare: (v) =>
    set({ selectingGoldDare: v, selectedCardUid: null, selectedHiddenAttack: null, selectedDareId: null }),
  setSelectedDareId: (id) => set({ selectedDareId: id }),
  setPlayerNote: (playerId, note) =>
    set((s) => ({ playerNotes: { ...s.playerNotes, [playerId]: note } })),
  toggleCoach: () => set((s) => ({ showCoach: !s.showCoach })),
  setShowGuideModal: (v) => set({ showGuideModal: v }),
}));
