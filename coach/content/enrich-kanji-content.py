"""Add Korean semantic labels to the 900 generated kanji records."""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONTENT = ROOT / "generated" / "full-curriculum-candidates.json"
INDEX = ROOT / "generated" / "kowiktionary-kanji-index.json"
MANUAL = ROOT / "manual-kanji-meanings.json"
CACHE = ROOT / "generated" / "kanji-meaning-nllb-cache.json"


def glosses(record: dict) -> list[str]:
    return [
        str(gloss).strip()
        for sense in record.get("senses", [])
        for gloss in sense.get("glosses", [])
        if str(gloss).strip()
    ]


def clean_meaning(value: str) -> str | None:
    value = re.sub(r"^[（(][^）)]*[）)]\s*", "", value).strip()
    value = re.split(r"\s*/\s*|\s*;\s*|,|，", value, maxsplit=1)[0]
    value = re.sub(r"[（(][^）)]*[）)]", "", value)
    value = re.sub(r"(?:의 한자 표기|등을 뜻하는.*|의 약자).*$", "", value).strip(" .~-'‘’“”")
    if not value or len(value) > 20 or re.search(r"[A-Za-zぁ-んァ-ヶ一-龯]", value):
        return None
    return value


def wiktionary_meaning(records: list[dict]) -> tuple[str | None, str | None]:
    for record in records:
        if record.get("lang_code") != "ko" or record.get("pos") != "character":
            continue
        for gloss in glosses(record):
            match = re.search(r"[‘'“\"]([^’'”\"]+)[’'”\"]\s*등을?\s*뜻", gloss)
            if not match:
                match = re.search(r"^[가-힣]+\s*[（(][‘'“\"]([^’'”\"]+)[’'”\"][）)]", gloss)
            if match:
                value = clean_meaning(match.group(1))
                if value:
                    return value, "Korean Wiktionary Korean character entry"
    for record in records:
        if record.get("lang") != "한자":
            continue
        for gloss in glosses(record):
            value = clean_meaning(gloss)
            if value and "부수" not in value and "약자" not in value:
                return value, "Korean Wiktionary Hanja entry"
    for record in records:
        if record.get("lang_code") != "zh":
            continue
        for gloss in glosses(record):
            value = clean_meaning(gloss)
            if value:
                return value, "Korean Wiktionary Chinese entry"
    return None, None


def translate_fallbacks(texts: list[str]) -> dict[str, str]:
    cache = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {}
    missing = list(dict.fromkeys(text for text in texts if text not in cache))
    if missing:
        import ctranslate2
        from transformers import AutoTokenizer

        tokenizer = AutoTokenizer.from_pretrained("facebook/nllb-200-distilled-600M", src_lang="eng_Latn")
        translator = ctranslate2.Translator(str(ROOT / "vendor" / "nllb200-ct2-int8"), device="cpu", compute_type="int8")
        target_token = "kor_Hang"
        for start in range(0, len(missing), 64):
            chunk = missing[start : start + 64]
            tokens = [tokenizer.convert_ids_to_tokens(tokenizer(text).input_ids) for text in chunk]
            results = translator.translate_batch(tokens, target_prefix=[[target_token]] * len(chunk), beam_size=2)
            for source, result in zip(chunk, results, strict=True):
                output = result.hypotheses[0]
                if output and output[0] == target_token:
                    output = output[1:]
                cache[source] = tokenizer.decode(tokenizer.convert_tokens_to_ids(output), skip_special_tokens=True).strip()
        CACHE.write_text(json.dumps(cache, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return cache


def main() -> None:
    payload = json.loads(CONTENT.read_text(encoding="utf-8"))
    index = json.loads(INDEX.read_text(encoding="utf-8"))
    manual = json.loads(MANUAL.read_text(encoding="utf-8")) if MANUAL.exists() else {}
    fallback_sources = []
    for rows in payload["kanjiDays"].values():
        for item in rows:
            meaning, _ = wiktionary_meaning(index.get(item["char"], []))
            if item["char"] not in manual and not meaning:
                fallback_sources.append(item["meanings"][0])
    fallback_translations = translate_fallbacks(fallback_sources)
    audit = []
    counts: dict[str, int] = {}
    for day, rows in payload["kanjiDays"].items():
        for item in rows:
            char = item["char"]
            meaning, source = wiktionary_meaning(index.get(char, []))
            if char in manual:
                override = manual[char]
                meaning = override["meaning"] if isinstance(override, dict) else override
                source = "manual Korean review"
            if not meaning:
                english = item["meanings"][0]
                meaning, source = clean_meaning(fallback_translations.get(english, "")), "KANJIDIC2 + NLLB fallback (review required)"
                if not meaning:
                    meaning = english
                audit.append({"day": day, "char": char, "english": item["meanings"], "korean": meaning, "koreanReading": item["korean"]})
            korean_reading = item["korean"][0] if item["korean"] else "-"
            if isinstance(manual.get(char), dict) and manual[char].get("reading"):
                korean_reading = manual[char]["reading"]
            item["meaningKorean"] = meaning
            item["koreanReading"] = korean_reading
            item["labelKorean"] = f"{meaning} {korean_reading}"
            item["meaningSource"] = source
            counts[source] = counts.get(source, 0) + 1
    CONTENT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (ROOT / "generated" / "kanji-audit-needs-review.json").write_text(
        json.dumps(audit, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps({"kanji": 900, "sources": counts, "audit": len(audit)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
