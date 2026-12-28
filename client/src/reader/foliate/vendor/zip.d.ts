export interface Entry {
  filename: string;
  directory: boolean;
  encrypted: boolean;
  uncompressedSize: number;
  getData<T>(writer: { __out?: T }): Promise<T>;
}
export function configure(o: { useWebWorkers?: boolean; DecompressionStreamZlib?: unknown }): void;
export class ZipReader {
  constructor(r: BlobReader);
  getEntries(): Promise<Entry[]>;
}
export class BlobReader {
  constructor(b: Blob);
}
export class TextWriter {
  __out?: string;
}
export class BlobWriter {
  constructor(type?: string);
  __out?: Blob;
}
