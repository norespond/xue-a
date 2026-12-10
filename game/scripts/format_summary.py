#!/usr/bin/env python3
"""Convert '+' paragraph separators in a game's summary into line breaks."""

from __future__ import annotations

import argparse
import json
import tempfile
from pathlib import Path


GAME_ROOT = Path(__file__).resolve().parent.parent


def format_summary(summary: str) -> str:
    paragraphs = []
    for paragraph in summary.replace("\r\n", "\n").split("+"):
        paragraph = " ".join(paragraph.split())
        if paragraph:
            paragraphs.append(paragraph)
    return "\n".join(paragraphs)


def write_json(path: Path, payload: dict) -> None:
    temporary_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            newline="\n",
            dir=path.parent,
            prefix=".game.",
            suffix=".tmp",
            delete=False,
        ) as destination:
            temporary_path = Path(destination.name)
            json.dump(payload, destination, ensure_ascii=False, indent=2)
            destination.write("\n")
        temporary_path.replace(path)
    finally:
        if temporary_path is not None and temporary_path.exists():
            temporary_path.unlink()


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Split '+' separators in game.json summary values"
    )
    parser.add_argument("--game", default="024", help="Game directory ID")
    parser.add_argument(
        "--write",
        action="store_true",
        help="Write the formatted summary; otherwise print a preview",
    )
    args = parser.parse_args()

    path = GAME_ROOT / args.game / "game.json"
    with path.open("r", encoding="utf-8-sig") as source:
        payload = json.load(source)
    if not isinstance(payload, dict) or not isinstance(payload.get("summary"), str):
        raise ValueError(f"{path} must contain a string summary field")

    formatted = format_summary(payload["summary"])
    if args.write:
        payload["summary"] = formatted
        write_json(path, payload)
        print(f"Updated {path}")
    else:
        print(formatted)
        print("Preview only: the JSON file was not changed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
