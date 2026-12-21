import { create } from 'zustand';
import { io, type Socket } from 'socket.io-client';
import type {
  ChatMessage,
  ClientGameView,
  DareContractId,
  GameActionPayload,
  GameLogEntry,
  HiddenAttackId,
  RoomConfigUpdatePayload,
  SoloLessonId,
} from '@cataclysm/shared';
import { P2PClientTransport } from '../net/p2pClientTransport';
import { processAvatarFile } from '../utils/avatarImage';

export type TransportMode = 'server' | 'p2p';

interface SavedSession {
  roomCode: string;
  playerName: string;
  reconnectToken: string;
  mode?: 'server' | 'p2p-guest' | 'p2p-host';
}

interface StoredPlayerProfile {
  playerName: string;
  avatarDataUrl: string | null;
  serverAvatarUrl: string | null;
}

const SESSION_KEY = 'cataclysm_room_session_v1';
const PROFILE_KEY = 'cataclysm_player_profile_v1';
const NOTES_PREFIX = 'cataclysm_notes_';

function isDefaultStaticP2P(): boolean {
  if (import.meta.env.VITE_DEPLOY_TARGET === 'gh-pages') return true;
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('github.io')) return true;
  return false;
}

function loadNotes(roomCode: string): Record<string, string> {
  try {
    const raw = sessionStorage.getItem(`${NOTES_PREFIX}${roomCode}`);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveNotes(roomCode: string, notes: Record<string, string> | null): void {
  try {
    if (!notes) sessionStorage.removeItem(`${NOTES_PREFIX}${roomCode}`);
    else sessionStorage.setItem(`${NOTES_PREFIX}${roomCode}`, JSON.stringify(notes));
  } catch {
    // ignore storage errors
  }
}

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

function loadStoredProfile(fallbackName?: string): StoredPlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredPlayerProfile>;
      return {
        playerName:
          typeof parsed.playerName === 'string' && parsed.playerName.trim()
            ? parsed.playerName
            : fallbackName || '陆展博的徒弟',
        avatarDataUrl: typeof parsed.avatarDataUrl === 'string' ? parsed.avatarDataUrl : null,
        serverAvatarUrl: typeof parsed.serverAvatarUrl === 'string' ? parsed.serverAvatarUrl : null,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    playerName: fallbackName || '陆展博的徒弟',
    avatarDataUrl: null,
    serverAvatarUrl: null,
  };
}

function saveStoredProfile(profile: StoredPlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota errors
  }
}

async function uploadAvatarToServer(dataUrl: string, playerName?: string): Promise<string | null> {
  try {
    const res = await fetch('/api/avatar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl, playerName: playerName?.trim() || undefined }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { ok?: boolean; avatarUrl?: string };
    return json.ok && typeof json.avatarUrl === 'string' ? json.avatarUrl : null;
  } catch {
    return null;
  }
}

async function fetchServerProfileAvatar(playerName: string): Promise<string | null> {
  const clean = playerName.trim();
  if (!clean) return null;
  try {
    const res = await fetch(`/api/profile/avatar?name=${encodeURIComponent(clean)}`);
    if (!res.ok) return null;
    const json = (await res.json()) as { ok?: boolean; avatarUrl?: string | null };
    return json.ok && typeof json.avatarUrl === 'string' ? json.avatarUrl : null;
  } catch {
    return null;
  }
}

async function deleteServerProfileAvatar(playerName: string): Promise<void> {
  const clean = playerName.trim();
  if (!clean) return;
  try {
    await fetch(`/api/profile/avatar?name=${encodeURIComponent(clean)}`, { method: 'DELETE' });
  } catch {
    // best-effort cleanup
  }
}

function pickActiveAvatarUrl(profile: StoredPlayerProfile, mode: TransportMode): string | null {
  if (mode === 'p2p') {
    return profile.avatarDataUrl;
  }
  return profile.serverAvatarUrl ?? profile.avatarDataUrl;
}

interface GameStoreState {
  transportMode: TransportMode;
  p2pRole: 'idle' | 'solo' | 'host' | 'guest';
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
  profileName: string;
  avatarDataUrl: string | null;
  serverAvatarUrl: string | null;
  avatarUrl: string | null;
  avatarUploading: boolean;
  showCoach: boolean;
  showGuideModal: boolean;

  connect: () => void;
  switchTransportMode: (mode: TransportMode) => void;
  showToast: (text: string, tone?: 'error' | 'info' | 'alarm') => void;
  setProfileName: (name: string) => void;
  uploadAvatar: (file: File, playerNameOverride?: string) => Promise<boolean>;
  clearAvatar: (playerNameOverride?: string) => Promise<void>;
  syncServerProfileAvatar: (playerName?: string) => Promise<void>;
  createRoom: (playerName: string) => Promise<boolean>;
  startSoloPractice: (playerName: string, lesson?: SoloLessonId) => Promise<boolean>;
  joinRoom: (roomCode: string, playerName: string, asSpectator?: boolean, silentError?: boolean) => Promise<boolean>;
  attemptReconnect: (silent?: boolean) => Promise<boolean>;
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
  fetchHistory: () => Promise<{ logs: GameLogEntry[]; chat: ChatMessage[] } | null>;
  setSelectedCardUid: (uid: string | null) => void;
  setSelectedHiddenAttack: (id: HiddenAttackId | null) => void;
  setSelectingGoldDare: (v: boolean) => void;
  setSelectedDareId: (id: DareContractId | null) => void;
  setPlayerNote: (playerId: string, note: string) => void;
  toggleCoach: () => void;
  setShowGuideModal: (v: boolean) => void;
}

let p2pTransport: P2PClientTransport | null = null;

function ensureP2PTransport(
  applySnapshot: (snapshot: ClientGameView) => void,
  setP2PRole: (role: 'idle' | 'solo' | 'host' | 'guest') => void,
  onDisconnect: (reason: string) => void,
): P2PClientTransport {
  if (!p2pTransport) {
    p2pTransport = new P2PClientTransport({
      onSnapshot: applySnapshot,
      onStatusChange: ({ role }) => setP2PRole(role),
      onDisconnect,
    });
  }
  return p2pTransport;
}

export const useGameStore = create<GameStoreState>((set, get) => {
  const applySnapshot = (snapshot: ClientGameView) => {
    const prev = get().view;
    if (
      snapshot.alarmFlashUntilMs > Date.now() &&
      (!prev || snapshot.alarmFlashUntilMs !== prev.alarmFlashUntilMs)
    ) {
      get().showToast('🚨 哔——哔——！有人触发了“为什么”红警报，百加得冰锐伺候！', 'alarm');
    }
    let nextNotes = get().playerNotes;
    if (snapshot.phase === 'LOBBY') {
      saveNotes(snapshot.roomCode, null);
      nextNotes = {};
    } else if (prev?.roomCode !== snapshot.roomCode) {
      nextNotes = loadNotes(snapshot.roomCode);
    }
    set({
      ...(snapshot.phase === 'LOBBY' || prev?.roomCode !== snapshot.roomCode
        ? {
            playerNotes: nextNotes,
            selectedCardUid: null,
            selectedHiddenAttack: null,
            selectingGoldDare: false,
            selectedDareId: null,
          }
        : {}),
      view: snapshot,
      playerId: snapshot.me?.playerId ?? get().playerId,
    });
  };

  const getP2P = () =>
    ensureP2PTransport(
      applySnapshot,
      (p2pRole) => set({ p2pRole }),
      (reason) => get().showToast(reason, 'error'),
    );

  const initialMode: TransportMode = isDefaultStaticP2P() ? 'p2p' : 'server';
  const initialSession = loadSavedSession();
  const initialProfile = loadStoredProfile(initialSession?.playerName);

  const persistProfileState = (patch: Partial<StoredPlayerProfile>) => {
    const cur = get();
    const nextProfile: StoredPlayerProfile = {
      playerName: patch.playerName !== undefined ? patch.playerName : cur.profileName,
      avatarDataUrl: patch.avatarDataUrl !== undefined ? patch.avatarDataUrl : cur.avatarDataUrl,
      serverAvatarUrl: patch.serverAvatarUrl !== undefined ? patch.serverAvatarUrl : cur.serverAvatarUrl,
    };
    saveStoredProfile(nextProfile);
    set({
      profileName: nextProfile.playerName,
      avatarDataUrl: nextProfile.avatarDataUrl,
      serverAvatarUrl: nextProfile.serverAvatarUrl,
      avatarUrl: pickActiveAvatarUrl(nextProfile, cur.transportMode),
    });
    return nextProfile;
  };

  const ensureWireAvatar = async (playerName: string): Promise<string | null> => {
    const cleanName = playerName.trim();
    if (cleanName && cleanName !== get().profileName) {
      persistProfileState({ playerName: cleanName });
    }
    const st = get();
    if (st.transportMode === 'p2p') {
      return st.avatarDataUrl;
    }
    if (st.avatarDataUrl && !st.serverAvatarUrl) {
      const uploaded = await uploadAvatarToServer(st.avatarDataUrl, cleanName || st.profileName);
      if (uploaded) {
        persistProfileState({ serverAvatarUrl: uploaded });
        return uploaded;
      }
      return st.avatarDataUrl;
    }
    if (st.avatarDataUrl && st.serverAvatarUrl && cleanName) {
      // Keep nickname -> avatar mapping refreshed on server for cross-device login
      void uploadAvatarToServer(st.avatarDataUrl, cleanName);
    }
    return st.serverAvatarUrl ?? st.avatarDataUrl;
  };

  const broadcastAvatarIfInRoom = (nextAvatar: string | null) => {
    const st = get();
    if (!st.view) return;
    if (st.transportMode === 'p2p') {
      void getP2P().sendRequest('room:avatar', { avatarUrl: nextAvatar });
    } else {
      st.socket?.emit('room:avatar', { avatarUrl: nextAvatar }, () => {});
    }
  };

  return {
    transportMode: initialMode,
    p2pRole: 'idle',
    socket: null,
    connected: initialMode === 'p2p',
    view: null,
    playerId: null,
    toast: null,
    selectedCardUid: null,
    selectedHiddenAttack: null,
    selectingGoldDare: false,
    selectedDareId: null,
    playerNotes: {},
    savedSession: initialSession,
    profileName: initialProfile.playerName,
    avatarDataUrl: initialProfile.avatarDataUrl,
    serverAvatarUrl: initialProfile.serverAvatarUrl,
    avatarUrl: pickActiveAvatarUrl(initialProfile, initialMode),
    avatarUploading: false,
    showCoach: true,
    showGuideModal: false,

    connect: () => {
      if (get().transportMode === 'p2p') {
        set({ connected: true });
        getP2P();
        const saved = get().savedSession;
        if (!get().view && saved) {
          if (saved.mode === 'p2p-guest') {
            void get().attemptReconnect(true);
          } else if (saved.mode === 'p2p-host') {
            saveSession(null);
            set({ savedSession: null });
          }
        }
        return;
      }

      if (get().socket) return;
      const socket = io({
        transports: ['websocket', 'polling'],
        autoConnect: true,
      });

      socket.on('connect', () => {
        set({ connected: true });
        void get().syncServerProfileAvatar();
        if (!get().view && get().savedSession && get().savedSession?.mode !== 'p2p-host') {
          void get().attemptReconnect(true);
        }
      });

      socket.on('disconnect', () => {
        set({ connected: false });
      });

      socket.on('state:snapshot', applySnapshot);

      set({ socket });
    },

    switchTransportMode: (mode) => {
      const current = get().transportMode;
      if (current === mode) return;
      const sock = get().socket;
      if (sock) {
        sock.disconnect();
        set({ socket: null });
      }
      p2pTransport?.reset();
      const st = get();
      const nextAvatarUrl = pickActiveAvatarUrl(
        {
          playerName: st.profileName,
          avatarDataUrl: st.avatarDataUrl,
          serverAvatarUrl: st.serverAvatarUrl,
        },
        mode,
      );
      set({
        transportMode: mode,
        p2pRole: 'idle',
        connected: mode === 'p2p',
        view: null,
        playerId: null,
        avatarUrl: nextAvatarUrl,
      });
      get().connect();
    },

    setProfileName: (name) => {
      persistProfileState({ playerName: name });
    },

    uploadAvatar: async (file, playerNameOverride) => {
      set({ avatarUploading: true });
      try {
        const dataUrl = await processAvatarFile(file);
        const nameToBind = (playerNameOverride ?? get().profileName).trim();
        let serverUrl: string | null = null;
        if (get().transportMode === 'server') {
          serverUrl = await uploadAvatarToServer(dataUrl, nameToBind);
        }
        const nextProfile = persistProfileState({
          ...(nameToBind ? { playerName: nameToBind } : {}),
          avatarDataUrl: dataUrl,
          serverAvatarUrl: serverUrl,
        });
        const wireAvatar = pickActiveAvatarUrl(nextProfile, get().transportMode);
        broadcastAvatarIfInRoom(wireAvatar);
        get().showToast('头像已更新并永久保存，下次登录自动保持！', 'info');
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '头像处理失败，请重试';
        get().showToast(msg, 'error');
        return false;
      } finally {
        set({ avatarUploading: false });
      }
    },

    clearAvatar: async (playerNameOverride) => {
      const nameToClear = (playerNameOverride ?? get().profileName).trim();
      persistProfileState({ avatarDataUrl: null, serverAvatarUrl: null });
      broadcastAvatarIfInRoom(null);
      if (get().transportMode === 'server' && nameToClear) {
        await deleteServerProfileAvatar(nameToClear);
      }
      get().showToast('已恢复默认棋子头像', 'info');
    },

    syncServerProfileAvatar: async (playerName) => {
      if (get().transportMode !== 'server') return;
      const cleanName = (playerName ?? get().profileName).trim();
      if (!cleanName) return;
      const st = get();
      if (st.avatarDataUrl) {
        // Ensure local avatar is also persisted on the server for this nickname
        if (!st.serverAvatarUrl) {
          const uploaded = await uploadAvatarToServer(st.avatarDataUrl, cleanName);
          if (uploaded) {
            persistProfileState({ serverAvatarUrl: uploaded });
          }
        }
        return;
      }
      // No local avatar yet (e.g., new browser/device): restore server-persisted avatar by nickname
      const remoteUrl = await fetchServerProfileAvatar(cleanName);
      if (remoteUrl && !get().avatarDataUrl) {
        persistProfileState({ serverAvatarUrl: remoteUrl });
      }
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
      const wireAvatar = await ensureWireAvatar(playerName);
      if (get().transportMode === 'p2p') {
        const res = await getP2P().createHostRoom(playerName, wireAvatar);
        if (!res.ok) {
          get().showToast(res.error ?? '创建 P2P 房间失败', 'error');
          return false;
        }
        if (res.roomCode && res.reconnectToken) {
          const sess: SavedSession = {
            roomCode: res.roomCode,
            playerName,
            reconnectToken: res.reconnectToken,
            mode: 'p2p-host',
          };
          saveSession(sess);
          set({ savedSession: sess, playerId: res.playerId ?? null });
        }
        return true;
      }

      const socket = get().socket;
      if (!socket) return false;
      return new Promise((resolve) => {
        socket.emit(
          'room:create',
          { playerName, ...(wireAvatar ? { avatarUrl: wireAvatar } : {}) },
          (res: {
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
              const sess: SavedSession = {
                roomCode: res.roomCode,
                playerName,
                reconnectToken: res.reconnectToken,
                mode: 'server',
              };
              saveSession(sess);
              set({ savedSession: sess, playerId: res.playerId ?? null });
            }
            resolve(true);
          },
        );
      });
    },

    startSoloPractice: async (playerName, lesson) => {
      const wireAvatar = await ensureWireAvatar(playerName);
      if (get().transportMode === 'p2p') {
        const res = getP2P().startSoloPractice(playerName, lesson, wireAvatar);
        const sess: SavedSession = {
          roomCode: res.roomCode,
          playerName,
          reconnectToken: res.reconnectToken,
          mode: 'p2p-host',
        };
        saveSession(sess);
        set({ savedSession: sess, playerId: res.playerId, showCoach: true });
        return true;
      }

      const socket = get().socket;
      if (!socket) return false;
      return new Promise((resolve) => {
        socket.emit(
          'room:start_solo_practice',
          { playerName, lesson, ...(wireAvatar ? { avatarUrl: wireAvatar } : {}) },
          (res: {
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
              const sess: SavedSession = {
                roomCode: res.roomCode,
                playerName,
                reconnectToken: res.reconnectToken,
                mode: 'server',
              };
              saveSession(sess);
              set({ savedSession: sess, playerId: res.playerId ?? null, showCoach: true });
            }
            resolve(true);
          },
        );
      });
    },

    joinRoom: async (roomCode, playerName, asSpectator = false, silentError = false) => {
      const wireAvatar = asSpectator ? null : await ensureWireAvatar(playerName);
      const saved = get().savedSession;
      const token =
        !asSpectator && saved && saved.roomCode.toUpperCase() === roomCode.toUpperCase()
          ? saved.reconnectToken
          : undefined;

      if (get().transportMode === 'p2p') {
        const res = await getP2P().joinRoom(roomCode, playerName, token, asSpectator, wireAvatar);
        if (!res.ok) {
          if (silentError) {
            saveSession(null);
            set({ savedSession: null });
          } else {
            get().showToast(res.error ?? '加入 P2P 房间失败', 'error');
          }
          return false;
        }
        if (res.roomCode && res.reconnectToken && !res.isSpectator) {
          const sess: SavedSession = {
            roomCode: res.roomCode,
            playerName,
            reconnectToken: res.reconnectToken,
            mode: 'p2p-guest',
          };
          saveSession(sess);
          set({ savedSession: sess, playerId: res.playerId ?? null });
        }
        return true;
      }

      const socket = get().socket;
      if (!socket) return false;
      return new Promise((resolve) => {
        socket.emit(
          'room:join',
          {
            roomCode,
            playerName,
            reconnectToken: token,
            asSpectator,
            ...(wireAvatar ? { avatarUrl: wireAvatar } : {}),
          },
          (res: {
            ok: boolean;
            roomCode?: string;
            playerId?: string;
            reconnectToken?: string;
            isSpectator?: boolean;
            error?: string;
          }) => {
            if (!res?.ok) {
              if (silentError) {
                saveSession(null);
                set({ savedSession: null });
              } else {
                get().showToast(res?.error ?? '加入房间失败', 'error');
              }
              resolve(false);
              return;
            }
            if (res.roomCode && res.reconnectToken && !res.isSpectator) {
              const sess: SavedSession = {
                roomCode: res.roomCode,
                playerName,
                reconnectToken: res.reconnectToken,
                mode: 'server',
              };
              saveSession(sess);
              set({ savedSession: sess, playerId: res.playerId ?? null });
            }
            resolve(true);
          },
        );
      });
    },

    attemptReconnect: async (silent = false) => {
      const saved = get().savedSession;
      if (!saved) return false;
      return get().joinRoom(saved.roomCode, saved.playerName, false, silent);
    },

    leaveRoom: () => {
      if (get().transportMode === 'p2p') {
        p2pTransport?.reset();
      } else {
        const socket = get().socket;
        if (socket) {
          socket.disconnect();
          socket.connect();
        }
      }
      saveSession(null);
      set({
        view: null,
        playerId: null,
        p2pRole: 'idle',
        selectedCardUid: null,
        selectedHiddenAttack: null,
        selectingGoldDare: false,
        selectedDareId: null,
        savedSession: null,
      });
    },

    toggleReady: () => {
      if (get().transportMode === 'p2p') {
        void getP2P().sendRequest('room:ready').then((res) => {
          if (!res?.ok && res?.error) get().showToast(String(res.error), 'error');
        });
        return;
      }
      get().socket?.emit('room:ready', {}, (res: { ok: boolean; error?: string }) => {
        if (!res?.ok && res?.error) get().showToast(res.error, 'error');
      });
    },

    updateConfig: (patch) => {
      if (get().transportMode === 'p2p') {
        void getP2P().sendRequest('room:config', patch).then((res) => {
          if (!res?.ok && res?.error) get().showToast(String(res.error), 'error');
        });
        return;
      }
      get().socket?.emit('room:config', patch, (res: { ok: boolean; error?: string }) => {
        if (!res?.ok && res?.error) get().showToast(res.error, 'error');
      });
    },

    addBot: () => {
      if (get().transportMode === 'p2p') {
        void getP2P().sendRequest('room:add_bot').then((res) => {
          if (!res?.ok && res?.error) get().showToast(String(res.error), 'error');
        });
        return;
      }
      get().socket?.emit('room:add_bot', {}, (res: { ok: boolean; error?: string }) => {
        if (!res?.ok && res?.error) get().showToast(res.error, 'error');
      });
    },

    fillBots: () => {
      if (get().transportMode === 'p2p') {
        void getP2P().sendRequest('room:fill_bots').then((res) => {
          if (!res?.ok && res?.error) get().showToast(String(res.error), 'error');
        });
        return;
      }
      get().socket?.emit('room:fill_bots', {}, (res: { ok: boolean; error?: string }) => {
        if (!res?.ok && res?.error) get().showToast(res.error, 'error');
      });
    },

    removeBot: () => {
      if (get().transportMode === 'p2p') {
        void getP2P().sendRequest('room:remove_bot').then((res) => {
          if (!res?.ok && res?.error) get().showToast(String(res.error), 'error');
        });
        return;
      }
      get().socket?.emit('room:remove_bot', {}, (res: { ok: boolean; error?: string }) => {
        if (!res?.ok && res?.error) get().showToast(res.error, 'error');
      });
    },

    startGame: () => {
      if (get().transportMode === 'p2p') {
        void getP2P().sendRequest('room:start').then((res) => {
          if (!res?.ok && res?.error) get().showToast(String(res.error), 'error');
        });
        return;
      }
      get().socket?.emit('room:start', {}, (res: { ok: boolean; error?: string }) => {
        if (!res?.ok && res?.error) get().showToast(res.error, 'error');
      });
    },

    restartToLobby: () => {
      if (get().transportMode === 'p2p') {
        void getP2P().sendRequest('room:restart').then((res) => {
          if (!res?.ok && res?.error) get().showToast(String(res.error), 'error');
        });
        return;
      }
      get().socket?.emit('room:restart', {}, (res: { ok: boolean; error?: string }) => {
        if (!res?.ok && res?.error) get().showToast(res.error, 'error');
      });
    },

    sendAction: async (action) => {
      if (get().transportMode === 'p2p') {
        const res = await getP2P().sendRequest('game:action', action);
        if (!res?.ok) {
          get().showToast(String(res?.error ?? '操作失败'), 'error');
          return false;
        }
        set({
          selectedCardUid: null,
          selectedHiddenAttack: null,
          selectingGoldDare: false,
          selectedDareId: null,
        });
        return true;
      }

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
      if (get().transportMode === 'p2p') {
        const res = await getP2P().sendRequest('chat:send', { text });
        if (!res?.ok) {
          get().showToast(String(res?.error ?? '发送失败'), 'error');
          return false;
        }
        return true;
      }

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

    fetchHistory: async () => {
      if (get().transportMode === 'p2p') {
        const data = (await getP2P().sendRequest('room:history')) as {
          logs?: GameLogEntry[];
          chat?: ChatMessage[];
        } | null;
        if (!data?.logs || !data?.chat) return null;
        return { logs: data.logs, chat: data.chat };
      }

      const socket = get().socket;
      if (!socket) return null;
      return new Promise((resolve) => {
        socket
          .timeout(5000)
          .emit(
            'room:history',
            {},
            (err: Error | null, data: { logs: GameLogEntry[]; chat: ChatMessage[] } | null) => {
              if (err || !data) resolve(null);
              else resolve(data);
            },
          );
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
      set((s) => {
        const next = { ...s.playerNotes, [playerId]: note };
        if (s.view?.roomCode) saveNotes(s.view.roomCode, next);
        return { playerNotes: next };
      }),
    toggleCoach: () => set((s) => ({ showCoach: !s.showCoach })),
    setShowGuideModal: (v) => set({ showGuideModal: v }),
  };
});
