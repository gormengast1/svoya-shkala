export interface Section {
  id: string | number;
  size: number;
  linear?: string;
}
export interface FoliateBook {
  sections: Section[];
  metadata?: { title?: string | Record<string, string>; language?: string | string[] };
  dir?: string;
  damaged?: boolean;
  transformTarget?: EventTarget;
  destroy?(): void;
}
export interface Relocated {
  fraction: number;
  cfi: string;
  tocItem?: { label?: string } | null;
  reason?: 'page' | 'snap' | 'scroll' | 'navigation' | 'selection' | 'anchor' | null;
}
export class View extends HTMLElement {
  book: FoliateBook;
  renderer: HTMLElement & { setStyles(css: string | [string, string]): void; readonly atEnd: boolean; readonly atStart: boolean };
  open(book: FoliateBook): Promise<void>;
  close(): void;
  init(o: { lastLocation?: string; showTextStart?: boolean }): Promise<void>;
  goToFraction(f: number): Promise<void>;
  goLeft(): Promise<void>;
  goRight(): Promise<void>;
  next(): Promise<void>;
  prev(): Promise<void>;
}
