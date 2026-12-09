/** Pakistani mobile numbers are stored as 03XX-XXXXXXX. */
export const PHONE_PATTERN = /^03\d{2}-\d{7}$/;

/**
 * Normalise user input to 03XX-XXXXXXX. Accepts 03001234567, 0300-1234567,
 * +92 300 1234567, 923001234567, 3001234567. Returns null when it is not a
 * valid mobile number.
 */
export function normalizePhone(input: string): string | null {
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("0092")) digits = digits.slice(4);
  else if (digits.startsWith("92") && digits.length === 12) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith("3")) digits = `0${digits}`;
  if (!/^03\d{9}$/.test(digits)) return null;
  return `${digits.slice(0, 4)}-${digits.slice(4)}`;
}

/** Format while typing: inserts the dash after the 4th digit. */
export function formatPhoneInput(input: string): string {
  const digits = input.replace(/\D/g, "").slice(0, 11);
  return digits.length > 4 ? `${digits.slice(0, 4)}-${digits.slice(4)}` : digits;
}
