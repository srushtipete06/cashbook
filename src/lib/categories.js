// Friendly look for categories: an emoji and a colour taken from the rupee-note palette.

const RULES = [
  [/grocer|ration|sabzi|vegetable|kirana|milk|doodh/i, '🛒', 'note-20'],
  [/dining|food|restaurant|swiggy|zomato|cafe|coffee|chai|snack/i, '🍜', 'note-2000'],
  [/fuel|petrol|diesel|cng/i, '⛽', 'note-10'],
  [/travel|flight|trip|holiday/i, '✈️', 'note-50'],
  [/transport|cab|taxi|auto|metro|bus|uber|ola|parking/i, '🛺', 'note-200'],
  [/rent|housing|home|maintenance/i, '🏠', 'note-100'],
  [/salary|income|payroll|stipend|bonus/i, '💼', 'note-20'],
  [/freelance|business/i, '🧑‍💻', 'note-20'],
  [/utilit|electric|water|gas|bill/i, '💡', 'note-200'],
  [/phone|mobile|recharge|internet|wifi|broadband/i, '📱', 'note-50'],
  [/health|medic|pharma|doctor|hospital|dentist/i, '💊', 'note-2000'],
  [/gym|fitness|sport/i, '🏋️', 'note-10'],
  [/shopping|clothes|fashion/i, '🛍️', 'note-2000'],
  [/electronic|gadget/i, '🎧', 'note-500'],
  [/subscri|netflix|spotify|ott|stream/i, '📺', 'note-100'],
  [/insurance|lic|premium/i, '🛡️', 'note-500'],
  [/invest|sip|mutual|stock|dividend|gain|fd/i, '📈', 'note-20'],
  [/tax/i, '🧾', 'note-500'],
  [/transfer/i, '🔁', 'note-100'],
  [/udhaar|lent|borrow/i, '🤝', 'note-200'],
  [/reimburse|refund|upi|splitwise|friend/i, '🤝', 'note-50'],
  [/household|clean|furniture/i, '🧺', 'note-10'],
  [/education|course|book|school|college|fees/i, '📚', 'note-100'],
  [/gift|donation|charity/i, '🎁', 'note-2000'],
  [/emi|loan/i, '🏦', 'note-500'],
  [/bank|charge|fee/i, '🏦', 'note-500'],
  [/entertain|movie|cinema|game/i, '🎬', 'note-2000'],
  [/split/i, '🧩', 'note-100'],
];

const FALLBACK_COLORS = ['note-100', 'note-200', 'note-50', 'note-2000', 'note-10', 'note-20'];

function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** { emoji, color } for a category (falls back to the payee, then to spent / received). */
export function categoryLook(category, { payee = '', amountCents = -1, isTransfer = false } = {}) {
  if (isTransfer) return { emoji: '🔁', color: 'note-100' };
  const text = `${category || ''} ${payee || ''}`;
  for (const [re, emoji, color] of RULES) if (re.test(category || '')) return { emoji, color };
  for (const [re, emoji, color] of RULES) if (re.test(text)) return { emoji, color };
  const color = FALLBACK_COLORS[hash(category || payee || 'x') % FALLBACK_COLORS.length];
  return { emoji: amountCents > 0 ? '💰' : '💸', color };
}

/** Starter chips for the add-transaction screen, before the user has history. */
export const STARTER_SPENT = ['Groceries', 'Food & Dining', 'Transport', 'Rent', 'Bills', 'Shopping', 'Health', 'Phone'];
export const STARTER_RECEIVED = ['Salary', 'Freelance', 'Refund', 'Gift', 'Interest'];
