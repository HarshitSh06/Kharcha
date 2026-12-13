// Tiny client-side event bus so any page can open the global sheets rendered by <QuickActions/>.
export type CashSheetKind = 'EXPENSE' | 'INCOME' | 'ATM_WITHDRAWAL' | 'ADJUSTMENT';
export const openQuickCash = (kind: CashSheetKind = 'EXPENSE') => window.dispatchEvent(new CustomEvent('kharcha:cash', { detail: { kind } }));
export const openPaste = () => window.dispatchEvent(new CustomEvent('kharcha:paste'));
export const toast = (message: string, tone: 'ok' | 'error' = 'ok') => window.dispatchEvent(new CustomEvent('kharcha:toast', { detail: { message, tone } }));
