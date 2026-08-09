import assert from "node:assert/strict";
import test from "node:test";
import {
  getTableColumns,
  isParseResult,
  resultToCsv,
} from "../lib/parser-result.ts";

const parserResponse = {
  source: "nw_score_2.png",
  date: "2026-07-20",
  result: "WIN",
  columns: [
    "family_name",
    "class",
    "enemy_kill",
    "death",
    "max_kill_streak",
    "damage_dealt",
    "damage_taken",
    "cc_hits",
    "hp_healed",
    "ally_hp_healed",
    "total_damage_to_fort",
    "cannon_hits",
    "objects_destroyed_by_cannon",
    "max_cannon_hit_distance",
    "traps_triggered",
    "time_dead",
    "time_survived",
    "y",
  ],
  rows: [[
    "Krone", "Ranger Succession", "11", "1", "8", "189.2K", "56351",
    "9", "33678", "1802", "6.5M", "0", "0", "0", "0", "00:11",
    "09:50", 164,
  ]],
  warnings: [],
};

test("maps positional parser rows to the scoreboard columns", () => {
  assert.equal(isParseResult(parserResponse), true);
  const columns = getTableColumns(parserResponse.columns);
  assert.equal(columns.length, 17);
  assert.deepEqual(columns.slice(0, 4).map(({ key, label, index }) => ({ key, label, index })), [
    { key: "family_name", label: "Family name", index: 0 },
    { key: "class", label: "Class & spec", index: 1 },
    { key: "enemy_kill", label: "Enemy kills", index: 2 },
    { key: "death", label: "Deaths", index: 3 },
  ]);
  assert.equal(columns.some(({ key }) => key === "y"), false);
});

test("exports the visible scoreboard while excluding the internal y coordinate", () => {
  const csv = resultToCsv(parserResponse);
  const [header, row] = csv.split("\n");
  assert.match(header, /^Family name,Class & spec,Enemy kills,Deaths/);
  assert.match(row, /^Krone,Ranger Succession,11,1/);
  assert.doesNotMatch(header, /(^|,)y(,|$)/);
  assert.doesNotMatch(row, /,164$/);
});
