#!/usr/bin/env python3
"""Guard the two invariants of `generate_roadmap_seed.py`.

The generator promises (module docstring, migrations/0002_roadmap.sql header,
README "Roadmap" section):

1. `status` is never part of the upsert, so a moderator's edit on /roadmap
   survives a spreadsheet re-sync.
2. `updated_at` moves only for rows whose content actually changed, so an
   unchanged re-run is a no-op and a re-sync cannot re-date a status edit.

Neither is visible from the code alone: both live in the shape of the emitted
SQL. This test drives the generator into a temp directory (it already takes
`--json`/`--out`) and executes the SQL against a temp SQLite database built
from the real migration DDL.

Run with the project interpreter:

    python3 scripts/test_roadmap_seed.py

No pytest, no pandas - stdlib only, same style as `test_seed_axes.py`.
"""

import json
import os
import sqlite3
import subprocess
import sys
import tempfile

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(SCRIPT_DIR)
GENERATOR = os.path.join(SCRIPT_DIR, "generate_roadmap_seed.py")
REAL_JSON = os.path.join(ROOT_DIR, "data", "roadmap.json")

# Mirrors the tables in theocompass-api/migrations/0002_roadmap.sql.
DDL = """
CREATE TABLE roadmap_phases (
  phase_index INTEGER PRIMARY KEY,
  title       TEXT NOT NULL,
  label       TEXT NOT NULL,
  goal        TEXT NOT NULL DEFAULT '',
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE roadmap_tasks (
  id          TEXT PRIMARY KEY,
  phase_index INTEGER NOT NULL,
  task_index  INTEGER NOT NULL,
  sheet_id    TEXT,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  type        TEXT,
  owner_role  TEXT,
  status      TEXT NOT NULL DEFAULT 'not_started',
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
"""

SENTINEL = "2000-01-01 00:00:00"


def fixture_document(name_of_first="First task"):
    return {
        "source": "roadmap.json",
        "phases": [
            {
                "index": 0,
                "title": "Phase 0 - Fixture",
                "label": "Fixture",
                "goal": "Keep the generator honest.",
                "tasks": [
                    {
                        "id": "p0-01",
                        "index": 1,
                        "sheetId": "1.1",
                        "name": name_of_first,
                        "description": "Something.",
                        "type": "Code",
                        "role": "owner",
                        "status": "not_started",
                    },
                    {
                        "id": "p0-02",
                        "index": 2,
                        "sheetId": "1.2",
                        "name": "Second task",
                        "description": "Something else.",
                        "type": "UI",
                        "role": None,
                        "status": "not_started",
                    },
                ],
            }
        ],
    }


def generate(workdir, document, reset_status=False):
    """Run the generator on `document` and return the emitted SQL text."""
    json_path = os.path.join(workdir, "fixture.json")
    out_path = os.path.join(workdir, "out.sql")
    with open(json_path, "w", encoding="utf-8") as handle:
        json.dump(document, handle)
    command = [sys.executable, GENERATOR, "--json", json_path, "--out", out_path]
    if reset_status:
        command.append("--reset-status")
    subprocess.run(command, check=True, capture_output=True, text=True)
    with open(out_path, encoding="utf-8") as handle:
        return handle.read()


def task_set_columns(sql):
    """Columns on the right of each task upsert's ON CONFLICT SET list."""
    columns = []
    for line in sql.splitlines():
        if not line.startswith("ON CONFLICT(id) DO UPDATE SET "):
            continue
        set_list = line.split("DO UPDATE SET ", 1)[1]
        set_list = set_list.split("updated_at = CASE", 1)[0]
        columns.extend(part.strip().split(" = ")[0] for part in set_list.split(","))
    return columns


def apply(conn, sql):
    conn.executescript(sql)


def value(conn, table, where):
    row = conn.execute(f"SELECT status, updated_at FROM {table} WHERE {where}").fetchone()
    assert row is not None, f"{table} has no row for {where}"
    return row


def main():
    failures = []
    workdir = tempfile.mkdtemp(prefix="roadmap-seed-")
    db_path = os.path.join(workdir, "fixture.db")

    try:
        sql = generate(workdir, fixture_document())

        # 1. `status` is excluded from the upsert.
        assert "status IS NOT excluded.status" not in sql, "status is watched by the CASE"
        assert "status = excluded.status" not in sql, "status is written by the default upsert"
        assert "status" not in task_set_columns(sql), (
            "status leaked into the task ON CONFLICT SET list"
        )
        print("ok  default upsert never writes task status")

        # 2. `updated_at` is never unconditional.
        assert "updated_at = datetime('now')" not in sql, "updated_at is bumped unconditionally"
        assert sql.count("updated_at = CASE WHEN") >= 2, "expected a CASE on phases and tasks"
        print("ok  updated_at only moves through a content-change CASE")

        # 3. An unchanged re-run is a no-op for both content and timestamps.
        conn = sqlite3.connect(db_path)
        apply(conn, DDL)
        apply(conn, sql)
        conn.execute(
            "UPDATE roadmap_tasks SET status = 'implemented_local', updated_at = ? "
            "WHERE id = 'p0-01'",
            (SENTINEL,),
        )
        conn.execute("UPDATE roadmap_tasks SET updated_at = ?", (SENTINEL,))
        conn.execute("UPDATE roadmap_phases SET updated_at = ? WHERE phase_index = 0", (SENTINEL,))
        conn.commit()
        apply(conn, sql)
        conn.commit()
        status, updated_at = value(conn, "roadmap_tasks", "id = 'p0-01'")
        assert status == "implemented_local", f"re-run reverted status to {status!r}"
        assert updated_at == SENTINEL, f"unchanged re-run re-dated the task to {updated_at!r}"
        phase_updated = conn.execute(
            "SELECT updated_at FROM roadmap_phases WHERE phase_index = 0"
        ).fetchone()[0]
        assert phase_updated == SENTINEL, "unchanged re-run re-dated the phase"
        other_updated = value(conn, "roadmap_tasks", "id = 'p0-02'")[1]
        assert other_updated == SENTINEL, "an untouched task was re-dated"
        print("ok  unchanged re-run leaves status and updated_at alone")

        # 4. A content change moves only the changed task's date.
        changed = generate(workdir, fixture_document("First task, renamed"))
        apply(conn, changed)
        conn.commit()
        status, updated_at = value(conn, "roadmap_tasks", "id = 'p0-01'")
        assert status == "implemented_local", "content re-run reverted the moderator status"
        assert updated_at != SENTINEL, "content change did not move updated_at"
        assert value(conn, "roadmap_tasks", "id = 'p0-02'")[1] == SENTINEL, (
            "a content change to p0-01 re-dated p0-02"
        )
        print("ok  content change moves exactly that task's updated_at")

        # 5. --reset-status overwrites status on purpose.
        reset_conn = sqlite3.connect(os.path.join(workdir, "reset.db"))
        apply(reset_conn, DDL)
        apply(reset_conn, sql)
        reset_conn.execute(
            "UPDATE roadmap_tasks SET status = 'implemented_live', updated_at = ? "
            "WHERE id = 'p0-01'",
            (SENTINEL,),
        )
        reset_conn.commit()
        reset_sql = generate(workdir, fixture_document(), reset_status=True)
        assert "status = excluded.status" in reset_sql, "--reset-status does not write status"
        apply(reset_conn, reset_sql)
        reset_conn.commit()
        status, updated_at = value(reset_conn, "roadmap_tasks", "id = 'p0-01'")
        assert status == "not_started", f"--reset-status left status as {status!r}"
        assert updated_at != SENTINEL, "--reset-status did not move updated_at"
        print("ok  --reset-status deliberately overwrites status and re-dates")

        # 6. Determinism, including the real roadmap data.
        assert sql == generate(workdir, fixture_document()), "fixture runs are not byte-identical"
        real_path = os.path.join(workdir, "real.sql")
        command = [sys.executable, GENERATOR, "--json", REAL_JSON, "--out", real_path]
        subprocess.run(command, check=True, capture_output=True, text=True)
        with open(real_path, encoding="utf-8") as handle:
            real_sql = handle.read()
        subprocess.run(command, check=True, capture_output=True, text=True)
        with open(real_path, encoding="utf-8") as handle:
            assert handle.read() == real_sql, "real-data runs are not byte-identical"
        assert "status = excluded.status" not in real_sql, "real data writes status"
        print("ok  two runs over data/roadmap.json are byte-identical")
    except AssertionError as error:
        failures.append(str(error))
        print(f"FAIL  {error}", file=sys.stderr)

    print("")
    if failures:
        print(f"{len(failures)} failure(s)")
        return 1
    print("PASS  roadmap generator invariants hold")
    return 0


if __name__ == "__main__":
    sys.exit(main())
