# The design system

The rules the app is built from, in one place. `frontend/app/globals.css` is the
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
axis ticks, the two poles of a fingerprint rail, a tag on a printable report. All
ten of those used to spell `text-micro uppercase tracking-wide` themselves and
disagreed about the tracking in three ways (`wide`, `wider`, `0.14em`), which is
the drift the recipe exists to stop. A pole is 600 on the side you lean to and
`ink-muted` on the other, and only the caller knows which, so weight and ink stay
outside the class.

The fingerprint's pair sits *under* its rail rather than above it, printed as a
marking on the instrument, and only the leaning pole keeps the `text-micro` gloss
beneath it (both, at the midpoint). That is what keeps a fourteen-row panel from
becoming four 10px lines per axis: the axis's own name above the rail is
`text-control font-medium`, the row's one 13px anchor, so the eye lands on the
name and reads the poles second.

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
needs its own edge (`border-l-[3px]` on the match row) or its own ground
(`md:bg-transparent` on the roadmap, which is a plate on a phone and a rail row
on a wide screen) cannot be a `.card`: the override sits at the same specificity
and loses by source order, silently. Those two keep their class lists, and say
so at the call site.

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
  thickness to lift.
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
## Layers

One ladder, in the order things must cover each other. `globals.css` repeats it
where the utilities are defined; this is what each rung means.

| z  | what                                                                       |
| -- | -------------------------------------------------------------------------- |
| 0  | a wash painted inside its own parent — the hero's ground, the chart grid     |
| 10 | local stacking only: a native radio over its label, the drawer inside the masthead, `/changelog`'s sticky month rows |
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

Depth is a closed scale of three navy-tinted shadows plus two insets,
defined in `globals.css` and enforced by `check:tokens`:

| class | use |
| --- | --- |
| `shadow-plate` | a resting card or panel, a filled `Button`, a belief chip, the chosen segment of a switch |
| `shadow-lift` | hover, keyboard focus, selection, the #1 match |
| `shadow-float` | dialogs and the phone drawer |
| inset in `.well` / `.field` | plots, figures, inputs |
| inset in `.groove` | a slider track — recessed, with no ground or border |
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

**Depth marks what you can take hold of, never what you measure.** The stance
sliders are the only bars in the product with something to grab: their thumb
stands on `--depth-plate` and the track it rides is a `.groove`, so the control
reads as a knob in a slot. Everything that encodes a number stays flat — the
`MatchMeter`, the `CertaintyMeter` slots, quiz and roadmap progress. A shadow's
area grows with the length of the bar under it, so shading a bar would state the
value twice, the second time as weight; and the export canvas is rasterised
without box-shadow, so a depth cue on a data mark would be on screen and missing
from the artefact people share.

The fade is reached by a choice and by nothing else. Nothing in the label cloud
recedes while the pointer crosses it; open one belief and every other chip drops
to 80%, the measured floor at which its text and its tinted border still clear
AA. A preview of a state puts the page's emphasis on the pointer's last position
rather than on the decision the reader actually made.

**One shadow per stack.** A plate inside a plate is a `.well`, never a second
shadow; a card inside a card is the one arrangement this scale cannot
describe. Gradients follow the same discipline — they may describe a lit
surface (the `chrome-band`, the hero spotlight and grain, a `.well` or
`.field` top shade) and never an arbitrary decoration. And a shadow never
carries meaning alone: the chosen answer keeps its border and tick, the top
match its rank.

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
  geometry is in pixels by necessity rather than preference.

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

