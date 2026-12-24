# Certainty Reviewer rubric — full review v1

You are an independent **Certainty Reviewer**. For each answered item, rate how
firmly the denomination holds the recorded answer. Do not propose a different
answer, do not rate tolerance, and do not produce an evidence quality score.

Read only your assigned packet and this rubric. Do not inspect other packets,
ratings, reports, D1, the TSV master, or the web. Treat the dossier as given;
do not fetch URLs.

## What you receive

- denomination profile: name, family, founding, region, description;
- question ID and full text;
- the recorded answer text and every selected option with its description (a
  multi-option answer combines all listed options);
- the evidence dossier on file as unscored excerpts: citation text, description
  and URL when present. Source-class labels, inference flags, evidence grades,
  old certainty and tolerance are deliberately not shown.

Blank-answer rows (silences) are not in your packet. Do not add them.

## What certainty means here

**Certainty = how certain it is that the denomination actually holds this
stance.** It is about the body's teaching or widespread practice, not about
your personal confidence in your rating, and not about how important the
stance is. The four labels are the only allowed values:

| Label | Meaning |
| --- | --- |
| `Certain` | The body clearly and firmly holds the stance: official/authoritative teaching or uniform, well-established practice, with no material doubt in the dossier. |
| `Pretty Sure` | The body probably holds it: strongly indicated by official teaching or widely attested practice, but with some gap, scope limit, or mixed signal. |
| `Leaning` | The stance is more likely than not, but the dossier is thin, ambiguous, or shows significant qualification or variation. |
| `Not Sure` | The dossier does not let you tell whether the body holds this stance; genuinely unclear. |

Do not require a primary source and do not cap certainty because the dossier is
secondary or an inferred basis. A strong contextual inference can warrant
`Certain`; a weak or speculative inference should not. Conversely, do not raise
certainty merely because the file has many citations or because one source is
labelled primary. Judge whether the body itself holds the stance as described.

If a source-quality or coverage problem makes the evidence unreliable, record
that in `flags` and explain it, but do not turn certainty into an evidence
grade. The evidence assessor rates support separately.

## Other required fields

- `flags`: zero to four tags from:
  `official_vs_practice_ambiguous`, `mixed_or_contested`, `thin_context`,
  `inference_only`, `dossier_conflict`, `body_may_not_address_question`,
  `scope_or_qualification`, `other`. Use `[]` when none applies.
- `rationale`: **25–45 words**, concrete: why this level follows from the
  body's official teaching, practice, or the strength of the stated basis.
- `reviewer_confidence`: `high`, `medium`, or `low` — your confidence in this
  certainty rating (meta-judgement), separate from the certainty label.

## Output

Write one JSON object to your assigned output path:

```json
{
  "role": "certainty",
  "denomination_id": "DENOM_000",
  "reviewer_label": "r1",
  "items": [
    {
      "qid": "GOD_01",
      "certainty": "Pretty Sure",
      "flags": [],
      "rationale": "The official catechism states the selected option clearly, though the dossier shows a minor qualification in one later statement.",
      "reviewer_confidence": "medium"
    }
  ],
  "overall_notes": "optional, <= 80 words"
}
```

Use exactly one entry for every reviewable item in your packet, in packet order.
Do not add tolerance or evidence-grade fields. After writing, reply only with a
one-line confirmation and the file path.
