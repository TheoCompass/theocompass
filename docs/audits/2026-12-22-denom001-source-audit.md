# DENOM_001 source accuracy audit — 2026-12-22

Read-only verification of the sources attached to the quick-mode stances of
**DENOM_001 — The Apostolic Church (Early Church)**, written before any change.
All citations live in `source_refs` (83 rows at audit time) and are mirrored in
`.theocompass/authoring/denomination-data_quick_DENOM_001.json` on the `q:<ID>:answer_text` items.
The original audit changed no data; what was subsequently applied is recorded in
[Applied changes](#applied-changes--2026-12-22) at the end of this file.

## Method

- Read all 32 stances from local D1: selected option(s), full description, 83 citations
  (73 BibleGateway NRSVUE + 10 New Advent patristic), ids `#16`–`#140`.
- All 65 unique BibleGateway URLs returned HTTP 200; each `search` parameter matches its
  citation label (after en‑dash normalisation) and `version=NRSVUE`. Passage text was fetched
  and cached for 64/65 (the 2 Cor 13:14 page returned the right title but its passage body
  was not machine-extractable).
- Downloaded and read all 9 unique New Advent pages cited (ANF translations, Roberts–Donaldson).
  Quotations below are from those pages (abridged with ellipses where marked).

## Headline

1. **The Irenaeus II.22.4 citation on SAC_03 (credobaptism) is misapplied**, as you suspected.
   It is a recapitulation passage about Christ sanctifying every age — “becoming an infant for
   infants, thus sanctifying infants”. It argues neither for nor against the recipient's
   profession of faith, and reads more naturally on the paedobaptist side. **Didache 7** is the
   better primary source: it presupposes prior catechesis (“Having first said all these things”),
   names the baptizand as an active participant (“let the baptizer fast, and the baptized …
   order the baptized to fast one or two days before”), and describes immersion in living water.
   Didache 9:5 additionally bars the unbaptised from the Eucharist. Replace with **Didache 7**
   (optionally `Didache 7; 9:5`).
2. **Luke 3:14 on ETH_06 (Christian pacifism) cuts the other way.** NRSVUE: “Soldiers also asked
   him, ‘And what should we do?’ … ‘Do not extort money from anyone by threats or false
   accusation, and be satisfied with your wages.’” John does not tell them to leave the army;
   the verse is a standard proof text for military service being compatible with faith. Remove.
   The Justin citation is relevant but too vague: the whole of *First Apology* is cited without
   chapter; the supporting passage is **First Apology 39** — “we who formerly used to murder one
   another do not only now refrain from making war upon our enemies, but also … willingly die
   confessing Christ.” Relabel to “Justin Martyr, First Apology 39”.
3. **No citations at all on two stances:** CHR_13 (Female Diaconal Ordination) and GOD_04
   (Simple Foreknowledge).
4. **CHR_19 has an internal data error** (pre-existing, not introduced by the citation work):
   the single selected-option row holds two mutually exclusive answers — `CHR_19_A01`
   “Never; dividing Christ's church is always a grave sin” **and** `CHR_19_A03` “When a church
   officially teaches or tolerates significant doctrinal error”. All five proof texts (#23–#27)
   argue for A03 (separation over doctrinal error) and none argues for A01. The same joined
   string is in `data/TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv`. It also
   trips the 15‑word cap (`answer_text` length 19, pre-existing review warning).
5. Other misapplied or weak citations: Irenaeus III.18 on SAL_07, Didache 11–15 on SCR_07,
   2 Peter 1:20–21 on SCR_09, Acts 1:3 / 28:23 on MET_04, 1 Cor 15:3 on SAL_03. Several
   partial citations are listed below.

## Patristic citations (10) — checked against the texts

| Ref | Stance | Citation | Verdict | Evidence / why |
|---|---|---|---|---|
| #18 | CHR_01 Eucharistic Ecclesiology | Irenaeus, AH III.3.1 | **Partial** | III.3.1 is about the apostolic tradition and the succession of bishops “to our own times”. It covers the “unbroken line from the apostles” clause but says nothing about the Lord's Supper or “each local church fully the Church”. Acts 2:42–47 and 1 Cor 10:16–17 carry the Eucharistic half. |
| #30 | ESC_02 Post-Tribulationism | Irenaeus, AH V.35 | **Partial — usable** | V.35.1–2 places the “resurrection of the just” after “the coming of Antichrist” and has the righteous “reign in the earth”, with renewed Jerusalem, before the final general resurrection (Rev 20). It is genuine early chiliasm; it does not itself discuss a rapture or its timing. |
| #53 | ETH_06 Christian Pacifism | Justin Martyr, First Apology | **Partial — needs chapter** | Whole work with no chapter reference. Ch. 39 does contain the non-resistance statement quoted above. Ch. 61 is equally not on soldering. Relabel “First Apology 39”. |
| #74 | SAC_02 Baptismal Regeneration | Justin Martyr, First Apology 61 | **Sound** | 61: “As many as are persuaded and believe that what we teach and say is true, and undertake to be able to live accordingly, are instructed to pray and to entreat God with fasting … Then they are brought by us where there is water, and are regenerated … receive the washing with water” in the triune name; 61.2 “he who chooses to be born again, and has repented of his sins” is washed. Supports regeneration in baptism. (Justin also ties it to belief/fasting; the “the moment the water is applied” wording is slightly sharper than Justin.) |
| #83 | SAC_03 Credobaptism | Irenaeus, AH II.22.4 | **Misapplied** | II.22.4: “Being thirty years old when He came to be baptized … He came to save all through means of Himself — all, I say, who through Him are born again to God — infants, and children, and boys, and youths, and old men … becoming an infant for infants, thus sanctifying infants.” Recapitulation / sanctifying every age; no instruction on the baptizand's profession. Replace with Didache 7. |
| #90 | SAL_06 Synergism | Irenaeus, AH IV.37 | **Sound** | IV.37.1 “God made man a free [agent] from the beginning, possessing his own power … to obey the behests of God voluntarily, and not by compulsion of God”; IV.37.5 preserves the will free “not merely in works, but also in faith”. Direct support for the free-will side of synergism. |
| #93 | SAL_07 Infused Righteousness | Irenaeus, AH III.18 | **Misapplied** | III.18 is recapitulation: Christ “commenced afresh the long line of human beings” (18.1), “caused man to cleave to and to become one with God” and makes him “a partaker of incorruptibility” (18.7), “unless it had been God who had freely given salvation, we could never have possessed it securely”. That is incarnation/divinisation/incorruption, not infused righteousness or justification by a grace‑wrought inward renewal requiring love and good works. Remove or replace. |
| #102 | SCR_01 Holy Tradition | Irenaeus, AH III.4 | **Sound** | III.4.1: the truth is deposited in the Church; “tradition of the truth … recourse to the most ancient Churches”; III.4.2: even barbarian believers preserve the ancient tradition, “having salvation written in their hearts by the Spirit, without paper or ink”. Directly supports the Holy Tradition stances alongside 2 Thess 2:15, 1 Cor 11:2, 2 Tim 2:2. |
| #115 | SCR_07 Fallible Prophecy | Didache 11–15 | **Misapplied / weak** | Didache 11–15 does show prophets still active and tested by their conduct (“from their ways shall the false prophet and the prophet be known”, 11.8; “every prophet who teaches the truth, if he do not what he teaches, is a false prophet”, 11.10). But 11.7 says a prophet who speaks in the Spirit “you shall neither try nor judge”, which sits badly with the stance prose “must always be tested against the final authority of the Bible”; the testing named is by fruits/money, not by Scripture. Remove or replace (1 Cor 14:29–32 and 1 Thess 5:19–21 remain good for weighing/testing, though “subject to Scripture” is itself a doctrinal inference). |
| #130 | WOR_05 Word-Centered Order | Ignatius, Ephesians | **Partial — needs chapters** | Whole work with no chapter. Ephesians 4 speaks of running together in accordance with the bishop, the presbytery tuned like strings to the harp, and Christ being “sung” in concord (ordered, unified worship); 6 commends living “according to the truth”; 13 says meet often “to give thanks to God, and show forth His praise” in the unity of faith. Supports truth, order and unity; says nothing about emotion/experience. Cite “Ignatius, Ephesians 4; 6; 13”. |

## Scripture citations that need attention

| Ref | Stance | Citation | Verdict | Note (NRSVUE wording) |
|---|---|---|---|---|
| #52 | ETH_06 | Luke 3:14 | **Wrong direction** | Soldiers are told not to extort and to be content with wages; they are not told to leave the service. Remove for strict pacifism. |
| #91 | SAL_07 | Titus 3:5–7 | **Weak/partial** | “he saved us, not because of any works of righteousness that we had done, but according to his mercy, through the water of rebirth and renewal by the Holy Spirit … having been justified by his grace”. The “not by works” clause is in tension with “requiring love and good works”; “water of rebirth” is baptismal‑regeneration language. #92 Gal 5:6 is the only clean fit (“faith working through love”). |
| #87 | SAL_03 | 1 Corinthians 15:3 | **Partial** | “Christ died for our sins in accordance with the scriptures” states atonement; the other three citations (#84 Col 2:15; #85 Heb 2:14; #86 1 John 3:8) are the ones that support Christus Victor. Not wrong to include, but it does not support the chosen option's distinctive claim. |
| #123 | SCR_09 | 2 Peter 1:20–21 | **Misapplied** | The text explains the origin of prophecy: “no prophecy ever came by human will, but men and women moved by the Holy Spirit spoke from God.” It does not teach a divinely chosen leader/body as the only authoritative interpreter. Acts 15:1–29 shows a council making a binding decision but does not establish exclusive interpretive authority either — this option is thinly sourced. |
| #68–69 | MET_04 | Acts 1:3; Acts 28:23 | **Weak** | Both simply report that Paul proclaimed “the kingdom of God”. They do not evidence the stance's content (a distinct peace‑embodying counter‑cultural community). Better candidates would be in the Sermon on the Mount / Luke 4 / Romans 14:17. |
| #54–55 | ETH_09 | Romans 1:26–27; 1 Cor 6:9–10 | **Partial** | Romans 1:26–27 mentions “dishonorable passions” and the acts; 1 Cor 6:9–10 lists wrongdoers/practices. Neither says same-sex attraction itself is a culpable sin of the heart — that is an extra doctrinal step. The chosen option is not directly proved by its proof texts. |
| #45–46 | ETH_05 | Exodus 20:11; Genesis 1:1–31 | **Partial** | Support six days of creation; the “6,000–10,000 years” date range comes from Genesis genealogies, not these verses. |
| #62–63, #111–112 | MET_03 / SCR_02 | 2 Tim 3:16–17; 2 Pet 1:21 | **Partial (standard proof texts)** | Inspiration is taught (“All scripture is inspired by God …”, “no prophecy ever came by human will…”); “every word … without any error” / scientific‑historical inerrancy is a further theological inference. Acceptable as classic proof texts, not as direct statements. |
| #134–135 | WOR_20 | Mark 6:3; Luke 1:43 | **Partial** | Mark 6:3 (“son of Mary and brother of James and Joses and Judas and Simon … his sisters”) supports siblings; Luke 1:43 (“the mother of my Lord”) supports Mother of God. “Not prayed to” is not addressed by either — needs 1 Tim 2:5 (already used on WOR_21) or similar. |
| #138 | WOR_21 | Hebrews 12:1 | **Partial** | “surrounded by so great a cloud of witnesses” supports honouring them as examples of faith; it does not explicitly prove departed saints are conscious in heaven. #139 (Acts 4:24–30 prays to God) and #140 (1 Tim 2:5 one mediator) support prayer reserved for God/Christ but not an explicit prohibition of invocation. |
| #131 | WOR_06 | Exodus 20:4 | **Partial** | Directly prohibits making idols; “any visual depiction of God or Jesus everywhere — both in church and at home” is a strict application that needs the aniconic‑incarnation debate (Second Commandment and Johnson 1:18 type texts), not just this verse. |
| #19–20 | CHR_09 | Acts 14:23; 2 Tim 2:2 | **Mild / partial** | Support ordaining elders and entrusting teaching to faithful people; “not a physical chain of bishops” is a negative claim the verses do not make. Fine as positive support. |
| #28–29 | ESC_02 | 1 Thess 4:15–17; Rev 20:4–6 | **Partial** | 1 Thess 4:15–17 has the living caught up “to meet the Lord in the air”; Rev 20:4–6 has the saints reigning 1000 years (first resurrection). Together with Irenaeus V.35 they suit a premillennial, post‑tribulational reading, but “Church endures the entire future tribulation” is an inference from the sequence, not stated. |

### Sound / mostly sound citations (for completeness)

- **CHR_01**: Acts 2:42–47 (fellowship, breaking of bread), 1 Cor 10:16–17 (one bread/one body) — good; Irenaeus #18 only partial (see above).
- **CHR_10**: 1 Tim 2:5; Heb 4:16 — direct.
- **ESC_06**: Phil 1:23; 2 Cor 5:8; Luke 23:43 — direct.
- **ESC_07**: Matt 25:46; 2 Thess 1:9; Rev 14:11 — strong, though 2 Thess 1:9 (“eternal destruction”) is used by annihilationists and is the weakest of the three.
- **ETH_01**: Acts 15:1–29 (communal decision); Matt 5:21–48 (Jesus' teaching) — good.
- **GOD_01**: Matt 28:19; 2 Cor 13:14; 1 Cor 8:6 — good Trinitarian triad.
- **SAC_02**: John 3:5; Acts 2:38; Titus 3:5; 1 Pet 3:21; Justin 61 — good for baptismal regeneration.
- **SAC_03**: Acts 2:41; Acts 8:12; Acts 16:31–34 — good believer‑baptism texts; **except #83 Irenaeus, remove/replace with Didache 7**.
- **SAL_06**: Phil 2:12–13; 1 Cor 15:10; Irenaeus IV.37 — good.
- **SAL_08**: Acts 2:38; Titus 3:5; 1 Pet 3:21 — good (note “immersed” is not explicit in these).
- **SAL_14**: John 14:6; Acts 4:12 — direct.
- **SCR_01**: 2 Thess 2:15; 1 Cor 11:2; 2 Tim 2:2; Irenaeus III.4 — good.
- **WOR_05**: 1 Cor 14:26–40; 1 Cor 14:15 — good; #130 Ignatius only partial (see above).
- **WOR_08**: 1 Cor 12:7–11; 1 Cor 14:39–40 — good.

## Gaps and data issue

- **CHR_13 Female Diaconal Ordination** — zero citations. Candidate texts (not yet verified in detail): Rom 16:1–2 (Phoebe, “deacon”); 1 Tim 3:8–13; for the restriction side 1 Tim 2:11–12.
- **GOD_04 Simple Foreknowledge** — zero citations. Candidate texts: Isa 46:9–10; Ps 139:1–4; Acts 2:23. Note the “without controlling it” part is philosophical and no proof text states it in those terms.
- **CHR_19** — two contradictory selected options `CHR_19_A01` + `CHR_19_A03` (see Headline 4). This should go back to review: keep A03 with #23–#27 (or A01 with different sources); the joined `answer_text` also needs re‑selecting from the option master.

## Recommended change list (pending approval — nothing applied)

**P0 — clearly misapplied:**
1. `#83` (SAC_03): replace `Irenaeus, Against Heresies II.22.4` → `Didache 7` (URL `https://www.newadvent.org/fathers/0714.htm`). Optionally add `Didache 9:5`.
2. `#52` (ETH_06): remove `Luke 3:14 (NRSVUE)`.
3. `#53` (ETH_06): relabel `Justin Martyr, First Apology` → `Justin Martyr, First Apology 39`.
4. `#93` (SAL_07): remove `Irenaeus, Against Heresies III.18` (optionally replace with a verified infused‑righteousness source).
5. `#123` (SCR_09): remove `2 Peter 1:20–21 (NRSVUE)`.
6. `#115` (SCR_07): remove `Didache 11–15`; replace with a text that actually sets prophecy under Scripture/tradition (e.g. Acts 17:11) if the wording stays.

**P1 — partial/weak, decide case by case:**
- Relabel `#130` → `Ignatius, Ephesians 4; 6; 13`; relabel `#30` → `Irenaeus, Against Heresies V.35.1–2`; relabel `#18` → `Irenaeus, Against Heresies III.3.1` (consider dropping, or add a Eucharistic/bishop source).
- Reconsider `#91` Titus 3:5–7 and `#87` 1 Cor 15:3 on SAL_03; `#68–69` on MET_04; `#54–55` wording on ETH_09; `#138` and `#134–135` for scope; `#45–46`, `#62–63`/`#111–112`, `#131`, `#19–20`, `#28–29` for over‑claiming.

**P2 — gaps:**
- Add sources for CHR_13 and GOD_04.
- Send CHR_19 back to review (two contradictory options + 19‑word answer text).

## Limits

- Primary text checks are against the public‑domain ANF English translations on New Advent; no critical Greek/Latin editions were consulted. For Didache 7 the practical details (immersion preferred, pouring permitted in emergency, baptizand fasting) should be read in the translation cited.
- Relevance verdicts are about whether a citation supports the stance as worded; a “partial” verdict is not a claim that the stance is false.
- Replacement candidates in P1/P2 are suggestions only; their exact wording and URLs have not yet been checked or inserted.

## Applied changes — 2026-12-22

Applied to local D1 (`source_refs`, `table_name='denomination_answers'`, `field_name='answer'`,
`is_inferred=0`) and mirrored on the matching review items. Citations went from **83 to 97**.
Only `source_refs` changed; every other local D1 table is row-for-row identical to the pre-edit
snapshot. `denomination_answers.answer_text` and the selected options were not edited, and
**CHR_19 was not touched**.

### Removed (7)

| Ref | Stance | Citation | Why |
|---|---|---|---|
| #83 | SAC_03 | Irenaeus, Against Heresies II.22.4 | Recapitulation passage; reads toward paedobaptism |
| #52 | ETH_06 | Luke 3:14 (NRSVUE) | John tells soldiers to be content, not to leave the army |
| #93 | SAL_07 | Irenaeus, Against Heresies III.18 | Incarnation/recapitulation, not infused righteousness |
| #115 | SCR_07 | Didache 11–15 | Testing is by fruits/money, and 11.7 forbids judging a Spirit-led prophet |
| #123 | SCR_09 | 2 Peter 1:20–21 (NRSVUE) | Origin of prophecy, not an authoritative interpreter |
| #68 | MET_04 | Acts 1:3 (NRSVUE) | Reports Paul preaching the kingdom; no community content |
| #69 | MET_04 | Acts 28:23 (NRSVUE) | Same |

### Relabeled (3)

| Ref | Stance | New citation | Verified against |
|---|---|---|---|
| #53 | ETH_06 | Justin Martyr, First Apology 39 | `0126.htm` ch. 39: “refrain from making war upon our enemies … willingly die confessing Christ” |
| #130 | WOR_05 | Ignatius, Ephesians 4; 6; 13 | `0104.htm` ch. 4 (bishop/presbyters, Christ “sung”), 6 (live according to the truth), 13 (gather to give thanks) |
| #30 | ESC_02 | Irenaeus, Against Heresies V.35.1–2 | `0103535.txt` has paragraphs 1–2; revised rationale no longer claims the text speaks of the Church enduring tribulation |

### Added (21)

| Ref | Stance | Citation | Support for the stance wording |
|---|---|---|---|
| #141 | SAC_03 | Didache 7 | Candidates taught the Way first, then baptized; baptized person fasts; immersion in living water. Strongest early credobaptist text cited |
| #143 | SAL_07 | Titus 3:8 (NRSVUE) | “those who have come to believe in God may be careful to devote themselves to good works” — adds the good-works clause; Titus 3:5–7 retains renewal/grace, Gal 5:6 faith working through love |
| #144 | SCR_07 | Acts 17:11 (NRSVUE) | Bereans “examined the scriptures every day to see whether these things were so” — testing against Scripture |
| #145 | SCR_09 | Matthew 16:18–19 (NRSVUE) | Keys, binding and loosing given to Peter |
| #146 | SCR_09 | Luke 10:16 (NRSVUE) | “Whoever listens to you listens to me” — commissioned messengers carry Christ's authority |
| #147 | SCR_09 | 1 Timothy 3:15 (NRSVUE) | Church of the living God as “pillar and support of the truth” |
| #148 | MET_04 | Matthew 5:14–16 (NRSVUE) | Visible, distinct community: light of the world, city on a hill, good works |
| #149 | MET_04 | Romans 14:17 (NRSVUE) | Kingdom is “righteousness and peace and joy in the Holy Spirit” |
| #150 | MET_04 | 1 Peter 2:11–12 (NRSVUE) | Aliens and exiles whose honorable conduct is seen among the gentiles |
| #151 | ETH_09 | Matthew 5:27–28 (NRSVUE) | Lustful desire is already adultery “in his heart” — supports the culpable-desire clause (the step from same-sex acts to attraction remains an inference) |
| #152 | WOR_20 | 1 Timothy 2:5 (NRSVUE) | “one mediator between God and humankind, Christ Jesus” — basis for prayer directed to God alone |
| #153 | CHR_13 | Romans 16:1–2 (NRSVUE) | Phoebe “a deacon of the church at Cenchreae” |
| #154 | CHR_13 | 1 Corinthians 14:34–35 (NRSVUE) | Women silent/subordinate in the churches |
| #155 | CHR_13 | 1 Timothy 2:11–12 (NRSVUE) | Not permitted to teach or have authority over a man |
| #156 | CHR_13 | 1 Timothy 3:8–13 (NRSVUE) | Deacons; “Women likewise must be serious …” |
| #157 | GOD_04 | Deuteronomy 30:19–20 (NRSVUE) | “Choose life” — genuine human choice commanded |
| #158 | GOD_04 | Psalm 139:1–4 (NRSVUE) | God knows the word before it is on the tongue |
| #159 | GOD_04 | Isaiah 46:9–10 (NRSVUE) | God declares the outcome from the beginning |
| #160 | GOD_04 | Acts 2:23 (NRSVUE) | Cross by “the definite plan and foreknowledge of God”, yet by the hands of lawless people |
| #161 | GOD_04 | Hebrews 4:13 (NRSVUE) | No creature hidden; all laid bare to God |
| #162 | GOD_04 | Justin Martyr, First Apology 43–44 | Foreknowledge joined to free choice and accountability; “we do not say it as if they came about by a fatal necessity” |

The two gap-filling stances did not exist in the quick review (they are non-quick answers), so
their refs were created directly through the admin API with `row_id` `DENOM_001|CHR_13` and
`DENOM_001|GOD_04`.

### Review and consistency

- Quick review `denomination-data:quick:DENOM_001`: 13 affected items (the changed `answer_text`
  items plus the matching `option_ids` items where sources were attached to both) got refreshed
  sources/rationales and were re-applied; review decisions remain 127 implement and 127 items
  carried `appliedAt` after re-apply.
- `tc_authoring_export`: `masters:export`, `build:precomputed`, `generate:seed` all ok; no tracked
  file changed because `source_refs` is local D1 provenance data, not part of the generated masters.
- All 24 created or relabeled source refs returned HTTP 200; BibleGateway page titles match the
  stored citation label and NRSVUE is selected.

### Judgment calls not changed (left as-is)

- **CHR_01 #18** Irenaeus III.3.1 stays partial: it covers “unbroken line from the apostles” in the
  bishop-succession clause, while Acts 2:42–47 and 1 Cor 10:16–17 carry the Eucharistic clause.
- **SAL_03 #87** 1 Cor 15:3 stays: partial (atonement in accordance with the scriptures) but not
  wrong; the Christus Victor texts carry the distinctive claim.
- **ETH_09** the stance wording still moves beyond the texts (Matt 5:27–28 covers lust in the heart,
  not same-sex orientation as such); #151 addresses the missing scriptural basis for the
  “culpable desire” clause without rewriting the answer text. The same applies to the wording
  limits flagged for WOR_06, WOR_21, CHR_09, ETH_05, MET_03/SCR_02 and ESC_02 — these are
  content-review questions, not citation errors.
- **CHR_19** left exactly as it was: per the reviewer's ruling the existing record stands.
