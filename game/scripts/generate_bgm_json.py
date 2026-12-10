#!/usr/bin/env python3
"""Generate a game's bgm.json from audio files in its bgm directory."""

from __future__ import annotations

import argparse
import json
import re
import sys
import tempfile
from pathlib import Path
from typing import Any
from urllib.parse import quote, unquote, urlsplit

GAME_ROOT = Path(__file__).resolve().parent.parent
BASE_URL = "https://www.xuehua-media.cc.cd/"
DEFAULT_UNCLASSIFIED_COVER = (
    "https://norespond.github.io/picx-images-hosting/cover/EV074.4n82bulpg6.jpg"
)
GAME_ID_PATTERN = re.compile(r"\A[a-zA-Z0-9_-]+\Z")
# The Worker maps a single URL filename to music/<filename> in R2.
# Keep this list aligned with the deployed Worker and the bucket contents.
AUDIO_EXTENSIONS = {".mp3"}


def load_existing_json(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {"cover": "", "tracks": []}
    with path.open("r", encoding="utf-8-sig") as source:
        contents = source.read()
    if not contents.strip():
        return {"cover": "", "tracks": []}
    try:
        payload = json.loads(contents)
    except json.JSONDecodeError as error:
        raise ValueError(f"Invalid JSON in {path}: {error}") from error
    if not isinstance(payload, dict):
        raise ValueError(f"The top-level JSON value in {path} must be an object")
    tracks = payload.get("tracks", [])
    if not isinstance(tracks, list) or any(not isinstance(track, dict) for track in tracks):
        raise ValueError(f"The tracks field in {path} must be an array of objects")
    albums = payload.get("albums", [])
    if not isinstance(albums, list) or any(not isinstance(album, dict) for album in albums):
        raise ValueError(f"The albums field in {path} must be an array of objects")
    return payload


def load_directory_cover(bgm_dir: Path) -> str | None:
    path = bgm_dir / "cover.json"
    if not path.exists():
        return None
    try:
        with path.open("r", encoding="utf-8-sig") as source:
            payload = json.load(source)
    except json.JSONDecodeError as error:
        raise ValueError(f"Invalid JSON in {path}: {error}") from error
    if not isinstance(payload, dict):
        raise ValueError(f"The top-level JSON value in {path} must be an object")
    cover = payload.get("cover")
    if not isinstance(cover, str) or not cover.strip():
        raise ValueError(f"The cover field in {path} must be a non-empty string")
    return cover.strip()


def load_collection_album_covers(game_dir: Path) -> dict[str, str]:
    path = game_dir / "cover.json"
    if not path.exists():
        return {}
    try:
        with path.open("r", encoding="utf-8-sig") as source:
            payload = json.load(source)
    except json.JSONDecodeError as error:
        raise ValueError(f"Invalid JSON in {path}: {error}") from error
    if not isinstance(payload, dict):
        raise ValueError(f"The top-level JSON value in {path} must be an object")
    albums = payload.get("albums", [])
    if not isinstance(albums, list) or any(not isinstance(album, dict) for album in albums):
        raise ValueError(f"The albums field in {path} must be an array of objects")
    return album_cover_map({"albums": albums})


def audio_files_in(bgm_dir: Path) -> list[Path]:
    audio_files = sorted(
        (
            path for path in bgm_dir.rglob("*")
            if path.is_file() and path.suffix.lower() in AUDIO_EXTENSIONS
        ),
        key=lambda path: (path.relative_to(bgm_dir).as_posix().casefold(), path.name),
    )

    # The remote Worker accepts one filename, not a relative path. Two local
    # albums with the same basename would therefore resolve to the same R2 key.
    names: dict[str, Path] = {}
    for path in audio_files:
        filename = path.name
        if ".." in filename:
            raise ValueError(
                f"Audio filename is incompatible with the Worker path rules: {path}"
            )
        previous = names.get(filename.casefold())
        if previous is not None:
            raise ValueError(
                "Duplicate audio filename; the Worker URL uses filenames only: "
                f"{previous} and {path}"
            )
        names[filename.casefold()] = path

    return audio_files


def album_cover_map(existing: dict[str, Any]) -> dict[str, str]:
    covers: dict[str, str] = {}
    for album in existing.get("albums", []):
        directory = album.get("directory")
        cover = album.get("cover")
        if isinstance(directory, str) and isinstance(cover, str) and cover.strip():
            covers[directory.casefold()] = cover.strip()
    return covers


def cover_for_file(audio_file: Path, bgm_dir: Path, covers: dict[str, str]) -> str:
    relative = audio_file.relative_to(bgm_dir)
    if len(relative.parts) > 1:
        return covers.get(relative.parts[0].casefold(), "")
    return ""


def source_filename(src: str) -> str:
    return unquote(urlsplit(src.strip()).path.rsplit("/", 1)[-1]).casefold()


def build_payload(
    bgm_dir: Path,
    existing: dict[str, Any],
    game_id: str,
) -> tuple[dict[str, Any], int]:
    audio_files = audio_files_in(bgm_dir)
    if not audio_files and game_id != "000":
        raise ValueError(f"No supported audio files found in {bgm_dir}")

    directory_cover = load_directory_cover(bgm_dir) if game_id != "000" else None
    tracks = [dict(track) for track in existing.get("tracks", [])]
    indexes_by_name: dict[str, int] = {}
    indexes_by_filename: dict[str, int] = {}
    for index, track in enumerate(tracks):
        name = track.get("name") or track.get("title")
        if isinstance(name, str) and name.strip():
            indexes_by_name.setdefault(name.strip().casefold(), index)
        src = track.get("src") or track.get("audio")
        if isinstance(src, str) and src.strip():
            indexes_by_filename.setdefault(source_filename(src), index)

    covers = album_cover_map(existing)
    if game_id == "000":
        covers.update(load_collection_album_covers(bgm_dir.parent))
    if game_id == "000":
        for track in tracks:
            if not isinstance(track.get("cover"), str) or not track["cover"].strip():
                track["cover"] = DEFAULT_UNCLASSIFIED_COVER

    added_tracks = 0
    for audio_file in audio_files:
        relative = audio_file.relative_to(bgm_dir)
        name = audio_file.stem
        src = BASE_URL + quote(audio_file.name, safe="")
        cover = cover_for_file(audio_file, bgm_dir, covers)
        index = indexes_by_filename.get(audio_file.name.casefold())
        if index is None:
            index = indexes_by_name.get(name.casefold())

        if index is None:
            if game_id == "000":
                new_track = {"name": name}
                if len(relative.parts) > 1:
                    new_track["album"] = relative.parts[0]
                new_track["cover"] = cover or DEFAULT_UNCLASSIFIED_COVER
                new_track["src"] = src
            else:
                new_track = {"name": name, "src": src}
                if cover:
                    new_track["cover"] = cover
            tracks.append(new_track)
            added_tracks += 1
        else:
            tracks[index]["name"] = name
            tracks[index]["src"] = src
            if game_id == "000" and len(relative.parts) > 1:
                tracks[index]["album"] = relative.parts[0]
            if cover:
                tracks[index]["cover"] = cover
            elif game_id == "000" and (
                not isinstance(tracks[index].get("cover"), str)
                or not tracks[index]["cover"].strip()
            ):
                tracks[index]["cover"] = DEFAULT_UNCLASSIFIED_COVER

    payload = dict(existing)
    payload["tracks"] = tracks
    if directory_cover:
        payload["cover"] = directory_cover
    return payload, added_tracks


def write_json(path: Path, payload: dict[str, Any]) -> None:
    temporary_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", encoding="utf-8", newline="\n", dir=path.parent,
            prefix=".bgm.", suffix=".tmp", delete=False,
        ) as destination:
            temporary_path = Path(destination.name)
            json.dump(payload, destination, ensure_ascii=False, indent=2)
            destination.write("\n")
        temporary_path.replace(path)
    finally:
        if temporary_path is not None and temporary_path.exists():
            temporary_path.unlink()


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(
        description="Generate bgm.json from audio files in game/<id>/bgm"
    )
    parser.add_argument("--game", required=True, help="Game directory ID, such as 025")
    parser.add_argument(
        "--write", action="store_true",
        help="Write bgm.json; without this flag, only preview the result",
    )
    args = parser.parse_args()
    if not GAME_ID_PATTERN.fullmatch(args.game):
        parser.error("Game ID contains invalid characters")

    bgm_dir = GAME_ROOT / args.game / "bgm"
    if not bgm_dir.is_dir():
        parser.error(f"Audio directory not found: {bgm_dir}")
    json_path = bgm_dir / "bgm.json"
    try:
        existing = load_existing_json(json_path)
        payload, added_tracks = build_payload(bgm_dir, existing, args.game)
    except (OSError, ValueError) as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1

    if args.write:
        try:
            write_json(json_path, payload)
        except OSError as error:
            print(f"Write failed: {error}", file=sys.stderr)
            return 1
        print(f"Updated {json_path} ({len(payload['tracks'])} tracks; {added_tracks} added)")
    else:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
        print(f"\nPreview only: {json_path} was not changed.", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
