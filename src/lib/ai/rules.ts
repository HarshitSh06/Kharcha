import type { Category, Classification } from './categories';

// Cheap deterministic first pass. Saves API calls for the merchants that show up every week
// and keeps the app useful with no AI key configured.
const RULES: Array<[RegExp, string, Category, string]> = [
  [/swiggy instamart|instamart/i, 'Swiggy Instamart', 'Groceries', 'Quick commerce'],
  [/swiggy/i, 'Swiggy', 'Food & Dining', 'Delivery'],
  [/zomato/i, 'Zomato', 'Food & Dining', 'Delivery'],
  [/domino|pizza hut|mcdonald|kfc|burger king|subway|starbucks|chai point|cafe|restaurant|biryani|dhaba|bakery/i, '', 'Food & Dining', 'Restaurants'],
  [/blinkit|zepto|bigbasket|jiomart|dmart|reliance fresh|more retail|kirana|grocer|vegetable|fruit|milk|dairy/i, '', 'Groceries', 'Groceries'],
  [/uber|\bola\b|rapido|namma yatri|bmtc|metro|irctc|redbus|fastag|indian oil|bharat petroleum|hp pay|petrol|fuel|parking/i, '', 'Transport', 'Commute'],
  [/airtel|jio|vodafone|\bvi\b|bsnl|act fibernet|electricity|bescom|tata power|adani electricity|gas|water bill|bbps|recharge|dth|broadband|insurance|lic\b/i, '', 'Bills & Utilities', 'Utilities'],
  [/amazon|flipkart|myntra|ajio|nykaa|meesho|decathlon|croma|reliance digital|ikea|lenskart|tata cliq/i, '', 'Shopping', 'Online shopping'],
  [/netflix|hotstar|spotify|prime video|youtube|bookmyshow|pvr|inox|sony ?liv|zee5|steam|google play/i, '', 'Entertainment', 'Subscriptions & events'],
  [/apollo|pharmeasy|1mg|netmeds|medplus|hospital|clinic|diagnostic|pathology|practo|cult\.?fit|gym|pharma|medical/i, '', 'Health', 'Medical'],
  [/udemy|coursera|byju|unacademy|upgrad|nptel|school|college|tuition|university|exam fee/i, '', 'Education', 'Courses & fees'],
  [/\batm\b|self transfer|own account|neft|imps/i, '', 'Transfers', 'Bank transfer'],
];

const titleCase = (s: string) => s.replace(/@.*$/, '').replace(/[._\-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).trim();

export function ruleClassify(merchant: string | null | undefined): Classification | null {
  const m = (merchant ?? '').trim();
  if (!m) return null;
  for (const [re, name, category, sub] of RULES) {
    if (re.test(m)) return { category, subcategory: sub, normalizedMerchant: name || titleCase(m), confidence: 0.9, tags: [] };
  }
  return null;
}
