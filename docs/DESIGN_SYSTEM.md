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
  seventh size. Sentence case below `display`; `.meta` is the only uppercase
  recipe.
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
- **Headings are made with `Heading`**, not with `<h2 className="…">`.
  `<Heading level={2}>` picks the element and the step together, so "this is an
  h2" and "this looks like a heading" cannot drift apart; an `h1` that is not the
  hero says `size="heading"` instead of inventing a class. An `h3`
  (`size="sub"`) is `control` at 600: it names the block above dense rows, and at
  body size and 700 it read as a bold paragraph.
- **A section header is `SectionIntro`**: optional caps eyebrow, heading,
  optional `.meta` figure on the same baseline, optional lede. All three
  marketing pages open with it, and `/roadmap`'s milestone groups reuse it.
- **No arbitrary font sizes.** `text-[0.9rem]` is how a scale becomes a habit.

## `.meta`, the caps label

One rule in `globals.css`: sans, 11px, `0.1em` tracking, uppercase, `ink-muted`.
It lives in **`@layer components`**, not `utilities`, so a colour or weight
utility on the same element still wins:

```tsx
<p className="meta text-cerulean-800">Now in open beta</p>  // cerulean
<p className="meta font-bold">Live</p>                       // bold
```

That layer choice is load-bearing. In `utilities` the rule was emitted after
Tailwind's own and won every tie at equal specificity, which greyed out eight
labels that asked for another ink and killed three hover states with them.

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
round).

Two things keep this honest. The tokens hold one radius, and `check:tokens` fails
any `rounded` that is not `card`, `full` or `none` — including `rounded-t-[1px]`
and a bare `rounded`. The check matters more than the token: deleting a radius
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
- `buttonClasses({ variant, size })` is the escape hatch for a control that has to
  stay a native element — a `<summary>`, a filter chip with `aria-pressed`.
## Layers

One ladder, in the order things must cover each other:

| z  | what                                                      |
| -- | --------------------------------------------------------- |
| 30 | the masthead (`SiteHeader`) and the drawer inside it       |
| 40 | the consent bar                                           |
| 50 | dialogs, and the skip link                                |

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
  `animate-fade-in-up`, `animate-boot`, `animate-bar-grow`, `animate-pulse-slow`.
- Every one of them is disabled by the global reduced-motion guard. If you add an
  animation, add `motion-reduce:transition-none` to any `transition-` you add with
  it.
- Nothing that carries meaning may depend on animation: the disclosure, the drawer
  and the dialogs all work with motion off — and the feature list works with
  JavaScript off, because it is four `<details>`.

## The ratchet

```bash
cd frontend && npm run check:tokens
```

`scripts/check_design_tokens.mjs` counts class strings that cannot be part of this
system — a font size that is not one of the six, an arbitrary `text-[…]`, a
`rounded` that is not `card` / `full` / `none`, a `font-serif`, an arbitrary
`z-[…]` — and compares them with `scripts/design-token-baseline.json`. Comments
are ignored: a docstring naming the old classes is prose about them, not a use of
them.

The radius rule strips `rounded-card`, `rounded-full` and `rounded-none` before it
counts, so whatever is left is a corner the system does not have: `rounded-lg`,
`rounded-[3px]`, `rounded-t-[1px]` and a bare `rounded` all fail. There are none
left in `app/` — the 239 pins that remain are the quiz's pre-consolidation type
names.

The baseline is a set of pins, not a permission: **a count may fall and may never
rise.** After a migration step, lower the pins with
`node scripts/check_design_tokens.mjs --update` and commit the JSON with the code
that earned it.

## Deliberate exceptions

- `--font-serif` is an alias of `--font-display`, kept because the quiz's headings
  still carry it. Same value, one family.
- `--text-2xs` / `--text-3xs` / `--text-mini` / `--text-4xs` survive as aliases for
  the surfaces that are not migrated yet. `4xs` (8px) has no canonical step and
  only ever labels chart axes.
- `rounded-full` for circles — dots, rings, markers, the radio and checkbox dots.
  It is the one shape the 6px rule does not cover, because it is not a corner.
- `_PageHeader` (the quiz) and `_ModHeader` (the feedback queue) keep their own
  chrome. The quiz header is where `SiteHeader`'s shape came from; the moderator
  queue sits behind a code and has not been rebuilt.
- The export canvases (`_ExportFrame` and the three cards) are laid out at a fixed
  960px and rasterised, so their type comes from the same tokens but their
  geometry is in pixels by necessity rather than preference.

## Still to migrate

`app/christian-denominations/**` (the quiz and the results surfaces) and
`app/mod/feedback/**` still use the pre-consolidation type names. Their counts are
pinned in `design-token-baseline.json`, so the migration can happen in its own
pass without this one regressing behind it.

Their corners are already shared: this pass collapsed the quiz's `rounded-md`,
`rounded-sm` and `rounded-[2px]` onto `rounded-card`, so the type names are the
only thing left in those two directories.

