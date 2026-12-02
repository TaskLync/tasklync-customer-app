/**
 * Turns a stored phone number into a dialable `tel:` target, or null when it can't be dialled.
 * Only formatting is changed, never the destination:
 *   "+92 300 1234567" -> "+923001234567"
 *   "0300-1234567"    -> "03001234567"   (local format dials as-is in Pakistan)
 *   "923001234567"    -> "+923001234567" (country code without "+")
 *   "0092300..."      -> "+92300..."
 * Masked or too-short values ("•••• ••••", "123") return null so the dialer never opens empty.
 */
export function toDialableNumber(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || /[•*x]/i.test(trimmed)) return null;

  let digits = trimmed.replace(/[^\d+]/g, '');
  // A "+" is only meaningful as the first character.
  digits = digits.startsWith('+') ? `+${digits.slice(1).replace(/\+/g, '')}` : digits.replace(/\+/g, '');

  if (digits.startsWith('00')) digits = `+${digits.slice(2)}`;
  else if (/^92\d{10}$/.test(digits)) digits = `+${digits}`;

  const count = digits.replace('+', '').length;
  if (count < 10 || count > 15) return null;
  return digits;
}
