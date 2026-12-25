#!/usr/bin/env python3
"""Replay helpers for the compressed certainty-review audit artifacts.

The raw rating JSON files and other large audit artifacts live in
`docs/audits/audit-artifacts.tar.gz`.  Scripts that read them call
`ensure_review_docs()`, which extracts the archive into a content-addressed
temporary cache and returns that cache's `docs` directory.  If the original
unpacked tree is present (for example after manually extracting the archive
into `docs/`), the repository's `docs/` directory is used directly.
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import sys
import tarfile
import tempfile
from functools import lru_cache
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "docs/audits/audit-artifacts.tar.gz"
REVIEW_IDS = (
    "2026-12-24-certainty-review-pilot",
    "2026-12-24-certainty-review-full",
)


def _legacy_ratings_present() -> bool:
    return any(
        (ROOT / "docs/audits" / review_id / "ratings").is_dir()
        for review_id in REVIEW_IDS
    )


def ensure_review_docs() -> Path:
    """Return a docs directory that contains the unpacked audit artifacts."""
    if _legacy_ratings_present() or not ARCHIVE.exists():
        return ROOT / "docs"
    digest = hashlib.sha256(ARCHIVE.read_bytes()).hexdigest()[:16]
    cache = Path(tempfile.gettempdir()) / f"theocompass-audit-artifacts-{digest}"
    marker = cache / ".complete"
    if not marker.exists():
        staging = cache.with_name(f"{cache.name}.tmp-{os.getpid()}")
        if staging.exists():
            shutil.rmtree(staging)
        staging.mkdir(parents=True)
        with tarfile.open(ARCHIVE, "r:gz") as tf:
            if sys.version_info >= (3, 12):
                tf.extractall(staging, filter="data")
            else:
                tf.extractall(staging)
        marker_new = staging / ".complete"
        marker_new.write_text("ok\n", encoding="utf-8")
        try:
            os.replace(staging, cache)
        except OSError:
            # Another process may have populated the same cache first.
            if staging.exists():
                shutil.rmtree(staging)
            if not marker.exists():
                raise
    return cache


@lru_cache(maxsize=16)
def _load_ratings_cached(out_str: str, role: str) -> dict[str, dict[str, Any]]:
    out = Path(out_str)
    ratings: dict[str, dict[str, Any]] = {}
    jsonl = out / f"ratings_{role}.jsonl"
    if jsonl.exists():
        with jsonl.open(encoding="utf-8") as fh:
            for lineno, line in enumerate(fh, 1):
                if not line.strip():
                    continue
                try:
                    record = json.loads(line)
                except json.JSONDecodeError as exc:
                    raise SystemExit(f"{jsonl}:{lineno}: invalid JSON: {exc}") from exc
                name = Path(record["file"]).name
                ratings[name] = record["rating"]
        return ratings
    legacy = out / "ratings" / role
    if legacy.is_dir():
        for path in sorted(legacy.glob("*.json")):
            if not path.name.startswith("._"):
                ratings[path.name] = json.loads(path.read_text(encoding="utf-8"))
    return ratings


def load_ratings(out: Path, role: str) -> dict[str, dict[str, Any]]:
    """Map `<DENOM>__<reviewer>.json` to its rating object (JSONL or legacy tree)."""
    return _load_ratings_cached(str(out), role)
