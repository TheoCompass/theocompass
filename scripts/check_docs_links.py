#!/usr/bin/env python3
"""Fail if any relative Markdown link in docs/ has a missing target or anchor.

Run with:  python3 scripts/check_docs_links.py
"""

from __future__ import annotations

import re
import sys
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
FENCE = re.compile(r"^\s*(`{3,}|~{3,})")
INLINE_CODE = re.compile(r"(`+)([^`]*?)\1")
INLINE_LINK = re.compile(
    r"!?\[[^\]]*\]\(\s*(<[^>\n]+>|[^)\s]+)"
    r"(?:\s+(?:\"[^\"]*\"|'[^']*'|\([^)]*\)))?\s*\)"
)
REFERENCE_LINK = re.compile(r"^\s*\[[^\]]+\]:\s*(<[^>\n]+>|\S+)")
SCHEME = re.compile(r"^[A-Za-z][A-Za-z0-9+.-]*:")
EXPLICIT_ANCHOR = re.compile(r"""\b(?:id|name)\s*=\s*["']([^"']+)["']""")
HEADING = re.compile(r"^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$")
SETEXT = re.compile(r"^\s{0,3}(?:=+|-+)\s*$")


def strip_code(text: str) -> str:
    """Blank fenced code blocks and inline code spans, preserving newlines."""
    lines = text.splitlines()
    result = []
    fence: str | None = None
    for line in lines:
        match = FENCE.match(line)
        if fence is None and match:
            fence = match.group(1)[0] * 3
            result.append("")
            continue
        if fence is not None:
            if line.lstrip().startswith(fence):
                fence = None
            result.append("")
            continue
        result.append(INLINE_CODE.sub("", line))
    return "\n".join(result)


def slugify(heading: str) -> str:
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", heading)
    text = re.sub(r"<[^>]+>", "", text)
    text = text.strip().lower()
    text = re.sub(r"[^\w\s-]", "", text)
    return re.sub(r"\s+", "-", text)


def anchors_for(path: Path) -> set[str]:
    text = strip_code(path.read_text(encoding="utf-8"))
    anchors = set(EXPLICIT_ANCHOR.findall(text))
    counts: dict[str, int] = {}
    lines = text.splitlines()

    def add(heading: str) -> None:
        base = slugify(heading)
        seen = counts.get(base, 0)
        anchors.add(base if seen == 0 else f"{base}-{seen}")
        counts[base] = seen + 1

    for index, line in enumerate(lines):
        match = HEADING.match(line)
        if match:
            add(match.group(2))
        elif (
            index > 0
            and SETEXT.match(line)
            and lines[index - 1].strip()
            and not HEADING.match(lines[index - 1])
            and not SETEXT.match(lines[index - 1])
        ):
            add(lines[index - 1].strip())
    return anchors


def link_destinations(text: str):
    for lineno, line in enumerate(strip_code(text).splitlines(), start=1):
        for match in INLINE_LINK.finditer(line):
            yield lineno, match.group(1)
        match = REFERENCE_LINK.match(line)
        if match:
            yield lineno, match.group(1)


def main() -> int:
    markdown_files = sorted(DOCS.rglob("*.md"))
    checked = 0
    broken: list[str] = []
    anchor_cache: dict[Path, set[str]] = {}

    for markdown in markdown_files:
        text = markdown.read_text(encoding="utf-8")
        for lineno, raw in link_destinations(text):
            dest = raw.strip()
            if dest.startswith("<") and dest.endswith(">"):
                dest = dest[1:-1].strip()
            if not dest or dest.startswith("//") or SCHEME.match(dest):
                continue
            checked += 1

            path_part, _, fragment = dest.partition("#")
            path_part = path_part.split("?", 1)[0]
            if path_part:
                target = (markdown.parent / unquote(path_part)).resolve()
            else:
                target = markdown

            location = f"{markdown.relative_to(ROOT)}:{lineno} -> {dest}"
            if not target.exists():
                broken.append(f"{location}: target does not exist")
                continue
            if fragment and target.is_file() and target.suffix.lower() in {".md", ".markdown"}:
                anchors = anchor_cache.setdefault(target, anchors_for(target))
                wanted = unquote(fragment)
                if wanted not in anchors and wanted.lower() not in anchors:
                    broken.append(f"{location}: anchor does not exist")

    for problem in broken:
        print(f"broken link: {problem}", file=sys.stderr)
    print(f"docs links: {checked} checked, {len(broken)} broken in {len(markdown_files)} files")
    return 1 if broken else 0


if __name__ == "__main__":
    sys.exit(main())
