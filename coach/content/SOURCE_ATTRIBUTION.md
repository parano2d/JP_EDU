# JP_N3_EDU 콘텐츠 출처와 사용 범위

이 문서는 100일 교재 생성·검수에 사용한 원본과 역할을 기록한다. Dango의 콘텐츠를 복사하지 않았으며, 공개 화면의 학습 진입·복습·노트 흐름만 UI 참고 대상으로 삼았다.

## 핵심 콘텐츠 원본

- **JMdict / KANJIDIC2 (EDRDG)** — 표제어, 읽기, 품사, 영어 의미, 한자 음·훈·빈도. CC BY-SA 4.0. <https://www.edrdg.org/jmdict/j_jmdict.html>, <https://www.edrdg.org/kanjidic/kanjd2index_legacy.html>
- **BCCWJ 빈도 목록 (국립국어연구소)** — 실제 말뭉치 빈도 우선순위 검토. 연구·교육 목적 사용 조건을 따른다. <https://clrd.ninjal.ac.jp/bccwj/freq-list.html>
- **한국어 위키낱말사전 Kaikki 추출본** — 일본어 표제어의 한국어 뜻과 한자 의미 보강. CC BY-SA 4.0 / GFDL 계열 원저작자 표시 조건을 따른다. <https://kaikki.org/kowiktionary/rawdata.html>
- **Tatoeba / OPUS 병렬 말뭉치** — 일본어 예문과 일부 사람 번역. CC BY 2.0 FR. <https://tatoeba.org/>, <https://opus.nlpl.eu/Tatoeba.php>
- **Open Anki JLPT Decks** — N5~N1 표제어·JLPT 난이도 교차 확인. MIT. <https://github.com/5mdld/anki-jlpt-decks>

## 문법·시험 범위 참고

- **JLPT 공식 N3 안내** — N3가 일상 장면의 일본어를 어느 정도 이해하는 단계라는 범위 정의에 사용했다. 공식 어휘·문법 목록으로 간주하지 않는다. <https://www.jlpt.jp/e/guideline/pdf/n3_e.pdf>
- **JLPT 공식 가이드북** — JLPT가 공식 단어·한자·문법 목록을 제공하지 않는다는 전제 확인에 사용했다. <https://www.jlpt.jp/e/reference/pdf/guidebook_s_e.pdf>
- **Hanabira** — N3/N2 문법 범위 비교용 공개 참고 자료. 최종 180문형의 한국어 설명·예문·문항은 이 프로젝트에서 별도로 작성했다. <https://hanabira.org/about>, <https://github.com/tristcoil/hanabira.org-japanese-content>

## 번역 보조와 검수

- **sappho192/aihub-ja-ko-translator** — 한국어 뜻이 없는 표제어의 초기 문맥형 초안과 예문 번역 보조. 모델 MIT. 초안은 후속 사전 대조와 의미 검사를 거친다. <https://huggingface.co/sappho192/aihub-ja-ko-translator>
- **MiLMMT-46-1B-v0.1** — 한국어 위키낱말사전에 일본어 표제어가 직접 존재하지 않는 경우 JMdict의 전체 영어 의미를 한국어로 재검토하고, 영문 병렬 예문 번역을 교차검수하는 빌드 전용 모델이다. 모델 파일은 웹앱·DB에 포함하지 않는다. <https://huggingface.co/xiaomi-research/MiLMMT-46-1B-v0.1>, <https://arxiv.org/abs/2602.11961>
- **NLLB-200 distilled 600M** — 생성 과정의 비교 시험 및 한자 영문 뜻 대체 후보 검토에만 사용했다. 최종 한자 900자는 한국어 사전 또는 수동 검수 뜻으로 확정했다. <https://huggingface.co/facebook/nllb-200-distilled-600M>

영어 표제어만으로 한국어 사전을 역조회하면 동음이의어가 섞일 수 있으므로 최종 뜻으로 채택하지 않는다. 최종 우선순위는 `수동 교정 > 일본어 표제어 직접 한국어 사전 > JMdict 전체 의미의 모델 재검토`다. 모든 단계는 동일 입력에서 같은 결과를 재생성하며, `manual-korean-overrides.json`과 `manual-example-overrides.json`이 사람 교정의 단일 유지보수 지점이다.

## UI 참고

- **Dango** — 레벨별 진입, 복습 도구, 개인 노트, 동기화 개념을 비교했다. 고정·검수형 100일 교재와 로컬 진도 단일 원본 설계는 JP_N3_EDU 고유 구현이다. <https://dango.kr/>, <https://dango.kr/client>

전체 재생성은 `build-reviewed-content.ps1` 한 파일로 실행한다. 최종 빌드의 수량·출처별 건수·중복·오류 검사는 `generated/full-content-audit-report.json`, 의미 단계의 출처별 통계는 `generated/semantic-audit-report.json`에 기록한다.
