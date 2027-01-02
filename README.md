<div align="center">

# TradeGraph

**한국어** · [English](README.en.md)

**규정 하나가 바뀌면, 우리 주문 중 무엇이 걸리는지 근거와 함께 찾아냅니다.**

관세·수출통제·제재 변경을 부품 → 제품 → 주문 → 고객까지 온톨로지로 추적하고,<br>
사람이 근거를 보고 승인하는 공급망 영향 분석 데모입니다.

[![ci](https://github.com/yohan-work/supply-ontology/actions/workflows/ci.yml/badge.svg)](https://github.com/yohan-work/supply-ontology/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

[빠른 시작](#빠른-시작) · [시나리오](#시나리오) · [화면](#화면) · [구조](#구조) · [평가](#평가) · [문서](#문서)

<img src="docs/images/graph-chip.png" alt="AI 칩 통제가 최종 모회사를 거쳐 일본행 주문에 닿는 경로를 보여 주는 영향 그래프" width="900">

</div>

> [!IMPORTANT]
> 포트폴리오용 데모입니다. 회사·제품·주문은 모두 가상(SIMULATED)입니다.
> 규정 정보는 확인일(2027-01-01) 기준 공개 자료의 요약이며 법률·관세·수출통제 자문이 아닙니다. 실제 판단은 원문과 전문가 확인을 거쳐야 합니다.

## 주요 기능

- **영향 추적**: 규정 변경이 어떤 경로로 주문에 닿는지 그래프로 보여 줍니다.
- **제외 사유 기록**: 걸린 주문뿐 아니라, 확인했지만 빠진 주문과 그 이유도 남깁니다.
- **결정적 판단**: 어떤 주문이 걸리는지와 금액은 코드와 규칙 22개가 정합니다. LLM은 읽고 요약만 합니다.
- **인용 검사**: 요약과 답변의 인용은 그 실행에서 조회한 기록이어야 하고, 날짜·비율·금액은 인용한 근거에 있어야 화면에 나갑니다.
- **사람 검토**: 모든 발견을 승인, 수정 필요, 반려로 처리합니다.
- **조치와 승인**: 출하 보류, 확인 요청, 보류 해제를 담당자가 제안하고 승인자가 실행합니다. 모든 이력이 남고, 발견이 해소되지 않으면 보류를 풀 수 없습니다.
- **AI 조치 초안**: Sonnet이 확인할 사실과 서류를 적은 초안을 만들고, 사람과 같은 규칙 검사를 통과해야 승인 대기에 올라갑니다.
- **업무 시스템 연결**: 승인한 조치를 Notion에 보내고 결과를 가져옵니다([설정](docs/notion.md), 실제 워크스페이스 확인 전). 설정하지 않으면 내장 업무 목록을 씁니다.
- **가정해 보기**: 선적일, 도착국, 최종 사용자를 바꿔 같은 엔진으로 다시 계산합니다.
- **내 데이터 대조**: 주문·거래처 CSV를 실제 제재 목록 16,076건, HTS, 수출통제 국가표와 대조합니다. 파일은 저장하지 않습니다.
- **온톨로지 탐색**: 가상 주문에서 실제 세번, ECCN, 제재 목록까지 관계를 펼치고 기준일별로 볼 수 있습니다.

## 빠른 시작

Node.js 24(CI 기준)와 pnpm만 있으면 됩니다. API 키, DB, LLM은 필요 없습니다.

```bash
git clone https://github.com/yohan-work/supply-ontology.git
cd supply-ontology
pnpm install
pnpm demo
```

<http://localhost:3000>을 열면 저장된 스냅샷으로 실행됩니다. 질문에는 녹화된 답변이 나옵니다.

<details>
<summary><b>전체 파이프라인 실행</b> (Docker, poppler, Claude Code 필요)</summary>

<br>

Docker, `pdftotext`(poppler), 로그인된 Claude Code가 필요합니다.

```bash
cp .env.example .env
docker compose up -d --wait
pnpm ingest        # 공개 원문과 데이터 수집
pnpm seed          # 내부 시스템 + 규정 -> 온톨로지
pnpm impact        # 영향 계산
pnpm dev           # 질문에 Sonnet 5.6이 실시간으로 답함
```

라이브 질문은 개인 Claude 로그인을 쓰므로 로컬에서만 동작합니다. 공개 배포는 `DEMO_OFFLINE=1`로 하세요.

</details>

## 시나리오

| 변경 | 단순 검색이 놓치는 점 |
|---|---|
| **정련동 15% 관세** | 버스바·케이블 판매 주문에는 닿지 않습니다. 미국 법인의 원자재 수입 3건에만 붙습니다(추정 USD 170,250). |
| **동 제품 50%·25% 관세** | 같은 세번의 케이블도 동 무게 15%를 기준으로 대상과 제외가 갈립니다. 동 질량이 없으면 금액을 만들지 않고 데이터 공백으로 남깁니다. |
| **AI 칩 수출통제** | 일본으로 보내는 주문이 독일 → 네덜란드 → 중국 지분 사슬 때문에 걸립니다. |
| **제재 목록 등재(가상)** | 목록에 없는 공급처가 두 등재 대상의 지분 30% + 25%로 걸립니다. |
| **칩 패키징 물량 30% 축소(가상)** | 직접 거래하지 않는 2차 공급처의 축소가 가속기 납기 70일 뒤 입고분부터 닿습니다. 서버 주문 11건 중 5건이 1~20일 늦어질 수 있습니다. |

## 화면

| 변경 피드 | 영향 리포트 |
|---|---|
| ![규정 변경별 영향, 제외, 추정 관세 목록](docs/images/feed.png) | ![문장마다 근거가 붙은 리포트와 질문 목록](docs/images/report.png) |
| **검토 큐** | **온톨로지 탐색** |
| ![발견의 경로, 규칙, 출처를 보고 승인하는 화면](docs/images/review.png) | ![주문 하나에서 관계를 펼쳐 최종 모회사까지 따라가는 트리](docs/images/ontology.png) |

## 구조

```mermaid
flowchart TD
    A["ERP · PLM · CRM<br>가상 CSV"] -->|어댑터, 같은 고객 찾기| O
    B["규정 원문 · HTS · 제재 목록"] -->|수집, 인용 대조| O
    O[("온톨로지<br>Postgres objects + edges, 유효 기간")] --> E["영향 엔진<br>결정적 코드 + 규칙 22개"]
    E -->|발견, 제외 사유| L["Sonnet 5.6<br>요약 · 질문"]
    L --> G["인용 검사기"]
    G --> H["사람 검토"]
    H -->|제안, 승인| X["조치<br>보류 · 확인 · 해제"]
    X <-->|업무, 결과| N["Notion 또는 내장 목록"]
    X -->|상태| O
```

| 경로 | 역할 |
|---|---|
| `src/ontology` | 객체·관계 모델, 그래프 탐색, 참조 데이터 층 |
| `src/impact`, `src/rules`, `rules/` | 영향 엔진과 규칙 |
| `src/actions`, `src/connectors` | 조치 규칙과 이력, 업무 시스템 연결 |
| `src/import` | 올린 CSV 검사와 공개 데이터 대조 |
| `src/screening` | 제재 목록 이름 대조 |
| `src/agent` | 요약·질문 에이전트와 인용 검사기(`guard.ts`) |
| `src/ingest`, `src/parse`, `src/adapters` | 공개 원문 수집, 변경 추출, 내부 시스템 연결 |
| `knowledge/changes.yaml` | 원문 인용이 달린 규정 사실 |
| `seed/`, `fixtures/`, `eval/gold/` | 가상 데이터, 녹화된 출력, 골드셋 |

`src/ontology`, `src/screening`, `src/rules`, `src/agent/guard.ts`, `src/parse/quotes.ts`는 다른 도메인에도 다시 쓸 수 있습니다.

### 실제 공개 데이터

가상 회사 바깥은 공식 원문에서 받은 실제 데이터입니다. 가상 주문의 영향 계산은 이 참조 층을 읽지 않고, 내 데이터 대조는 읽습니다.

| 데이터 | 저장소에 포함된 양 |
|---|---:|
| 미국 관세 코드(HTS) | 29,726 |
| 제재·수출통제 등재 기관, 선박, 항공기 | 16,076 |
| 연방관보 문서 | 809 |
| 수출통제 분류(ECCN) | 641 |
| 국가 | 209 |
| 이들을 잇는 관계 | 89,928 |

예: ECCN `3A001` → 통제 사유 `NS 2` → 허가가 필요한 157개국. 연결 방법과 한계는 [docs/sources.md](docs/sources.md)에 있습니다.

## 평가

2027-01-02 기준 결과입니다.

| 지표 | 결과 | 목표 |
|---|---|---|
| 변경 파싱 필드 정확도 | 98.1% (51/52) | 90% 이상 |
| 영향 탐지 재현율 | 100% (24/24) | 95% 이상 |
| 영향 탐지 정밀도 | 100% (24/24) | 80% 이상 |
| 스크리닝 재현율 | 100% (20/20) | 95% 이상 |
| 스크리닝 오탐률 | 0% (0/20) | 10% 이하 |
| 인용 정밀도 | 98.8% (82/83) | 95% 이상 |
| 넘겨야 할 질문을 넘긴 비율 | 100% (11/11) | 90% 이상 |

> [!WARNING]
> 골드셋은 엔진을 만든 쪽이 직접 썼고 작습니다. 인용 판정도 Sonnet이 했고 사람 표본으로 보정하지 않았습니다. 실제 업무 정확도로 읽으면 안 됩니다.

<details>
<summary><b>평가로 찾아 고친 사례</b></summary>

<br>

첫 실행에서는 인용 검사기가 맞는 문장까지 지우고 질문 q03을 불필요하게 사람에게 넘겼습니다. 원인은 모델이 아니라 파이프라인이었습니다. 도구가 규칙 코드만 돌려주고 본문을 근거로 등록하지 않았습니다. 고친 뒤 지워진 문장은 1개로 줄었습니다.

</details>

## 개발

```bash
pnpm lint
pnpm typecheck
pnpm test                  # 시드된 DB가 없으면 DB 테스트만 건너뜀
pnpm eval --check
pnpm build && pnpm e2e
```

테스트는 네트워크와 LLM을 호출하지 않습니다.

<details>
<summary><b>시드, 규칙, 규정 사실을 바꾼 뒤</b></summary>

<br>

```bash
pnpm seed && pnpm impact   # 온톨로지와 영향 다시 계산
pnpm agent summaries       # Sonnet 요약 다시 녹화
pnpm agent qa              # Sonnet 답변 다시 녹화
pnpm eval                  # 채점
pnpm snapshot              # 오프라인 데모 갱신
```

추출 결과를 다시 녹화하려면 `pnpm parse`를 실행하세요.

</details>

## 문서

| 문서 | 내용 |
|---|---|
| [docs/sources.md](docs/sources.md) | 규정 사실별 1차 출처, 확인일, 미확인 항목 |
| [docs/decisions.md](docs/decisions.md) | 설계 결정과 명세와 다르게 만든 점 |
| [docs/demo_script.md](docs/demo_script.md) | 데모 진행 순서 |
| [docs/interview_guide.md](docs/interview_guide.md) | 실무자 인터뷰 가이드 |
| [docs/backlog.md](docs/backlog.md) | 다음에 할 일 |
| [spec.md](spec.md) | 최초 명세 |

## 라이선스

코드는 [MIT 라이선스](LICENSE)로 배포합니다. 함께 포함된 공개 데이터는 각 출처의 이용 조건을 따릅니다([docs/sources.md](docs/sources.md)).

UI는 오픈소스 [Blueprint](https://github.com/palantir/blueprint)(Apache 2.0)와 [React Flow](https://github.com/xyflow/xyflow)(MIT)를 사용합니다.
