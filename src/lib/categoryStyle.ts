export const CATEGORY_COLOR: Record<string, string> = {
  'Food & Dining': '#ff8a3d', Groceries: '#2fbf71', Transport: '#3b9eff', 'Bills & Utilities': '#8e7bff', Shopping: '#ff5aa5',
  Entertainment: '#f5b800', Health: '#ff5a6e', Transfers: '#3cc3d6', Education: '#19c3a6', Other: '#98a2c3',
};
export const colorFor = (c: string | null | undefined) => CATEGORY_COLOR[c ?? ''] ?? '#98a2c3';
