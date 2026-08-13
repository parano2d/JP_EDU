"""Build Korean learning fields from dictionaries first, MT only as fallback.

Priority:
1. Existing Korean Tatoeba translation.
2. Korean Wiktionary gloss for the same Japanese lemma and part of speech.
3. AIHub word-meaning prompts for definitions absent from Wiktionary.
4. AIHub Japanese-to-Korean fallback for example sentences.

The earlier Sino-Korean concatenation and M2M100 fallback were deliberately
removed: both produced plausible-looking but unsafe Korean learner content.
"""

from __future__ import annotations

import gzip
import hashlib
import json
import os
import re
from collections import defaultdict
from pathlib import Path


ROOT = Path(__file__).resolve().parent
VENDOR = ROOT / "vendor"
CONTENT = ROOT / "generated" / "full-curriculum-candidates.json"
CACHE = ROOT / "generated" / "translation-cache-reviewed-models.json"
AUDIT = ROOT / "generated" / "content-audit-needs-review.json"
WIKI_INDEX = ROOT / "generated" / "kowiktionary-target-index.json"
MANUAL_OVERRIDES = ROOT / "manual-korean-overrides.json"

os.environ.setdefault("HF_HOME", str(VENDOR / "hf-cache"))
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")


def load_cache() -> dict[str, str]:
    return json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {}


def save_cache(cache: dict[str, str]) -> None:
    CACHE.write_text(json.dumps(cache, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def clean(value: str) -> str:
    value = re.sub(r"\s+([,.!?])", r"\1", str(value).strip())
    value = re.sub(r"[（(][^）)]*[ぁ-んァ-ヶ一-龯][^）)]*[）)]", "", value)
    value = re.sub(r"[（()]\s*[）)]", "", value)
    value = re.sub(r"\s{2,}", " ", value)
    return value.removesuffix(".").strip()


def korean_wiktionary(targets: set[str]) -> dict[str, list[dict]]:
    target_hash = hashlib.sha256("\n".join(sorted(targets)).encode("utf-8")).hexdigest()
    if WIKI_INDEX.exists():
        cached = json.loads(WIKI_INDEX.read_text(encoding="utf-8"))
        if cached.get("targetHash") == target_hash:
            return defaultdict(list, cached.get("entries", {}))
    result: dict[str, list[dict]] = defaultdict(list)
    source = VENDOR / "kowiktionary-raw-complete.jsonl.gz"
    with gzip.open(source, "rt", encoding="utf-8") as lines:
        for line in lines:
            item = json.loads(line)
            if item.get("lang_code") == "ja" and item.get("word") in targets:
                result[item["word"]].append(item)
    WIKI_INDEX.write_text(
        json.dumps({"targetHash": target_hash, "entries": result}, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return result


def wiki_gloss(item: dict, entries: list[dict]) -> str | None:
    preferred = {
        "noun": ["noun"],
        "noun-suru": ["noun", "verb"],
        "verb": ["verb"],
        "i-adjective": ["adj"],
        "na-adjective": ["adj", "noun"],
        "adverb": ["adv"],
    }[item["pos"]]
    matches = [entry for pos in preferred for entry in entries if entry.get("pos") == pos]
    if not matches:
        return None
    # Kana homographs with several entries of the same POS require sense-level
    # disambiguation and are therefore left for the explicit audit queue.
    if not re.search(r"[一-龯々]", item["front"]) and len(matches) > 1:
        return None
    glosses = []
    for sense in matches[0].get("senses", []):
        for gloss in sense.get("glosses", []):
            value = clean(gloss)
            if value and value not in glosses and not value.startswith("("):
                glosses.append(value)
        if len(glosses) >= 2:
            break
    return " / ".join(glosses[:2]) or None


def human_tatoeba_map() -> dict[str, str]:
    english = (VENDOR / "tatoeba-en-ko" / "Tatoeba.en-ko.en").read_text(encoding="utf-8").splitlines()
    korean = (VENDOR / "tatoeba-en-ko" / "Tatoeba.en-ko.ko").read_text(encoding="utf-8").splitlines()
    return {source.strip(): target.strip() for source, target in zip(english, korean, strict=False) if source.strip() and target.strip()}


def translate_japanese(texts: list[str], cache: dict[str, str], label: str) -> None:
    cache_prefix = f"{label}\0"
    missing = list(dict.fromkeys(text for text in texts if text and f"{cache_prefix}{text}" not in cache))
    if not missing:
        return
    import torch
    from transformers import EncoderDecoderModel, PreTrainedTokenizerFast, BertJapaneseTokenizer

    source_tokenizer = BertJapaneseTokenizer.from_pretrained("cl-tohoku/bert-base-japanese-v2")
    target_tokenizer = PreTrainedTokenizerFast.from_pretrained("skt/kogpt2-base-v2")
    model = EncoderDecoderModel.from_pretrained("sappho192/aihub-ja-ko-translator")
    model.eval()
    batch_size = 64
    for start in range(0, len(missing), batch_size):
        chunk = missing[start : start + batch_size]
        inputs = source_tokenizer(
            chunk,
            return_attention_mask=True,
            return_token_type_ids=False,
            return_tensors="pt",
            padding=True,
            truncation=True,
            max_length=160,
        )
        with torch.inference_mode():
            outputs = model.generate(**inputs, max_length=140, num_beams=1)
        decoded = target_tokenizer.batch_decode(outputs, skip_special_tokens=True)
        for source, target in zip(chunk, decoded, strict=True):
            cache[f"{cache_prefix}{source}"] = clean(target)
        if start % (batch_size * 10) == 0:
            save_cache(cache)
            print(f"{label}: {min(start + batch_size, len(missing))}/{len(missing)}", flush=True)
    save_cache(cache)


def meaning_prompt(front: str) -> str:
    return f"「{front}」という言葉の意味"


def dictionary_form(value: str, pos: str, kiwi) -> str:
    value = clean(value).strip("'\"‘’“” ")
    quoted = re.search(r"[‘'\"]([^’'\"]+)[’'\"](?:이?라는|는)\s*말의\s*(?:뜻|의미)", value)
    if quoted:
        value = quoted.group(1).strip()
    else:
        value = re.sub(r"[’'\"]?(?:이?라는|는)\s*(?:말|단어)의\s*(?:뜻|의미).*$", "", value).strip("'\"‘’“” ")
    value = value.rstrip(".。!? ")
    if pos not in {"verb", "i-adjective", "na-adjective"}:
        return value
    tokens = kiwi.tokenize(value)
    predicates = [token for token in tokens if token.tag.startswith(("VV", "VA", "VX", "XSV", "XSA"))]
    if not predicates:
        return value
    predicate = predicates[-1]
    lemma = predicate.lemma or predicate.form
    if predicate.tag.startswith(("XSV", "XSA")) and not lemma.endswith("다"):
        lemma += "다"
    return (value[: predicate.start] + lemma).strip()


def main() -> None:
    payload = json.loads(CONTENT.read_text(encoding="utf-8"))
    items = [item for rows in payload["days"].values() for item in rows]
    # The generator may have been enriched by an older pipeline.  Always
    # rebuild derived Korean fields so stale model output cannot survive.
    for item in items:
        item.pop("meaningKorean", None)
        item.pop("meaningSource", None)
        item["example"].pop("translationKorean", None)
        item["example"].pop("translationSource", None)
    targets = {item["front"] for item in items}
    wiki = korean_wiktionary(targets)
    human_examples = human_tatoeba_map()
    cache = load_cache()
    draft_meanings = []
    draft_examples = []
    for item in items:
        meaning = wiki_gloss(item, wiki.get(item["front"], []))
        if meaning:
            item["meaningKorean"] = meaning
            item["meaningSource"] = "Korean Wiktionary"
        else:
            draft_meanings.append(meaning_prompt(item["front"]))
        example = item["example"]
        if example["language"] == "ko":
            example["translationKorean"] = clean(example["translation"])
            example["translationSource"] = "Tatoeba ja-ko"
        elif clean(example["translation"]) in human_examples:
            example["translationKorean"] = human_examples[clean(example["translation"])]
            example["translationSource"] = "Tatoeba en-ko exact alignment"
        else:
            draft_examples.append(example["japanese"])
    translate_japanese(draft_meanings, cache, "aihub-word-meaning")
    translate_japanese(draft_examples, cache, "aihub-ja-ko")
    from kiwipiepy import Kiwi
    kiwi = Kiwi()
    manual_overrides = json.loads(MANUAL_OVERRIDES.read_text(encoding="utf-8"))
    audit = []
    for item in items:
        if "meaningKorean" not in item:
            prompt = meaning_prompt(item["front"])
            item["meaningKorean"] = dictionary_form(cache[f"aihub-word-meaning\0{prompt}"], item["pos"], kiwi)
            item["meaningSource"] = "AIHub word-meaning prompt (audit required)"
        if item["front"] in manual_overrides:
            item["meaningKorean"] = manual_overrides[item["front"]]
            item["meaningSource"] = "manual Korean review"
        example = item["example"]
        if "translationKorean" not in example:
            example["translationKorean"] = clean(cache[f"aihub-ja-ko\0{example['japanese']}"])
            example["translationSource"] = "AIHub ja-ko draft (audit required)"
        if "audit required" in item["meaningSource"] or "audit required" in example["translationSource"]:
            audit.append({
                "day": next(day for day, rows in payload["days"].items() if item in rows),
                "front": item["front"],
                "reading": item["reading"],
                "meaningEnglish": item["meaningEnglish"],
                "meaningKorean": item["meaningKorean"],
                "meaningSource": item["meaningSource"],
                "exampleJapanese": example["japanese"],
                "exampleEnglish": example["translation"],
                "exampleKorean": example["translationKorean"],
                "exampleSource": example["translationSource"],
            })
    payload["translation"] = {
        "dictionaryFirst": True,
        "koreanWiktionary": sum(item["meaningSource"] == "Korean Wiktionary" for item in items),
        "aihubMeaningDraft": sum(item["meaningSource"].startswith("AIHub") for item in items),
        "aihubExampleDraft": sum(item["example"]["translationSource"].startswith("AIHub") for item in items),
        "auditQueue": len(audit),
    }
    CONTENT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    AUDIT.write_text(json.dumps(audit, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"ok": True, **payload["translation"]}, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
