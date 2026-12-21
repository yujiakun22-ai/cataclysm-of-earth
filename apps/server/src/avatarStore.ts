import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const MAX_AVATAR_BYTES = 48 * 1024;
const MIN_AVATAR_BYTES = 32;
const MAX_PROFILE_ENTRIES = 500;
const MAX_AVATAR_FILES = 600;
const FILENAME_RE = /^[a-f0-9]{16,64}\.(webp|png|jpg)$/;
const DATA_URL_RE = /^data:image\/(webp|png|jpeg);base64,([A-Za-z0-9+/=]+)$/;

const EXT_CONTENT_TYPES: Record<string, string> = {
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
};

interface ProfileEntry {
  avatarFile: string;
  updatedAt: number;
}

type ProfileIndex = Record<string, ProfileEntry>;

function normalizeProfileKey(playerName: string): string {
  return playerName.trim().toLowerCase();
}

export function resolveAvatarDir(overrideDir?: string): string | null {
  if (overrideDir) return path.resolve(overrideDir);
  if (process.env.AVATAR_DIR) return path.resolve(process.env.AVATAR_DIR);
  if (process.env.VITEST) return null;
  return path.resolve(process.cwd(), '../../data/avatars');
}

function hasValidMagicBytes(buf: Buffer, mimeSubtype: 'webp' | 'png' | 'jpeg'): boolean {
  if (buf.length < 12) return false;
  if (mimeSubtype === 'png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mimeSubtype === 'jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  // WebP: "RIFF" <4 bytes size> "WEBP"
  return (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  );
}

export function validateAndDecodeAvatarDataUrl(dataUrl: string): {
  ok: true;
  buffer: Buffer;
  ext: 'webp' | 'png' | 'jpg';
  contentType: string;
  hash: string;
} | { ok: false; error: string } {
  const match = DATA_URL_RE.exec(dataUrl.trim());
  if (!match) {
    return { ok: false, error: '仅支持 JPG / PNG / WebP 格式的头像图片' };
  }
  const subtype = match[1] as 'webp' | 'png' | 'jpeg';
  const base64Body = match[2];
  if (base64Body.length > Math.ceil((MAX_AVATAR_BYTES * 4) / 3) + 16) {
    return { ok: false, error: '压缩后头像体积不能超过 48 KB' };
  }
  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length < MIN_AVATAR_BYTES || buffer.length > MAX_AVATAR_BYTES) {
    return { ok: false, error: '头像图片体积异常，请重新选择图片' };
  }
  if (!hasValidMagicBytes(buffer, subtype)) {
    return { ok: false, error: '头像图片文件头校验失败，请重新上传标准图片' };
  }
  const ext: 'webp' | 'png' | 'jpg' = subtype === 'jpeg' ? 'jpg' : subtype;
  const hash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 24);
  return {
    ok: true,
    buffer,
    ext,
    contentType: EXT_CONTENT_TYPES[ext],
    hash,
  };
}

function loadProfileIndex(dir: string): ProfileIndex {
  const indexPath = path.join(dir, 'profiles.json');
  try {
    if (!fs.existsSync(indexPath)) return {};
    const raw = fs.readFileSync(indexPath, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as ProfileIndex;
  } catch {
    return {};
  }
}

function saveProfileIndex(dir: string, index: ProfileIndex): void {
  const entries = Object.entries(index);
  if (entries.length > MAX_PROFILE_ENTRIES) {
    entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt);
    const trimmed: ProfileIndex = {};
    for (const [k, v] of entries.slice(0, MAX_PROFILE_ENTRIES)) {
      trimmed[k] = v;
    }
    index = trimmed;
  }
  const indexPath = path.join(dir, 'profiles.json');
  const tmpPath = `${indexPath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(index, null, 2), 'utf8');
  fs.renameSync(tmpPath, indexPath);
}

function pruneUnreferencedAvatarFiles(dir: string, index: ProfileIndex): void {
  try {
    const referenced = new Set(Object.values(index).map((e) => e.avatarFile));
    const files = fs
      .readdirSync(dir)
      .filter((name) => FILENAME_RE.test(name))
      .map((name) => ({ name, mtimeMs: fs.statSync(path.join(dir, name)).mtimeMs }))
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    if (files.length <= MAX_AVATAR_FILES) return;
    for (const item of files.slice(MAX_AVATAR_FILES)) {
      if (!referenced.has(item.name)) {
        fs.rmSync(path.join(dir, item.name), { force: true });
      }
    }
  } catch {
    // Best-effort cleanup
  }
}

export function saveAvatarFile(
  dataUrl: string,
  playerName?: string,
  overrideDir?: string,
): { ok: true; avatarUrl: string; filename: string } | { ok: false; error: string } {
  const decoded = validateAndDecodeAvatarDataUrl(dataUrl);
  if (!decoded.ok) return decoded;

  const dir = resolveAvatarDir(overrideDir);
  if (!dir) {
    return { ok: false, error: '当前运行环境未启用服务端头像存储' };
  }

  try {
    fs.mkdirSync(dir, { recursive: true });
    const filename = `${decoded.hash}.${decoded.ext}`;
    const filePath = path.join(dir, filename);
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, decoded.buffer);
    }

    const index = loadProfileIndex(dir);
    const cleanName = playerName?.trim();
    if (cleanName && cleanName.length <= 16) {
      index[normalizeProfileKey(cleanName)] = {
        avatarFile: filename,
        updatedAt: Date.now(),
      };
      saveProfileIndex(dir, index);
    }
    pruneUnreferencedAvatarFiles(dir, index);

    return {
      ok: true,
      avatarUrl: `/api/avatars/${filename}`,
      filename,
    };
  } catch {
    return { ok: false, error: '服务端保存头像失败，请稍后重试' };
  }
}

export function getProfileAvatar(playerName: string, overrideDir?: string): string | null {
  const cleanName = playerName.trim();
  if (!cleanName || cleanName.length > 16) return null;
  const dir = resolveAvatarDir(overrideDir);
  if (!dir) return null;
  try {
    const index = loadProfileIndex(dir);
    const entry = index[normalizeProfileKey(cleanName)];
    if (!entry || !FILENAME_RE.test(entry.avatarFile)) return null;
    const filePath = path.join(dir, entry.avatarFile);
    if (!fs.existsSync(filePath)) return null;
    return `/api/avatars/${entry.avatarFile}`;
  } catch {
    return null;
  }
}

export function clearProfileAvatar(playerName: string, overrideDir?: string): boolean {
  const cleanName = playerName.trim();
  if (!cleanName || cleanName.length > 16) return false;
  const dir = resolveAvatarDir(overrideDir);
  if (!dir) return false;
  try {
    const index = loadProfileIndex(dir);
    const key = normalizeProfileKey(cleanName);
    if (key in index) {
      delete index[key];
      saveProfileIndex(dir, index);
    }
    return true;
  } catch {
    return false;
  }
}

export function readAvatarFile(
  filename: string,
  overrideDir?: string,
): { buffer: Buffer; contentType: string } | null {
  if (!FILENAME_RE.test(filename)) return null;
  const dir = resolveAvatarDir(overrideDir);
  if (!dir) return null;
  const target = path.resolve(dir, filename);
  if (!target.startsWith(dir + path.sep)) return null;
  try {
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) return null;
    const ext = filename.split('.').pop() ?? 'webp';
    return {
      buffer: fs.readFileSync(target),
      contentType: EXT_CONTENT_TYPES[ext] ?? 'application/octet-stream',
    };
  } catch {
    return null;
  }
}
