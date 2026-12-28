/**
 * The dial code is shown beside the phone field, but people (and autofill) often type it again.
 * '201281874467' with dial '20' becomes '1281874467'. Normal national numbers stay as they are.
 */
export function dropRepeatedDialCode(national: string, dialCode: string): string {
  const dial = dialCode.replace(/\D/g, '');
  let digits = national.replace(/\D/g, '');
  const minLength = dial.length === 2 ? 12 : 11;
  for (;;) {
    const rest = digits.startsWith('00' + dial) ? digits.slice(2) : digits;
    if (!dial || !rest.startsWith(dial) || rest.length < minLength) return digits;
    digits = rest.slice(dial.length);
  }
}
