import fs from 'node:fs';
import path from 'node:path';

type LogFields = Record<string, string | number | boolean | undefined>;

const MAX_MATCH_FILES = 50;
const initializedRooms = new Set<string>();

function resolveMatchLogDir(overrideDir?: string): string | null {
  if (overrideDir) return overrideDir;
  if (process.env.VITEST) return null;
  if (process.env.MATCH_LOG_DIR) return path.resolve(process.env.MATCH_LOG_DIR);
  return path.resolve(process.cwd(), '../../data/match-logs');
}

function pruneOldMatchLogs(dir: string): void {
  try {
    const entries = fs
      .readdirSync(dir)
      .filter((name) => name.endsWith('.jsonl'))
      .map((name) => {
        const full = path.join(dir, name);
        return { full, mtimeMs: fs.statSync(full).mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    for (const stale of entries.slice(MAX_MATCH_FILES)) {
      fs.unlinkSync(stale.full);
    }
  } catch {
    // Best-effort log rotation; never crash game loop
  }
}

export function logOps(tag: string, fields: LogFields): void {
  if (process.env.VITEST) return;
  const parts = Object.entries(fields)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}=${v}`);
  console.log(`[${tag}] ${parts.join(' ')}`);
}

export function logMatchAudit(
  roomCode: string,
  tag: string,
  fields: LogFields,
  overrideDir?: string,
): void {
  logOps(tag, { room: roomCode, ...fields });

  const dir = resolveMatchLogDir(overrideDir);
  if (!dir) return;

  try {
    fs.mkdirSync(dir, { recursive: true });
    const safeRoom = roomCode.replace(/[^A-Za-z0-9_-]/g, '_');
    const filePath = path.join(dir, `${safeRoom}.jsonl`);
    const isNewRoomFile = !initializedRooms.has(safeRoom) && !fs.existsSync(filePath);
    const record = JSON.stringify({
      ts: new Date().toISOString(),
      tag,
      room: roomCode,
      ...fields,
    });
    fs.appendFileSync(filePath, `${record}\n`, 'utf8');
    if (isNewRoomFile) {
      initializedRooms.add(safeRoom);
      pruneOldMatchLogs(dir);
    }
  } catch {
    // Never disrupt gameplay if disk write fails
  }
}
