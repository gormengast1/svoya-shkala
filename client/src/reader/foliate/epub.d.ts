import type { FoliateBook } from './view.js';
export class EPUB {
  constructor(o: {
    loadText(name: string): Promise<string> | null;
    loadBlob(name: string, type?: string): Promise<Blob> | null;
    getSize(name: string): number;
  });
  init(): Promise<FoliateBook>;
}
