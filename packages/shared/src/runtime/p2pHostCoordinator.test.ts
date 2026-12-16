import { describe, expect, it } from 'vitest';
import { BrowserHostCoordinator } from './p2pHostCoordinator.js';

function seededRng(seed = 2026): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe('BrowserHostCoordinator (GitHub Pages Local + WebRTC P2P Host)', () => {
  it('boots solo onboarding lessons immediately in-browser without any backend', () => {
    const solo = BrowserHostCoordinator.createSolo('SOLO01', '展博新手', 1, seededRng(11));
    const snaps = solo.buildSnapshots();
    expect(snaps).toHaveLength(1);
    expect(snaps[0].targetConnId).toBe('HOST');
    expect(snaps[0].view.phase).toBe('DAY_TURN_MAIN');
    expect(snaps[0].view.config.tutorialLesson).toBe(1);
    expect(snaps[0].view.config.goalTileIndex).toBe(19);
    expect(snaps[0].view.me?.hand).toHaveLength(4);
  });

  it('routes P2P guest join, isolates anti-cheat views, handles actions, disconnect, reconnect, and history', () => {
    const coord = new BrowserHostCoordinator('P2P888', '房主', seededRng(77));

    // Guest joins via P2P DataChannel
    const joinRes = coord.handlePeerRequest('conn_guest_1', 'room:join', {
      roomCode: 'P2P888',
      playerName: '远端好友',
    });
    expect(joinRes.changed).toBe(true);
    expect(joinRes.response?.ok).toBe(true);
    const guestId = joinRes.response?.playerId as string;
    const guestToken = joinRes.response?.reconnectToken as string;

    // Guest readies up, Host fills bots & starts
    expect(coord.handlePeerRequest('conn_guest_1', 'room:ready').response?.ok).toBe(true);
    expect(coord.handlePeerRequest('HOST', 'room:fill_bots').response?.ok).toBe(true);
    expect(coord.handlePeerRequest('HOST', 'room:start').response?.ok).toBe(true);

    // Anti-cheat isolation across Host & Guest snapshots
    const snaps = coord.buildSnapshots();
    const hostView = snaps.find((s) => s.targetConnId === 'HOST')!.view;
    const guestView = snaps.find((s) => s.targetConnId === 'conn_guest_1')!.view;

    expect(hostView.me?.playerId).toBe(coord.hostPlayerId);
    expect(guestView.me?.playerId).toBe(guestId);
    expect(hostView.me?.hand[0].uid).not.toBe(guestView.me?.hand[0].uid);
    // Guest cannot see Host's exact hp or exact gold!
    const hostPubSeenByGuest = guestView.players.find((p) => p.id === coord.hostPlayerId)!;
    expect(hostPubSeenByGuest).not.toHaveProperty('hp');
    expect(hostPubSeenByGuest.gold).toBe(0);
    expect(hostPubSeenByGuest.health).toBe('健康');

    // Guest sends chat & fetches history
    expect(coord.handlePeerRequest('conn_guest_1', 'chat:send', { text: '开黑啦！' }).response?.ok).toBe(true);
    const hist = coord.handlePeerRequest('conn_guest_1', 'room:history').response as {
      logs: unknown[];
      chat: Array<{ text: string }>;
    };
    expect(hist.chat.some((c) => c.text === '开黑啦！')).toBe(true);

    // Guest disconnects and reconnects on a new WebRTC connection using reconnectToken
    expect(coord.handlePeerDisconnect('conn_guest_1')).toBe(true);
    const rejoin = coord.handlePeerRequest('conn_guest_2', 'room:join', {
      roomCode: 'P2P888',
      playerName: '远端好友',
      reconnectToken: guestToken,
    });
    expect(rejoin.response?.ok).toBe(true);
    expect(rejoin.response?.playerId).toBe(guestId);
    const afterRejoinSnap = coord.buildSnapshots().find((s) => s.targetConnId === 'conn_guest_2')!.view;
    expect(afterRejoinSnap.me?.roleId).toBe(guestView.me?.roleId);
  });
});
