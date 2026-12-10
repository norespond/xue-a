import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

/** 收藏数据目录：优先 GAME_DATA_DIR，否则使用项目根目录下的 game/。 */
const dataRoot = process.env.GAME_DATA_DIR?.trim();
export const gameRoot = (dataRoot ? path.resolve(dataRoot) : path.resolve(process.cwd(), 'game')).replace(/\\/g, '/');

type RawTrack = {
  name?: string;
  title?: string;
  src?: string;
  cover?: string;
  source?: string;
  album?: string;
};

type RawGame = {
  id?: string;
  kind?: string;
  title?: string;
  summary?: string;
  cover?: string;
};

type RawCoverFile = {
  cover?: string;
  albums?: { directory?: string; cover?: string }[];
};

type RawBgm = {
  cover?: string;
  albums?: { directory?: string; cover?: string }[];
  tracks?: RawTrack[];
};

export type Track = {
  name: string;
  src: string;
  cover: string;
  source: string;
  album: string;
  available: boolean;
  pending: boolean;
};

export type GameCard = {
  id: string;
  kind: string;
  title: string;
  summary: string;
  cover: string;
  imageCount: number;
  trackCount: number;
};

export type GameDetail = GameCard & {
  images: string[];
  tracks: Track[];
};

const JSON_CACHE = new Map<string, { mtimeMs: number; value: unknown }>();

function warnBrokenJson(file: string, error: unknown) {
  const reason = error instanceof Error ? error.message : String(error);
  console.warn(`[game-data] 跳过无法解析的文件 ${file}: ${reason}`);
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    const info = await stat(file);
    const cached = JSON_CACHE.get(file);
    if (cached && cached.mtimeMs === info.mtimeMs) return cached.value as T;

    // 部分收藏数据保存时带了 UTF-8 BOM，JSON.parse 会直接拒绝。
    const value = JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, '')) as T;
    JSON_CACHE.set(file, { mtimeMs: info.mtimeMs, value });
    return value;
  } catch (error) {
    JSON_CACHE.delete(file);
    if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') warnBrokenJson(file, error);
    return null;
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function encodeSegment(segment: string): string {
  return encodeURIComponent(decodeSegment(segment));
}

/** 把 game.json 里记录的媒体地址统一成可直接放进 src 的 URL。 */
export function mediaUrl(gameId: string, value: string): string {
  const target = text(value);
  if (!target) return '';
  if (/^(?:https?:)?\/\//i.test(target) || target.startsWith('data:')) return target;

  let relative = target.replace(/^\/+/, '');
  const gamePrefix = `game/${gameId}/`;
  if (relative.toLowerCase().startsWith(gamePrefix.toLowerCase())) {
    relative = relative.slice(gamePrefix.length);
  }

  const encoded = relative
    .split(/[\\/]+/)
    .filter(Boolean)
    .map(encodeSegment)
    .join('/');

  return encoded ? `/media/${encodeSegment(gameId)}/${encoded}` : '';
}

function relativeInsideGame(gameId: string, value: string): string | null {
  let relative = text(value).split('#')[0].split('?')[0].replace(/^\/+/, '');
  if (!relative) return null;

  const gamePrefix = `game/${gameId}/`;
  if (relative.toLowerCase().startsWith(gamePrefix.toLowerCase())) {
    relative = relative.slice(gamePrefix.length);
  }

  const base = path.resolve(gameRoot, gameId);
  const resolved = path.resolve(base, decodeSegment(relative));
  if (resolved !== base && !resolved.startsWith(`${base}${path.sep}`)) return null;

  return path.relative(base, resolved);
}

async function localFileExists(gameId: string, value: string): Promise<boolean> {
  const relative = relativeInsideGame(gameId, value);
  if (!relative) return false;

  try {
    return (await stat(path.join(gameRoot, gameId, relative))).isFile();
  } catch {
    return false;
  }
}

async function resolveTrack(
  gameId: string,
  raw: RawTrack,
  albumCovers: Map<string, string>,
  fallbackCover: string,
): Promise<Track> {
  const name = text(raw.name) || text(raw.title) || '未命名曲目';
  const album = text(raw.album);
  const coverRaw = text(raw.cover) || (album ? albumCovers.get(album) ?? '' : '') || fallbackCover;
  const base = { name, cover: mediaUrl(gameId, coverRaw), source: text(raw.source) || album, album };
  const srcRaw = text(raw.src);

  if (!srcRaw) return { ...base, src: '', available: false, pending: true };
  if (/^https?:\/\//i.test(srcRaw)) return { ...base, src: srcRaw, available: true, pending: false };

  return {
    ...base,
    src: mediaUrl(gameId, srcRaw),
    available: await localFileExists(gameId, srcRaw),
    pending: false,
  };
}

async function readCoverFile(gameId: string): Promise<RawCoverFile | null> {
  return readJson<RawCoverFile>(path.join(gameRoot, gameId, 'cover.json'));
}

async function readAlbumCovers(gameId: string, bgm: RawBgm | null, coverFile: RawCoverFile | null): Promise<Map<string, string>> {
  const covers = new Map<string, string>();

  for (const album of [...(coverFile?.albums ?? []), ...(bgm?.albums ?? [])]) {
    const directory = text(album?.directory);
    const cover = text(album?.cover);
    if (directory && cover) covers.set(directory, cover);
  }

  return covers;
}

function sortGames(games: GameCard[]): GameCard[] {
  return games.sort((a, b) => {
    if (a.id === '000') return b.id === '000' ? 0 : -1;
    if (b.id === '000') return 1;

    const left = Number(a.id);
    const right = Number(b.id);
    if (Number.isFinite(left) && Number.isFinite(right) && left !== right) return right - left;

    return a.id.localeCompare(b.id);
  });
}

export async function listGames(): Promise<GameCard[]> {
  let entries;

  try {
    entries = await readdir(gameRoot, { withFileTypes: true });
  } catch (error) {
    console.warn(`[game-data] 无法读取 GAME_DATA_DIR (${gameRoot}):`, error instanceof Error ? error.message : error);
    return [];
  }

  const games = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory())
      .map(async (entry): Promise<GameCard | null> => {
        const id = entry.name;
        const game = await readJson<RawGame>(path.join(gameRoot, id, 'game.json'));
        if (!game || typeof game !== 'object' || Array.isArray(game)) return null;

        const [cg, bgm] = await Promise.all([
          readJson<{ images?: unknown[] }>(path.join(gameRoot, id, 'cg', 'cg.json')),
          readJson<RawBgm>(path.join(gameRoot, id, 'bgm', 'bgm.json')),
        ]);

        return {
          id,
          kind: text(game.kind) || 'game',
          title: text(game.title) || `收藏 ${id}`,
          summary: typeof game.summary === 'string' ? game.summary.trim() : '',
          cover: mediaUrl(id, text(game.cover)),
          imageCount: Array.isArray(cg?.images) ? cg.images.filter((image) => text(image)).length : 0,
          trackCount: Array.isArray(bgm?.tracks) ? bgm.tracks.filter((track) => track && typeof track === 'object').length : 0,
        };
      }),
  );

  return sortGames(games.filter((game): game is GameCard => game !== null));
}

export async function getGame(id: string): Promise<GameDetail | null> {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;

  const dir = path.join(gameRoot, id);
  const game = await readJson<RawGame>(path.join(dir, 'game.json'));
  if (!game || typeof game !== 'object' || Array.isArray(game)) return null;

  const [cg, bgm, coverFile] = await Promise.all([
    readJson<{ images?: unknown[] }>(path.join(dir, 'cg', 'cg.json')),
    readJson<RawBgm>(path.join(dir, 'bgm', 'bgm.json')),
    readCoverFile(id),
  ]);

  const coverRaw = text(game.cover);
  const albumCovers = await readAlbumCovers(id, bgm, coverFile);
  const bgmCover = text(bgm?.cover) || text(coverFile?.cover);

  const images = (Array.isArray(cg?.images) ? cg.images : [])
    .map((image) => mediaUrl(id, text(image)))
    .filter(Boolean);

  const tracks = await Promise.all(
    (Array.isArray(bgm?.tracks) ? bgm.tracks : [])
      .filter((track) => track && typeof track === 'object')
      .map((track) => resolveTrack(id, track, albumCovers, bgmCover || coverRaw)),
  );

  return {
    id,
    kind: text(game.kind) || 'game',
    title: text(game.title) || `收藏 ${id}`,
    summary: typeof game.summary === 'string' ? game.summary.trim() : '',
    cover: mediaUrl(id, coverRaw),
    imageCount: images.length,
    trackCount: tracks.length,
    images,
    tracks,
  };
}
