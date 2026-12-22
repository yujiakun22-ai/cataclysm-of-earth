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
  it('boots solo onboarding lessons into opening taboo setup and enters Round 1 upon keyword submission', () => {
    const solo = BrowserHostCoordinator.createSolo('SOLO01', '展博新手', 1, seededRng(11));
    const setupSnaps = solo.buildSnapshots();
    expect(setupSnaps).toHaveLength(1);
    expect(setupSnaps[0].targetConnId).toBe('HOST');
    expect(setupSnaps[0].view.phase).toBe('SETUP_DEAL');
    expect(setupSnaps[0].view.me?.canSubmitTabooKeyword).toBe(true);
    // Reject <3 char keyword
    expect(
      solo.handlePeerRequest('HOST', 'game:action', {
        type: 'SUBMIT_TABOO_KEYWORD',
        keyword: '哈哈',
      }).response?.ok,
    ).toBe(false);
    // Submit valid >=3 char keyword -> enters DAY_TURN_MAIN immediately
    expect(
      solo.handlePeerRequest('HOST', 'game:action', {
        type: 'SUBMIT_TABOO_KEYWORD',
        keyword: '不要打我',
      }).response?.ok,
    ).toBe(true);

    const snaps = solo.buildSnapshots();
    expect(snaps[0].view.phase).toBe('DAY_TURN_MAIN');
    expect(snaps[0].view.activeTabooKeywordCount).toBe(4);
    expect(snaps[0].view.me?.myTabooKeyword).toBe('不要打我');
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

    // Guest readies up, Host fills bots & starts -> enters SETUP_DEAL for secret taboo keywords
    expect(coord.handlePeerRequest('conn_guest_1', 'room:ready').response?.ok).toBe(true);
    expect(coord.handlePeerRequest('HOST', 'room:fill_bots').response?.ok).toBe(true);
    expect(coord.handlePeerRequest('HOST', 'room:start').response?.ok).toBe(true);
    expect(coord.engine.state.phase).toBe('SETUP_DEAL');

    // Host and Guest each secretly submit a >=3-char taboo keyword
    expect(
      coord.handlePeerRequest('HOST', 'game:action', {
        type: 'SUBMIT_TABOO_KEYWORD',
        keyword: '绝对别打我',
      }).response?.ok,
    ).toBe(true);
    expect(coord.engine.state.phase).toBe('SETUP_DEAL');
    expect(
      coord.handlePeerRequest('conn_guest_1', 'game:action', {
        type: 'SUBMIT_TABOO_KEYWORD',
        keyword: '神秘香蕉皮',
      }).response?.ok,
    ).toBe(true);
    expect(coord.engine.state.phase).toBe('DAY_TURN_MAIN');

    // Anti-cheat isolation across Host & Guest snapshots (including secret taboo keywords!)
    const snaps = coord.buildSnapshots();
    const hostView = snaps.find((s) => s.targetConnId === 'HOST')!.view;
    const guestView = snaps.find((s) => s.targetConnId === 'conn_guest_1')!.view;

    expect(hostView.me?.myTabooKeyword).toBe('绝对别打我');
    expect(guestView.me?.myTabooKeyword).toBe('神秘香蕉皮');
    expect(JSON.stringify(hostView)).not.toContain('神秘香蕉皮');
    expect(JSON.stringify(guestView)).not.toContain('绝对别打我');
    expect(hostView.activeTabooKeywordCount).toBe(6);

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

  it('syncs custom data-URL avatars across P2P host and guests and supports live room:avatar updates', () => {
    const sampleDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8XQAAAAASUVORK5CYII=';
    const coord = new BrowserHostCoordinator('P2PAV1', '房主', seededRng(88), {}, sampleDataUrl);

    const joinRes = coord.handlePeerRequest('conn_g1', 'room:join', {
      roomCode: 'P2PAV1',
      playerName: '好友A',
      avatarUrl: sampleDataUrl,
    });
    expect(joinRes.response?.ok).toBe(true);

    const snaps = coord.buildSnapshots();
    const guestView = snaps.find((s) => s.targetConnId === 'conn_g1')!.view;
    expect(guestView.players[0].avatarUrl).toBe(sampleDataUrl);
    expect(guestView.players[1].avatarUrl).toBe(sampleDataUrl);

    // Reject invalid SVG avatar URL
    const badRes = coord.handlePeerRequest('conn_g1', 'room:avatar', {
      avatarUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    });
    expect(badRes.response?.ok).toBe(false);

    // Clear guest avatar live
    const clearRes = coord.handlePeerRequest('conn_g1', 'room:avatar', { avatarUrl: null });
    expect(clearRes.response?.ok).toBe(true);
    expect(clearRes.changed).toBe(true);
    const afterClear = coord.buildSnapshots().find((s) => s.targetConnId === 'HOST')!.view;
    expect(afterClear.players[1].avatarUrl).toBeUndefined();
  });

  it('forwards Phase 2 turnTimeoutSec config, roleComposition, and sandbox jump/role actions via P2P host', () => {
    const coord = new BrowserHostCoordinator('P2PP2X', '房主', seededRng(99));
    expect(
      coord.handlePeerRequest('HOST', 'room:config', {
        maxPlayers: 8,
        enableSandbox: true,
        turnTimeoutSec: 45,
      }).response?.ok,
    ).toBe(true);
    expect(coord.handlePeerRequest('HOST', 'room:fill_bots').response?.ok).toBe(true);
    expect(coord.handlePeerRequest('HOST', 'room:start').response?.ok).toBe(true);
    expect(
      coord.handlePeerRequest('HOST', 'game:action', {
        type: 'SUBMIT_TABOO_KEYWORD',
        keyword: '沙盒测试词',
      }).response?.ok,
    ).toBe(true);

    const view = coord.buildSnapshots()[0].view;
    expect(view.config.turnTimeoutSec).toBe(45);
    expect(view.phaseTimeoutSec).toBe(45);
    expect(view.phaseDeadlineMs).not.toBeNull();
    // 8-player role pool has 2 assassins!
    const assassinComp = view.roleComposition.find((c) => c.roleId === 'assassin');
    expect(assassinComp?.count).toBe(2);

    // Sandbox jump & role switch through P2P protocol
    expect(
      coord.handlePeerRequest('HOST', 'game:action', {
        type: 'SANDBOX_JUMP_TILE',
        tileIndex: 20,
      }).response?.ok,
    ).toBe(true);
    expect(
      coord.handlePeerRequest('HOST', 'game:action', {
        type: 'SANDBOX_SWITCH_ROLE',
        roleId: 'thief',
      }).response?.ok,
    ).toBe(true);
    const updated = coord.buildSnapshots()[0].view;
    expect(updated.players[0].position).toBe(20);
    expect(updated.me?.roleId).toBe('thief');
  });
});
