"""Create Korean example-meaning drafts for curated days 1-10.

This is a build-time helper. It never edits the learning database. Generated
drafts are reviewed before the content module and SQLite cards are refreshed.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parent
PROJECT = ROOT.parent.parent
VENDOR = ROOT / "vendor"
OUTPUT = ROOT / "generated" / "example-meanings-days01-10-draft.json"

os.environ.setdefault("HF_HOME", str(VENDOR / "hf-cache"))
os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")


def curated_rows() -> list[dict]:
    script = r"""
      import { n3Vocabulary } from './coach/content/n3-vocabulary.mjs';
      const rows = [];
      for (let day = 1; day <= 10; day++) {
        for (const [index, item] of n3Vocabulary[day].entries()) {
          if (!String(item[7] || '').trim()) rows.push({
            id: `vocab-w${String(day).padStart(2,'0')}-${String(index + 1).padStart(3,'0')}`,
            day,
            index: index + 1,
            front: item[0],
            japanese: item[3],
          });
        }
      }
      process.stdout.write(JSON.stringify(rows));
    """
    completed = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        cwd=PROJECT,
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    return json.loads(completed.stdout)


def clean(value: str) -> str:
    value = re.sub(r"\s+([,.!?])", r"\1", value.strip())
    value = value.replace("10 분", "10분")
    return value.rstrip(". ")


def main() -> None:
    import torch
    from transformers import BertJapaneseTokenizer, EncoderDecoderModel, PreTrainedTokenizerFast

    rows = curated_rows()
    source_tokenizer = BertJapaneseTokenizer.from_pretrained("cl-tohoku/bert-base-japanese-v2", local_files_only=True)
    target_tokenizer = PreTrainedTokenizerFast.from_pretrained("skt/kogpt2-base-v2", local_files_only=True)
    model = EncoderDecoderModel.from_pretrained("sappho192/aihub-ja-ko-translator", local_files_only=True)
    model.eval()
    batch_size = 48
    for start in range(0, len(rows), batch_size):
        chunk = rows[start : start + batch_size]
        inputs = source_tokenizer(
            [row["japanese"] for row in chunk],
            return_attention_mask=True,
            return_token_type_ids=False,
            return_tensors="pt",
            padding=True,
            truncation=True,
            max_length=160,
        )
        with torch.inference_mode():
            outputs = model.generate(**inputs, max_length=140, num_beams=1)
        translations = target_tokenizer.batch_decode(outputs, skip_special_tokens=True)
        for row, translation in zip(chunk, translations, strict=True):
            row["korean"] = clean(translation)
            row["source"] = "AIHub ja-ko local draft; manual review required"
        print(f"translated {min(start + batch_size, len(rows))}/{len(rows)}", flush=True)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"ok": True, "items": len(rows), "output": str(OUTPUT)}, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
