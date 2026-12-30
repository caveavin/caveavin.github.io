// Types used in the JSDoc comments of app/js. For checking only: never published.

interface Position { shelfId: string; level: number; slot: number }

interface Shelf { id: string; name: string; levels: number[]; updatedAt: string; deletedAt?: string }

/** A grape variety of a wine. */
interface Grape { name: string; percent: number | null }

interface BottleDetails {
  name: string; producer: string; appellation: string; notes: string;
  vintage: number | null; price: number | null; drinkFrom: number | null; drinkTo: number | null;
  color: string; grapes?: Grape[] | null;
  /** The town of the estate, and what the wine goes with. */
  town?: string | null; pairings?: string | null;
  /** In % of the volume. */
  alcohol?: number | null;
  /** What the bottle contains, in cl. */
  size?: number | null;
}

/** What the bottles of a wine have in common. */
type WineDetails = Omit<BottleDetails, 'price' | 'notes' | 'size'>;

interface Wine extends WineDetails { id: string; notes: string; updatedAt: string }

/** The meal a bottle is taken along to. Each text can be empty. The day is such as "2026-12-31". */
interface Meal { day: string; place: string; occasion: string }

/** A bottle as saved: its name, vintage... are those of its wine. */
interface Bottle {
  id: string; wineId: string; price: number | null; size?: number | null; notes: string; position: Position | null; updatedAt: string;
  /** When it left the cellar: drunk, or given away if "given" is true. */
  consumedAt?: string; given?: boolean; givenTo?: string; occasion?: string; rating?: number | null; comment?: string; deletedAt?: string;
  /** Drunk elsewhere, without ever being in the cellar. */
  outside?: boolean;
  /** Where it was drunk, if not at home. */
  place?: string;
  /** What was eaten with it. Not to be confused with the "pairings" of the wine, which are advice. */
  dishes?: string;
  /** Taken along to a meal, but not drunk yet. Read it with "awayFor". */
  away?: Partial<Meal>;
}

/** A bottle as displayed, with the details of its wine. */
interface BottleView extends Bottle, WineDetails { wineNotes: string }

/** The wines drunk at the same place, for the same occasion, on the same day. "key" tells two outings apart. */
interface Outing extends Meal { key: string; bottles: BottleView[] }

interface WineView { wine: Wine; stock: BottleView[]; away: BottleView[]; drunk: BottleView[]; given: BottleView[]; outside: BottleView[] }

/** A wine to buy. "price" is the maximum price. */
interface Wish extends Omit<BottleDetails, 'drinkFrom' | 'drinkTo' | 'grapes' | 'town' | 'pairings' | 'alcohol' | 'size'> {
  id: string; where: string; quantity: number; updatedAt: string; deletedAt?: string;
}

/** A photo of the label of a wine. "file" is its name in the album, absent once the photo is deleted. */
interface LabelPhoto { id: string; wineId: string; side: string; file?: string; updatedAt: string; deletedAt?: string }

/** The photos kept on this device. */
interface Album {
  ids(): Promise<string[]>;
  get(id: string): Promise<ArrayBuffer | undefined>;
  add(bytes: ArrayBuffer, expected?: string): Promise<string | null>;
  remove(id: string): Promise<void>;
  subscribe(listener: (id: string) => void): () => void;
}

interface CellarInfo { id: string; name: string; updatedAt: string; deletedAt?: string }

interface Cellar { version: number; shelves: Shelf[]; wines: Wine[]; bottles: Bottle[]; cellar?: CellarInfo; wishes?: Wish[]; photos?: LabelPhoto[] }

/** Where another cellar than the first one is shared. */
interface CellarEntry { id: string; repo?: string; branch?: string }

/** A cellar to choose from. The first one has no name until it is renamed. */
interface CellarName { id: string; name: string | null; unreadable: boolean }

interface CellarIndex { current: string; others: CellarEntry[]; ignored: string[] }

/** A branch of the data repository, with its latest commit. */
interface Branch { name: string; sha: string }

interface Remote {
  publish(state: Cellar, config: SyncConfig): Promise<string>;
  branches(config: SyncConfig): Promise<Branch[]>;
  download(config: SyncConfig, branch: string): Promise<Cellar | null>;
}

/** Values typed in a form, before they are checked. */
type Fields = Record<string, unknown>;

interface SyncConfig { repo: string; token: string }

/** The label cut out of a photo. "turn" is there for a lying bottle only. */
/** RGBA */
interface Pixels { data: Uint8ClampedArray; width: number; height: number }

type Curve = (at: number) => number;

/**
 * The edges of a label: left and right for each row, top and bottom from -1 to 1 across the label, in pixels of the photo. For a lying
 * bottle, rows and columns are swapped. "reach" is how far around the bottle the label goes, as the sine of the angle.
 */
interface Label { left: Curve; right: Curve; top: Curve; bottom: Curve; reach: number; lying: boolean }

/** A part of a photo: left, top, right and bottom, from 0 to 1. */
type PhotoArea = [number, number, number, number];

interface FlatLabel { photo: ArrayBuffer; area: PhotoArea; turn: (() => Promise<{ photo: ArrayBuffer; lines: LabelLine[] | null }>) | null }

/** A line of text read on a label. "size" is the height of the letters, "area" where the line is on the photo. */
interface LabelLine { text: string; size: number; area?: PhotoArea }

/** "setItem" throws the "storageFull" error when there is no room left: see "deviceStorage" in store.js. */
type DeviceStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> & { keys(): string[] };

type ChangeOrigin = 'user' | 'sync' | 'reload';

interface Store {
  state: Cellar;
  problem: import('../app/js/errors.js').AppError | null;
  readonly blocked: boolean;
  readonly current: string;
  ids(): string[];
  entry(id: string): CellarEntry | undefined;
  stateOf(id: string): Cellar;
  replaceIn(id: string, next: Cellar, origin: ChangeOrigin): void;
  cellars(): CellarName[];
  select(id: string): void;
  create(name: string): void;
  rename(name: string): void;
  remove(): void;
  add(state: Cellar, repo: string, branch: string): void;
  publish(id: string, repo: string, branch: string): void;
  ignore(repo: string, branch: Branch): void;
  isIgnored(repo: string, branch: Branch): boolean;
  forget(id: string): void;
  subscribe(listener: (origin: ChangeOrigin) => void): void;
  change(action: (state: Cellar) => void): void;
  changeIn(id: string, action: (state: Cellar) => void): void;
  replace(next: Cellar, origin: ChangeOrigin): void;
  reload(): void;
  isSavedUnder(key: string | null): boolean;
}

interface Syncer {
  running: boolean;
  error: unknown;
  last: Date | null;
  readonly config: SyncConfig | null;
  subscribe(listener: () => void): void;
  configure(config: SyncConfig): Promise<void>;
  stop(): void;
  schedule(wait?: number): void;
  run(): Promise<void>;
}

/** Properties given to an element. Values are converted by the browser, as in HTML. */
type ElementProperties = Record<string, any> & {
  onclick?: (event: any) => void; onchange?: (event: any) => void; onsubmit?: (event: any) => void;
};

/** What the bottles are filtered by. "values" holds the keys chosen for each filter. */
interface Filters { due: boolean; values: Record<string, string[]> }

/** A value a filter can take. "key" is the same whatever the capitals and accents. */
interface FilterChoice { key: string; name: string }

interface Interface {
  view: string;
  moving: string | null;
  highlight: string | null;
  /** Those of the cellar and its wines, and those of the journal. */
  filters: Filters & { query: string };
  journal: Filters & { query: string };
  /** How the wines are sorted: one of SORTS. */
  sort: string;
  go(view: string): void;
  refresh(): void;
  changeLanguage(code: string): void;
}
