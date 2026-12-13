export const CATEGORIES = [
  'Food & Dining', 'Groceries', 'Transport', 'Bills & Utilities', 'Shopping',
  'Entertainment', 'Health', 'Transfers', 'Education', 'Other',
] as const;
export type Category = (typeof CATEGORIES)[number];
export const isCategory = (s: unknown): s is Category => typeof s === 'string' && (CATEGORIES as readonly string[]).includes(s);

export interface Classification {
  category: Category;
  subcategory: string;
  normalizedMerchant: string;
  confidence: number;
  tags: string[];
}
