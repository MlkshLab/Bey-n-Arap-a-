import type { ClassicalBook } from '../types/arabic';
import { SARF_CLASSICAL_BOOKS } from './booksSarfPart';
import { NAHIV_CLASSICAL_BOOKS } from './booksNahivPart';

export const CLASSICAL_BOOKS: ClassicalBook[] = [
  ...SARF_CLASSICAL_BOOKS,
  ...NAHIV_CLASSICAL_BOOKS,
].sort((a, b) => a.order - b.order);
