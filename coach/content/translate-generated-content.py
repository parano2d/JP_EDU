"""Offline English-to-Korean enrichment for the generated curriculum.

This is a build-time tool only.  It keeps the English source alongside the
Korean result so that later audits can trace and correct individual entries.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parent
VENDOR = ROOT / "vendor"
INPUT = ROOT / "generated" / "full-curriculum-candidates.json"
CACHE = ROOT / "generated" / "translation-cache-en-ko.json"

os.environ.setdefault("ARGOS_PACKAGES_DIR", str(VENDOR / "argos-packages"))
os.environ.setdefault("ARGOS_DEVICE_TYPE", "cpu")
os.environ.setdefault("ARGOS_BEAM_SIZE", "1")
os.environ.setdefault("ARGOS_BATCH_SIZE", "64")

import ctranslate2  # noqa: E402
from argostranslate import package  # noqa: E402


def load_cache() -> dict[str, str]:
    if not CACHE.exists():
        return {}
    return json.loads(CACHE.read_text(encoding="utf-8"))


def save_cache(cache: dict[str, str]) -> None:
    CACHE.write_text(json.dumps(cache, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def clean_korean(value: str) -> str:
    value = value.strip()
    value = re.sub(r"\s+([,.!?])", r"\1", value)
    value = value.replace("10 분", "10분")
    return value


def translate_missing(texts: list[str], cache: dict[str, str]) -> None:
    missing = list(dict.fromkeys(text for text in texts if text and text not in cache))
    if not missing:
        return
    candidates = [item for item in package.get_installed_packages() if item.from_code == "en" and item.to_code == "ko"]
    if not candidates:
        raise RuntimeError("English-to-Korean Argos package is not installed")
    model = candidates[0]
    translator = ctranslate2.Translator(str(model.package_path / "model"), device="cpu", compute_type="auto")
    batch_size = 96
    for start in range(0, len(missing), batch_size):
        chunk = missing[start : start + batch_size]
        encoded = [model.tokenizer.encode(text) for text in chunk]
        results = translator.translate_batch(
            encoded,
            replace_unknowns=True,
            max_batch_size=batch_size,
            batch_type="examples",
            beam_size=1,
            num_hypotheses=1,
            return_scores=False,
        )
        for source, result in zip(chunk, results, strict=True):
            decoded = model.tokenizer.decode(result.hypotheses[0]).strip()
            if model.target_prefix and decoded.startswith(model.target_prefix):
                decoded = decoded[len(model.target_prefix) :].lstrip()
            cache[source] = clean_korean(decoded)
        if start % (batch_size * 5) == 0:
            save_cache(cache)
            print(f"translated {min(start + batch_size, len(missing))}/{len(missing)}", flush=True)
    save_cache(cache)


def main() -> None:
    payload = json.loads(INPUT.read_text(encoding="utf-8"))
    items = [item for rows in payload["days"].values() for item in rows]
    cache = load_cache()
    sources: list[str] = []
    for item in items:
        sources.append(item["meaningEnglish"])
        if item["example"]["language"] == "en" and not item.get("exampleFallback"):
            sources.append(item["example"]["translation"])
    translate_missing(sources, cache)
    for item in items:
        item["meaningKorean"] = cache[item["meaningEnglish"]]
        example = item["example"]
        if example["language"] == "ko":
            example["translationKorean"] = clean_korean(example["translation"])
        elif item.get("exampleFallback"):
            example["translationKorean"] = f"‘{item['front']}’라는 말의 사용법을 확인했습니다."
        else:
            example["translationKorean"] = cache[example["translation"]]
    payload["translation"] = {
        "engine": "Argos Translate en-ko 1.1 (offline build-time enrichment)",
        "sourcePreserved": True,
        "translatedItems": len(items),
    }
    INPUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"ok": True, "items": len(items), "cache": len(cache)}, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
