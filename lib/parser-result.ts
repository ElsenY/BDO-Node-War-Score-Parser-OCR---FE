export type CellValue = string | number | null;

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
  rows: CellValue[][];
  class_recognition?: {
    matched: number;
    ambiguous: number;
  };
};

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

export function getTableColumns(columns: string[]): TableColumn[] {
  return columns.flatMap((key, index) => {
    if (HIDDEN_RESULT_COLUMNS.has(key)) return [];
    return [{
      key,
      index,
      numeric: !TEXT_COLUMNS.has(key),
      label: COLUMN_LABELS[key] || key.replaceAll("_", " "),
    }];
  });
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
      columns.map((column) => escapeCsv(row[column.index])).join(","),
    ),
  ].join("\n");
}
