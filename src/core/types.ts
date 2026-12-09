// Core data model. Storage-agnostic: the same shapes are used by the UI,
// the database layer, CSV/JSON export, and the analysis code.

export type Direction = 'Long' | 'Short';
export type Result = 'Win' | 'Loss' | 'Breakeven';
export type Session = 'Asian' | 'London' | 'New York' | 'Overlap';
export type DirectionPreference = 'Long' | 'Short' | 'Both';
export type RuleStatus = 'followed' | 'broken';

export interface ChecklistItem {
  id: string;
  text: string;
  /** When the item was added. Trades saved before this moment are not held to it. */
  addedAt?: string;
}

export interface HardRule {
  id: string;
  text: string;
  addedAt?: string;
}

export interface Strategy {
  id: string;
  name: string;
  directionPreference: DirectionPreference;
  setupDescription: string;
  entryTypes: string[];
  checklist: ChecklistItem[];
  hardRules: HardRule[];
  exampleScreenshotIds: string[];
  archived: boolean;
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
}

/** Tags + free text, used for emotions in each phase of a trade. */
export interface EmotionPhase {
  tags: string[];
  notes: string;
}

/**
 * A screenshot stored as a data URL so a JSON backup is self-contained.
 * `annotationsJson` holds whatever the annotation library serialises (arrows, lines, text);
 * it is kept as an opaque string so this model does not depend on a specific library.
 */
export interface Screenshot {
  id: string;
  mime: string;
  dataUrl: string;
  annotationsJson: string | null;
  /** Flattened picture with the annotations drawn on, for display. The original stays in dataUrl. */
  annotatedDataUrl?: string | null;
}

export interface Trade {
  id: string;
  strategyId: string;
  openedAt: string; // ISO 8601
  instrument: string;
  direction: Direction;
  entry: number;
  exit: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  positionSize: number | null;
  riskAmount: number | null; // money risked, in account currency
  pnl: number | null; // realised profit/loss in account currency, if the user enters it
  result: Result;
  session: Session;
  conditionTags: string[];
  conditionNotes: string;
  thoughtProcess: string; // markdown
  emotions: {
    before: EmotionPhase;
    during: EmotionPhase;
    after: EmotionPhase;
  };
  screenshotIds: string[];
  /** IDs of the strategy checklist items the trader ticked. */
  checklistChecked: string[];
  /** Per hard rule: did the trader follow it? Keyed by HardRule.id. */
  ruleStatus: Record<string, RuleStatus>;
  /** 'import' = brought in from a CSV; it has no checklist or rule answers, so diagnosis skips those checks. */
  source?: 'manual' | 'import';
  /** When the trade was first saved (set once). Used to ignore checklist items/rules added later. */
  savedAt?: string;
}
