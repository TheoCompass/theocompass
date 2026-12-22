# Evidence packs

An evidence pack is the research dossier a reviewer (human or agent) reads
**before** drafting or accepting a denomination's quick-mode answers and stances.
It is not generated from the answers; it is built from sources and then compared
against the proposed answers. One pack per denomination; keep it under review.

Build packs for the pilot cohort first (3–5 denominations), then extend.

## What a pack must contain

1. **Identity card** — name, family, founded year, region of origin, estimated
   members, active status, and where the official self-description lives.
2. **Official / primary sources** — the confessions, catechisms, church
   constitutions, official websites, or primary historical witnesses that speak
   for this denomination. For each: title, edition/date, URL, retrieval date,
   and what it is authoritative for.
3. **Secondary sources** — scholarly reference works, with a strength label from
   the §3.3 vocabulary (`primary`, `strong_secondary`, `secondary`, `contested`,
   `inferred`). Only written sources with a URL belong in the evidence column.
4. **Question ledger** — one row per quick-mode question (30 for `quick`):
   question id and short text, the proposed answer (option id + one-line
   summary), certainty, tolerance, the supporting loci (confession chapter /
   paragraph / scripture), assessed **source strength**, and a researcher note
   when the evidence only partially supports the wording or cuts the other way.
5. **Gaps and open questions** — questions with no written source yet
   (candidates must be marked unverified), contradictory answers, and anything
   inferred (always `inferred`, which caps certainty at `Leaning`).

## Strength rules (short)

| Source strength | What it means | Max certainty |
|---|---|---|
| `primary` | The denomination's own official document, or a primary witness | Certain |
| `strong_secondary` | Settled academic reference / peer-reviewed mainstream scholarship | Certain |
| `secondary` | Credible secondary source (default for written citations) | Pretty Sure |
| `contested` | Debated secondary source | Pretty Sure |
| `inferred` | No written source; the basis is stated in the citation text and URL is empty | Leaning |

A stance may not be stronger than its **strongest** cited source allows. See
`docs/DATA_AUTHORING_RULES.md` §3.3.

## Seed pack

- [DENOM_001 — The Apostolic Church (Early Church)](DENOM_001.md): built from
  `docs/audits/2026-12-22-denom001-source-audit.md` after source verification
  and the citation cleanup applied on 2026-12-22. Status: **audited sample**.

The remaining pilot denominations still need their packs researched from
primary sources before they can be treated as evidence-complete.
