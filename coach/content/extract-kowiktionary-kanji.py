"""Extract Korean Wiktionary records for the 900 selected curriculum kanji."""

from __future__ import annotations

import gzip
import json
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONTENT = ROOT / "generated" / "full-curriculum-candidates.json"
SOURCE = ROOT / "vendor" / "kowiktionary-raw-complete.jsonl.gz"
OUTPUT = ROOT / "generated" / "kowiktionary-kanji-index.json"

payload = json.loads(CONTENT.read_text(encoding="utf-8"))
targets = {item["char"] for rows in payload["kanjiDays"].values() for item in rows}
entries: dict[str, list[dict]] = defaultdict(list)

with gzip.open(SOURCE, "rt", encoding="utf-8") as lines:
    for line in lines:
        item = json.loads(line)
        if item.get("word") in targets:
            entries[item["word"]].append(item)

OUTPUT.write_text(json.dumps(entries, ensure_ascii=False) + "\n", encoding="utf-8")
print(json.dumps({"targets": len(targets), "matched": len(entries), "records": sum(map(len, entries.values()))}))
