import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  clearProfileAvatar,
  getProfileAvatar,
  readAvatarFile,
  saveAvatarFile,
  validateAndDecodeAvatarDataUrl,
} from './avatarStore.js';

// Valid 1x1 PNG binary (67 bytes)
const VALID_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8XQAAAAASUVORK5CYII=';
const VALID_PNG_DATA_URL = `data:image/png;base64,${VALID_PNG_BASE64}`;

describe('Persistent Avatar Store & Security Validation', () => {
  const tmpDir = path.resolve(process.cwd(), '../../data/test-avatars-unit');

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('rejects SVG, malformed headers, path traversal, and oversized payloads', () => {
    const svg = `data:image/svg+xml;base64,${Buffer.from('<svg onload=alert(1)></svg>').toString('base64')}`;
    expect(validateAndDecodeAvatarDataUrl(svg).ok).toBe(false);

    // Fake PNG header (plain text claimed as PNG)
    const fakePng = `data:image/png;base64,${Buffer.from('not-actually-a-png-file-payload-1234567890').toString('base64')}`;
    expect(validateAndDecodeAvatarDataUrl(fakePng).ok).toBe(false);

    // Oversized buffer (> 48 KB)
    const bigBuf = Buffer.alloc(60 * 1024, 0xaa);
    bigBuf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    expect(validateAndDecodeAvatarDataUrl(`data:image/png;base64,${bigBuf.toString('base64')}`).ok).toBe(false);

    // Path traversal blocked
    expect(readAvatarFile('../profiles.json', tmpDir)).toBeNull();
    expect(readAvatarFile('../../etc/passwd', tmpDir)).toBeNull();
  });

  it('persists avatar files to disk, deduplicates by hash, restores by nickname, and supports clearing', () => {
    const res1 = saveAvatarFile(VALID_PNG_DATA_URL, '黄四', tmpDir);
    expect(res1.ok).toBe(true);
    if (!res1.ok) return;

    expect(res1.avatarUrl).toMatch(/^\/api\/avatars\/[a-f0-9]{24}\.png$/);

    // Deduplication: saving same image again produces the exact same URL
    const res2 = saveAvatarFile(VALID_PNG_DATA_URL, '黄四', tmpDir);
    expect(res2.ok).toBe(true);
    if (res2.ok) expect(res2.avatarUrl).toBe(res1.avatarUrl);

    // Readable from disk
    const loaded = readAvatarFile(res1.filename, tmpDir);
    expect(loaded).not.toBeNull();
    expect(loaded?.contentType).toBe('image/png');
    expect(loaded?.buffer.equals(Buffer.from(VALID_PNG_BASE64, 'base64'))).toBe(true);

    // Persisted profile lookup (case/whitespace normalized)
    expect(getProfileAvatar('  黄四  ', tmpDir)).toBe(res1.avatarUrl);

    // Clear removes profile mapping cleanly
    expect(clearProfileAvatar('黄四', tmpDir)).toBe(true);
    expect(getProfileAvatar('黄四', tmpDir)).toBeNull();
  });
});
