<div align="center">

# TradeGraph

[한국어](README.md) · **English**

**When a regulation changes, find out which of your orders it hits, with the evidence.**

TradeGraph traces tariff, export control and sanctions changes through parts, products, orders and customers<br>
in an ontology, then has a person approve each result. It is a supply chain impact analysis demo.

[![ci](https://github.com/yohan-work/supply-ontology/actions/workflows/ci.yml/badge.svg)](https://github.com/yohan-work/supply-ontology/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

[Quick start](#quick-start) · [Scenarios](#scenarios) · [Screens](#screens) · [Architecture](#architecture) · [Evaluation](#evaluation) · [Docs](#docs)

<img src="docs/images/graph-chip.png" alt="Impact graph showing an AI chip control reaching an order bound for Japan through the customer's ultimate parent" width="900">

</div>

> [!IMPORTANT]
> This is a portfolio demo. All companies, products and orders are SIMULATED.
> Regulation content summarises public sources as checked on 2027-01-01 and is not legal, customs or export control advice. Check the original text and consult a professional before making real decisions.

The app UI and the linked documents are in Korean.

## Features

- **Impact tracing**: shows the path from a regulation change to each affected order as a graph.
- **Recorded exclusions**: keeps the orders that were checked and ruled out, with the reason, alongside the ones that were hit.
- **Deterministic decisions**: code and 22 rules decide which orders are affected and the amounts. The LLM only reads and summarises.
- **Citation guard**: summaries and answers may cite only records retrieved in that run, and dates, percentages and amounts must appear in the cited evidence before they are shown.
- **Human review**: every finding can be approved, marked as needing changes, or rejected.
- **Actions and approval**: an analyst proposes a shipment hold, a confirmation request or a release, and an approver runs it. Every step is logged, and a hold cannot be lifted while a finding is unresolved.
- **AI-drafted actions**: Sonnet drafts what to check and which document would settle it. A draft must pass the same rules as a person's proposal before it waits for approval.
- **Work system connection**: approved actions go to Notion and results come back ([setup, in Korean](docs/notion.md); not yet tried on a real workspace). Without it, a built-in board is used.
- **What-if**: change the ship date, destination or end user and run the same engine again.
- **Check your own data**: compare order and partner CSV files with 16,076 real listed parties, the HTS and the Commerce Country Chart. Files are not stored.
- **Ontology explorer**: expand relations from simulated orders to real tariff codes, ECCNs and screening lists, as of any date.

## Quick start

You need Node.js 24 (the version used in CI) and pnpm. No API key, database or LLM is required.

```bash
git clone https://github.com/yohan-work/supply-ontology.git
cd supply-ontology
pnpm install
pnpm demo
```

Open <http://localhost:3000>. The demo runs from a saved snapshot, and questions return recorded answers.

<details>
<summary><b>Run the full pipeline</b> (needs Docker, poppler and Claude Code)</summary>

<br>

You need Docker, `pdftotext` (poppler) and a logged-in Claude Code.

```bash
cp .env.example .env
docker compose up -d --wait
pnpm ingest        # fetch public sources and data
pnpm seed          # internal systems + regulations -> ontology
pnpm impact        # compute impact
pnpm dev           # Sonnet 5.6 answers questions live
```

Live questions use your personal Claude login, so they work only on your own machine. Use `DEMO_OFFLINE=1` for public deployments.

</details>

## Scenarios

| Change | What a simple search misses |
|---|---|
| **15% tariff on refined copper** | It does not reach busbar or cable sales orders. It applies only to 3 raw material imports by the US entity (estimated USD 170,250). |
| **50% and 25% tariffs on copper products** | Cables under the same tariff code are in or out of scope depending on a 15% copper weight threshold. If the copper mass is missing, no amount is made up and the order is left as a data gap. |
| **AI chip export controls** | An order shipping to Japan is caught because of a Germany → Netherlands → China ownership chain. |
| **Sanctions listing (simulated)** | A supplier that is not on the list is caught because two listed parties own 30% + 25% of it. |
| **30% cut in chip packaging supply (simulated)** | A cut at a second-tier supplier we never buy from reaches us with receipts due after the 70-day accelerator lead time. 5 of 11 server orders may ship 1 to 20 days late. |

## Screens

| Change feed | Impact report |
|---|---|
| ![List of regulation changes with affected orders, exclusions and estimated duty](docs/images/feed.png) | ![Report with evidence on each sentence and a list of questions](docs/images/report.png) |
| **Review queue** | **Ontology explorer** |
| ![Screen for approving a finding after checking its path, rules and sources](docs/images/review.png) | ![Tree that expands from one order to the ultimate parent company](docs/images/ontology.png) |

## Architecture

```mermaid
flowchart TD
    A["ERP · PLM · CRM<br>simulated CSV"] -->|adapters, customer matching| O
    B["Regulations · HTS · screening lists"] -->|ingest, quote check| O
    O[("Ontology<br>Postgres objects + edges, validity periods")] --> E["Impact engine<br>deterministic code + 22 rules"]
    E -->|findings, exclusion reasons| L["Sonnet 5.6<br>summaries · questions"]
    L --> G["Citation guard"]
    G --> H["Human review"]
```

| Path | Role |
|---|---|
| `src/ontology` | Object and relation model, graph traversal, reference data layer |
| `src/impact`, `src/rules`, `rules/` | Impact engine and rules |
| `src/screening` | Name matching against screening lists |
| `src/agent` | Summary and question agent, citation guard (`guard.ts`) |
| `src/ingest`, `src/parse`, `src/adapters` | Public source ingestion, change extraction, internal system adapters |
| `knowledge/changes.yaml` | Regulation facts with verbatim quotes |
| `seed/`, `fixtures/`, `eval/gold/` | Simulated data, recorded output, gold sets |

`src/ontology`, `src/screening`, `src/rules`, `src/agent/guard.ts` and `src/parse/quotes.ts` can be reused in other domains.

### Real public data

Everything outside the simulated company is real data from official sources. The impact engine never reads this reference layer.

| Data | Included in the repository |
|---|---:|
| US tariff codes (HTS) | 29,726 |
| Organisations, vessels and aircraft on sanctions and export control lists | 16,076 |
| Federal Register documents | 809 |
| Export control classifications (ECCN) | 641 |
| Countries | 209 |
| Relations between them | 89,928 |

Example: ECCN `3A001` → reason for control `NS 2` → 157 countries that require a license. Linking methods and limits are in [docs/sources.md](docs/sources.md).

## Evaluation

Results as of 2027-01-02.

| Metric | Result | Target |
|---|---|---|
| Change parsing field accuracy | 98.1% (51/52) | at least 90% |
| Impact detection recall | 100% (24/24) | at least 95% |
| Impact detection precision | 100% (24/24) | at least 80% |
| Screening recall | 100% (20/20) | at least 95% |
| Screening false positive rate | 0% (0/20) | at most 10% |
| Citation precision | 98.8% (82/83) | at least 95% |
| Questions correctly handed to a person | 100% (11/11) | at least 90% |

> [!WARNING]
> The gold sets are small and were written by the same side that built the engine. Sonnet also judged the citations, with no calibration against a human sample. Do not read these numbers as real-world accuracy.

<details>
<summary><b>A problem the evaluation caught</b></summary>

<br>

In the first run, the citation guard removed correct sentences and handed question q03 to a person unnecessarily. The cause was the pipeline, not the model: a tool returned only rule codes and did not register the rule text as evidence. After the fix, only 1 sentence was removed.

</details>

## Development

```bash
pnpm lint
pnpm typecheck
pnpm test                  # only the DB tests are skipped without a seeded database
pnpm eval --check
pnpm build && pnpm e2e
```

Tests never call the network or the LLM.

<details>
<summary><b>After changing seed data, rules or regulation facts</b></summary>

<br>

```bash
pnpm seed && pnpm impact   # rebuild the ontology and impact
pnpm agent summaries       # re-record Sonnet summaries
pnpm agent qa              # re-record Sonnet answers
pnpm eval                  # score
pnpm snapshot              # refresh the offline demo
```

Run `pnpm parse` to re-record the extraction output.

</details>

## Docs

These documents are in Korean.

| Document | Contents |
|---|---|
| [docs/sources.md](docs/sources.md) | Primary source and check date for each regulation fact, and unconfirmed items |
| [docs/decisions.md](docs/decisions.md) | Design decisions and departures from the spec |
| [docs/demo_script.md](docs/demo_script.md) | Demo walkthrough |
| [docs/interview_guide.md](docs/interview_guide.md) | Practitioner interview guide |
| [docs/backlog.md](docs/backlog.md) | What comes next |
| [spec.md](spec.md) | Original specification |

## License

The code is released under the [MIT License](LICENSE). Bundled public data remains subject to the terms of its sources ([docs/sources.md](docs/sources.md)).

The UI uses the open source projects [Blueprint](https://github.com/palantir/blueprint) (Apache 2.0) and [React Flow](https://github.com/xyflow/xyflow) (MIT).
