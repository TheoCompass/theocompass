# The design system

The rules the app is built from, in one place. `frontend/app/[locale]/globals.css` is the
implementation; this is the part an implementation cannot say out loud — which
step to use, which recipe to reach for, and what is deliberately outside the
system.

Everything here came out of one pass over the marketing pages. Before it, the
landing page had its own type scale (nine sizes, five spellings), three headers,
five container widths, five calls to action and a 3.4MB hero photograph. The quiz
and the results surfaces were already closer to a system; they are the model this
page describes, and the last section lists where they have not been migrated yet.

## Type

Six steps, declared in `@theme`, all in `rem` so the header's size control
scales every one of them. A `px` step would be frozen no matter what the reader
asks for.

| token            | size                          | where                                              |
| ---------------- | ----------------------------- | -------------------------------------------------- |
| `--text-display` | `clamp(1.9375rem, …3.25rem)`   | the landing hero's `h1`. Once per site.            |
| `--text-heading` | `clamp(1.25rem, …1.75rem)`    | every other `h1`, and every `h2`.                  |
| `--text-body`    | `0.9375rem` (14.2–15.7px)     | prose and ledes.                                   |
| `--text-control` | `max(13px, 0.8125rem)` (13px) | buttons, nav, selects, chips, table cells.         |
| `--text-meta`    | `max(11px, 0.6875rem)` (11px) | the `.meta` line, tag text.                        |
| `--text-micro`   | `max(10px, 0.625rem)` (10px)  | chart axis labels and keyboard hints only.         |

- **Hierarchy comes from weight, case and colour**, never from inventing a
  seventh size. Sentence case below `display`, and two classes own the caps:
  `.meta` (11px label) and `.caps` (10px instrument marking). `check:tokens`
  fails an `uppercase` or a `tracking-…` that is neither.
- **The small steps carry their floor in the token.** The root font-size is
  fluid (15.1px on a phone, 16.75px from 1280px), so `0.6875rem` computes
  10.4px on the smallest screen — under the 11px the `.meta` colour was
  contrast-checked at. `max(11px, 0.6875rem)` holds the floor and still lets the
  two larger density settings enlarge the step.
- **`display` and `heading` are clamped at both ends.** Their floors used to
  resolve to 32px and 21px on a phone: a hero `h1` larger than the one it
  replaced, and an `h2` wide enough to fill the screen. They now land at 28.7px
  and 18.6px at the compact setting, 30.1 and 20.0 at regular.
- **Controls are `control`, not `body`.** A button, a nav link and a chip sit at
  13px; body copy at 14.2. A control at body size makes every action on a page
  the same loudness as the sentence next to it.
- **Two families, and no aliases.** `font-display` (Source Serif 4) is for headings
  and page heroes only, always at 600, never below `heading`, and never italic —
  the face has a real italic and we do not load it, so emphasis is weight and
  ink, not a slant. Both families are requested with their optical-size axis
  (`opsz`), so a 54px hero and an 11px label are two drawings rather than one
  scaled up. `font-sans` (Inter) is text, labels **and numerals**: `.num` gives
  scores and ranks their tabular figures, so a "mono" family was a third name for
  the second face. `font-serif` and `font-mono` are retired; `check:tokens` fails
  if either returns.
- **One weight ladder: 400, 500, 600.** 700 (`font-bold`) is retired — the
  difference between 600 and 700 at 11px is one pixel of stem, and using both
  meant two elements at the same level could disagree about emphasis. `<strong>`
  is still the right tag for emphasis and a screen reader says so, but every
  browser renders it at 700: it has to carry `font-semibold`, and `check:tokens`
  fails one that doesn't.
- **Headings are made with `Heading`**, not with `<h2 className="…">`.
  `<Heading level={2}>` picks the element and the step together, so "this is an
  h2" and "this looks like a heading" cannot drift apart; an `h1` that is not the
  hero says `size="heading"` instead of inventing a class. An `h3`
  (`size="sub"`) is `control` at 600: it names the block above dense rows, and at
  body size and 700 it read as a bold paragraph. An `h3` or `h4` that is really a
  caption — `Runs recorded`, `Choosing` — says `size="label"` and gets `.meta`,
  colour included, because the thing is metadata that happens to sit in the
  outline. One `h1` per page, and `check:tokens` fails a file that has a second
  visible one.
- **A section header is `SectionIntro`**: optional caps eyebrow, heading,
  optional `.meta` figure on the same baseline, optional lede. All three
  marketing pages open with it, and `/roadmap`'s milestone groups reuse it.
- **No arbitrary font sizes.** `text-[0.9rem]` is how a scale becomes a habit.

## `.meta` and `.caps`, the caps recipes

`.meta` is one rule in `globals.css`: sans, 11px, `0.09em` tracking, uppercase,
`ink-muted`. It lives in **`@layer components`**, not `utilities`, so a colour or
weight utility on the same element still wins:

```tsx
<p className="meta text-cerulean-800">Now in open beta</p>  // cerulean
<p className="meta font-semibold">Live</p>                       // emphasised
```

That layer choice is load-bearing. In `utilities` the rule was emitted after
Tailwind's own and won every tie at equal specificity, which greyed out eight
labels that asked for another ink and killed three hover states with them.

`.caps` is the same transform and tracking with no size, weight or colour of its
own — the caller sets `text-micro`. It is for instrument markings: the compass
axis ticks, a tag on a printable report. All ten of the call sites that
introduced it used to spell `text-micro uppercase tracking-wide` themselves and
disagreed about the tracking in three ways (`wide`, `wider`, `0.14em`), which is
the drift the recipe exists to stop. Weight and ink stay outside the class,
because only the caller knows which mark is the live one.

**The fingerprint's poles are the row, not a marking on it.** They lead it at
`text-control` in sentence case, pushed apart to the two ends of the rail they
label, because they are what the axis is a choice between — "Critical" or
"Literal" — and the axis's own sentence ("How the Bible is read") is a gloss on
that pair. So the sentence drops to `text-meta` under the rail, beside the
signed score, and the row has its heaviest words at the top and its caption at
the bottom: the eye reads the span before it reads the topic. **Both ends are set
alike — `ink` at 600 — and weight is not allowed to carry the lean.** Muting the
far pole to say which end you took was the older shape, and it made half of every
pair read as a caption when the row is a choice between two names; at exactly 0 it
also forced a special case, because neither end could be bold. The lean is on the
instrument instead: the bar grows from the centre toward the pole you sit nearest,
painted with the axis's own sweep — teal at the centre, light blue, blue, red at the
pole, blended between those four stops — with the knob at the end of it filled in the
colour it lands on, and the signed score says how far —
spoken in the row's `aria-label`,
written out when the row is opened. A one-line gloss used to hang beneath the
leaning pole ("doctrine can be revised") and it went: a midpoint row glossed both
ends at once, so it stood a line taller than every other row, and the gloss
restated what opening the row says in full. The instrument has depth and the
words do not: the slot is a groove, the reach sits in it, and the knob stands on a
contact shadow, while a pole label is still a measurement rather than something to
take hold of. Those are real shadows and the export prints them — the rasteriser
paints `box-shadow`, inset included — which is the correction recorded in the
depth rule below.

**The rail is a slot with a reach riding in it, and the sweep the reach reveals
is a place on the axis.** The slot is 10px and takes `.groove`'s recess with
`.rail-slot` on top — `inset 0 1px 2px` of 18% navy along its top, 1px of 50% white
along its bottom — so the rail is the same instrument as the stance slider's track,
deepened, because 10px is the one track here with room for a second pixel of blur;
the reach is 8px and sits inside it, recessed rather than lit, on the
`--progress-fill-shadow` stack, so it reads as liquid in the slot and the knob is
the only convex thing on the row; and the knob is the slider's thumb at 16px, filled
and ringed with the colour the sweep has at its own coordinate, standing on
`.rail-marker`'s contact shadow. All of it is depth drawn the way every other depth cue in the product
is drawn, and the saved PNG prints it: this was spelled as gradients for two passes on
the belief that the rasteriser dropped `box-shadow`, and `html2canvas-pro` 2.x parses
and paints it — inset and outer, with spread and blur. The capture runs on the fork's
context renderer (`lib/export-capture`), the one renderer every engine can run, at two
device pixels per CSS pixel — so the rail prints at the size the page draws it. 2.0.2
printed every blur at half size in a 2x capture, which is why the rails were captured at
1:1 for a while; 2.6.6 scales shadow and filter metrics to device space, and the
fingerprint is captured at screen resolution again.
Hand-copying the tokens into gradients so the two idioms could not drift was the cost
of that belief, and it is gone.

The reach is painted with the axis's own sweep: `cerulean-200` — the slot's own
colour — at the centre line, `cerulean-400` at 30% of the half-track, `cerulean-600`
at 65%, and `punch` at each pole, mixed in a straight line between those four stops
rather than cut into bands, stretched across the half-track and not across the rod.
It lives in `globals.css` as `.rail-reach`, and the one per-row number is
`background-size`, the half-track expressed in rod widths, which comes from the same
`railGeometry` call that returns `left`, `width` and `reachHex`. A `data-flip`
attribute reverses it for a left lean — the gradient turns from 90deg to 270deg and
its anchor moves to the right end — because the fill's `left` and `width` are the
animation, so the element that animates is left unmirrored; and the direction is read
from `pct` and not from the copy's `isLeft`, which also carries the "no lean at the
midpoint" rule the geometry does not have. What the sweep states is *position*: a
coordinate on the axis is one colour on all fourteen rows. Because the four stops are
the four colours `LEAN_STEPS` gives the four words, the shade still says which rung of
the ladder a row is on in the large, and because the stops are `RAIL_SWEEP`'s axis
coordinates and never fractions of a bar, a short reach shows the first of the sweep
and no tip can claim a pole the score did not reach. The payoff is the knob, which is
filled with `reachHex` — the gradient's own colour at the rod's tip, mixed in TS from
the same four stops rather than read off the element, which is also what lets the
export card carry the identical hex — and is therefore the exact colour of the band
under it at every score and not only at the four stops. The knob itself is the
constant size and it does not grow on hover: the row's control is opening it, so a
thumb rising under the pointer would promise a drag the rail does not have.

The knob is filled *and* ringed in the colour of the band it stands on, and that is a
new failure mode for a marker: the ring used to be the stronger half of the disc, and
now it is the body's own colour, so there is nothing inside the disc to contrast
against. The edge therefore moves
out of the disc and into `.rail-marker`'s contact shadow — 1px of 28% navy and 2px of
30%, the darkest the depth scale allows rather than the softer `--depth-plate` — and the
weakest case is the centre by construction: a disc of the slot's own teal on the
slot's teal, 1.00:1 in the fill, where the shadow, the disc's overhang on the white card
beside the rod and the numeral are the whole of the separation. That weakest case is
also the point: a marker whose fill is the colour of its ground states the ground, and
the separation is the contact shadow's job, not the fill's. The comparison diamond
takes the same class with the gap's hex, and its worst pair is a significant gap
(`#c1121f`) on a decisively-leaned red rod (`#e63946`), 1.49:1 — shadow-carried by design,
which is why the class uses the full allowed depth rather than a hint of it. The two
series stay apart by shape — circle is you, diamond is the other tradition — never by
colour.

This is the second time the rail has carried four colours, and the first attempt is worth
recording, because it looked like more information and was less: four tints picked one per
score — neutral, moderate, strong, extreme — in one hue, where neutral and moderate were
one step of teal apart, so the colour was a code in front of a legend and the legend named
a colour the row's own knob never matched. What the shipping version adds is the three
things that failure lacked: hues that can be told apart at 8px, a knob that repeats the
colour at the point of reading, and a sentence that says the word the fill is on its
way to. The key is one line in the panel's header and one in the export intro, because a
saved PNG has no expanded sentence to carry the word; magnitude is still the bar's
length, the knob's position, and the ±100 scale.

The reach has been rewritten five times, and the first two failures are worth
keeping because they are one mistake facing opposite ways: both asked the shade to
agree with the length. The first version began at the track's own `cerulean-200` so a
short reach would grow out of the track with no seam at the centre — and since the
track *was* the gradient's first half, a reach of 15–30%, which is where most axes
sit, measured 1.00 / 1.15 / 1.44:1 against the track at 0 / 10 / 25% of the slot. A
faint start is not a quiet start, it is no start: most rows read as empty, which is a
worse lie than any tint ever told.

The second version fixed the start by opening at white, with its stops rescaled into
each bar — white at its base, navy at its tip, however long the bar was — so every
row that leaned at all ended in the pole's own navy: fourteen rows claimed fourteen
poles and the shade distinguished nothing, colour decoration in the one place a
reader looks for a second opinion on the length. White was also the wrong start for a
slot that is teal and not paper: the brightest pixel on the row sat in the middle of
the track, and a knob in the middle of the row stood on a 1.4:1 body.

The third version stopped asking the shade to agree with anything: one constant sweep,
`cerulean-500` to `cerulean-800` across every reach, so nothing about the shade could
disagree with the length. It was honest and it was mute. The shade said "this is a
filled rod" and nothing else, and a rod of one colour cannot tell the knob which ground
it is standing on, so the marker had to keep one set of colours for every position it
could land in.

The fourth version moved the shade off the score and onto the axis: one continuous
`cerulean-200` to `cerulean-800` sweep stretched across the half-track, so a coordinate on
the axis is one colour on all fourteen rows and the knob could start taking its ground.
What it could not do was be read: most axes sit between 15 and 30% of the half-track,
where the fill ran 1.56:1 and 2.64:1 against the slot, so a column of fourteen rows had
no colour to scan with.

The fifth version kept the fourth's coordinates and cut them into the four steps the
words already named, and the sixth — the one shipping — keeps those four colours and
stops cutting between them: `cerulean-200` at the centre line, `cerulean-400` at 30% of
the half-track, `cerulean-600` at 65%, `punch` at the pole, mixed in a straight sRGB
line. The stops are the colours `LEAN_STEPS` gives the words; the words' own cuts
(`6 / 22 / 38` of the 50 points from the centre) are now theirs alone. The fill measured
on the paper card and against the slot the rod grows out of:

| at | from centre | fill | on white | on the slot |
| ---: | ---: | --- | ---: | ---: |
| 0% | 0 | `cerulean-200` | 1.37 | 1.00 |
| 12% | 6 | `#aacfd2` | 1.67 | 1.22 |
| 30% | 15 | `cerulean-400` | 2.31 | 1.69 |
| 44% | 22 | `#689db0` | 2.98 | 2.18 |
| 65% | 32.5 | `cerulean-600` | 4.59 | 3.36 |
| 76% | 38 | `#786682` | 5.22 | 3.82 |
| 88% | 44 | `#af5064` | 5.06 | 3.70 |
| 100% | 50 | `punch` | 4.17 | 3.05 |

Three of those numbers are the price and are accepted. The centre is the slot's own teal
and runs 1.00:1 against it, because a slight lean is the shape of not leaning: nothing is
painted on those rows and what carries them is the knob at the end, the reach's own
`--progress-fill-shadow` and the numeral. The fade then spends what the fifth pass's cut
bought — at the first word's edge the fill is 1.22:1 against the slot where a hard band
gave 1.69:1 — and it is worth it because the shade is a coordinate now and not a fourth
statement of the score: the length, the knob's position and the ±100 scale already say
how far the lean goes. The leg from `cerulean-600` to `punch` crosses a mauve (`#786682`
at 76%) because a straight blue-to-red line in sRGB has to; it holds 5.22:1 on the card,
it occurs only past 32.5 points from the centre, and it is the stretch where red is being
reached for. Blue to red is still the one move an 8px rod cannot fake, and it still
happens only where the reader has actually leaned.

A ramp owes the reader a key, and that cost is what sank the first attempt. It is paid now
because the rail also carries the ramp at the point of reading: the knob is filled with
`railSweepColor`'s mix of the same four stops, so it is the exact colour of the ground it
stands in — not one of four discs dropped onto a fifth shade — and a reader who never
looks at the header still learns the code from their own marker. What must not come back
is a stop that is a fraction of a bar, which is what once turned fourteen tips into
fourteen poles, or a gradient whose stops are rebuilt per row: every stop here is a
coordinate on the axis, so a short reach simply shows the first of the sweep. A fade
between two named stops is not a fifth magnitude — it is the position between two named
ones, and the length already states position in its own unit.

**Rows are held apart by space and a falloff.** 16px of padding above and below
each axis — 32px between two of them — against 4px for the widest gap inside a
row (poles → rail, caption → verdict) and 2px from the rail to its caption. The
ratio is the rule, not the numbers: at 8px inside and 25px between, both breaks
were the same size, so a column read as one field of even spacing rather than as
fourteen rows. At this length the ratio alone is not enough either, so each row
opens on a shadow instead of closing on a line: `.deck-row` lays 6% navy across
the row's top edge and spends it in 10px, which is the row above passing over this
one. At its darkest pixel that is `#f1f3f5`, 1.11:1 on white — the same weight as
the `cerulean-50` band it replaced — but a gradient has no far side, so it reads as
depth rather than as a second surface, and nothing is drawn on it: a row's first
line starts 16px down, where the falloff has already reached zero. That is what
keeps it free — `ink` 11.1:1 and `ink-muted` 5.04:1 on the edge, against 4.95:1
and 4.63:1 on the open tint, which remains the darkest ground any word sits on;
the only graphics near the falloff are the rail's own: the knob filled and ringed in
its step's colour, whose weakest state is the slot's teal at 1.37:1 on white, and
`.rail-marker`'s contact shadow standing it off the row, which on white reaches about
1.3:1. It starts at the group
heading's own rule, so the rule reads as casting onto the first row. The rows
container keeps 8px of white below the last row and none above the first, which
keeps a tint off the card's rounded corners without an `overflow-hidden` that would
clip the rows' focus rings. **The frame stays a 1px `rule`**: `#d7e3e0` on the
`#ffffff` card is about 1.3:1, so a 1px line of the frame's own colour drew nothing,
and even in `rule-strong` one pixel is a hint where two read as a ruled edge. A group
is named by its caps label and its axis count, never by line weight, which is why the
group heading and the card edge stay lighter than the rows inside them.

The #1 match is not a deck. It is the one card on the page whose inside has no
edge at all: the header, the `Details` summary and the body that summary opens
are one plate, parted by nothing but whitespace and the `meta` labels — no
`border-t` between them, no `.deck-row` falloff on either, and `open:` on the
`<details>` keeps the summary and its body one tinted surface while it is open.
The body used to sit on `paper-raised` under a tinted summary, so the block
darkened, stopped and resumed below a hairline, and the falloff that replaced
the hairline was no better: the 6% navy band `.deck-row` paints across a block's
top 10px belongs to the deck, where it is a group frame passing onto its first
row. Here it landed across the top of the word "Details" and, one block down,
immediately above the button row, where it read as a shadow lying over the text
rather than as an edge between two blocks — and a shadow with nothing casting it
is just dirt on the page. The 3px band that coloured the score's tier down the
card's left
edge went the same way: the tier is already the dot, the badge word and the
arc's tone, and a band down one side said it a fourth time in a currency no other
card in the product uses. What is left is `.card` and `shadow-lift` — the
elevation the system reserves for the #1 match, and the only shadow the card
casts, because it is the only thing on it that stands above another surface —
with the rank badge, which is the cue a shadow is never allowed to carry alone.

That rank badge is desktop-only, and the heading beside it is `break-words`. Rank was
already stated on a phone by `#1 of {total}`, which closes the meta line, and the plate
cost the name 32px of a column that only has 193px at 375px. A tradition's name is a
proper noun, so it gives the line no soft wrap points, and `(Unprogrammed/Liberal)` is
22 characters wide at `text-heading`: its tail painted past the heading's box and under
the `ScoreArc`'s ring, which is a later sibling and therefore drew on top of the
letters. That is the phone-only failure mode to keep in mind here — the same heading
reads perfectly at desktop, where it has ~560px, so the card has to be checked at 375px
and not at a wide window. Where a word cannot be broken differently, the heading breaks
it: a name set over two lines is the accepted outcome, letters under the ring is not.
The earlier rule still holds below `sm` — a shadow is never the only cue to rank, and
`#1 of {total}` is the cue, in words. The sticky bar carries this same string at
`line-clamp-2 break-words` for the same reason, after a name was cut to
"Independent/Liberal Cat…" beside the download button.

The runner-up list is that deck in a plain card, and it was the last block on the
page built to a different recipe: a rule under its heading, a `border-b` under
every row, a `cerulean-50` band behind the front three and a `border-t` over the
opened body — four ways of drawing a divider where the fingerprint has one. The
heading moved inside the frame, over that single rule, so the rows begin on the
same falloff the group cards use; `pb-2` keeps the last row's tint off the bottom
corners exactly as the fingerprint's rows container does; every row is a
`.deck-row` carrying hover and open on the same `cerulean-100/70`. What marks
ranks 02 and 03 now is weight — `font-semibold text-ink` against `font-medium
text-ink-soft` — and nothing else, which is the fingerprint's argument again: a
band would have made the front runner a different species of row rather than the
same row, better. The row's `px-3.5` is the only left edge in the block: the meter
gave up a 1.6rem indent and the opened body gave up a third.

The falloff is the third answer to this question and the first that is an edge. The
rows once closed on a full-bleed 2px `rule-strong` seam, which the fingerprint
carried for one pass and which took three fixes to be seen at all: `rule` at 1.3:1
drew nothing at 1px, `rule-strong` needed two pixels to read as a ruled edge, and a
row's own `border-b-2` inherited the group card's `px-3.5`, so the line stopped
14px short of the frame on both sides. Three fixes to make one line visible is the
tell that the line was too loud for its job — the heaviest edge on the card should
be the row's words, not the space between rows. The seam gave way to `cerulean-50`
bands (1.07:1), and the bands were quieter but still wrong, because a band is a
*ground*: it could not coexist with the row's own hover and open tint, so the two
had to be composited into a third value (`#e5f1f0`, 1.08:1 off the band) that every
later change had to keep in step. `cerulean-100` was never the answer either: at
1.19:1 it starts to read as a second kind of row, and it drops the aligned verdict
to 4.40:1, under AA. A falloff is drawn as a gradient and not as a `box-shadow`, and
that is no longer the rasteriser's doing — the PNG prints shadows now. It is the
shape: a falloff has one edge and no far side, it belongs to the row rather than to
anything standing on it, and a shadow would need a box to cast it and would be
clipped by the row above. `.chart-grid` is the same species of mark, a texture rather
than an elevation.
The PNG takes the same falloff, from the same class: it used to keep a 2px
`border-b-2` on the grounds that an image is read whole and a tint does not survive
greyscale print, and that divider went with the seam, because the two surfaces are
read as one design and a line the screen does not have is a line the reader has to
reconcile. The PNG's own `pb-1` foot keeps its last edge off the rounded corners.

**A row is also a hit area, and the tint is its state.** Hover and open paint
`cerulean-100/70` (`#e9f3f2`, 1.13:1 on white) across the whole row — the button
*and* the definitions it opens, because the tint sits on the wrapper that holds
both. That is what makes an open row one surface: the older shape filled the header
and then drew the definitions in a `rounded-card` box with its own `cerulean-50`,
so the row darkened at the top, stopped, and resumed on white 12px lower.
Everything drawn on the tint has to stay AA: `ink-muted` reaches 4.95:1 and the
aligned verdict's `#1f7a5f` 4.63:1. That is why the fill is 70% and not solid
`cerulean-100`, where the same two colours fall to 4.70:1 and 4.40:1, and why
`cerulean-200` is not the fill either (`ink-muted` 4.10:1). The rail track moved
`cerulean-100` → `cerulean-200` in the same pass, because a track in the fill's own
colour vanished on every row the reader touched — and the fill no longer begins in
that colour: it begins white at the midpoint, so the track is the darker of the two
at the centre and the loop cannot close again. Open is signalled by the rotated
chevron and the opened sentences, never by a deeper fill: a second tint would read
as a different kind of row rather than as the same one opened. The pointer never
carries the state alone — the cursor, the chevron and the fact that every row is a
button say the same thing — and a closed row is separated from the one above it by
the falloff, which survives hover because `background-image` paints above
`background-color` on the same element: no state has to be replaced or recomputed.

## Layout

`Container` is the only page column, and a page's masthead uses the same width as
its body — that is what makes two left edges agree at 1440px.

| width     | class           | where                              |
| --------- | --------------- | ---------------------------------- |
| `page`    | `max-w-[84rem]` | results and dashboards             |
| `reading` | `max-w-[64rem]` | `/roadmap`, long single columns    |
| `prose`   | `max-w-[46rem]` | quiz questions, a form             |
| `article` | `max-w-3xl`     | the landing page, `/changelog`     |
| `full`    | `max-w-none`    | heroes, export canvases            |

Gutters are `px-5 md:px-8 lg:px-10` for every column. **A band that bleeds to the
viewport edge takes the negative of exactly that** (`-mx-5 md:-mx-8 lg:-mx-10`),
or it will not sit flush with the column it belongs to — `/changelog`'s sticky
month rows are the one place that does it.

`Section` is a full-width band: the ground (`paper` or `raised`), a hairline
underneath, and the vertical rhythm (3 on a phone, 4 from `sm` up), with the
column already inside it. A band owns colour and space; the column owns width and
gutters.

**A two-column list of unequal groups is a split, not a grid.** The fingerprint's
four group cards hold 4, 3, 5 and 2 axes, and a grid row is as tall as its taller
card, so each short group left a blank band under itself — a gap with no reason a
reader can see. `FINGERPRINT_COLUMNS` splits the groups where the running axis
count is closest to half (7 + 7) and each column is its own stack, so both end
level, the declared order survives, and opening a row grows that column alone. A
CSS `columns-2` masonry closes the same bands but re-flows cards between columns
every time a row opens, moving the thing being read. Below `lg` the two stacks are
one column, in the same order.

## Shape

One radius: `--radius-card` (6px). Plates, cards, panels, dialogs, inputs,
buttons, chips and tags are all the same box, and a small plate does not get a
different corner from a large one.

`rounded-full` is a circle, not a corner: dots, rings, the compass markers, the
radio and checkbox dots. It is allowed wherever the thing genuinely is round, and
nowhere as a corner treatment — a chip is a box.

`rounded-none` is allowed, because zero is how a plate sits flush inside another
or bleeds to the viewport edge (the drawer is full-bleed, so it has no corner to
round). `rounded-t-card` (and `-b`, `-l`, `-r`) is allowed for the same reason
from the other side: the compass's plot and its detail card are two panels that
share an edge, so one rounds its top and the other its bottom.

**A four-sided box has a corner.** A bordered or filled element with padding —
a card, a panel, an input, a button, a tag, a notice — is a box, and a box with
square corners next to a `rounded-card` neighbour reads as a rendering bug. The
rule cuts both ways: a box that is rounded must also clip its children
(`overflow-hidden`) when they paint to the edge, or a tinted header strip will
paint square corners over the radius it sits inside.

**A raised plate is `.card`.** Its three declarations — `paper-raised` ground,
`rule` hairline, card radius — were written out at nineteen call sites and are
now spelled once, in `globals.css`. The recipe sets a background *and* the whole
border, and custom utilities are emitted after Tailwind's, so a surface that
needs its own ground (`md:bg-transparent` on the roadmap, which is a plate on a
phone and a rail row on a wide screen) cannot be a `.card`: the override sits at
the same specificity and loses by source order, silently. That one keeps its
class list, and says so at the call site. The match row used to be the second
exception, on a `border-l-[3px]` that coloured the score's tier down one side;
the band went, and with it the exception.

**A well is the plate inside a plate.** `.well` is the paper ground and the
`rule` hairline — a chart's plot, a figure inside a stat panel, the question at
the top of the quiz. Thirteen plates wrote that out by hand. It reads as
recessed only because its parent is a `.card`; on a paper ground it is a plain
box, which is what the quiz wants, so the recipe asks nothing of its parent.
The compass plot's on-screen branch keeps its own class list: it shares an edge
with the detail card beneath it and rounds only its top, and a well would round
the bottom too.

**A field is a hairline, not a plate.** `.field` gives an input, select, textarea
or picker box its `rule-strong` edge, its corner and its focus ring. The ground
stays with the surface it sits on — a raised field on a raised card has no edge
to show, which is why the feedback textarea is `bg-paper` inside a `card`. The
ring is the reason the recipe exists: six of the ten fields had no focus state
at all and one had it in the accent hue, so a reader tabbing down a form saw
"focused" change colour between controls. It is cerulean now, and every field
gets it.

It also now sits *in* its surface: a 1px navy inset inside the top edge and the
light bottom edge a `.well` has. That is a shadow line, not a repaint, so
`bg-paper` on a card and a field on paper still read against their parents.

Two things keep this honest. The tokens hold one radius, and `check:tokens` fails
any `rounded` that is not `card`, `full`, `none` or a side of `card` — including
`rounded-t-[1px]` and a bare `rounded` — and fails any four-sided box that has no
corner at all. The check matters more than the token: deleting a radius
token does not delete the class that asks for it, and a `rounded-pill` whose token
is gone renders a square corner with no error at all. That is how five radii
survived one refactor.

## Controls

- `Button` / `ButtonLink` / `IconButton` from `_Button.tsx`. Three variants —
  `primary` (the one action a surface exists for), `secondary` (a real
  alternative), `ghost` (navigation, tertiary) — and two heights, 40px and 44px,
  so the same control is a touch target on a phone.
- Destructive intent is `tone="danger"`, not a fourth variant: a red fill is still
  a primary action, it just says what it will do.
- A navy ground is `tone="inverse"`: the primary becomes a paper plate (white on
  navy is the most contrast a dark surface can offer), the secondary a cerulean
  hairline, the ghost cerulean text. The hero is the only caller today.
- Navigation stays a link (`ButtonLink`); `Button` is for actions.
- **A filled control is a plate; a hairline one is flat.** `primary` — and its
  `danger` and `inverse` tones — carries `shadow-plate`; every variant presses
  1px on `:active`. `secondary` and `ghost` keep their hairline, which has no
  thickness to lift. `elevated={false}` takes the plate off a filled control that
  sits on a surface already standing on a rung (the #1 match's buttons); the fill
  still says what kind of action it is. Not `className="shadow-none"`:
  `.shadow-plate` is hand-written in `@layer utilities`, after Tailwind's own, so
  a plain `shadow-none` loses at equal specificity — the same trap `.meta`'s
  comment records.
- `buttonClasses({ variant, size })` is the escape hatch for a control that has to
  stay a native element — a `<summary>`, a filter chip with `aria-pressed`.
- **A control carries the hand.** `globals.css` gives `button:not(:disabled)`,
  `[role="button"]`, `summary`, `select` and the checkbox/radio/range inputs a
  pointer in `@layer base`, and `a[href]` gets one from the browser. A clickable
  that is none of those — the compass's chart marks and legend swatches, a
  `role="option"` row — says `cursor-pointer` at the call site, and
  `check:tokens` fails one that does not. A disabled control keeps the arrow,
  unless it has to explain itself: the choice card at the selection cap says
  `cursor-not-allowed`, and the status a moderator has already chosen says
  `cursor-default`.
- **A state is a fill or a tint, never a ground.** A control that is *on* takes a
  fill: `bg-accent` with white on it — the density dial, the label cloud's view
  toggle, `Button` primary. Content that is *chosen* takes a tint: a soft ground
  with a coloured hairline, because the reader is choosing the card, not throwing
  a switch. Navy is neither: it is the ground the results card is printed on.
  Without this rule the same idea had four spellings, and the label cloud's
  toggle filled with navy while the dial beside it filled with accent.
- **White goes on `accent` and `punch-ink`; paper goes on `ink`.** The split is
  not a preference — a fill is a surface the site painted, so its text is the one
  pure white; navy is the site's own dark ground, and paper is the ink it was
  checked at (11.6:1). `Button`'s `danger` uses `punch-ink` for the reason the
  token exists: white on plain `punch` is 4.17:1, under AA at `control` size,
  and 6.2:1 on `punch-ink`.
- **A long list is typed into, not scrolled.** A native `<select>` cannot be
  typed into on most platforms, its type-ahead only jumps by whole prefix and it
  cannot report which row is highlighted, so anything with a couple of hundred
  names behind it is one plate holding a field, an answer and a list:
  `PickerBox` in the feedback card, `DenominationPicker` in the fingerprint. The
  answer prints inside that plate, because the field has to stay empty to be
  typed into. The list either grows the plate (when it is the last thing in its
  card, as in the feedback form) or hangs under it in local stacking (when the
  content below must not move, as above the fourteen axes) — the position is the
  only thing that differs, never the keys or the folding rule.

## Layers

One ladder, in the order things must cover each other. `globals.css` repeats it
where the utilities are defined; this is what each rung means.

| z  | what                                                                       |
| -- | -------------------------------------------------------------------------- |
| 0  | a wash painted inside its own parent — the hero's ground, the chart grid     |
| 10 | local stacking only: a native radio over its label, the drawer inside the masthead, a picker's list over the panel under it, `/changelog`'s sticky month rows |
| 20 | the results page's section row, which slides under the masthead             |
| 30 | the masthead (`SiteHeader`, `_PageHeader`), and the quiz's *progress saved* pill |
| 40 | the consent bar                                                             |
| 50 | dialogs, and the skip link                                                  |

The results row is 20 and not 30 because it has to pass *beneath* the masthead it
scrolls under; 30 would put the section labels over the wordmark. Nothing goes
above 50 — `z-60` existed only for the landing page's sticky call to action, which
is gone.

The drawer is a child of the masthead, so it shares its 30: a modal sheet that
belongs to the header cannot outrank the header. The drawer is at the top of the
screen and the consent bar is at the bottom, so they do not compete — and the
scrim paints *beneath* the consent bar, which keeps a control the reader has not
answered yet readable and reachable.

## Modals

Anything that takes over the screen uses `useModalA11y` (`_useModalA11y.ts`):
Escape closes (and a control that consumed Escape first wins), focus moves in and
returns to the trigger, Tab stays inside, body scroll is frozen, and
`document.body.dataset.dialogOpen` tells the quiz to stop listening for `1`–`4`.
`Dialog` and the phone drawer both use it. A new overlay must not re-implement any
of that.

## Motion

- The vocabulary is a handful of keyframes in `globals.css`:
  `animate-fade-in-up`, `animate-bar-grow`, `animate-rail-open`,
  `animate-pulse-slow`, `animate-tick-pop`, `animate-quiet-settle`.
- Every one of them is disabled by the global reduced-motion guard. If you add an
  animation, add `motion-reduce:transition-none` to any `transition-` you add with
  it.
- Nothing that carries meaning may depend on animation: the disclosure, the drawer
  and the dialogs all work with motion off.
- The quiz's three no-answer controls — *None of the above*, *This question
  doesn't apply to me* and *I reject the question* — all affirm nothing, so all
  three settle: `animate-quiet-settle` dims the card once and returns it. The red
  one used to recoil 3px instead; it does not any more, because two
  acknowledgements for one idea made the red card look like a different species of
  answer, and its colour, border and tick already say which door was taken. The
  animation runs on the `selected` state, so it plays once per selection and
  cannot loop, and it is never the only carrier of the answer, which is why the
  guard can delete it without losing a word.

## Depth

Depth is a closed scale of three navy-tinted shadows, two insets and one gradient
edge, defined in `globals.css` and enforced by `check:tokens`:

| class | use |
| --- | --- |
| `shadow-plate` | a resting card or panel, a filled `Button`, a belief chip, the chosen segment of a switch |
| `shadow-lift` | hover, keyboard focus, selection, the #1 match |
| `shadow-float` | dialogs and the phone drawer |
| inset in `.well` / `.field` | plots, figures, inputs |
| inset in `.groove` | a track — the stance sliders', the `MatchMeter`'s, and the `ScoreArc`'s ring channel. Recessed, with no ground or border |
| `--progress-fill-shadow` on `.rail-reach` | a fill's own cross-section — the fingerprint's reach, a rod in a channel, not a cast shadow |
| `--progress-fill-shadow` on `.gauge-fill` | the same cross-section on a meter's rod: the rail's recipe without its sweep and without its width transition |
| contact shadow in `.rail-marker` | the fingerprint's knob and comparison diamond — a marker filled and ringed in its own colour has no rim left to carry it |
| gradient top shade in `.deck-row` | the fingerprint's stacked rows and the runner-up list's — the row above casting onto the one below, not an elevation. A touch target just under a panel edge is not a row in a deck; that band on the #1 match read as a shadow over its text and was removed |
| `float-up` | the consent bar, the one bar that sits over content from below |

The colour is navy (#1d3557) at 4-30%, never black: on honeydew a black
shadow reads as dirt, a navy one as an edge. Offsets are short (1-2px contact,
24-80px ambient at negative spread), so a plate looks lit rather than hovering
in fog. The values live in `:root` as `--depth-*` rather than inside the three
classes, because the pressed state is the plate inverted and not a fourth
elevation.

Each raised stack also carries a **bevel**: 1px of white inside the top edge
and 1px of navy inside the bottom border, with a recess (`.well`, `.field`,
`.groove`) turning the pair the other way, because a recess catches light where
a raised plate loses it. The lit line only reads on a tinted plate — white on
white is nothing — but the bottom line reads on every white card, and that is
what separates a printed plate from a pasted one.

**A card is lifted off the page; a control is pressed into it.** A filled
`Button` stands on `shadow-plate` and, on `:active`, drops to `--depth-pressed`
and travels 1px down (`.press`). Secondary and ghost controls stay flat — a
hairline has no thickness to lift. `.lift:focus-within` gives a keyboard
reader the raise a mouse gets, `.lift:active` puts the card back on the plate,
and both the lift and the press gate their transform on
`prefers-reduced-motion: no-preference`: the shadow change is the state and
always ships.

**Depth does not stack.** One surface is one rung: a card that already stands on
`shadow-lift` or `shadow-plate` does not have a control inside it cast a second
plate a pixel below the first, because the eye reads the pair as one soft edge
under the fill rather than as two heights. A filled button on such a card says
`elevated={false}` and keeps its fill; the 1px `:active` press is left, since a
control still moves when pressed even where nothing lifts. The plate is the only
thing that goes — a raised card inside a raised card is the same mistake, which
is why the #1 match holds one plate from its header down through the `Details`
body and never a second surface inside it.

**Depth marks what you can take hold of, or a slot with a rod in it — never the
value itself.** A shadow's area grows with the length of the bar under it, so
shading a bar's *fill* would state the value twice, the second time as weight.
What a recess may mark is the channel and whatever runs in it, because both have
a fixed cross-section: the shade is a profile, no pixel of it is gained or lost as
the number moves, and length stays the only thing stated.

Two conditions, and a mark needs both — the slot is recessed *and* the thing in it
is a constant thickness. Where either fails the mark stays flat. That is why the
stance sliders are the only bars with something to grab: their thumb stands on
`--depth-plate` and the track it rides is a `.groove`, so the control reads as a
knob in a slot. The `MatchMeter` and the #1 match's `ScoreArc` take the same
anatomy at their own scale — a `.groove` track, a fill carrying
`--progress-fill-shadow` as its cross-section (`.gauge-fill`), 8px of rod and 3-5px
of stroke — so a score reads as an instrument rather than as a diagram, and
neither bar nor ring gains a pixel of shade as the value climbs. The
`CertaintyMeter` slots, the quiz's progress bar and the roadmap's stay flat: they
are the same kind of measurement without the instrument, and a bar that is not a
slot gets nothing.

The fingerprint rail is where that anatomy came from rather than an exception to
it — slot, recessed reach, contact-shadowed knob, all three at a constant size
(the knob a 16px disc, the reach an 8px rod), which is what makes
`--progress-fill-shadow`'s 1px top edge and 2px blur a cross-section and not a
cast shadow. The arc comes by its recess a different way, because an inset on its
container would paint *beneath* the svg: a `.groove` is laid over the ring as a
sibling, and lands on the stroke's outer edge only because the stroke is centred
on the circle (`radius = (size - stroke) / 2` puts its outer half exactly on the
box) — 1px of a 3px stroke at 12%, which is enough to sit the ring down and not
enough to swallow its tone. Its track moved `cerulean-100` → `cerulean-200` with
the rail's, since `cerulean-200` is the slot colour. The meter kept
`cerulean-100`: it is 8px tall, and the faintest tier has to stay visible against
the track, where against `cerulean-200` (1.37:1 on white) the light tier stops
reading as a fill at all.

This rule used to give a second reason — the export canvas is rasterised without
`box-shadow`, so a depth cue would be on screen and missing from the PNG. That is
not true of `html2canvas-pro`, which parses and paints `box-shadow`, inset and outer,
spread and blur included, and the capture in `lib/export-capture` runs on the fork's
context renderer at two device pixels per CSS pixel, so the saved fingerprint rail
carries its recess, its reach and its markers' shadows by construction rather than by
a second set of values the two surfaces could drift apart on. Two
classes in `globals.css` were spelled as gradients to dodge
a limitation the renderer does not have: `.rail-slot` is `.groove` with a deeper recess,
and `.rail-reach` is the axis's sweep (its only per-row input is `background-size`, which
is geometry, not colour). `.rail-knob-contact` is gone altogether — it was a 24px radial
faking the shadow that `.rail-marker` now is.

The fade is reached by a choice and by nothing else. Nothing in the label cloud
recedes while the pointer crosses it; open one belief and every other chip drops
to 80%, the measured floor at which its text and its tinted border still clear
AA. A preview of a state puts the page's emphasis on the pointer's last position
rather than on the decision the reader actually made.

**One shadow per stack.** A plate inside a plate is a `.well`, never a second
shadow; a card inside a card is the one arrangement this scale cannot
describe. Gradients follow the same discipline — they may describe a lit
surface (the `chrome-band`, the hero spotlight and grain, a `.well` or
`.field` top shade, the `.deck-row` falloff that slides one row under the next,
the `.rail-reach` sweep that fills an 8px rod through four stops) and never an arbitrary
decoration. The sweep is the one gradient here allowed to be a scale of the value, and
it is allowed because of what it is not: its stops are the four colours the row's words
are named by, the key is one line on both surfaces, and the knob repeats the colour
where the reader is looking. A gradient with no name for either end of it — which is
what the rail's second and third passes were — is the failure this rule exists to
prevent. The
deck edge is a
ground and not an elevation: it says where one row ends, it never says how high
anything stands, which is why it may sit inside a `.card` where a second
`shadow-plate` may not — provided there is a deck for it to align with. A graded
band over a body that has no row under it is a shadow with nothing casting it,
which is what it became on the #1 match and why it was taken off that card. And a
shadow never carries meaning alone: the chosen
answer keeps its border and tick, the top match its rank.

**A ranked ground carries no shadow.** The five tier cards in the label cloud
stand on the `plate-1 … plate-5` ramp, and they are the one card species in the
product with no `shadow-plate`. The ramp exists so the five read as one scale
rather than five panels, and a shadow under each would undo exactly that; under
`plate-1`, already the darkest ink on the card, it would also say nothing at
all. So a control may stand on the plate it lives in — a filled `Button`, a
belief chip, the chosen segment of a switch — but a *ground* never gets one on
top of it.

## The ratchet

```bash
cd frontend && npm run check:tokens
```

`scripts/check_design_tokens.mjs` counts class strings that cannot be part of this
system — a font size that is not one of the six, an arbitrary `text-[…]`, a
`rounded` that is not `card` / `full` / `none` (or a side of `card`), a
`font-serif`, a `font-mono`, a `font-bold`, an `italic`, an `uppercase` or a
`tracking-…` outside the two caps recipes, a `borderRadius` in an inline style,
an arbitrary `z-[…]`, a `shadow` outside the elevation scale, a four-sided box with no corner,
`font-display` at a size that is not `heading` or `display`, and `font-display`
without `font-semibold` — plus three that read elements rather than classes: a
`<strong>` with no weight on it, a second visible `<h1>` in one file, and an
`onClick` on a non-control (a `div`, a `span`, a chart mark) with no cursor of its
own — and compares them with `scripts/design-token-baseline.json`. Comments are
ignored: a docstring naming the old classes is prose about them, not a use of
them.

The last class rules read the whole class list, not one line of it, because they
are about a combination: a box needs a corner, and the display serif needs its
weight. That is also why the box rule skips markers (`h-2 w-2`), dividers
(`h-px`), full-bleed bands (`-mx-…`, `chrome-band`) and invisible ones
(`sr-only`) — none of them is a box. The element rules read the opening tag
instead, because a `<strong>`'s weight lives in a class the tag does not have to
carry: leave it out and the browser renders 700. The cursor rule reads the whole
tag for a related reason: the `className` that answers it comes after an
`onClick` whose arrow contains the `>` a naive pattern would stop at, and a
component (`<Button onClick={…}>`) is not a target — its cursor belongs to
whatever element it renders. An `sr-only` `h1` is exempt from
the count — the results dashboard's visible top is a sticky band, and its hidden
title is there to give the outline a first item, not to compete with one.

The radius rule strips the legal spellings before it counts, so whatever is left
is a corner the system does not have: `rounded-lg`, `rounded-[3px]`,
`rounded-t-[1px]` and a bare `rounded` all fail. There are none left in `app/`.

The baseline is a set of pins, not a permission: **a count may fall and may never
rise.** After a migration step, lower the pins with
`node scripts/check_design_tokens.mjs --update` and commit the JSON with the code
that earned it. It is empty today, and empty is the point: `{}` means every class
string in `frontend/app` is on the system, and the next off-system class fails.

## Deliberate exceptions

- `--text-2xs` / `--text-3xs` are gone. They were pins for `/mod/feedback`
  while that surface was migrated; the migration deleted the classes, and then
  the tokens with them, so nothing in `@theme` is an alias for another step.
- `rounded-full` for circles — dots, rings, markers, the radio and checkbox dots.
  It is the one shape the 6px rule does not cover, because it is not a corner.
- `_PageHeader` (the quiz) and `_ModHeader` (the feedback queue) keep their own
  chrome. The quiz header is where `SiteHeader`'s shape came from; the moderator
  queue is a narrower band with three compact controls, so it takes `SiteHeader`'s
  wordmark recipe and `control` for its buttons without taking its 40px heights.
- The moderator gate is `max-w-md`: one field and a lede, narrower than any page
  column. It uses the header recipe (eyebrow, h1, lede) and the `Field`/`Button`
  recipes; only its width is its own.
- The export canvases (`_ExportFrame` and the three cards) are laid out at a fixed
  960px and rasterised, so their type comes from the same tokens but their
  geometry is in pixels by necessity rather than preference. The rasteriser is
  handed that 960px as the viewport of the copy it paints, which makes a viewport
  breakpoint inside an export always the wrong question: the frame is not the
  screen. An exported report takes the wide value outright, through `isExport` —
  `compact` in `CompassChart` is where that rule is written down. It used to be
  honoured only for the plot and the pole labels, and the `md:` padding and header
  row that were left behind laid the report out one way on a phone and another in
  the PNG.

## Still to migrate

Nothing the check can see. `app/mod/feedback/**` was the last surface on the
pre-consolidation names — `text-2xs`, `text-3xs` and a handful of `text-sm` /
`text-lg` steps — and its pass rewrote them onto the six steps, took `Heading`,
`SectionIntro` and `Button` where they applied, deleted the two alias tokens, and
emptied the baseline. Every file in `app/` is now on the six steps, one radius,
one serif, one sans and one weight ladder.

Three class lists are still written by hand, each for a reason the section above
gives: the roadmap milestone and the match row, which override the ground or the
edge `.card` sets, and the two segmented shells in the compass and the results
dashboard — a `rule-strong` box that holds buttons rather than one field, so
`.field` is the wrong name for it. Pills and badges keep theirs too: they share
only a corner and a hairline with a field, and have no focus state to share.

The quiz and the results used to be the other half of this section. This pass
took them the last mile, and it is worth naming what was wrong, because the
previous pass claimed more than it had done: collapsing `rounded-md` and
`rounded-[2px]` onto `rounded-card` only rewrote the radii that already existed.
It never *added* a corner, so roughly forty boxes — the quiz's first screen
included — still had four square corners, and the token check could not see them
because a missing class is not a wrong one.
