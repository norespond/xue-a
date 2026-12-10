import type { APIRoute } from 'astro';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { gameRoot } from '../../lib/game-data';

export const prerender = false;

const MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

const notFound = () => new Response('Not Found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function parseRange(header: string, size: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;

  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return null;

  let start: number;
  let end: number;

  if (!rawStart) {
    const suffix = Number(rawEnd);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    start = Math.max(size - suffix, 0);
    end = size - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd ? Number(rawEnd) : size - 1;
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) return null;

  return { start, end: Math.min(end, size - 1) };
}

export const GET: APIRoute = async ({ params, request }) => {
  const parts = (params.path ?? '').split('/').filter(Boolean).map(decodeSegment);
  if (parts.length < 2) return notFound();

  const [gameId, ...relative] = parts;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(gameId)) return notFound();

  const base = path.resolve(gameRoot, gameId);
  const target = path.resolve(base, ...relative);
  if (target !== base && !target.startsWith(`${base}${path.sep}`)) return notFound();

  const extension = path.extname(target).toLowerCase();
  const contentType = MIME[extension];
  if (!contentType) return notFound();

  let info;
  try {
    info = await stat(target);
  } catch {
    return notFound();
  }
  if (!info.isFile()) return notFound();

  const etag = `W/"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
  const commonHeaders: Record<string, string> = {
    'content-type': contentType,
    'cache-control': 'public, max-age=86400',
    'last-modified': info.mtime.toUTCString(),
    etag,
    'accept-ranges': 'bytes',
  };

  if (request.headers.get('if-none-match') === etag) {
    return new Response(null, { status: 304, headers: commonHeaders });
  }

  const rangeHeader = request.headers.get('range');
  if (rangeHeader) {
    const range = parseRange(rangeHeader, info.size);
    if (!range) {
      return new Response('Range Not Satisfiable', {
        status: 416,
        headers: { ...commonHeaders, 'content-range': `bytes */${info.size}` },
      });
    }

    const data = await readFile(target);
    const chunk = data.subarray(range.start, range.end + 1);

    return new Response(new Uint8Array(chunk), {
      status: 206,
      headers: {
        ...commonHeaders,
        'content-range': `bytes ${range.start}-${range.end}/${info.size}`,
        'content-length': String(chunk.length),
      },
    });
  }

  const data = await readFile(target);
  return new Response(new Uint8Array(data), {
    headers: { ...commonHeaders, 'content-length': String(data.length) },
  });
};
