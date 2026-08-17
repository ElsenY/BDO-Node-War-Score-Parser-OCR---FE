export type CellValue = string | number | null;
export type ParserRow = CellValue[] | Record<string, CellValue>;

export type ParseResult = {
  source?: string;
  date?: string;
  result?: string;
  raw_date_text?: string;
  parser_version?: string;
  anchor?: {
    text: string;
    confidence: number;
    box: number[];
  };
  table_box?: number[];
  image?: { width: number; height: number };
  warnings?: string[];
  columns: string[];
  rows: ParserRow[];
  class_recognition?: {
    matched: number;
    ambiguous: number;
  };
  family_recognition?: {
    verified: number;
    corrected: number;
    ambiguous: number;
  };
};

export type SavedNodeWarResult = {
  id: string;
  war_date: string | null;
  result: string | null;
  needs_review: boolean;
  player_count: number;
};

export type ImportJobStatus = "queued" | "processing" | "completed" | "failed";

export type ImportJob = {
  job_id: string;
  original_filename: string;
  status: ImportJobStatus;
  status_url?: string;
  submitted_at: string;
  started_at?: string;
  finished_at?: string;
  updated_at?: string;
  result?: SavedNodeWarResult;
  error?: {
    code: string;
    message: string;
  };
};

export type ImportJobBatch = {
  jobs: ImportJob[];
  count: number;
};

export type SavedNodeWarPlayer = Record<string, CellValue> & {
  id: string;
  family_name: string;
  class: string | null;
  enemy_kill: number | null;
  death: number | null;
  max_kill_streak: number | null;
  damage_dealt: number | null;
  damage_taken: number | null;
  cc_hits: number | null;
  hp_healed: number | null;
  ally_hp_healed: number | null;
  total_damage_to_fort: number | null;
  cannon_hits: number | null;
  objects_destroyed_by_cannon: number | null;
  max_cannon_hit_distance: number | null;
  traps_triggered: number | null;
  time_dead_seconds: number | null;
  time_survived_seconds: number | null;
  source_y: number | null;
  created_at: string;
};

export type SavedNodeWarScores = {
  id: string;
  war_date: string | null;
  result: string | null;
  source_file: string | null;
  raw_date_text: string | null;
  needs_review: boolean;
  ocr_metadata: {
    schema_version: number;
    parser_version: string;
    image?: { width: number; height: number };
    class_recognition?: { matched: number; ambiguous: number };
    family_recognition?: { verified: number; corrected: number; ambiguous: number };
    warnings?: string[];
  };
  created_at: string;
  players: SavedNodeWarPlayer[];
};

export type NodeWarSummary = {
  id: string;
  war_date: string | null;
  result: string | null;
  source_file: string | null;
  needs_review: boolean;
  player_count: number;
  created_at: string;
  warnings?: string[];
};

export type NodeWarList = {
  node_wars: NodeWarSummary[];
  count: number;
};

export const SAVED_PLAYER_COLUMNS = [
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
  "time_dead_seconds",
  "time_survived_seconds",
];

export type TableColumn = {
  key: string;
  label: string;
  index: number;
  numeric: boolean;
};

const HIDDEN_RESULT_COLUMNS = new Set(["y"]);
const COLUMN_LABELS: Record<string, string> = {
  family_name: "Family name",
  class: "Class & spec",
  enemy_kill: "Enemy kills",
  death: "Deaths",
  max_kill_streak: "Max streak",
  damage_dealt: "Damage dealt",
  damage_taken: "Damage taken",
  cc_hits: "CC hits",
  hp_healed: "HP healed",
  ally_hp_healed: "Ally HP healed",
  total_damage_to_fort: "Fort damage",
  cannon_hits: "Cannon hits",
  objects_destroyed_by_cannon: "Cannon objects",
  max_cannon_hit_distance: "Max cannon distance",
  traps_triggered: "Traps triggered",
  time_dead: "Time dead",
  time_survived: "Time survived",
  time_dead_seconds: "Time dead (seconds)",
  time_survived_seconds: "Time survived (seconds)",
};
const TEXT_COLUMNS = new Set([
  "family_name",
  "class",
  "time_dead",
  "time_survived",
]);

export function isParseResult(value: unknown): value is ParseResult {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<ParseResult>;
  return Array.isArray(candidate.columns) && Array.isArray(candidate.rows);
}

export function isSavedNodeWarResult(value: unknown): value is SavedNodeWarResult {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<SavedNodeWarResult>;
  return typeof candidate.id === "string"
    && (typeof candidate.war_date === "string" || candidate.war_date === null)
    && (typeof candidate.result === "string" || candidate.result === null)
    && typeof candidate.needs_review === "boolean"
    && typeof candidate.player_count === "number";
}

export function isImportJob(value: unknown): value is ImportJob {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<ImportJob>;
  return typeof candidate.job_id === "string"
    && typeof candidate.original_filename === "string"
    && ["queued", "processing", "completed", "failed"].includes(String(candidate.status))
    && typeof candidate.submitted_at === "string";
}

export function isImportJobBatch(value: unknown): value is ImportJobBatch {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<ImportJobBatch>;
  return Array.isArray(candidate.jobs)
    && typeof candidate.count === "number"
    && candidate.jobs.every(isImportJob);
}

export function isSavedNodeWarScores(value: unknown): value is SavedNodeWarScores {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<SavedNodeWarScores>;
  return typeof candidate.id === "string"
    && (typeof candidate.war_date === "string" || candidate.war_date === null)
    && (typeof candidate.result === "string" || candidate.result === null)
    && typeof candidate.needs_review === "boolean"
    && Array.isArray(candidate.players)
    && !!candidate.ocr_metadata
    && typeof candidate.ocr_metadata === "object";
}

export function isNodeWarList(value: unknown): value is NodeWarList {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<NodeWarList>;
  return Array.isArray(candidate.node_wars)
    && typeof candidate.count === "number"
    && candidate.node_wars.every((nodeWar) =>
      !!nodeWar
      && typeof nodeWar === "object"
      && typeof nodeWar.id === "string"
      && typeof nodeWar.player_count === "number"
      && typeof nodeWar.needs_review === "boolean",
    );
}

export function getTableColumns(columns: string[]): TableColumn[] {
  const orderedColumns = columns.includes("family_name")
    ? columns.map((key, index) => ({ key, index }))
    : [{ key: "family_name", index: -1 }, ...columns.map((key, index) => ({ key, index }))];

  return orderedColumns.flatMap(({ key, index }) => {
    if (HIDDEN_RESULT_COLUMNS.has(key)) return [];
    return [{
      key,
      index,
      numeric: !TEXT_COLUMNS.has(key),
      label: COLUMN_LABELS[key] || key.replaceAll("_", " "),
    }];
  });
}

export function getRowValue(row: ParserRow, column: TableColumn): CellValue {
  if (Array.isArray(row)) return column.index >= 0 ? row[column.index] : null;
  return row[column.key] ?? null;
}

function escapeCsv(value: CellValue) {
  const text = value == null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function resultToCsv(result: ParseResult) {
  const columns = getTableColumns(result.columns);
  return [
    columns.map((column) => escapeCsv(column.label)).join(","),
    ...result.rows.map((row) =>
      columns.map((column) => escapeCsv(getRowValue(row, column))).join(","),
    ),
  ].join("\n");
}
