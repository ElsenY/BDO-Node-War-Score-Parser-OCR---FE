import assert from "node:assert/strict";
import test from "node:test";
import {
  getRowValue,
  getTableColumns,
  isImportJob,
  isNodeWarList,
  isParseResult,
  isSavedNodeWarResult,
  isSavedNodeWarScores,
  resultToCsv,
  SAVED_PLAYER_COLUMNS,
} from "../lib/parser-result.ts";

const parserResponse = {
  source: "nw_score_2.png",
  date: "2026-07-20",
  result: "WIN",
  columns: [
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
  ],
  rows: [{
    family_name: "นักรบไทย",
    class: "Warrior Succession",
    enemy_kill: "4",
    death: "2",
    max_kill_streak: "3",
    damage_dealt: "1.5M",
    damage_taken: "95275",
    cc_hits: "21",
    hp_healed: "55388",
    ally_hp_healed: "3938",
    total_damage_to_fort: "43004",
    cannon_hits: "0",
    objects_destroyed_by_cannon: "0",
    max_cannon_hit_distance: "0",
    traps_triggered: "1",
    time_dead: "00:49",
    time_survived: "23:11",
    y: 217,
  }],
  warnings: [],
  family_recognition: { verified: 1, corrected: 0, ambiguous: 0 },
};

test("maps object parser rows and prepends the family name column", () => {
  assert.equal(isParseResult(parserResponse), true);
  const columns = getTableColumns(parserResponse.columns);
  assert.equal(columns.length, 17);
  assert.deepEqual(columns.slice(0, 4).map(({ key, label, index }) => ({ key, label, index })), [
    { key: "family_name", label: "Family name", index: -1 },
    { key: "class", label: "Class & spec", index: 0 },
    { key: "enemy_kill", label: "Enemy kills", index: 1 },
    { key: "death", label: "Deaths", index: 2 },
  ]);
  assert.equal(getRowValue(parserResponse.rows[0], columns[0]), "นักรบไทย");
  assert.equal(getRowValue(parserResponse.rows[0], columns[1]), "Warrior Succession");
  assert.equal(columns.some(({ key }) => key === "y"), false);
});

test("exports the visible scoreboard while excluding the internal y coordinate", () => {
  const csv = resultToCsv(parserResponse);
  const [header, row] = csv.split("\n");
  assert.match(header, /^Family name,Class & spec,Enemy kills,Deaths/);
  assert.match(row, /^นักรบไทย,Warrior Succession,4,2/);
  assert.doesNotMatch(header, /(^|,)y(,|$)/);
  assert.doesNotMatch(row, /,217$/);
});

test("recognizes authenticated saved-import summaries", () => {
  assert.equal(isSavedNodeWarResult({
    id: "6919c173-727d-41cc-9510-7532b63c9a82",
    war_date: "2026-08-10",
    result: "WIN",
    needs_review: false,
    player_count: 15,
  }), true);
  assert.equal(isSavedNodeWarResult(parserResponse), false);
});

test("recognizes asynchronous imports and saved score details", () => {
  assert.equal(isImportJob({
    job_id: "6dff6581-a350-48d8-9222-7e63a959991b",
    status: "queued",
    status_url: "/v1/node-wars/jobs/6dff6581-a350-48d8-9222-7e63a959991b",
    submitted_at: "2026-08-11T10:00:00Z",
  }), true);
  const savedScores = {
    id: "6919c173-727d-41cc-9510-7532b63c9a82",
    war_date: "2026-08-10",
    result: "WIN",
    source_file: "scoreboard.png",
    raw_date_text: "2026-8-10 Victory",
    needs_review: false,
    ocr_metadata: { schema_version: 1, parser_version: "1.2.0" },
    created_at: "2026-08-11T10:02:11.450Z",
    players: [{ id: "player-id", family_name: "นักรบไทย", class: "Warrior Succession", enemy_kill: 4 }],
  };
  assert.equal(isSavedNodeWarScores(savedScores), true);
  const csv = resultToCsv({ columns: SAVED_PLAYER_COLUMNS, rows: savedScores.players });
  assert.match(csv, /^Family name,Class & spec,Enemy kills/);
  assert.match(csv, /นักรบไทย,Warrior Succession,4/);
  assert.doesNotMatch(csv, /player-id/);
});

test("recognizes an authenticated account Node War list", () => {
  assert.equal(isNodeWarList({
    node_wars: [{
      id: "6919c173-727d-41cc-9510-7532b63c9a82",
      war_date: "2026-08-10",
      result: "WIN",
      source_file: "scoreboard.png",
      needs_review: false,
      player_count: 15,
      created_at: "2026-08-11T10:02:11.450Z",
    }],
    count: 1,
  }), true);
  assert.equal(isNodeWarList({ node_wars: [], count: 0 }), true);
  assert.equal(isNodeWarList({ node_wars: [{}], count: 1 }), false);
});
