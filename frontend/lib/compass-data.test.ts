import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildCoordinateMap,
  buildFamilyMetaMap,
  normalizeAxisKey,
  quickCoordinateRows,
} from "./compass-data.ts";
import type { CoordinateRow, FamilyMetaRow } from "./api-types.ts";

const AXES = { theolconslib: true, socialconslib: true };

test("quickCoordinateRows keeps only the quick-mode rows, in order", () => {
  const rows: CoordinateRow[] = [
    { denomination_id: "a", mode: "quick", name: "A" },
    { denomination_id: "b", mode: "standard", name: "B" },
    { denomination_id: "c", name: "No mode" },
    { denomination_id: "d", mode: "quick", name: "D" },
  ];

  assert.deepEqual(
    quickCoordinateRows(rows).map((row) => row.denomination_id),
    ["a", "d"]
  );
  assert.equal(rows.length, 4, "the input list is not mutated");
});

test("normalizeAxisKey strips the _avg suffix and underscores", () => {
  assert.equal(normalizeAxisKey("theol_cons_lib_avg"), "theolconslib");
  assert.equal(normalizeAxisKey("certainty_avg"), "certainty");
  assert.equal(normalizeAxisKey("tolerance_score"), "tolerancescore");
});

test("buildCoordinateMap maps known axes and meta-axes, first quick row wins", () => {
  const rows: CoordinateRow[] = [
    { denomination_id: "standard-only", mode: "standard", name: "Not on the compass" },
    {
      denomination_id: "d1",
      mode: "quick",
      name: "Baptists",
      family: "Baptist",
      theol_cons_lib_avg: 20,
      liturg_spont_avg: 99,
      tolerance_score: 55,
      certainty_score: 80,
      is_active: 1,
      est_members_global: 100,
    },
    { denomination_id: "d1", mode: "quick", name: "Later duplicate" },
    { denomination_id: "d2", mode: "quick", is_active: 0 },
  ];

  const map = buildCoordinateMap(rows, AXES);

  assert.deepEqual([...map.keys()], ["d1", "d2"]);
  const first = map.get("d1");
  assert.deepEqual(first?.dimCoords, {
    theolconslib: 20,
    tolerance: 55,
    certainty: 80,
  });
  assert.equal(first?.name, "Baptists");
  assert.equal(first?.family, "Baptist");
  assert.equal(first?.isActive, true);
  assert.equal(first?.estMembers, 100);

  const second = map.get("d2");
  assert.deepEqual(second?.dimCoords, {});
  assert.equal(second?.name, "d2");
  assert.equal(second?.family, "");
  assert.equal(second?.isActive, false);
  assert.equal(second?.estMembers, null);
});

test("buildCoordinateMap accepts is_active: true as active", () => {
  const map = buildCoordinateMap(
    [{ denomination_id: "d1", mode: "quick", is_active: true }],
    AXES
  );
  assert.equal(map.get("d1")?.isActive, true);
});

test("buildFamilyMetaMap keys captions by family_name and blanks missing fields", () => {
  const rows: FamilyMetaRow[] = [
    {
      family_name: "Evangelical",
      century: "18th Century",
      region_origin: "Europe",
      approx_members: "100 million",
      description: "A description",
    },
    { family_name: "Baptist" },
  ];

  assert.deepEqual(buildFamilyMetaMap(rows), {
    Evangelical: {
      century: "18th Century",
      region: "Europe",
      members: "100 million",
      desc: "A description",
    },
    Baptist: { century: "", region: "", members: "", desc: "" },
  });
});
