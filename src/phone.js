// Indian mobile numbers. booking-rules.md section 4.
/** Returns the canonical 10-digit Indian mobile number, or null. */
export function normalisePhone(raw) {
  if (typeof raw !== 'string') return null;
  let s = raw.replace(/[\s-]/g, '');
  if (s.startsWith('+91')) s = s.slice(3);
  else if (s.length === 12 && s.startsWith('91')) s = s.slice(2);
  else if (s.length === 11 && s.startsWith('0')) s = s.slice(1);
  return /^[6-9]\d{9}$/.test(s) ? s : null;
}
