import { tr } from '../i18n.ts';

export type Format = 'epub' | 'fb2';
export type Trouble = 'unreadable' | 'protected' | 'large' | 'system';

export const TROUBLE: Record<Trouble, string> = {
  unreadable: tr('Не получилось открыть файл. Подойдут EPUB и FB2'),
  protected: tr('Эта книга защищена, открыть её здесь нельзя'),
  large: tr('Файл слишком большой. EPUB подойдёт до 50 МБ, FB2 до 20 МБ'),
  system: tr('На этой версии системы книга не откроется. Обнови систему или Telegram'),
};

export class BookError extends Error {
  readonly code: Trouble;
  constructor(code: Trouble) {
    super(code);
    this.code = code;
  }
}
