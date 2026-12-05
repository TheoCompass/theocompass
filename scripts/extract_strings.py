#!/usr/bin/env python3
"""
Extract every user-facing English string from the TheoCompass frontend.

The table below is curated, not scraped: the JSX splits a sentence across
`<strong>` elements, `{" "}` joins and HTML entities, so a regex pass over the
sources yields fragments rather than the sentence a translator has to render.
Each entry here is the text as it reaches the reader, with the interpolated
values replaced by `{name}` placeholders.

Deliberately out of scope:

  * Taxonomy family and cluster names (`FAMILY_GROUPS`, `UNGROUPED_FAMILIES`,
    `GROUP_BASE` in `lib/taxonomy.ts`). They are data, not chrome: they are
    translated alongside `data/taxonomy/*.csv`, and a copy of them here would be
    a second source of truth.
  * The brand "TheoCompass" on its own. It stays untranslated inside sentences.
  * Quiz content (questions, answer options, denomination names and
    descriptions) which arrives from the database at runtime. The tutorial's
    sample question is a verbatim copy of `GOD_01`, so it travels with the data
    rather than with this file.
  * Console/log-only strings such as `API error:` and `Calculation failed:`.

Outputs, both regenerated on every run:

  data/i18n/strings.en.json   grouped by screen, keys sorted, insertion-ordered groups
  data/i18n/strings.csv       one row per string, `chinese_translation` left blank

Usage:

    python3 scripts/extract_strings.py            # write both files
    python3 scripts/extract_strings.py --check    # verify the CSV still matches this table
    python3 scripts/extract_strings.py --scan     # list source literals not covered here
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT_DIR = SCRIPT_DIR.parent
FRONTEND_DIR = ROOT_DIR / "frontend"
OUT_DIR = ROOT_DIR / "data" / "i18n"
JSON_PATH = OUT_DIR / "strings.en.json"
CSV_PATH = OUT_DIR / "strings.csv"

CSV_HEADER = ("key", "group", "english", "chinese_translation")

# Placeholder syntax is a single brace pair around a snake_case name, e.g.
# "{count}". It is deliberately not the JSX `{expr}` form: translators see the
# name, not the code. Anything else in braces fails validation.
PLACEHOLDER = re.compile(r"\{[a-z][a-z0-9_]*\}")

STRINGS: dict[str, dict[str, str]] = {}

# ─── Shared words ────────────────────────────────────────────────────────────
# Buttons and nouns that appear on more than one screen. A translator who wants
# "Close" spelled one way only has to change it here.

STRINGS["common"] = {
    "access_code": "Access code",
    "back": "Back",
    "back_to_main_page": "Back to main page",
    "cancel": "Cancel",
    "checking": "Checking…",
    "close": "Close",
    "compare": "Compare",
    "details": "Details",
    "download": "Download",
    "enter_code": "Enter code",
    "generating": "Generating…",
    "hide": "Hide",
    "loading": "Loading...",
    "loading_traditions": "Loading traditions…",
    "main_page": "Main page",
    "moderator": "Moderator",
    "next": "Next",
    "none_option": "— None —",
    "refresh": "Refresh",
    "sending": "Sending…",
    "show": "Show",
    "show_fewer": "Show fewer",
    "stay": "Stay",
    "stop_comparing": "Stop comparing",
    "test": "Test",
    "try_again": "Try again",
    "unknown": "Unknown",
    "unlock": "Unlock",
}

# ─── Accessible names ────────────────────────────────────────────────────────
# Heard by screen readers, and sometimes also printed (a `<details>` summary, a
# dialog title). Worth translating even where the words are not on screen.

STRINGS["a11y"] = {
    "closest_match_tiers": "Closest-match tiers: {series}",
    "close_details": "Close details",
    "close_menu": "Close menu",
    "dismiss_section_notice": "Dismiss section notice",
    "every_change_newest_first": "Every change, newest first",
    "feedback_queue": "Feedback queue",
    "filter_the_queue": "Filter the queue",
    "group_labels_by": "Group labels by",
    "how_close_top_match_is": "How close the top match is",
    "open_menu": "Open menu",
    "permalink": "Permalink to {subject}",
    "question_relevance": "Question relevance",
    "queue_summary": "Queue summary",
    "quiz_experience_by_star": "Quiz experience ratings by star",
    "result_sections": "Result sections",
    "roadmap_summary": "Roadmap summary",
    "roadmap_task_link": "Task {label}: {name} on the roadmap",
    "runs_per_day": "Runs per day over the last {days} UTC days: {series}",
    "runs_recorded_recent": "Runs recorded on each of the last {days} UTC calendar days.",
    "runs_until_unlock": "Runs until the detailed breakdown unlocks: {done} of {target}",
    "sample_answers": "Sample answers",
    "search_labels": "Search labels...",
    "site": "Site",
    "site_menu": "Site menu",
    "skip_to_main_content": "Skip to main content",
    "star_value": "{value} out of 5 — {label}",
    "status_for_feedback": "Status for feedback {id}",
    "text_size": "Text size",
    "text_size_option": "Text size: {option}",
    "the_full_roadmap": "The full roadmap",
    "theo_compass_home": "TheoCompass home",
    "unlock_status_editing": "Unlock status editing",
    "what_is_wrong": "What is wrong?",
    "what_were_you_expecting": "What were you expecting instead?",
}

# ─── Page metadata ───────────────────────────────────────────────────────────
# `<title>`, the search/social description and the OpenGraph copy. Read by a
# reader before the page is, so it is translated with the page.

STRINGS["meta"] = {
    "changelog_description": "Every change to TheoCompass, newest first: what was added, what was fixed, and the commit it came from.",
    "changelog_title": "Changelog | TheoCompass",
    "feedback_queue_description": "Moderator queue for post-quiz feedback.",
    "feedback_queue_title": "Feedback queue | TheoCompass",
    "roadmap_description": "The full TheoCompass build plan: every phase and task, what is live today, and what is next.",
    "roadmap_title": "Roadmap | TheoCompass",
    "site_description": "Discover your theological alignment. Take the quiz, match your beliefs against {count} Christian denominations across {axes} dimensions, and find exactly where you stand in the Christian landscape.",
    "site_title": "TheoCompass | Open Beta — Match Your Beliefs to {count} Christian Denominations",
}

# ─── Site chrome ─────────────────────────────────────────────────────────────
# Header, drawer, footer and the analytics consent bar: the same on every page.

STRINGS["site_chrome"] = {
    "app_stage": "Open beta",
    "community": "Community",
    "contact": "Contact",
    "cookie_accept": "Accept",
    "cookie_accept_label": "Accept analytics cookies",
    "cookie_analytics": "Google Analytics",
    "cookie_decline": "Decline",
    "cookie_privacy": "Privacy policy",
    "footer_coffee": "Each month is dozens of hours of research and code. If it has been useful, a coffee keeps it moving.",
    "footer_coffee_link": "a coffee",
    "footer_copyright": "© 2026 Oroq / TheoCompass Project",
    "footer_home": "Home",
    "footer_roadmap": "Full roadmap",
    "footer_tagline": "Built for informed decisions, not persuasion.",
    "footer_verse": "“He is before all things, and in him all things hold together.” – Colossians 1:17",
    "menu": "Menu",
    "nav_changelog": "Changelog",
    "nav_quiz": "The quiz",
    "nav_roadmap": "Roadmap",
    "start_the_quiz": "Start the quiz",
    "support_on_kofi": "Support on Ko-fi",
}

# ─── Landing page ────────────────────────────────────────────────────────────
# The hero and the one live-product card. `hero_lead` and `footer_coffee` are
# printed with an inline <strong>/link inside them; the sentence is stored whole
# so a translation can re-place the emphasis (see `_notes.coupling`).

STRINGS["home"] = {
    "account_needed": "Account needed",
    "beta_badge": "{version} {stage}",
    "beta_card_eyebrow": "Now in open beta",
    "beta_card_lede": "{count} Christian denominations across history, from Apostolic to Pentecostal. Answer honestly and the compass shows where you sit.",
    "beta_card_title": "Denomination alignment quiz",
    "fact_dimensions": "Dimensions",
    "fact_no": "No",
    "fact_questions": "Questions",
    "fact_questions_range": "30–120",
    "fact_traditions": "Traditions",
    "fact_updated": "Updated",
    "hero_lead": "Match your beliefs against {count} Christian denominations across {axes} dimensions. We look at what you believe, your certainty, and your posture toward everyone else.",
    "hero_title": "Find your theological alignment.",
    "see_how_counted": "See how that’s counted",
    "start_the_quiz": "Start the quiz",
    "take_the_quiz": "Take the quiz",
    "what_comes_next": "What comes next",
}

# ─── Collective results (the landing page's live panel) ──────────────────────
# `_LiveStats.tsx`. Every figure is derived at runtime; only the words around
# it live here. Fragments composed in JSX ("Mean" + "{score}%" + a denominator)
# get a key each, because each part is positioned separately.

STRINGS["home_collective"] = {
    "accepting": "Accepting",
    "average_closest_match": "average closest match",
    "averaged_over": "Averaged over {runs} runs that answered both sliders.",
    "breakdown_rule": "Detailed breakdowns appear at {breakdown} runs; the early-data label clears at {early}.",
    "certain": "Certain",
    "certainty": "Certainty",
    "closest_match_updating": "Closest-match scores are updating.",
    "collective_eyebrow": "Collective results",
    "collective_title": "What everyone’s answers add up to",
    "comments_never_quoted": "Comments are read by a moderator and counted, never quoted.",
    "completed_runs": "Completed runs",
    "distinct_families": "Distinct families",
    "dogmatic": "Dogmatic",
    "early_data": "Early data",
    "early_data_title": "Detailed breakdowns unlock at {breakdown} runs; this label clears at {early}.",
    "experience_building": "Experience ratings are still building. The star question changed, so only answers to the new one are averaged here.",
    "family_shares_updating": "Family shares are updating.",
    "hide_breakdown": "Hide the full breakdown",
    "how_close": "How close",
    "how_counted_summary": "How these numbers are counted",
    "how_people_answered": "How people answered",
    "in_last_7_days": "in the last 7 days",
    "mean_label": "Mean",
    "median_closest_match": "median closest match",
    "median_closest_match_label": "Median closest match",
    "more_detail_at": "More detail at {runs} runs",
    "more_runs_unlock": "{remaining} more run{s} unlock family shares, the closest-match distribution and the two posture averages. We wait for a sample before describing one.",
    "most_often_closest_to": "Most often closest to {name}",
    "named_matches_note": "· {share} of {runs} named matches",
    "nobody_compared": "Nobody has compared their top match with their own church yet.",
    "of_runs": "{done} of {target} runs",
    "one_row_rule": "One row per completed run, anonymous. No email, IP address or user agent is stored, and the only free text kept — a report or a comment — is read by a moderator and never published.",
    "other_families": "Other families",
    "over_scored_runs": "over {runs} scored runs",
    "posture_average_sub": "Average posture across all answers",
    "posture_updating": "Posture averages are updating.",
    "quiz_experience_label": "Quiz experience",
    "quiz_experience_scale": "Quiz experience, 1 to 5",
    "quiz_rating_short": "quiz rating",
    "rating_out_of_five": "out of 5, from {count} rating{s}",
    "readers_said": "What readers said",
    "runs_recorded": "Runs recorded",
    "runs_recorded_short": "runs recorded",
    "runs_since": "since {date}",
    "score_distribution_updating": "Score distribution is updating.",
    "see_breakdown": "See the full breakdown",
    "share_by_family": "Share by tradition family",
    "share_data_updating": "Share data is updating.",
    "stars_rule": "Stars rate the quiz, not the top match, and only answers to the current question are averaged. The #1 figure counts only readers who compared the match with their own church, so its denominator is smaller; the posture figures use runs that answered both sliders.",
    "subtitle_anonymous": "Anonymous · updated every few minutes. Every figure is an aggregate from completed runs; nothing is tied to a person.",
    "the_exactly_right_share": "The exactly-right share appears once {minimum} readers have compared the match with their own church; {compared} so far.",
    "tiers_rule": "Days are UTC, so “last 7 days” is today plus the six before it. The tiers are the results page’s five: 90+, 75–89, 60–74, 40–59 and 0–39.",
    "today": "today",
    "tolerance": "Tolerance",
    "top_one_close": "; another {percent}% called it close",
    "top_one_share": "{percent}% of {judged} readers who compared said the #1 match is exactly where they are",
    "unsure": "Unsure",
    "where_results_land": "Where results land",
    "with_a_named_match": "With a named match",
    "with_a_score": "With a score",
}

# ─── Roadmap ─────────────────────────────────────────────────────────────────
# `/roadmap` plus the three-milestone strip on the landing page. The status
# labels are also the filter chips and the API's own vocabulary, so they are the
# same four words everywhere (see `_notes.coupling`).

STRINGS["roadmap"] = {
    "actions_back_main": "Back to the main page",
    "actions_editing": "Editing",
    "actions_feedback": "Feedback",
    "actions_lock": "Lock",
    "actions_main_page": "Main page",
    "actions_moderate": "Moderate the roadmap",
    "actions_open_roadmap": "Open the roadmap",
    "empty_filter": "Nothing matches that filter right now.",
    "error_heading": "Could not load the roadmap",
    "error_message": "Could not load the roadmap.",
    "eyebrow_build_plan": "Build plan",
    "filter_all": "All",
    "footnote": "Statuses are maintained by hand as work lands, and where a commit names its task — a Task: p0-01 trailer — the row links to that commit. Found something that has shipped and is still marked as planned? Send a correction. Every change is also listed newest-first in the changelog.",
    "highlight_accounts": "Accounts, saved results and progress over time",
    "highlight_axis_count": "14 axes, certainty included",
    "highlight_comparison": "Side-by-side denomination comparison",
    "highlight_creedal": "Creedal alignment and historical timelines",
    "highlight_deep_dive": "Deep Dive Mode: 125 questions",
    "highlight_denomination_count": "230+ denominations",
    "highlight_family_count": "30 denomination families",
    "highlight_more_creeds": "More creeds and confessions scored, not only Nicene and Apostles’",
    "highlight_multiple_choice": "Multiple choice answers, including “none of the above”",
    "highlight_museum": "The Museum, label glossary and methodology",
    "highlight_premium_analytics": "Premium analytics: heatmaps, Venn, dendrogram",
    "highlight_quiz_length": "30-question quiz",
    "highlight_report_issue": "Report an issue from inside a question",
    "highlight_standard_mode": "Standard Mode: 60 questions",
    "highlight_steelman": "Steelman pages and a tier-list maker",
    "highlight_three_d_cube": "A rotatable 3D cube of theological space",
    "landing_blurb": "Beta first, then the full standard mode, then the deep end. The eight phases behind these three milestones are on the roadmap page, task by task.",
    "landing_see_all": "See all {tasks} tasks",
    "landing_see_full": "See the full roadmap",
    "lede": "{tasks} tasks across {phases} phases, in build order. The landing page shows the three milestones — Beta, Official launch and Extensions; this is the whole plan, phase by phase, with the status of every task — including the ones that are months away. The changelog is the same history in date order, commit by commit.",
    "loading": "Loading the roadmap…",
    "milestone_beta": "Beta",
    "milestone_beta_blurb": "Open to everyone today: the quick quiz, scored across the whole database.",
    "milestone_extensions": "Extensions",
    "milestone_extensions_blurb": "For students and the theologically obsessed: more depth, more confessions, more tools.",
    "milestone_launch": "Official launch",
    "milestone_launch_blurb": "The standard experience finished: a longer quiz, and a results layer that measures doctrine rather than resemblance.",
    "milestone_state_later": "Planned",
    "milestone_state_live": "Live now",
    "milestone_state_next": "Next",
    "mod_api_unreachable": "Could not reach the API.",
    "mod_code_rejected": "That code was not accepted.",
    "mod_notice": "Statuses on this page are shared: whatever you pick is what every visitor sees. Enter the maintainer code to change one.",
    "notice_reset": "The list has been put back the way it was.",
    "phase_range_many": "Phases {from}–{to}",
    "phase_range_one": "Phase {phase}",
    "save_failed": "Could not save that change.",
    "send_correction": "Send a correction",
    "show_every_task": "Show every task",
    "started": "started",
    "status_in_progress": "In progress",
    "status_implemented_live": "Implemented live",
    "status_implemented_local": "Implemented locally",
    "status_not_started": "Not started",
    "summary_of_plan": "{percent}% of the plan shipped · {started} started",
    "task_latest": "Latest",
    "task_link_task": "Task: {id}",
    "task_nothing_yet": "nothing yet",
    "task_verify": "Verify",
    "title": "The full roadmap",
}

# ─── Changelog ───────────────────────────────────────────────────────────────
# `/changelog`: the commit list, its type chips and the housekeeping fold.

STRINGS["changelog"] = {
    "build": "Build",
    "change_count": "{count} changes",
    "changes": "Changes",
    "commit": "Commit",
    "current_to": "Current to",
    "empty": "Nothing published yet. The first change to reach main will appear here.",
    "eyebrow": "Changelog",
    "generated_from_git": "Generated from Git · {commits} commits",
    "housekeeping": "Housekeeping ({count})",
    "housekeeping_note": "Dependencies, configuration, builds and merge commits: real work, but not changes a reader can use. Kept here so the list above stays honest.",
    "latest": "Latest",
    "lede": "TheoCompass is built in the open, one commit at a time. This page is generated from the history of main, so it holds what actually shipped rather than what a release note remembered to mention.",
    "task_link": "Task {label}",
    "title": "Every change, newest first",
    "type_added": "Added",
    "type_change": "Change",
    "type_docs": "Docs",
    "type_faster": "Faster",
    "type_fixed": "Fixed",
    "type_housekeeping": "Housekeeping",
    "type_merged": "Merged",
    "type_refactor": "Refactor",
    "what_is_still_ahead": "What is still ahead",
}

# ─── Quiz entry ──────────────────────────────────────────────────────────────
# The mode chooser and its three cards. Standard and Deep are gated behind a
# "coming soon" notice, which is why the badge and the notice both appear.

STRINGS["quiz_entry"] = {
    "coming_soon": "Coming soon",
    "deep_badge": "Deep dive",
    "deep_description": "The ultimate theological audit.",
    "deep_name": "Deep",
    "eyebrow": "TheoCompass · {stage}",
    "lede": "30 to 120 questions on the doctrines that separate traditions. Progress is saved automatically.",
    "mode_deep": "Deep Dive",
    "mode_quick": "Quick Mode",
    "mode_standard": "Standard Mode",
    "mode_unknown": "Unknown Mode",
    "quick_badge": "Best for first-timers",
    "quick_description": "A streamlined overview of the most defining Christian doctrines.",
    "quick_name": "Quick",
    "resume": "Resume where you left off",
    "soon_notice": "Standard Mode (60 questions, ~60 min) and Deep Mode (120 questions, ~120 min) are coming soon. Subscribe on r/TheoCompass for updates!",
    "standard_badge": "Balanced",
    "standard_description": "The recommended TheoCompass experience.",
    "standard_name": "Standard",
    "start_here": "Start here",
    "title": "How deep do you want to go?",
}

# ─── Quiz ────────────────────────────────────────────────────────────────────
# The walkthrough (`How to take the quiz`) and the question screen it teaches.
# The two share one vocabulary on purpose: `silence_*`, `hold_more_than_one` and
# the slider legends are the same words in both places, so a fix cannot land on
# one screen and miss the other.

STRINGS["quiz"] = {
    "back_to_one": "Back to one",
    "below_the_list": "Below the list",
    "error_no_question": "Error: No question data found.",
    "hold_more_than_one": "Hold more than one?",
    "how_many_views": "How many views are acceptable?",
    "how_sure": "How sure are you?",
    "in_the_answer_list": "In the answer list",
    "keep_reading": "Keep reading",
    "multi_selected": "{selected} / {maximum} selected",
    "new_section": "New section",
    "none_of_the_above": "None of the above",
    "progress_saved": "Progress saved",
    "question_counter": "Question {current} of {total}",
    "question_label": "Question",
    "question_of_total": "of {total}",
    "sample_from_quiz": "Sample from the quiz",
    "see_results": "See results",
    "silence_apathetic_description": "The question is outside your beliefs.",
    "silence_apathetic_title": "This question doesn’t apply to me",
    "silence_hostile_description": "The premise is wrong, not just the options.",
    "silence_hostile_title": "I reject the question",
    "skip_confirm": "Skip the walkthrough and start with the questions?",
    "skip_tutorial": "Skip tutorial",
    "start_quiz": "Start quiz",
    "step_choose_body": "Pick the answer closest to what you hold. Context opens a definition without selecting it.",
    "step_choose_title": "Choose an answer",
    "step_counter": "Step {current} of {total}",
    "step_multi_body": "One answer scores sharpest. If more than one fits, press Hold more than one? and pick up to {maximum}. It lasts for this question only.",
    "step_multi_title": "Hold more than one",
    "step_silence_body": "Three ways to say the question doesn’t fit. None of the above is the last row of the answer list; the two cards below it handle the question itself rather than the options.",
    "step_silence_title": "If nothing fits",
    "step_sliders_body": "After you choose an answer, two sliders appear. Both have sensible defaults, so you can continue without moving them. These are live — drag them.",
    "step_sliders_title": "Say how you hold it",
    "status_selected": "Selected. Context can open and close without changing that.",
    "status_try_card": "Try a card and its Context link.",
    "tolerance_hint_primary": "How many of the other options are acceptable alternatives to your primary view?",
    "tutorial_lede": "TheoCompass measures not just what you believe, but how you hold it.",
    "tutorial_title": "How to take the quiz",
    "try_again_caps": "Try Again",
}

# ─── Quiz help dialog ────────────────────────────────────────────────────────
# The `?` reference sheet on the question screen. It restates the controls in
# prose, so it is the one place a translated quiz can explain itself.

STRINGS["quiz_help"] = {
    "choosing_body_context": "Pick the closest answer. Context opens a definition without selecting it.",
    "choosing_body_multi": "Hold more than one? allows up to three answers on this question only.",
    "choosing_title": "Choosing",
    "dialog_title": "How this screen works",
    "eyebrow": "Reference",
    "keyboard_body": "{one}–{four} select · {enter} continue · {n} none of the above.",
    "keyboard_title": "Keyboard",
    "silence_apathetic_description": "It is outside your beliefs.",
    "silence_apathetic_title": "This question doesn’t apply to me",
    "silence_hostile_description": "The premise itself is wrong.",
    "silence_hostile_title": "I reject the question",
    "silence_none_description": "The question applies, but no option fits.",
    "silence_none_title": "None of the above",
    "silence_note_consequence": "The two neutral doors record no position, so you stay out of the scoring on that topic. Rejecting the premise is recorded, and traditions that affirm the question match you less closely.",
    "silence_note_clearing": "Choosing one fades the other options and hides the sliders. Pick an answer again — or press the same door once more — to clear it.",
    "silence_title": "When it doesn’t fit",
    "sliders_body": "How sure are you? sets certainty. How many views are acceptable? sets tolerance. The defaults are fine.",
    "sliders_title": "Sliders",
}

# ─── Post-quiz feedback card ─────────────────────────────────────────────────
# The card under the results dashboard: stars, the match stance, the church
# picker and the free-text note. Every string here is answered by a reader, so
# the wording matters more than the layout.

STRINGS["quiz_feedback"] = {
    "anything_else": "Anything else?",
    "church_help": "Optional, numbered the way the dashboard above numbers it. Type to narrow the list; arrows move, Enter picks, Escape closes. “None of these are close” counts as a gap in the data, not a miss.",
    "church_question": "Which is closest to your church?",
    "clear_filter": "Clear {label}",
    "closest_denomination": "Closest denomination",
    "coverage_answer": "None of these are close",
    "eyebrow": "Your feedback",
    "failed_body": "Your result is untouched and nothing was lost by trying. Send it again, or write to {email} if it keeps failing.",
    "failed_title": "That did not go through.",
    "filed_under": "Filed under {family} · #{rank} of {total}",
    "lede": "Anonymous. Nothing you type is published.",
    "match_question": "How close is the top match?",
    "no_match_to_judge": "This run had no match to judge.",
    "no_ranked_list": "This run has no ranked list to judge.",
    "no_signup": "No sign-up, no follow-up email.",
    "note_placeholder": "One line is plenty — what felt off, or what felt right.",
    "note_privacy": "Read by a moderator. Never published.",
    "picker_title": "Quiz feedback",
    "only_rating_required": "Only a rating is required.",
    "pick_rating": "Pick 1 to 5",
    "placeholder_bapt": "Type a few letters, e.g. bapt",
    "rating_help": "Five stars is the best experience. The match itself is judged by the two questions below: first how close it is to where you actually are, then which denomination is closest to your church. Arrow keys move between the stars.",
    "rating_loved_it": "Loved it",
    "rating_needs_work": "Needs work",
    "rating_not_for_me": "Not for me",
    "rating_question": "How was the quiz overall?",
    "rating_really_good": "Really good",
    "rating_was_fine": "It was fine",
    "recorded_as_gap": "Recorded as a gap in our database, not as a miss.",
    "send_feedback": "Send feedback",
    "stance_close": "Close, but not quite",
    "stance_close_hint": "Right tradition, wrong denomination",
    "stance_exploring": "I’m exploring",
    "stance_exploring_hint": "No church to compare with",
    "stance_fit": "That’s about where I am",
    "stance_fit_hint": "It describes me",
    "stance_help": "Four answers, one tap. I’m exploring means there is no church to compare the match against; it is counted as its own answer, not as a wrong match. Pressing an answer again clears it.",
    "stance_off": "Not close",
    "stance_off_hint": "Missed where I actually am",
    "status_dropped": "“{name}” is not on this run’s list any more, so the answer counts as a skip.",
    "status_match_count": "{shown} of {total} denominations match “{query}”.",
    "status_no_match": "No denomination matches “{query}”. “None of these are close” is still the answer if none fit.",
    "status_ranked": "#{rank} of {total} on the full results list.",
    "status_unfiltered": "{total} denominations this run, in the order the quiz ranked them.",
    "thanks_body": "It is counted in the collective results, anonymously. Nothing else is asked of you.",
    "thanks_title": "Thank you — that is recorded.",
    "title": "How did that go?",
    "top_match_prefix": "Top match: {name}",
}

# ─── Results dashboard ──────────────────────────────────────────────────────
# The shell around the five tabs: the sticky status band, the filter row, the
# download button and the closing bar.

STRINGS["results"] = {
    "active_only": "Active only",
    "all_traditions": "All traditions",
    "back_to_quiz": "Back to the quiz",
    "beliefs_in_profile": "{count} beliefs in your profile",
    "calculating": "Calculating alignment…",
    "closest_match": "Your closest match",
    "comparing_against": "Comparing against {name}",
    "download_fingerprint": "Download fingerprint",
    "download_labels": "Download labels",
    "download_matches": "Download matches",
    "download_summary": "Download summary",
    "families": "Families",
    "filters_active_only_note": "Hides the traditions that no longer exist, so the counts and the ranks follow what is practised today.",
    "filters_families_note": "Ranks broad traditions instead of single denominations; a family scores the average of its members.",
    "filters_note": "These change what is shown, not your scores.",
    "filters_title": "Filters",
    "filters_what_these_mean": "What these mean",
    "list_families": "families",
    "list_traditions": "traditions",
    "no_matches_yet": "No matches yet",
    "rank_by": "Rank by",
    "ranked_count": "{total} {label} ranked",
    "sr_title": "Your theological alignment results",
    "status": "Status",
    "tab_compass": "Compass",
    "tab_fingerprint": "Fingerprint",
    "tab_labels": "Labels",
    "tab_matches": "Matches",
    "tab_share": "Share",
    "traditions": "Traditions",
}

# ─── Matches tab ─────────────────────────────────────────────────────────────
# The #1 card and the runner-up list. `founded`/`origin`/`members` are printed
# as "Founded 1534" style lines whose values come from the database, so only the
# prefix is translated. `string_list` variants use `{label}` = traditions/families.

STRINGS["matches"] = {
    "closest_specific_denomination": "Closest specific denomination",
    "compare_side_by_side": "Compare side by side",
    "details": "Details",
    "find_on_compass": "Find it on the compass",
    "founded": "Founded {year}",
    "historical": "Historical",
    "historical_suffix": "/ historical",
    "largest_gap": "Largest gap: {left} to {right}",
    "members": "~{members} members",
    "no_description_family": "No description available for this family.",
    "no_description_tradition": "No description available for this tradition.",
    "nothing_to_show": "Nothing to show",
    "nothing_matches_filter": "No {label} matched the current filter. Turn off the active-only filter to include historical movements.",
    "origin": "Origin {place}",
    "other_close": "Other close {label}",
    "rank_first": "#1 of {total}",
    "ranked_total": "{total} ranked",
    "see_all_axes": "See all 14 axes",
    "show_all": "Show all {total} {label}",
    "sublabel_closest": "Closest: {name}",
    "theological_family": "Theological family",
    "top_in_family": "Top {count} in this family",
}

# ─── Fingerprint tab ─────────────────────────────────────────────────────────
# Fourteen rails grouped by area, with an optional comparison row. The pole
# labels, hints and sentences live in the `axes` group; this group is the frame
# around them.

STRINGS["fingerprint"] = {
    "aligned_count": "{aligned} of {total} aligned",
    "axes_count": "{count} axes",
    "compare_against": "Compare against",
    "comparison": "Comparison",
    "diverging": "diverging",
    "hint_gloss": "{left} means {left_hint}; {right} means {right_hint}.",
    "lede": "Your position on {axes} axes, grouped by area. Every rail is a spectrum, not a grade — neither end is the more faithful one.",
    "moderate": "moderate",
    "scale_note": "-100 at the left pole, +100 at the right. Open any axis for both definitions.",
    "sentence_away_from": "You sit at {score}, leaning toward {pole}, away from {other}.",
    "sentence_midpoint": "You sit at the midpoint, between {left} and {right}.",
    "comparison_sentence": "{name} sits at {score}: {gap}, {points} points apart.",
    "title": "Theological fingerprint",
    "you": "You",
    "you_and": "You and {name}",
}

# ─── Compass tab ────────────────────────────────────────────────────────────
# The scatter plot and its detail card. Family and tradition names inside the
# chart are data; only the chrome around them is here.

STRINGS["compass"] = {
    "close": "Close",
    "error": "Could not load the theological landscape. Please check your connection and try again.",
    "families": "Families",
    "family_average": "Family average of {count} traditions",
    "family_suffix": "{family} family",
    "lede": "Traditions projected onto two axes of your choosing. Hover or tap a family to see its theological range.",
    "loading": "Loading Theological Landscape...",
    "loading_short": "Loading...",
    "pinned": "pinned",
    "tap_tradition": "Tap a tradition to see its details.",
    "title": "Theological compass",
    "traditions": "Traditions",
    "x_axis": "X-axis",
    "y_axis": "Y-axis",
    "your_position": "Your calculated position",
}

# ─── Labels tab ─────────────────────────────────────────────────────────────
# The belief-label cloud: tier cards, topic accordions, search and filter row.
# `tier_*` and `category_*` mirror the shared vocabularies in `_constants.ts`.

STRINGS["labels"] = {
    "by_importance": "By importance",
    "by_topic": "By topic",
    "category_approaches": "Approaches",
    "category_church": "Church",
    "category_eschatology": "Eschatology",
    "category_ethics": "Ethics",
    "category_general": "General",
    "category_god_and_christ": "God & Christ",
    "category_holy_spirit": "Holy Spirit",
    "category_sacraments": "Sacraments",
    "category_salvation": "Salvation",
    "category_scripture": "Scripture",
    "category_worship": "Worship",
    "clear_all": "Clear all",
    "clear_all_filters": "Clear all filters",
    "filter": "Filter:",
    "lede": "The beliefs behind your answers, weighted by importance — one label per position you affirmed.",
    "no_context": "No additional context available.",
    "no_match": "No labels match your current filters.",
    "open_unless_closed": "Open unless closed",
    "search_placeholder": "Search labels...",
    "tier_core_dogma": "Core Dogma",
    "tier_non_essential": "Non-Essential",
    "tier_primary": "Primary",
    "tier_secondary": "Secondary",
    "tier_tertiary": "Tertiary",
    "title": "Theological labels",
}

# ─── Share tab ──────────────────────────────────────────────────────────────
# Three downloadable images and the two links under them. The card titles are
# printed inside the PNGs as artefacts, so they are translated too.

STRINGS["share"] = {
    "belief_labels": "Belief labels",
    "belief_labels_detail": "Every theological label your answers produced, grouped and weighted.",
    "download_png": "Download PNG",
    "fingerprint": "Fingerprint",
    "fingerprint_detail": "All 14 axes, your position on each one, printed as a single chart.",
    "generating": "Generating",
    "lede": "Three separate images. Pick the one you need — nothing is uploaded.",
    "match_summary": "Match summary",
    "match_summary_detail": "Your #1 tradition, the runners-up and the compass in one square image.",
    "post_on_reddit": "Post on r/TheoCompass",
    "retake_quiz": "Retake the quiz",
    "title": "Keep and share your results",
}

# ─── Exported images ────────────────────────────────────────────────────────
# Copy rasterised into the three PNGs. It is printed, not hovered, so a
# mistranslation is permanent in the file the reader shares.

STRINGS["export_cards"] = {
    "active_only": "Active only",
    "active_traditions_only": "Active traditions only",
    "all_traditions_including_historical": "All traditions, including historical",
    "closest_family": "Closest theological family",
    "closest_tradition": "Closest theological alignment",
    "fingerprint_lede": "Your position on each dimension, with a plain-language gloss under the pole you lean to. The bar shows how far you sit from the midpoint; the dot is where you landed.",
    "fingerprint_report": "Fingerprint Report",
    "fingerprint_subtitle": "Your 14-axis theological fingerprint",
    "frame_tagline": "Built for informed decisions, not persuasion.",
    "frame_verse": "“He is before all things, and in him all things hold together.” – Colossians 1:17",
    "labels_lede": "One line per conviction your answers carried, grouped by dogmatic weight from core doctrine to personal preference.",
    "labels_legend": "Each line is outlined in the colour of the topic it belongs to.",
    "labels_report": "Theological Identity Report",
    "labels_subtitle": "Your theological labels",
    "match_label": "match",
    "report_title": "Theological Alignment Report",
    "scale_legend": "-100 left pole · 0 neutral · +100 right pole",
    "spectrum_note": "Every rail is a spectrum, not a grade: neither end is the more faithful one.",
    "top_family_alignments": "Top 5 family alignments",
    "top_traditions": "Top 5 specific traditions",
    "traditions_locked": "Standard or Deep Dive mode unlocks specific tradition matches.",
    "unknown": "Unknown",
}

# ─── Dialogs ────────────────────────────────────────────────────────────────
# The three quiz dialogs (leave, multi-select, restart) plus the developer
# panel. `_Modals.tsx` and the roadmap/feedback gates share `access_code` and
# `enter_code` from `common`.

STRINGS["modals"] = {
    "choose_multiple": "Choose multiple",
    "dev_catholic_detail": "Fill in the answers that put DENOM_032 at the top.",
    "dev_catholic_title": "Perfect Catholic",
    "dev_open_tools": "Open developer tools",
    "dev_random_detail": "Answer every question at random, then land on the results.",
    "dev_random_title": "Random answers",
    "dev_tradition_detail": "Fill in the answers for a tradition ID you name.",
    "dev_tradition_title": "Specific tradition",
    "dont_save": "Don’t save",
    "eyebrow_developer": "Developer",
    "eyebrow_leave": "Leave",
    "eyebrow_multi_select": "Multi-select",
    "keep_one": "Keep one",
    "leave_quiz": "Leave quiz",
    "leave_quiz_title": "Leave the quiz?",
    "leave_results_title": "Leave your results?",
    "multi_select_body": "One answer gives the sharpest match. Use this only if you genuinely hold more than one option here.",
    "multi_select_body_limit": "Pick up to three. A wider selection makes every match less sharp. This resets on the next question.",
    "multi_select_title": "Hold more than one option?",
    "progress_autosaved": "Your progress is saved automatically. You can resume later.",
    "restart": "Restart",
    "restart_body": "This deletes your saved answers and starts again at question 1. Your last results are not kept.",
    "restart_quiz": "Restart quiz",
    "restart_title": "Restart the quiz?",
    "save_results": "Save results",
    "save_results_body": "Saving keeps these results in this browser, so opening the quiz again shows them instead of starting over. Leaving without saving deletes them.",
    "skip_to_result": "Skip to a result",
    "tradition_id": "Tradition ID",
    "unlock_dev_tools": "Unlock Dev Tools",
}

# ─── Report an issue ────────────────────────────────────────────────────────
# The flag on the question screen. The report lands in the same queue as the
# roadmap tasks; the mailto fallback carries the same words.

STRINGS["report_issue"] = {
    "already_reported": "Question already reported",
    "cancel": "Cancel",
    "email_instead": "Email it instead",
    "filed_note": "Your report is filed. It lands in the same queue as the roadmap tasks and is read before the next data update. Nothing about you is stored with it — no email address, no account, no location.",
    "loaded_framing_detail": "The question assumes something unfair or hostile.",
    "loaded_framing_title": "Loaded framing",
    "no_email_note": "No email address, no account — this note is all we get.",
    "optional": "(optional)",
    "report": "Report",
    "reporting_question": "Report a problem with question {number}",
    "send": "Send",
    "send_report": "Send report",
    "something_else_detail": "Anything the three above do not cover.",
    "something_else_title": "Something else",
    "something_wrong": "Something wrong here?",
    "thank_you": "Thank you",
    "typo_detail": "A misspelling, broken grammar, or a sentence that reads wrongly.",
    "typo_title": "Typo or wording",
    "wrong_options_detail": "An answer is missing, duplicated, or says the wrong thing.",
    "wrong_options_title": "Wrong options",
}

# ─── Axes ───────────────────────────────────────────────────────────────────
# `AXIS_LABELS` in `app/christian-denominations/_constants.ts`: every pole name,
# its one-line gloss ("what does that word mean here"), the topic sentence, and
# the two full definitions shown when a row is opened. These are the words on
# the fingerprint rails, the compass axis pickers and the exported report.

STRINGS["axes"] = {
    "theolconslib_left": "Progressive",
    "theolconslib_right": "Orthodox",
    "theolconslib_desc": "How scripture and doctrine are treated",
    "theolconslib_hint_left": "doctrine can be revised",
    "theolconslib_hint_right": "creeds are settled authority",
    "theolconslib_pole_left": "Scripture is read alongside modern scholarship and experience, and doctrine may be revised in light of them.",
    "theolconslib_pole_right": "Scripture and the historic creeds are received as settled authority; doctrine is preserved, not rewritten.",
    "socialconslib_left": "Liberal",
    "socialconslib_right": "Conservative",
    "socialconslib_desc": "Stance on ethics, gender, and society",
    "socialconslib_hint_left": "justice and inclusion",
    "socialconslib_hint_right": "traditional family norms",
    "socialconslib_pole_left": "Ethics centre on justice, inclusion, and personal autonomy.",
    "socialconslib_pole_right": "Ethics centre on traditional sexual and family norms, treated as binding teaching.",
    "counterpromodern_left": "Accommodating",
    "counterpromodern_right": "Counter-Cultural",
    "counterpromodern_desc": "Relationship to secular culture",
    "counterpromodern_hint_left": "adapt to the culture",
    "counterpromodern_hint_right": "resist the culture",
    "counterpromodern_pole_left": "The church should restate its faith in the culture’s language and forms.",
    "counterpromodern_pole_right": "The church should stand against secular culture’s assumptions rather than adapt to them.",
    "supernat_left": "Naturalistic",
    "supernat_right": "Supernatural",
    "supernat_desc": "Expectation of miracles and spiritual forces",
    "supernat_hint_left": "ordinary natural processes",
    "supernat_hint_right": "miracles expected today",
    "supernat_pole_left": "God works through ordinary natural processes; miracle accounts are read as symbol or history.",
    "supernat_pole_right": "Miracles, healing, and spiritual forces are expected to be active today.",
    "cultsepeng_left": "Engaged",
    "cultsepeng_right": "Separatist",
    "cultsepeng_desc": "Approach to worldly institutions and politics",
    "cultsepeng_hint_left": "work inside institutions",
    "cultsepeng_hint_right": "keep your distance",
    "cultsepeng_pole_left": "Christians should work inside political and social institutions to shape them.",
    "cultsepeng_pole_right": "Christians should keep their distance from worldly institutions, politics included.",
    "clericegal_left": "Congregational",
    "clericegal_right": "Hierarchical",
    "clericegal_desc": "Where church authority sits",
    "clericegal_hint_left": "the local church decides",
    "clericegal_hint_right": "bishops in a chain",
    "clericegal_pole_left": "Final authority sits with the congregation or the individual believer.",
    "clericegal_pole_right": "Authority flows through an ordered chain of bishops or elders.",
    "divhumagency_left": "Human Agency",
    "divhumagency_right": "Divine Sovereignty",
    "divhumagency_desc": "Who decides salvation",
    "divhumagency_hint_left": "your response decides",
    "divhumagency_hint_right": "God’s choice decides",
    "divhumagency_pole_left": "Grace can be resisted; the person’s response decides whether salvation takes effect.",
    "divhumagency_pole_right": "God’s choice is decisive; salvation is God’s work from start to finish.",
    "communindiv_left": "Individualist",
    "communindiv_right": "Communitarian",
    "communindiv_desc": "Focus of faith and church life",
    "communindiv_hint_left": "personal relationship",
    "communindiv_hint_right": "shaped by the church",
    "communindiv_pole_left": "Faith is primarily the individual’s own relationship with God.",
    "communindiv_pole_right": "Faith is lived in a covenant community that shapes the believer.",
    "liturgspont_left": "Spontaneous",
    "liturgspont_right": "Liturgical",
    "liturgspont_desc": "Style and structure of worship",
    "liturgspont_hint_left": "informal, Spirit-led",
    "liturgspont_hint_right": "fixed historic order",
    "liturgspont_pole_left": "Worship is informal and led in the moment, with little fixed order.",
    "liturgspont_pole_right": "Worship follows a fixed historic order, set prayers, and a calendar.",
    "sacramfunct_left": "Functional/Symbolic",
    "sacramfunct_right": "Sacramental",
    "sacramfunct_desc": "What Baptism and Communion do",
    "sacramfunct_hint_left": "signs of grace",
    "sacramfunct_hint_right": "conveys the grace",
    "sacramfunct_pole_left": "Baptism and Communion are signs of a grace received elsewhere.",
    "sacramfunct_pole_right": "Baptism and Communion convey the grace they signify.",
    "literalcrit_left": "Critical",
    "literalcrit_right": "Literal",
    "literalcrit_desc": "How the Bible is read",
    "literalcrit_hint_left": "genre and history matter",
    "literalcrit_hint_right": "plainly factual",
    "literalcrit_pole_left": "Scripture is read with attention to genre, historical setting, and its human authors.",
    "literalcrit_pole_right": "Scripture’s factual claims are read as plainly true as written.",
    "intellectexper_left": "Experiential",
    "intellectexper_right": "Intellectual",
    "intellectexper_desc": "How God is known",
    "intellectexper_hint_left": "encounter and feeling",
    "intellectexper_hint_right": "doctrine and study",
    "intellectexper_pole_left": "God is known primarily through experience, feeling, and encounter.",
    "intellectexper_pole_right": "God is known primarily through doctrine, study, and reasoned teaching.",
    "tolerance_left": "Accepting",
    "tolerance_right": "Dogmatic",
    "tolerance_desc": "Openness to other Christian traditions",
    "tolerance_hint_left": "other views are valid",
    "tolerance_hint_right": "only this view is faithful",
    "tolerance_pole_left": "Other Christian traditions are valid expressions of the faith.",
    "tolerance_pole_right": "Only this tradition’s position is the faithful one.",
    "certainty_left": "Unsure",
    "certainty_right": "Certain",
    "certainty_desc": "How firmly you hold your beliefs",
    "certainty_hint_left": "held provisionally",
    "certainty_hint_right": "held firmly",
    "certainty_pole_left": "Your answers are held provisionally, open to being wrong.",
    "certainty_pole_right": "Your answers are held with confidence.",
}

# ─── Scales and tiers ───────────────────────────────────────────────────────
# The four slider vocabularies, the five essentiality tiers, the five match
# tiers, the gap words and the axis-group headings. Nearly all of these are
# machine-keyed labels (see `_notes.coupling`): the English string is also the
# identity the code keys on, so a translation has to be applied at render time.

STRINGS["scales"] = {
    "category_conviction": "Conviction",
    "category_conviction_desc": "How beliefs are held: openness to others, and confidence in one’s own",
    "category_posture": "Posture",
    "category_posture_desc": "Social ethics, culture, and church governance",
    "category_practice": "Practice",
    "category_practice_desc": "Worship style, sacraments, and spiritual life",
    "category_theology": "Theology",
    "category_theology_desc": "Core beliefs about God, scripture, and salvation",
    "certainty_level_certain": "Certain",
    "certainty_level_leaning": "Leaning",
    "certainty_level_not_sure": "Not Sure",
    "certainty_level_pretty_sure": "Pretty Sure",
    "certainty_short_certain": "Certain",
    "certainty_short_leaning": "Leaning",
    "certainty_short_not_sure": "Not sure",
    "certainty_short_pretty_sure": "Pretty sure",
    "conviction_extreme": "Extreme",
    "conviction_moderate": "Moderate",
    "conviction_neutral": "Neutral",
    "conviction_strong": "Strong",
    "family_light_alignment": "Light Alignment",
    "family_moderate_resonance": "Moderate Resonance",
    "family_near_perfect": "Near Perfect Match",
    "family_significant_overlap": "Significant Overlap",
    "family_strong_affinity": "Strong Affinity",
    "gap_legend_aligned": "Aligned",
    "gap_legend_diverging": "Diverging",
    "gap_legend_opposed": "Opposed",
    "gap_style_moderate": "Moderate Gap",
    "gap_style_nearly_identical": "Nearly Identical",
    "gap_style_polar": "Polar Opposites",
    "gap_style_significant": "Significant Divergence",
    "gap_style_strongly_opposed": "Strongly Opposed",
    "gap_style_well_aligned": "Well Aligned",
    "mode_deep": "Deep Dive",
    "mode_quick": "Quick Mode",
    "mode_standard": "Standard Mode",
    "mode_unknown": "Unknown Mode",
    "tier_core_dogma": "Core Dogma",
    "tier_core_dogma_desc": "Non-negotiable beliefs central to Christian orthodoxy",
    "tier_non_essential": "Non-Essential",
    "tier_non_essential_desc": "Matters of personal conviction or preference",
    "tier_primary": "Primary",
    "tier_primary_desc": "Doctrines that define theological traditions",
    "tier_secondary": "Secondary",
    "tier_secondary_desc": "Important beliefs that distinguish denominations",
    "tier_tertiary": "Tertiary",
    "tier_tertiary_desc": "Positions debated within denominations",
    "tier_step_light": "Light",
    "tier_step_moderate": "Moderate",
    "tier_step_near_perfect": "Near perfect",
    "tier_step_overlap": "Overlap",
    "tier_step_strong": "Strong",
    "tolerance_level_all_valid": "All Valid",
    "tolerance_level_most_valid": "Most Valid",
    "tolerance_level_none_valid": "None Valid",
    "tolerance_level_none_valid_fellowship": "None Valid for Fellowship",
    "tolerance_level_one_or_few_valid": "One or a Few Valid",
    "tolerance_desc_all_valid": "Every other option is valid; this is purely personal preference.",
    "tolerance_desc_most_valid": "Most other options are valid, representing faithful in-house debate.",
    "tolerance_desc_none_valid": "No other option is valid; this is required for the Christian faith.",
    "tolerance_desc_none_valid_fellowship": "No other option is valid for church fellowship, but some alternatives are still Christian.",
    "tolerance_desc_one_or_few_valid": "One or a few other options are valid, but require theological discernment.",
    "tolerance_short_all": "All",
    "tolerance_short_few": "1 or a few",
    "tolerance_short_most": "Most",
    "tolerance_short_no_fellowship": "No fellowship",
    "tolerance_short_none": "None",
}

# ─── Quiz categories ────────────────────────────────────────────────────────
# The section names in the question header and the section-change banner. The
# long form is the name; the short form is the chip (see `labels.category_*`).

STRINGS["quiz_categories"] = {
    "cat_approaches": "Overarching Theological Approaches",
    "cat_church": "The Church: Its Nature and Structure",
    "cat_eschatology": "The Last Things (Eschatology)",
    "cat_ethics": "Christian Ethics and Life in the World",
    "cat_general": "General",
    "cat_god_christ": "The Nature of God, Christ, & the Holy Spirit",
    "cat_sacraments": "Sacraments and Rites",
    "cat_salvation": "Humanity, Sin, and Salvation",
    "cat_scripture": "Scripture and Authority",
    "cat_worship": "Worship and Spiritual Life",
}

# ─── Moderator: feedback queue ──────────────────────────────────────────────
# `/mod/feedback`. Gated behind the same code as the roadmap; the gate copy
# explains that the code is a speed bump, not authentication.

STRINGS["feedback_queue"] = {
    "app_version": "app {version}",
    "answered_count": "{count} answered",
    "code_expired": "That code is no longer accepted.",
    "code_rejected": "That code was not accepted.",
    "data_version": "data {version}",
    "empty_note": "Nobody has left a note yet.",
    "empty_pile": "Nothing in this pile.",
    "error_body": "Could not load the feedback queue.",
    "error_heading": "Could not load the feedback queue",
    "filter_all": "All",
    "filter_commented": "With a note",
    "filter_hidden": "Hidden",
    "filter_new": "New",
    "filter_reviewed": "Reviewed",
    "gate_eyebrow": "Moderator",
    "gate_lede": "The notes left at the end of a quiz, newest first, with the rating and the match they were about. Same code as the roadmap.",
    "gate_note": "This page is a speed bump, not authentication: the code keeps a stranger out of the queue, and nothing here is personal data. It lasts for this tab, and the roadmap accepts the same one.",
    "gate_title": "The feedback queue",
    "hidden_notice": "Feedback {id} is hidden. It no longer counts towards the published figures.",
    "local_code_hint": "Local code: mod — the worker’s fallback when ADMIN_CODE is unset.",
    "loading_queue": "Loading the queue…",
    "match_best": "#1 was the best match",
    "match_exploring": "exploring, no church to compare against",
    "match_fit": "match fit",
    "match_no_fit": "no match fitted (stance and position not given)",
    "match_not_close": "not close to where they are",
    "match_position_about": "match is about where they are",
    "match_skipped": "skipped the match questions",
    "no_note": "No note — a rating only.",
    "no_timestamp": "no timestamp",
    "no_tradition_fit": "no tradition fit",
    "none_close": "none of the listed denominations were close",
    "queue_of_total": "of {total} — older rows are past the {limit}-row limit.",
    "queue_of_queue": "of the queue.",
    "queue_summary_note": "Hiding a row takes it out of the published average, the top-1 figure and the rank breakdown; the note itself is never published.",
    "rating_metric_experience": "quiz experience",
    "refresh": "Refresh",
    "saving": "· saving…",
    "shown_count": "Showing {shown}",
    "status_marked": "Feedback {id} marked {status}.",
    "unreachable": "Could not reach the API.",
    "update_failed": "Could not update that row.",
}

# ─── Errors ─────────────────────────────────────────────────────────────────
# `lib/api.ts` and `lib/d1-limit.ts`. Two families: a plain failure
# ("Could not reach the API") and the free-tier quota outage, which has its own
# headline because it is a whole-site pause rather than a bug.

STRINGS["errors"] = {
    "calculation_failed": "Calculation failed",
    "could_not_reach_api": "Could not reach the API",
    "d1_heading": "TheoCompass is paused for today",
    "d1_message": "TheoCompass has used its free daily database allowance.",
    "d1_quiz_note": "Your answers are saved in this browser, so nothing is lost — come back after the reset and the quiz picks up where you stopped.",
    "d1_read": "The free daily database allowance for this site is used up, so nothing can be loaded right now. It resets at {resets_at}.",
    "d1_reset_example": "Sun 00:00 (00:00 UTC)",
    "d1_write": "The free daily database allowance for saving is used up, so new answers cannot be stored right now. It resets at {resets_at}.",
    "fetch_failed": "Failed to fetch questions",
    "fetch_coordinates_failed": "Failed to fetch coordinates",
    "load_results_failed": "Failed to load saved results",
    "load_progress_failed": "Failed to load saved progress",
    "profile_failed": "The denomination profile could not be loaded",
    "feedback_queue_empty": "The feedback queue came back empty",
    "feedback_queue_unavailable": "Could not load the feedback queue",
    "fingerprint_image_failed": "Failed to generate fingerprint image",
    "image_failed": "Failed to generate image",
    "labels_image_failed": "Failed to generate labels image",
    "meta_failed": "Failed to fetch meta",
    "questions_failed": "The questions could not be loaded just now. Please try again in a moment.",
    "quiz_unreachable": "We couldn’t reach TheoCompass. Check your connection, then try again.",
    "results_not_ready": "Results are not ready",
    "results_not_ready_body": "The calculation could not be completed. Your answers are still saved in this browser, so nothing is lost — try again, or go back to the quiz.",
    "roadmap_empty": "Roadmap response was empty",
    "roadmap_unavailable": "Roadmap unavailable",
    "row_gone": "That row no longer exists — reload the page.",
    "row_update_failed": "Could not update the feedback row",
    "save_results_failed": "Failed to save results",
    "sql_error": "SQL Error",
    "stats_empty": "Stats response was empty",
    "stats_unavailable": "Stats unavailable",
    "task_gone": "That task no longer exists — reload the page.",
    "update_empty": "The update came back empty",
    "update_failed": "Update failed",
}

# ─── Translator notes, written into the JSON's `_meta.notes` ────────────────

NOTES = {
    "scope": [
        "Covers frontend/app (JSX text, attribute labels, ARIA names) and the label maps in frontend/lib.",
        "Excludes taxonomy family and cluster names from lib/taxonomy.ts: they are data and travel with data/taxonomy/*.csv.",
        "Excludes quiz content (questions, options, denomination names and descriptions) fetched at runtime.",
        "Excludes the tutorial's sample question, which is a verbatim copy of GOD_01 from the quiz data.",
        "Excludes console/log-only strings such as 'API error:' and 'Calculation failed:'.",
        "The brand 'TheoCompass' is never translated, even inside a sentence that is.",
    ],
    "coupling": [
        "Some labels are machine keys as well as copy: TIER_LABELS, CERTAINTY_*, TOLERANCE_*, FINGERPRINT_CATEGORIES and ROADMAP_STATUS_META are keyed by their English string, and lib/api.ts maps API ids onto them. Translating the constant in place would break the lookup; a localised build must render through an english -> localised table at the point of use.",
        "The same is true of `listLabel` ('traditions' / 'families'), which is interpolated into five sentences in the results tab.",
        "APP_STAGE ('Open beta'), APP_VERSION and the Bible verse are constants, not copy, but they are printed as text.",
    ],
    "formatting": [
        "Dates and counts are formatted by hand to avoid hydration mismatches: formatBuildDate uses an en-GB style '21 Nov 2026', formatMonthYear uses an English month table, and lib/d1-limit.ts formats the reset clock through toLocaleString.",
        "Any localised build has to replace those formatters, not just these strings, or a Chinese page will still print '21 Nov 2026' and 'Sun 00:00 (00:00 UTC)'.",
        "lib/quiz-stats.ts and app/_components/_LiveStats.tsx also shorten day labels with their own English table.",
        "Known inconsistency in the source, not fixed here: _QuizController formats with en-US while formatDay uses en-GB, so a date can differ between two surfaces of the same page.",
    ],
    "typography": [
        "The sources mix ASCII and typographic apostrophes and double quotes; three feedback-picker status lines use straight quotes where the rest of the site uses curly ones. This file normalises to the typographic form; use one form in Chinese.",
        "Em dashes, en dashes (used in ranges like 30–120) and the middle dot are separators, not punctuation to translate away.",
        "Rendered entities have been decoded: what you see here is what renders. Numerals keep their ASCII signs, so -100 stays -100.",
        "A few strings are joined around inline markup (a <code> tag, a link, a `<strong>`); the sentence is stored as it reads, so the surrounding whitespace may differ by a space from the JSX source.",
    ],
    "pluralization": [
        "English plurals are baked into the string with an `{s}` slot, e.g. 'over {runs} scored run{s}'. Chinese has no plural, so the slot should be dropped rather than filled.",
        "Counted nouns ('{count} changes') need no plural form in Chinese, but the number still has to stay in place.",
    ],
    "placeholders": [
        "Placeholders are `{snake_case}` and must survive translation unchanged; the renderer substitutes them by name.",
        "Some strings are fragments joined in JSX (for example 'Mean' plus '{score}%' plus 'over {runs} scored runs'). A translation may need to reorder the pieces, so translate the pieces consistently.",
        "Sentences carrying inline emphasis (the hero lead, the footer's Ko-fi line, the changelog lede) are stored whole; the emphasis is re-applied by the component, so keep the phrase order the surrounding markup assumes where you can.",
    ],
}

# ─── Where each group comes from ────────────────────────────────────────────
# Used by `--scan`, which re-reads these files and lists literals that are not in
# the table above. It is an audit, not a gate: some hits are class names, some are
# JSX fragments the table deliberately joins, and some are strings this table
# deliberately leaves to the data.

SOURCE_MAP: dict[str, list[str]] = {
    "common": [
        "app/_components/_Dialog.tsx",
        "app/_components/_Button.tsx",
        "app/christian-denominations/_components/_Modals.tsx",
        "app/roadmap/_components/_ModUnlockDialog.tsx",
        "app/mod/feedback/_components/_FeedbackQueue.tsx",
    ],
    "a11y": [
        "app/layout.tsx",
        "app/_components/_SiteHeader.tsx",
        "app/_components/_MobileMenu.tsx",
        "app/christian-denominations/_components/_QuizQuestionView.tsx",
        "app/christian-denominations/_components/_DensityToggle.tsx",
        "app/christian-denominations/CompassChart.tsx",
        "app/christian-denominations/TheologicalLabelCloud.tsx",
        "app/_components/_LiveStats.tsx",
    ],
    "meta": [
        "app/layout.tsx",
        "app/roadmap/page.tsx",
        "app/changelog/page.tsx",
        "app/mod/feedback/page.tsx",
        "lib/site.ts",
    ],
    "site_chrome": [
        "app/_components/_SiteHeader.tsx",
        "app/_components/_MobileMenu.tsx",
        "app/_components/_SiteFooter.tsx",
        "app/ClientLayout.tsx",
        "lib/site.ts",
    ],
    "home": ["app/page.tsx", "app/_components/_HeroStats.tsx"],
    "home_collective": ["app/_components/_LiveStats.tsx", "lib/quiz-stats.ts"],
    "roadmap": [
        "app/roadmap/_components/_RoadmapExplorer.tsx",
        "app/roadmap/_components/_PhaseCard.tsx",
        "app/roadmap/_components/_TaskRow.tsx",
        "app/roadmap/_components/_RoadmapActions.tsx",
        "app/roadmap/_components/_ModUnlockDialog.tsx",
        "app/_components/_RoadmapMilestones.tsx",
        "lib/roadmap.ts",
    ],
    "changelog": ["app/changelog/page.tsx", "lib/changelog.ts"],
    "quiz_entry": [
        "app/christian-denominations/_QuizController.tsx",
        "app/christian-denominations/_components/_ModeSelectCards.tsx",
        "app/christian-denominations/_helpers.ts",
    ],
    "quiz": [
        "app/christian-denominations/_QuizController.tsx",
        "app/christian-denominations/_components/_QuizQuestionView.tsx",
        "app/christian-denominations/_components/_SilenceCard.tsx",
        "app/christian-denominations/_components/_ChoiceCard.tsx",
    ],
    "quiz_help": ["app/christian-denominations/_components/_QuizHelp.tsx"],
    "quiz_feedback": ["app/christian-denominations/_components/_PostQuizFeedback.tsx"],
    "results": [
        "app/christian-denominations/_components/_ResultsDashboard.tsx",
        "app/christian-denominations/_components/_SegmentedTabs.tsx",
        "app/christian-denominations/_components/_FiltersHelp.tsx",
    ],
    "matches": [
        "app/christian-denominations/_components/_sections/MatchesPanel.tsx",
        "app/christian-denominations/_components/_sections/RunnerUpList.tsx",
        "app/christian-denominations/_components/_MatchMeter.tsx",
        "app/christian-denominations/_components/_ScoreArc.tsx",
    ],
    "fingerprint": [
        "app/christian-denominations/_components/_sections/FingerprintPanel.tsx",
    ],
    "compass": [
        "app/christian-denominations/CompassChart.tsx",
        "app/christian-denominations/_components/_sections/CompassPanel.tsx",
    ],
    "labels": [
        "app/christian-denominations/TheologicalLabelCloud.tsx",
        "app/christian-denominations/_components/_sections/LabelsPanel.tsx",
        "app/christian-denominations/_components/_TierNumeral.tsx",
    ],
    "share": ["app/christian-denominations/_components/_sections/SharePanel.tsx"],
    "export_cards": [
        "app/christian-denominations/_components/_ExportCard.tsx",
        "app/christian-denominations/_components/_ExportFingerprintCard.tsx",
        "app/christian-denominations/_components/_ExportLabelsCard.tsx",
        "app/christian-denominations/_components/_ExportFrame.tsx",
    ],
    "modals": [
        "app/christian-denominations/_components/_Modals.tsx",
        "app/christian-denominations/_components/_PageHeader.tsx",
    ],
    "report_issue": ["app/christian-denominations/_components/_ReportIssue.tsx"],
    "axes": ["app/christian-denominations/_constants.ts"],
    "scales": [
        "app/christian-denominations/_constants.ts",
        "app/christian-denominations/_helpers.ts",
        "app/_components/_LiveStats.tsx",
        "lib/palette.ts",
        "lib/quiz-stats.ts",
    ],
    "quiz_categories": ["app/christian-denominations/_constants.ts"],
    "feedback_queue": [
        "app/mod/feedback/_components/_FeedbackQueue.tsx",
        "app/mod/feedback/_components/_ModHeader.tsx",
    ],
    "errors": [
        "lib/api.ts",
        "lib/d1-limit.ts",
        "app/christian-denominations/_QuizController.tsx",
        "app/christian-denominations/_components/_ResultsDashboard.tsx",
    ],
}

# ─── Generation ─────────────────────────────────────────────────────────────

GROUP_RE = re.compile(r"^[a-z][a-z0-9_]*$")
KEY_RE = re.compile(r"^[a-z][a-z0-9_]*$")
# A trailing ordinal would make keys renumber themselves the first time a string
# is inserted, so keys are named for their content instead.
ORDINAL_SUFFIX = re.compile(r"_\d+$")
LETTER = re.compile(r"[A-Za-z\u2019\u2018\u201c\u201d]")
HTML_ENTITY = re.compile(r"&[a-zA-Z]+;|&#\d+;")
# Placeholder stand-in used by `--scan` when comparing a JSX literal with the
# table: both sides are reduced to the same shape before they are compared.
SENTINEL = "\u0000"


def iter_rows() -> list[tuple[str, str, str, str]]:
    """(key, group, english, chinese) in group order, keys sorted."""
    rows = []
    for group, items in STRINGS.items():
        for key in sorted(items):
            rows.append((f"{group}.{key}", group, items[key], ""))
    return rows


def duplicate_literal_keys(path: Path) -> list[str]:
    """
    Literal duplicate keys in a dict are silently lost by Python, so a copy-paste
    slip in the table above would quietly drop a string. Parse the file and look
    for them before believing the table.
    """
    import ast

    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    found: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Dict):
            seen: set[str] = set()
            for key in node.keys:
                if isinstance(key, ast.Constant) and isinstance(key.value, str):
                    if key.value in seen:
                        found.append(key.value)
                    seen.add(key.value)
    return found


def duplicate_values() -> list[tuple[str, str, list[str]]]:
    """
    Strings that share their English with another string in the same group.

    Two vocabularies can legitimately land on the same word ("Certain" is both a
    slider step and a short form; "Moderate" is both a conviction level and a
    match tier), so this is reported, never rejected.
    """
    buckets: dict[tuple[str, str], list[str]] = {}
    for group, items in STRINGS.items():
        for key, value in items.items():
            buckets.setdefault((group, value), []).append(key)
    return [
        (group, value, keys)
        for (group, value), keys in buckets.items()
        if len(keys) > 1
    ]


def validate() -> list[str]:
    problems: list[str] = []

    if not STRINGS:
        problems.append("no groups defined")

    for group, items in STRINGS.items():
        if not GROUP_RE.match(group):
            problems.append(f"bad group name: {group!r}")
        if not items:
            problems.append(f"empty group: {group}")
        for key, value in items.items():
            where = f"{group}.{key}"
            if not KEY_RE.match(key):
                problems.append(f"{where}: key is not snake_case")
            if ORDINAL_SUFFIX.search(key):
                problems.append(f"{where}: key ends in an ordinal; name it for its content")
            if not value:
                problems.append(f"{where}: empty")
                continue
            if value != value.strip():
                problems.append(f"{where}: leading or trailing whitespace")
            if "  " in value:
                problems.append(f"{where}: double space")
            if "className" in value or "=>" in value:
                problems.append(f"{where}: looks like code, not copy")
            if HTML_ENTITY.search(value):
                problems.append(f"{where}: undecoded HTML entity")
            if not LETTER.search(value) and not re.search(r"\d", value):
                problems.append(f"{where}: no letters")
            stripped = PLACEHOLDER.sub("", value)
            if "{" in stripped or "}" in stripped:
                problems.append(f"{where}: brace outside a {{placeholder}}")

    for dup in duplicate_literal_keys(Path(__file__)):
        problems.append(f"duplicate literal key in the table: {dup!r}")

    return problems


def build_json() -> dict:
    rows = iter_rows()
    return {
        "_meta": {
            "generated_by": "scripts/extract_strings.py",
            "source_root": "frontend/app and frontend/lib",
            "string_count": len(rows),
            "group_count": len(STRINGS),
            "group_order": list(STRINGS),
            "placeholder_syntax": "{snake_case}",
            "csv": "data/i18n/strings.csv",
            "notes": NOTES,
        },
        "groups": {
            group: {key: STRINGS[group][key] for key in sorted(STRINGS[group])}
            for group in STRINGS
        },
    }


def write_outputs() -> tuple[Path, Path]:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    JSON_PATH.write_text(
        json.dumps(build_json(), indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    with CSV_PATH.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(CSV_HEADER)
        writer.writerows(iter_rows())

    return JSON_PATH, CSV_PATH


def read_csv() -> list[dict[str, str]]:
    with CSV_PATH.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def run_check() -> int:
    """
    Re-derive the CSV from the table and compare it with the file on disk. The
    Chinese column is ignored: it is the translators' to fill. Everything else
    has to match, which catches a hand edit, a dropped row and a reordering.
    """
    if not CSV_PATH.exists():
        print(f"--check: {CSV_PATH} is missing; run without --check first", file=sys.stderr)
        return 1

    expected = iter_rows()
    actual = read_csv()

    if not actual:
        print("--check: the CSV has no rows", file=sys.stderr)
        return 1

    header = tuple(actual[0].keys())
    if header != CSV_HEADER:
        print(f"--check: header is {header}, expected {CSV_HEADER}", file=sys.stderr)
        return 1

    if len(actual) != len(expected):
        print(
            f"--check: {len(actual)} rows on disk, {len(expected)} in the table",
            file=sys.stderr,
        )

    drift = 0
    for row, (key, group, english, _) in zip(actual, expected):
        if row["key"] != key or row["group"] != group or row["english"] != english:
            if drift < 10:
                print(
                    f"--check: {key} -> key={row['key']!r} group={row['group']!r}",
                    file=sys.stderr,
                )
                if row["english"] != english:
                    print(f"          {english!r} != {row['english']!r}", file=sys.stderr)
            drift += 1

    if drift or len(actual) != len(expected):
        if drift:
            print(f"--check: {drift} row(s) drifted from the table", file=sys.stderr)
        print("--check: regenerate with `python3 scripts/extract_strings.py`", file=sys.stderr)
        return 1

    filled = [row["key"] for row in actual if row["chinese_translation"].strip()]
    if filled:
        print(
            f"--check: {len(filled)} row(s) already carry a translation, e.g. {filled[:5]}",
            file=sys.stderr,
        )

    print(f"--check: OK, {len(expected)} strings in {len(STRINGS)} groups, CSV in sync")
    return 0


def run_scan(limit: int = 250) -> int:
    """
    List source prose that the table does not account for.

    The comparison is placeholder-insensitive: a JSX literal like
    `` `${count} denominations across history` `` normalises to the same shape as
    the table's `` {count} denominations across history ``, so the audit does not
    report every interpolated sentence as missing. Comment lines are skipped —
    this file's own rationale lives in them, and so does the source's.
    """
    jsx_text = re.compile(r">\s*([^<>{}][^<>{}]*?)\s*<")
    quoted = re.compile(r'"([^"\\\n]{4,})"')
    template = re.compile(r"`([^`\\]{4,})`")
    interpolation = re.compile(r"\$\{[^}]*\}")
    code_chars = set("{}<>\"'`=()[]")
    skip = (
        "className",
        "=>",
        "http",
        "/api",
        "bg-",
        "text-",
        "border-",
        "rounded",
        "flex",
        "grid",
        "px",
        "localStorage",
        "sessionStorage",
        "use client",
    )

    def normalise(text: str) -> str:
        # A sentinel rather than "<>": angle brackets are filtered as code below,
        # and a placeholder is exactly what this comparison must look past.
        for entity, character in (
            ("&rsquo;", "’"),
            ("&lsquo;", "‘"),
            ("&ldquo;", "“"),
            ("&rdquo;", "”"),
            ("&ndash;", "–"),
            ("&mdash;", "—"),
            ("&middot;", "·"),
            ("&hellip;", "…"),
            ("&copy;", "©"),
        ):
            text = text.replace(entity, character)
        text = interpolation.sub(SENTINEL, text)
        text = PLACEHOLDER.sub(SENTINEL, text)
        return " ".join(text.split())

    haystack = "\n".join(normalise(value) for _, _, value, _ in iter_rows())

    files: list[str] = []
    for paths in SOURCE_MAP.values():
        for path in paths:
            if path not in files:
                files.append(path)

    missing: list[tuple[str, int, str]] = []
    seen: set[str] = set()

    for relative in files:
        source = FRONTEND_DIR / relative
        if not source.exists():
            print(f"--scan: missing source {relative}", file=sys.stderr)
            continue
        text = source.read_text(encoding="utf-8")
        lines = text.splitlines()

        for pattern in (jsx_text, quoted, template):
            for match in pattern.finditer(text):
                line_no = text.count("\n", 0, match.start()) + 1
                stripped_line = lines[line_no - 1].strip()
                if stripped_line.startswith(("*", "//", "/*", "{/*")):
                    continue
                candidate = normalise(match.group(1))
                if len(candidate) < 6 or " " not in candidate:
                    continue
                if not LETTER.search(candidate):
                    continue
                # Prose starts with a capital or ends with punctuation. Without
                # this, every Tailwind class string in the source is a "miss".
                if not re.search(r"[A-Z]", candidate) and not candidate.endswith((".", "?", "!", ":")):
                    continue
                if any(character in code_chars for character in candidate):
                    continue
                if any(marker in candidate for marker in skip):
                    continue
                if candidate in haystack or candidate in seen:
                    continue
                seen.add(candidate)
                missing.append((relative, line_no, candidate[:160]))

    if not missing:
        print("--scan: every candidate literal is accounted for")
        return 0

    print(f"--scan: {len(missing)} literal(s) not in the table; review each:")
    for relative, line, candidate in missing[:limit]:
        print(f"  {relative}:{line}  {candidate}")
    if len(missing) > limit:
        print(f"  … and {len(missing) - limit} more")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Extract TheoCompass user-facing English copy into JSON and CSV.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "examples:\n"
            "  python3 scripts/extract_strings.py           # write both files\n"
            "  python3 scripts/extract_strings.py --check   # verify the CSV is in sync\n"
            "  python3 scripts/extract_strings.py --scan    # audit uncovered literals\n"
        ),
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="verify data/i18n/strings.csv against the table, ignoring the Chinese column",
    )
    parser.add_argument(
        "--scan",
        action="store_true",
        help="write the outputs, then list source literals the table does not cover",
    )
    args = parser.parse_args(argv)

    problems = validate()
    if problems:
        for problem in problems:
            print(f"error: {problem}", file=sys.stderr)
        return 1

    if args.check:
        return run_check()

    json_path, csv_path = write_outputs()
    rows = iter_rows()
    print(f"wrote {json_path.relative_to(ROOT_DIR)} ({len(rows)} strings, {len(STRINGS)} groups)")
    print(f"wrote {csv_path.relative_to(ROOT_DIR)} ({len(rows)} rows, Chinese column blank)")

    shared = duplicate_values()
    if shared:
        print(
            f"note: {len(shared)} string(s) share their English with another key in the "
            "same group (see duplicate_values); translate them the same way."
        )
        for group, value, keys in shared:
            print(f"  {group}: {value!r} -> {keys}")

    if args.scan:
        return run_scan()
    return 0


if __name__ == "__main__":
    sys.exit(main())
