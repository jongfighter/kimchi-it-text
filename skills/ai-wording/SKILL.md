---
name: ai-wording
description: Use when a [kimchi-text] hook gives a rule ID, or Korean text has AI 직역어, 은유, 번역투, 즉석 약어.
---

# AI 특유 표현

`lib/rules.json`에서 생성했다. 직접 고치지 않는다. 활용형 포함 금지. 대체 표현은 훅 피드백과 `--json`이 알려 준다.

## 건축·구조 은유
- ARCH_LOAD: `하중을 (지탱/받)`
- ARCH_NAERYEOK: `내력`
- ARCH_SEAM: `이음새`
- ARCH_SPINE: `척추`
- ARCH_SUBSTRATE: `기판`
- ARCH_BASE_LAYER: `기저층`
- ARCH_GATE_WORD: `관문`
- ARCH_GATE: `게이트`
- ARCH_HARNESS: `하네스`

## 안전·관용구
- IDIOM_GUARDRAIL: `가드레일`
- IDIOM_BLAST: `폭발 반경`
- IDIOM_BELT: `벨트와 멜빵`
- IDIOM_FOOTGUN: `(발 총/풋 건)`
- IDIOM_SMOKING: `스모킹 건`
- IDIOM_YAK: `야크 (털 깎기/셰이빙)`

## 직역·고유어 편향
- LIT_GALLAE: `(두/세/여러) 갈래`
- LIT_LONG_ARM: `긴 팔`
- LIT_NUM_ABSTRACT: `(한/두/세/네/다섯/여섯/여러/몇) (축/지식/기둥/층위/레버/렌즈/갈래))`
- LIT_SONBOTA: `손(보다/봤/본/볼/봐/보고/보면/보는/보며/보니/보자)`
- LIT_READS_AS: `(으로/로) 읽(힌다/혀/힙니다/혔다)`
- LIT_BIROSO: `비로소`
- LIT_DOPYO: `도표`

## 과잉 정밀
- PREC_MUTATION: `뮤테이션 (검증/테스트)`
- PREC_BYTE_EQUAL: `바이트 단위로 동일`
- PREC_REDERIVE: `재도출`
- PREC_ASYMMETRY: `비대칭`
- PREC_CLIQUE: `클리크`
- PREC_JEONGBON: `정본`

## 단정형·의인화
- ASSERT_DIRECT: `단도직입적`
- ASSERT_SILENT: `조용히 (실패/깨지/깨진/무시/삼[키킨킬킵켜켰]/넘어[가간갈갑갔])`
- ASSERT_NOBODY: `아무도 …(호출/사용/읽)…지 않`
- ASSERT_HALVES: `절반으로 (줄인/줄였/줄이/만든/만들)`
- ASSERT_PERSONIFY: `(검사/모듈/함수/두 ~)(이/가) 의견이 (달랐/갈렸)`
- ASSERT_LEAN: `(가정/전제)에 기대고 있`

## 번역투·문체
- DOUBLE_PASSIVE: `(되어/보여/쓰여/불려/불리어/잊혀/잡혀/풀려/닫혀/열려/나뉘어/놓여/바뀌어)(지[고는며면다었지니겠을]/진/질/집/졌/져)`
- PASSIVE_EUIHAE: `에 의해서 또는 에 의한`
- POSSIBLE_GEOT: `하는 것이 가능`
- EUI_ISSEOSEO: `에 있어서`
- NOMINAL_VERB: `(검토/확인/분석/개발/적용/도입/테스트/배포/수정/개선/처리/작성)(을/를) (진행/수행)(하/합/했/함/되/됩)`
- EUI_DAEHAN: `에 대한 (검토/확인/분석/논의/개선/수정/적용/처리/설명)`
- TOO_MANY_EUI: `~의`
- TOO_MANY_CLAUSES: `~(하며/으며/는데/지만/므로/거나)`
- LONG_SENTENCE: `(문서 전체 검사)`

## 축약어
- ACRONYM_AD_HOC: (특수 검사)
- ACRONYM_UNDEFINED: (특수 검사)

## 이상한 글자
- WEIRD_CHAR: (특수 검사)
