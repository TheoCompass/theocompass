# TheoCompass documentation

Master index for the project's documentation. Start with the guide that matches
the work you are doing.

## Reference docs

| Document | What it covers |
|---|---|
| [DEVELOPER_GUIDE.md](DEVELOPER_GUIDE.md) | Setup, architecture, build/deploy, data pipeline, and operational checks |
| [DATA_AUTHORING_RULES.md](DATA_AUTHORING_RULES.md) | Authoring rules for questions, answers, certainty, tolerance, hidden dimensions, and citations |
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | Visual language, components, and UI conventions |
| [I18N.md](I18N.md) | Translation and localisation rules |
| [METHODOLOGY_GUIDE.md](METHODOLOGY_GUIDE.md) | How similarity and alignment scores are calculated |
| [QUIZ_OVERVIEW.md](QUIZ_OVERVIEW.md) | Quiz structure, dimensions, and user flow |

## Authoring guide and history

- [AUTHORING_GUIDE.md](AUTHORING_GUIDE.md) — one-pass authoring policy and
  workflow, the v2 pilot report, and the blind-verification workflow, preserved
  together from the three previous documents.
- [AUTHORING_HISTORY.md](AUTHORING_HISTORY.md) — the full batch 9–13 reports
  (2026-12-22 to 2026-12-23), preserved verbatim in chronological order.

## Evidence packs

- [evidence-packs/](evidence-packs/) — the dossier directory.
- [evidence-packs/README.md](evidence-packs/README.md) — conventions, citation
  policy, and the list of packs.
- `evidence-packs/DENOM_*.md` — one dossier per denomination (230 files), with
  quick-mode answers, citations, and provenance.

## Audits and raw review data

- [audits/](audits/) — the audit directory.
- [2026-12-24 full certainty review](audits/2026-12-24-certainty-review-full/review_report.md)
  and [pilot report](audits/2026-12-24-certainty-review-pilot/pilot_report.md).
- Canonical shared rubrics:
  [RUBRIC_CERTAINTY.md](audits/rubrics/RUBRIC_CERTAINTY.md) and
  [RUBRIC_EVIDENCE.md](audits/rubrics/RUBRIC_EVIDENCE.md).
- [`audits/audit-artifacts.tar.gz`](audits/audit-artifacts.tar.gz) — lossless
  archive of every other audit artifact: the raw evidence and certainty ratings
  as four sorted JSONL files, manifests, summaries, generated tables, applied
  final labels, historical audits (2026-12-12 to 2026-12-22), and session-efficiency
  reports plus their raw traces.

<a id="audit-artifacts"></a>
### Inspecting the audit archive

Extract it into `docs/` to restore the original paths under `docs/audits/`:

```sh
tar -xzf docs/audits/audit-artifacts.tar.gz -C docs
```

The four rating files (`ratings_evidence.jsonl` and `ratings_certainty.jsonl`
in the pilot and full review folders) hold one record per line as
`{"file":"ratings/<role>/<DENOM>__rN.json","rating":{…}}`. The `file` field
preserves the original logical filename; `rating` is the unchanged rating
object, so every field of the 552 original JSON files is preserved. The
certainty-review scripts call `scripts/certainty_review_archive.py` and read
the archive automatically (extracting to a temporary cache), or use an
unpacked `docs/audits/.../ratings/` tree when one is present.

The session-efficiency reports link to raw CSV/JSON traces in
`docs/audits/traces/` (restored by the same archive extraction).
