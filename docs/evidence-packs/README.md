# Evidence packs

An evidence pack is the research dossier a reviewer (human or agent) reads
**before** drafting or accepting a denomination's quick-mode answers and stances.
It is not generated from the answers; it is built from sources and then compared
against the proposed answers. One pack per denomination; keep it under review.

Build packs for the pilot cohort first (3–5 denominations), then extend.

## What a pack must contain

1. **Identity card** — name, family, founded year, region of origin, estimated
   members, active status, and where the official self-description lives.
2. **Official denominational documents** — the confessions, catechisms, church
   constitutions, official websites, or primary historical witnesses that speak
   for this denomination. For each: title, edition/date, URL, retrieval date,
   and what it is authoritative for.
3. **Outside scholarship and reference works** — with an evidence basis label
   from the §3.3 vocabulary (`primary`, `strong_secondary`, `secondary`,
   `contested`, `inferred`). Only written sources with a URL belong in the
   evidence column.
4. **Question ledger** — one row per quick-mode question (30 for `quick`):
   question id and short text, the proposed answer (option id + one-line
   summary), certainty, tolerance, the supporting loci (confession chapter /
   paragraph / scripture), assessed **evidence basis**, and a researcher note
   when the evidence only partially supports the wording or cuts the other way.
5. **Gaps and open questions** — questions with no written source yet
   (candidates must be marked unverified), contradictory answers, and anything
   inferred (always recorded as `inferred`; certainty is rated separately from
   evidence basis, and inferred stances may range from `Not Sure` to
   `Certain`).

## Evidence basis rules (short; revised 2026-12-24)

| Stored code | Display name | What it means |
|---|---|---|
| `primary` | Official document | The denomination's own official document, or a primary witness |
| `strong_secondary` | Settled scholarship | Settled academic reference / peer-reviewed mainstream scholarship |
| `secondary` | Credible outside source | Credible secondary source (default for written citations) |
| `contested` | Contested scholarship | Debated secondary source |
| `inferred` | Inferred basis | No written source; the basis is stated in the citation text and URL is empty |

Evidence basis is recorded per citation and shown separately; it says how we
know the answer, not how important the belief is, and it does not cap or raise
certainty. Certainty is judged independently as how firmly the denomination
holds the stance. See `docs/DATA_AUTHORING_RULES.md` §3.3.

## Seed pack

- [DENOM_001 — The Apostolic Church (Early Church)](DENOM_001.md): built from
  `docs/audits/audit-artifacts.tar.gz` (member `audits/2026-12-22-denom001-source-audit.md`) after source verification
  and the citation cleanup applied on 2026-12-22. Status: **audited sample**.

## Pilot cohort (quick scope, researched 2026-12-22)

| Pack | Denomination | Verified rows | Pure TODO rows | Notes |
|---|---|---|---|---|
| [DENOM_001](DENOM_001.md) | The Apostolic Church (Early Church) | 30/30 | 0 | audited sample; 97 cited refs |
| [DENOM_032](DENOM_032.md) | Roman Catholic Church (Latin Rite) | 30/30 | 0 | vatican.va CCC + Vatican II + canon law; all rows carry official loci |
| [DENOM_068](DENOM_068.md) | Eastern Orthodox Church | 28/30 (+1 partial) | 2 (ESC_02, SCR_07) | councils/confessions; some third-party English translations |
| [DENOM_102](DENOM_102.md) | Lutheran Church–Missouri Synod | 29/30 | 1 (ESC_06) | Book of Concord + CTCR reports; some FAQ pages index-only |
| [DENOM_144](DENOM_144.md) | Southern Baptist Convention | 28/30 (+1 partial) | 2 (WOR_05, WOR_06) | BF&M 2000 + resolutions; non-binding on autonomous churches |
| [DENOM_153](DENOM_153.md) | United Methodist Church | 29/30 | 1 (CHR_19) | Book of Discipline 2020/2024 read in full; umc.org some pages search-index-only |

These packs are a **source ledger for review, not corrections**: answers,
certainty and tolerance columns were left unchanged. Each pack's §4 lists the
wording that outruns or conflicts with the official sources. The cross-cutting
findings (composite answer cells, over-strong certainty, misapplied loci) are
summarised in `docs/AUTHORING_GUIDE.md#pilot-report`.

After batch 13, 44 denominations have packs (DENOM_001–040 plus the four
remaining pilot packs 068, 102, 144 and 153); the remaining 190 still need
their packs researched from primary sources before they can be treated as
evidence-complete.

## Batch 13 packs (DENOM_034–DENOM_040, 2026-12-23)

Seven new structured packs were researched for the tail of the batch-13
review cohort: `DENOM_034` Syro-Malabar, `DENOM_035` Ukrainian Greek
Catholic, `DENOM_036` Chaldean Catholic, `DENOM_037` Melkite Greek Catholic,
`DENOM_038` Benedictines, `DENOM_039` Carthusians and `DENOM_040`
Cistercians / Trappists. Each parses with `parseEvidencePack` (0 errors),
30 quick ledger rows, 10–16 catalogue sources. The first four rely on
official Eastern Catholic / Holy See documents; 038–040 rely on the orders'
own constitutions, statistics and official sites. Metadata membership
figures are date-sensitive and flagged in each pack's §4.

During the same batch, the legacy packs for `DENOM_005`–`010` and
`DENOM_032` were re-catalogued into the §2/§3 table shape so source-ID
prompts could be generated from them; their old research notes remain in
§4. Their §3 rows still point to the legacy notes (`—` + placeholder
inference), so these packs are **not evidence-complete** for those rows.

## Structured single-source-of-truth packs (DENOM_011–DENOM_015, 2026-12-22)

The quick-scope packs for `DENOM_011`–`DENOM_015` use a stricter machine-readable
format, parsed by `plugins/theocompass-authoring/scripts/evidence-pack.mjs` (`parseEvidencePack`) and required
by the one-pass authoring workflow (`plugins/theocompass-authoring/scripts/onepass.mjs`):

- **§2 Source catalogue** — table `| ID | Citation | URL | Strength | Authoritative for |`. Every written source is one row with an `S#` id, a real URL and a strength label.
- **§3 Question ledger (quick scope)** — table `| Q | Question | Certainty | Tolerance | Option(s) | Sources | Inference basis |`, one row per quick question.
  - `Certainty` is `Certain`, `Pretty Sure`, `Leaning` or `Not Sure`; `Tolerance` is `Discerning`, `Charitable`, `Extremely Accepting`, `Opposed` or `Salvation issue`. `Option(s)` lists the chosen option id(s) from the question bank.
  - If `Sources` lists catalogue ids (`S1, S3`), the row is **sourced**: the answer is written from those sources, the inference cell is `—`, and the stored citation carries the real URL with no inferred flag. Certainty is judged independently from the strength of the case (a listed source need not be `primary` or `strong_secondary` for `Certain`; a secondary-only row is not capped at `Pretty Sure`).
  - If `Sources` is `—`, the row is **inferred**: there is no direct source for that stance, and the inference cell is a specific 10–25-word explanation of WHY from the body's known authorities, practices or rejections. No source id is attached; the stored citation is an inferred basis (no URL, `is_inferred = 1`). Certainty may be `Not Sure`, `Leaning`, `Pretty Sure` or `Certain`; an inferred stance may be `Certain` when the contextual case is that strong. `Certain` with inferred-only evidence triggers a non-blocking review warning.
  - A row is never both. Inference is not silence: an inferred row still selects an option.
- **§5 Additional legacy answers** (when present) — non-quick rows that already existed in the public record (for example `GOD_04` on DENOM_011–015). They document the primary source for those visible answers and are outside the one-pass quick prompt and validator.

The one-pass prompt is generated from these tables only. Provenance is fixed by
the pack, not by the drafting model: it cannot label a sourced row inferred or
attach a source to an inferred row, and its inference basis must match the
pack's cell verbatim. When a real source is available for a question, the
row is sourced and loses any inference label.

## Structured packs, batch 11 (DENOM_016–DENOM_031, 2026-12-22)

The sixteen quick-scope packs `DENOM_016` … `DENOM_031` use the same §2/§3
structure as DENOM_011–015. They were written by four parallel research
workers and all passed the one-pass `save --dry-run` validator.

- **§1 identity cards** were re-synced from the live local D1 after the
  metadata reviews were applied (families of 017, 021, 023, 027 updated;
  founded years canonicalised; `est_members_global` null). Do not re-sync
  them from `theocompass-api/seed.sql` before export.
- **§3 rows**: 480 quick rows — 112 sourced, 368 inferred, 0 silence.
  Metadata reviews for the same sixteen denominations were applied alongside.
- **§5 Additional legacy answers** documents the two non-quick rows per
  denomination (`CHR_13`, `GOD_04`); they were outside quick scope and left
  unchanged.
- Batch report: `docs/AUTHORING_HISTORY.md#batch-11`.
