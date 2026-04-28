from __future__ import annotations

import csv
import json
from collections import defaultdict, deque
from pathlib import Path
import sys


ROOT = Path(__file__).resolve().parent
DATABASE_DIR = ROOT.parent

if str(DATABASE_DIR) not in sys.path:
    sys.path.insert(0, str(DATABASE_DIR))

import parse_text_markup as parser


OUTPUT_FILE = ROOT / "poems_dataset.json"
CSV_FILE = DATABASE_DIR / "parsed_texts.csv"


def read_rows(csv_file: Path) -> list[dict[str, str]]:
    with csv_file.open("r", encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def normalize(value: str | None) -> str:
    return (value or "").strip().casefold()


def load_parsed_entries() -> tuple[dict[tuple[str, ...], deque], dict[tuple[str, ...], deque]]:
    exact_index: dict[tuple[str, ...], deque] = defaultdict(deque)
    fallback_index: dict[tuple[str, ...], deque] = defaultdict(deque)

    txt_files = sorted(path for path in DATABASE_DIR.glob("*.txt") if path.is_file())
    for txt_file in txt_files:
        for entry in parser.parse_file(txt_file):
            exact_key = (
                normalize(entry.t_name),
                normalize(entry.toc),
                normalize(entry.tcat),
                txt_file.name.casefold(),
            )
            fallback_key = (
                normalize(entry.toc),
                normalize(entry.tcat),
                txt_file.name.casefold(),
            )
            exact_index[exact_key].append(entry)
            fallback_index[fallback_key].append(entry)

    return exact_index, fallback_index


def match_entry(
    row: dict[str, str],
    exact_index: dict[tuple[str, ...], deque],
    fallback_index: dict[tuple[str, ...], deque],
):
    source_name = Path(row["tpath"]).name.casefold()
    exact_key = (
        normalize(row.get("t_name")),
        normalize(None if row.get("toc") == "null" else row.get("toc")),
        normalize(row.get("tcat")),
        source_name,
    )
    fallback_key = (
        normalize(None if row.get("toc") == "null" else row.get("toc")),
        normalize(row.get("tcat")),
        source_name,
    )

    if exact_index[exact_key]:
        return exact_index[exact_key].popleft()
    if fallback_index[fallback_key]:
        return fallback_index[fallback_key].popleft()

    raise ValueError(f"Could not match CSV row to source text: {row}")


def preview_lines(body: str, count: int = 3) -> str:
    lines = [line.strip() for line in body.splitlines() if line.strip()]
    return " / ".join(lines[:count])


def build_dataset() -> dict:
    rows = read_rows(CSV_FILE)
    exact_index, fallback_index = load_parsed_entries()
    poems = []

    for row in rows:
        entry = match_entry(row, exact_index, fallback_index)
        poem = {
            "id": row["UTID"],
            "title": entry.t_name,
            "date": None if row.get("toc") in ("", "null", None) else row.get("toc"),
            "wordCount": int(row["twc"]) if row.get("twc") else entry.twc,
            "category": entry.tcat,
            "sourceName": Path(entry.tpath).name,
            "body": entry.body,
            "preview": preview_lines(entry.body),
        }
        poems.append(poem)

    dated_poems = [poem for poem in poems if poem["date"]]
    undated_poems = [poem for poem in poems if not poem["date"]]
    poems = sorted(dated_poems, key=lambda poem: (poem["date"], poem["id"])) + sorted(
        undated_poems, key=lambda poem: poem["id"]
    )

    return {
        "title": "KDDB Poetry Viewer",
        "description": "Static browser dataset generated from parsed_texts.csv and poem source files.",
        "totalPoems": len(poems),
        "categories": sorted({poem["category"] for poem in poems}),
        "poems": poems,
    }


def main() -> int:
    dataset = build_dataset()
    OUTPUT_FILE.write_text(json.dumps(dataset, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {dataset['totalPoems']} poems to {OUTPUT_FILE}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
