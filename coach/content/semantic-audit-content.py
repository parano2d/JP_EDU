"""Final Korean semantic enrichment for the generated 100-day curriculum.

This stage runs after ``enrich-generated-content.py``.  It replaces provisional
model drafts with Korean Wiktionary's English-entry glosses whenever possible,
then uses MiLMMT only for the remaining JMdict English glosses and Tatoeba
English translations.  The large model is a build-time dependency and is not
shipped with the web application.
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
WIKI_RAW = VENDOR / "kowiktionary-raw-complete.jsonl.gz"
WIKI_INDEX = ROOT / "generated" / "kowiktionary-english-target-index.json"
MODEL = VENDOR / "MiLMMT-46-1B-v0.1"
MODEL_CACHE = ROOT / "generated" / "translation-cache-milmmt-en-ko.json"
REPORT = ROOT / "generated" / "semantic-audit-report.json"
MANUAL_EXAMPLES = ROOT / "manual-example-overrides.json"

os.environ.setdefault("HF_HOME", str(VENDOR / "hf-cache"))
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")


def clean(value: str) -> str:
    value = str(value or "").strip()
    value = re.sub(r"\s+([,.!?])", r"\1", value)
    value = re.sub(r"\s{2,}", " ", value)
    return value.removesuffix(".").strip()


def english_keys(item: dict) -> list[str]:
    values: list[str] = []
    for gloss in item.get("glosses") or [item.get("meaningEnglish", "")]:
        for part in re.split(r"\s*[;/]\s*|\s*,\s*", str(gloss)):
            part = re.sub(r"\([^)]*\)", "", part).strip().lower()
            part = re.sub(r"^(?:to\s+)", "", part)
            part = re.sub(r"^(?:a|an|the)\s+", "", part)
            part = part.strip(" .!?‘’'\"")
            if not part:
                continue
            candidates = [part]
            if part.startswith("be "):
                candidates.append(part[3:])
            if part.startswith("one's "):
                candidates.append(part[6:])
            for candidate in candidates:
                if candidate and candidate not in values:
                    values.append(candidate)
    return values


def build_english_index(items: list[dict]) -> dict[str, list[dict]]:
    targets = {key for item in items for key in english_keys(item)}
    target_hash = hashlib.sha256("\n".join(sorted(targets)).encode("utf-8")).hexdigest()
    if WIKI_INDEX.exists():
        cached = json.loads(WIKI_INDEX.read_text(encoding="utf-8"))
        if cached.get("targetHash") == target_hash:
            return cached.get("entries", {})
    entries: dict[str, list[dict]] = defaultdict(list)
    with gzip.open(WIKI_RAW, "rt", encoding="utf-8") as lines:
        for line in lines:
            record = json.loads(line)
            word = str(record.get("word", "")).lower()
            if record.get("lang_code") == "en" and word in targets:
                entries[word].append(record)
    WIKI_INDEX.write_text(
        json.dumps({"targetHash": target_hash, "entries": entries}, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return entries


def clean_wiki_gloss(value: str) -> str | None:
    value = re.sub(r"\[[^\]]*[A-Za-z][^\]]*\]", "", str(value))
    value = re.sub(r"^(?:\([^)]*\)\s*)+", "", value)
    value = clean(value).strip(" ;")
    if not value or len(value) > 110 or not re.search(r"[가-힣]", value):
        return None
    if re.search(r"[ぁ-んァ-ヶ一-龯]", value):
        return None
    return value


def english_wiki_meaning(item: dict, index: dict[str, list[dict]]) -> str | None:
    preferred = {
        "noun": ("noun", "unknown"),
        "noun-suru": ("noun", "verb", "unknown"),
        "verb": ("verb", "unknown"),
        "i-adjective": ("adj", "unknown"),
        "na-adjective": ("adj", "noun", "unknown"),
        "adverb": ("adv", "unknown"),
    }[item["pos"]]
    # JMdict often lists a broad English word first and the disambiguating
    # synonym last (e.g. "marking, grading" for 採点).  Prefer the latter so
    # an unrelated first dictionary sense does not win merely by position.
    for key in reversed(english_keys(item)):
        records = index.get(key, [])
        for wanted_pos in preferred:
            for record in records:
                if record.get("pos") != wanted_pos:
                    continue
                for sense in record.get("senses", []):
                    for gloss in sense.get("glosses", []):
                        value = clean_wiki_gloss(gloss)
                        if value:
                            return value
    return None


def load_model_cache() -> dict[str, str]:
    return json.loads(MODEL_CACHE.read_text(encoding="utf-8")) if MODEL_CACHE.exists() else {}


def save_model_cache(cache: dict[str, str]) -> None:
    MODEL_CACHE.write_text(json.dumps(cache, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def translate_english(requests: list[tuple[str, str]], cache: dict[str, str], *, dictionary_mode: bool = False) -> None:
    missing: list[tuple[str, str]] = []
    seen = set()
    for key, text in requests:
        if not text or key in cache or key in seen:
            continue
        seen.add(key)
        missing.append((key, text))
    if not missing:
        return
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    torch.set_num_threads(min(16, os.cpu_count() or 4))
    tokenizer = AutoTokenizer.from_pretrained(MODEL)
    tokenizer.padding_side = "left"
    if tokenizer.pad_token_id is None:
        tokenizer.pad_token = tokenizer.eos_token
    model = AutoModelForCausalLM.from_pretrained(
        MODEL,
        dtype=torch.bfloat16,
        low_cpu_mem_usage=True,
    )
    model.eval()
    # The 1B review model fits comfortably in the local build environment at
    # this batch size and is materially faster than the previous conservative
    # batch of eight.  It remains configurable for lower-memory machines.
    batch_size = max(1, int(os.environ.get("JP_N3_TRANSLATION_BATCH", "24")))
    for start in range(0, len(missing), batch_size):
        chunk = missing[start : start + batch_size]
        source_texts = [f"The dictionary meaning is: {text}." if dictionary_mode else text for _, text in chunk]
        prompts = [f"Translate this from English to Korean:\nEnglish: {text}\nKorean:" for text in source_texts]
        encoded = tokenizer(prompts, add_special_tokens=False, return_tensors="pt", padding=True, truncation=True, max_length=180)
        with torch.inference_mode():
            generated = model.generate(
                **encoded,
                max_new_tokens=48 if dictionary_mode else 72,
                do_sample=False,
                num_beams=1,
            )
        prefix_length = encoded.input_ids.shape[1]
        translations = tokenizer.batch_decode(generated[:, prefix_length:], skip_special_tokens=True)
        for (key, _), translated in zip(chunk, translations, strict=True):
            value = clean(translated)
            if dictionary_mode:
                value = re.sub(r"^(?:사전(?:의)?\s*(?:뜻|의미)(?:는|:)?\s*)", "", value).strip(" :")
            cache[key] = value
        if start % (batch_size * 5) == 0:
            save_model_cache(cache)
            print(f"MiLMMT en-ko: {min(start + batch_size, len(missing))}/{len(missing)}", flush=True)
    save_model_cache(cache)


def suspicious(value: str) -> bool:
    return (
        not re.search(r"[가-힣]", value)
        or bool(re.search(r"[ぁ-んァ-ヶ一-龯]", value))
        or bool(re.search(r"([A-Za-z가-힣])\1\1", value))
        or len(value) > 180
    )


def korean_terms(value: str, kiwi) -> set[str]:
    stop = {"하다", "되다", "있다", "없다", "사람", "정도", "상태", "사용", "관련", "경우", "행위"}
    result = set()
    for token in kiwi.tokenize(value):
        if not token.tag.startswith(("NN", "VV", "VA", "XR", "MAG")):
            continue
        lemma = clean(token.lemma or token.form).removesuffix("다")
        if len(lemma) >= 2 and lemma not in stop:
            result.add(lemma)
    return result


def example_needs_review(item: dict, kiwi) -> bool:
    example = item["example"]
    current = example.get("translationKorean", "")
    if suspicious(current):
        return True
    meaning_terms = korean_terms(item.get("meaningKorean", ""), kiwi)
    example_terms = korean_terms(current, kiwi)
    return bool(meaning_terms) and meaning_terms.isdisjoint(example_terms)


def normalize_model_meaning(value: str, pos: str, kiwi) -> str:
    value = re.sub(r"^다음과\s*같습니다\s*:\s*", "", clean(value))
    value = re.sub(
        r"^(?:(?:사전(?:적|의)?\s*)?(?:뜻|의미)(?:는|:)?\s*)",
        "",
        value,
    ).strip(" :\"'“”‘’")
    value = re.sub(r"(?:입니다|이에요|예요)\.?$", "", value).strip(" .:\"'“”‘’")
    if pos not in {"verb", "i-adjective", "na-adjective"}:
        return value.replace("; ", " / ")
    tokens = kiwi.tokenize(value)
    predicates = [token for token in tokens if token.tag.startswith(("VV", "VA", "VX", "XSV", "XSA"))]
    if not predicates:
        return value.replace("; ", " / ")
    predicate = predicates[-1]
    lemma = predicate.lemma or predicate.form
    if predicate.tag.startswith(("XSV", "XSA")) and not lemma.endswith("다"):
        lemma += "다"
    normalized = (value[: predicate.start] + lemma).strip().removesuffix(" 것")
    return normalized.replace("; ", " / ")


def deduplicate_meaning_segments(value: str) -> str:
    """Remove only exact repeated gloss segments while preserving separators."""
    pieces = re.split(r"(\s*[,;/]\s*)", clean(value))
    output: list[str] = []
    seen: set[str] = set()
    pending_separator = ""
    for piece in pieces:
        if not piece:
            continue
        if re.fullmatch(r"\s*[,;/]\s*", piece):
            pending_separator = " / " if "/" in piece else ", "
            continue
        segment = piece.strip()
        key = re.sub(r"\s+", "", segment).casefold()
        if not segment or key in seen:
            continue
        if output and pending_separator:
            output.append(pending_separator)
        output.append(segment)
        seen.add(key)
        pending_separator = ""
    return "".join(output).strip()


def main() -> None:
    payload = json.loads(CONTENT.read_text(encoding="utf-8"))
    items = [item for rows in payload["days"].values() for item in rows]
    model_cache = load_model_cache()

    from kiwipiepy import Kiwi

    kiwi = Kiwi()
    manual_examples = json.loads(MANUAL_EXAMPLES.read_text(encoding="utf-8"))
    meaning_model_sources: list[str] = []
    for item in items:
        # English-headword lookup in Korean Wiktionary can silently select an
        # unrelated homonym (for example, terminal as an adjective instead of
        # a computer terminal).  Only direct Japanese-entry Korean glosses and
        # explicitly reviewed overrides are trusted.  Every remaining JMdict
        # gloss is translated from its complete English sense string so the
        # Japanese sense context is retained.
        if item.get("meaningSource") not in {"manual Korean review", "Korean Wiktionary"}:
            meaning_model_sources.append(item["meaningEnglish"])

    translate_english([(source, source) for source in meaning_model_sources], model_cache, dictionary_mode=True)
    for item in items:
        if item.get("meaningSource") not in {"manual Korean review", "Korean Wiktionary"}:
            item["meaningKorean"] = normalize_model_meaning(model_cache[item["meaningEnglish"]], item["pos"], kiwi)
            item["meaningSource"] = "JMdict English gloss + MiLMMT review translation"

    review_examples: set[str] = set()
    example_requests: list[tuple[str, str]] = []
    for item in items:
        example = item["example"]
        if example.get("translationSource") in {"Tatoeba ja-ko", "Tatoeba en-ko exact alignment"} or item.get("exampleFallback"):
            continue
        if example.get("language") == "en" and example_needs_review(item, kiwi):
            review_examples.add(item["front"])
            example_requests.append((f"example\0{example['translation']}", example["translation"]))
    print(json.dumps({"meaningModelRequests": len(meaning_model_sources), "exampleReviewRequests": len(example_requests)}, ensure_ascii=False), flush=True)
    translate_english(example_requests, model_cache)

    counts: dict[str, int] = defaultdict(int)
    issues = []
    for day, rows in payload["days"].items():
        for item in rows:
            item["meaningKorean"] = deduplicate_meaning_segments(item["meaningKorean"])
            example = item["example"]
            if item["front"] in manual_examples:
                example["translationKorean"] = manual_examples[item["front"]]
                example["translationSource"] = "manual Korean review"
            elif item.get("exampleFallback"):
                if item["group"] == "noun":
                    example["translationKorean"] = f"‘{item['front']}’에 대해 사전에서 찾아봤습니다"
                else:
                    example["translationKorean"] = f"‘{item['front']}’라는 말의 쓰임을 확인했습니다"
                example["translationSource"] = "controlled Korean fallback"
            elif item["front"] in review_examples:
                example["translationKorean"] = model_cache[f"example\0{example['translation']}"]
                example["translationSource"] = "Tatoeba English alignment + MiLMMT semantic review"
            elif example.get("translationSource", "").startswith("AIHub"):
                example["translationSource"] = "AIHub ja-ko translation + semantic checks"
            counts[item["meaningSource"]] += 1
            counts[example["translationSource"]] += 1
            if suspicious(item["meaningKorean"]):
                issues.append({"day": day, "front": item["front"], "field": "meaning", "value": item["meaningKorean"]})
            if example["translationSource"] != "controlled Korean fallback" and suspicious(example["translationKorean"]):
                issues.append({"day": day, "front": item["front"], "field": "example", "value": example["translationKorean"]})

    payload["translation"] = {
        "pipeline": "Korean Wiktionary direct Japanese entries, manual overrides, JMdict full-gloss MiLMMT review translation",
        "dictionaryMeanings": sum("Wiktionary" in item["meaningSource"] for item in items),
        "manualMeanings": sum(item["meaningSource"] == "manual Korean review" for item in items),
        "modelReviewedMeanings": sum(item["meaningSource"].startswith("JMdict English") for item in items),
        "humanExamples": sum(item["example"]["translationSource"].startswith("Tatoeba") and "MiLMMT" not in item["example"]["translationSource"] for item in items),
        "modelReviewedExamples": sum("MiLMMT" in item["example"]["translationSource"] for item in items),
        "checkedAIHubExamples": sum(item["example"]["translationSource"] == "AIHub ja-ko translation + semantic checks" for item in items),
        "controlledFallbackExamples": sum(item["example"]["translationSource"] == "controlled Korean fallback" for item in items),
        "semanticAuditIssues": len(issues),
    }
    CONTENT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    REPORT.write_text(
        json.dumps({"ok": not issues, "summary": payload["translation"], "sourceCounts": counts, "issues": issues}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps({"ok": not issues, **payload["translation"], "issues": issues[:10]}, ensure_ascii=False, indent=2), flush=True)


if __name__ == "__main__":
    main()
