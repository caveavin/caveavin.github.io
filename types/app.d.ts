// Types used in the JSDoc comments of app/js. For checking only: never published.

interface Position { shelfId: string; level: number; slot: number }

interface Shelf { id: string; name: string; levels: number[]; updatedAt: string; deletedAt?: string }

interface BottleDetails {
  name: string; producer: string; appellation: string; notes: string;
  vintage: number | null; price: number | null; drinkFrom: number | null; drinkTo: number | null;
  color: string;
}

interface Bottle extends BottleDetails {
  id: string; position: Position | null; updatedAt: string;
  consumedAt?: string; rating?: number | null; comment?: string; deletedAt?: string;
}

interface Cellar { version: number; shelves: Shelf[]; bottles: Bottle[] }

/** Values typed in a form, before they are checked. */
type Fields = Record<string, unknown>;

interface SyncConfig { repo: string; token: string }

type DeviceStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

type ChangeOrigin = 'user' | 'sync' | 'reload';

interface Store {
  state: Cellar;
  problem: import('../app/js/errors.js').AppError | null;
  readonly blocked: boolean;
  subscribe(listener: (origin: ChangeOrigin) => void): void;
  change(action: (state: Cellar) => void): void;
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

interface Interface {
  view: string;
  moving: string | null;
  filters: { query: string; color: string; due: boolean };
  refresh(): void;
  changeLanguage(code: string): void;
}
