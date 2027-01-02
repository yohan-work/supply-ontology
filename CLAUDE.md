# TradeGraph working rules

- Code, comments and commit messages are in English. UI copy and reports are in Korean (해요체 in the UI).
- Regulation facts live in `knowledge/changes.yaml` with a verbatim quote. Open the primary source before changing one, then update `docs/sources.md`. Mark anything unconfirmed as 미확인.
- The LLM reads and summarises only. `src/impact/engine.ts` decides findings and amounts and must stay deterministic.
- Companies, products and orders are SIMULATED. Use real company names only from public lists with a source link.
- Actions change only through `decide` in `src/actions/model.ts`. The agent may draft, never approve.
- Tests never call the network or the LLM. Recorded output is in `fixtures/`.
- Every rule in `rules/` needs a test that names its code. Rules without an official source are DEV_ASSUMPTION.
- Propose new packages before installing. New feature ideas go to `docs/backlog.md`.
- Checks: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm eval --check`, `pnpm build && pnpm e2e`.
- After changing seed, rules or knowledge: `pnpm seed && pnpm impact && pnpm agent summaries && pnpm agent qa && pnpm agent actions && pnpm eval && pnpm snapshot`.
