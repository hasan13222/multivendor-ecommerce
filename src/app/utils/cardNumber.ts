const passesLuhn = (digits: string) => {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
};

/** True if the text has a 13-19 digit number, spaced or dashed or not, that passes the Luhn check. */
export const containsCardNumber = (text: string) =>
  (text.match(/(?<!\d)\d(?:[ -]?\d){12,18}(?!\d)/g) ?? []).some((match) => passesLuhn(match.replace(/\D/g, "")));
