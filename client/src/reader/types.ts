export type Format = 'epub' | 'fb2';
export type Trouble = 'unreadable' | 'protected' | 'large' | 'system';

export class BookError extends Error {
  readonly code: Trouble;
  constructor(code: Trouble) {
    super(code);
    this.code = code;
  }
}
