// Money is stored and computed as integers in minor units. Nothing here uses floating point for arithmetic on amounts.

export interface Currency {
  code: string;
  name: string;
  /** Digits after the decimal point. */
  exponent: number;
}

export const currencies: Currency[] = [
  { code: "USD", name: "US Dollar", exponent: 2 },
  { code: "EUR", name: "Euro", exponent: 2 },
  { code: "GBP", name: "British Pound", exponent: 2 },
  { code: "CAD", name: "Canadian Dollar", exponent: 2 },
  { code: "AUD", name: "Australian Dollar", exponent: 2 },
  { code: "NZD", name: "New Zealand Dollar", exponent: 2 },
  { code: "CHF", name: "Swiss Franc", exponent: 2 },
  { code: "SEK", name: "Swedish Krona", exponent: 2 },
  { code: "NOK", name: "Norwegian Krone", exponent: 2 },
  { code: "DKK", name: "Danish Krone", exponent: 2 },
  { code: "PLN", name: "Polish Złoty", exponent: 2 },
  { code: "JPY", name: "Japanese Yen", exponent: 0 },
  { code: "KRW", name: "South Korean Won", exponent: 0 },
  { code: "SGD", name: "Singapore Dollar", exponent: 2 },
  { code: "HKD", name: "Hong Kong Dollar", exponent: 2 },
  { code: "INR", name: "Indian Rupee", exponent: 2 },
  { code: "AED", name: "UAE Dirham", exponent: 2 },
  { code: "ZAR", name: "South African Rand", exponent: 2 },
  { code: "MXN", name: "Mexican Peso", exponent: 2 },
  { code: "BRL", name: "Brazilian Real", exponent: 2 },
];

export function currencyOf(code: string): Currency {
  return currencies.find((c) => c.code === code) ?? { code, name: code, exponent: 2 };
}

const pow10 = (n: number) => 10 ** n;

function group(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** "800.00" for 80000 in USD: grouped, always with the currency's full decimals, no symbol. */
export function formatPlain(minor: number, code: string): string {
  const { exponent } = currencyOf(code);
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(minor));
  const unit = pow10(exponent);
  const whole = group(String(Math.floor(abs / unit)));
  if (exponent === 0) return sign + whole;
  return `${sign}${whole}.${String(abs % unit).padStart(exponent, "0")}`;
}

// A fixed table, not Intl: iPhone's JavaScript engine has no narrow currency symbols and would print "USD 0.00".
const symbols: Record<string, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  CAD: "$",
  AUD: "$",
  NZD: "$",
  CHF: "CHF",
  SEK: "kr",
  NOK: "kr",
  DKK: "kr",
  PLN: "zł",
  JPY: "¥",
  KRW: "₩",
  SGD: "$",
  HKD: "$",
  INR: "₹",
  AED: "AED",
  ZAR: "R",
  MXN: "$",
  BRL: "R$",
};

/** The currency's short symbol ("$"), or its code for one this app does not list. */
export function currencySymbol(code: string): string {
  return symbols[code] ?? code;
}

/** "$800.00", "-$12.50", "CHF 40.00": one format everywhere, with thousands separators. */
export function formatMoney(minor: number, code: string): string {
  const symbol = currencySymbol(code);
  const plain = formatPlain(Math.abs(minor), code);
  const sign = minor < 0 ? "-" : "";
  // A word-like symbol (a code such as CHF) is set off by a no-break space so the amount never wraps apart.
  return /^[A-Za-z]{2,}$/.test(symbol) ? `${sign}${symbol}\u00a0${plain}` : `${sign}${symbol}${plain}`;
}

/** The value for an amount field: "800" or "800.50", ungrouped, without trailing zero decimals. */
export function toInputValue(minor: number, code: string): string {
  const { exponent } = currencyOf(code);
  const unit = pow10(exponent);
  const whole = Math.floor(Math.abs(minor) / unit);
  const frac = Math.abs(minor) % unit;
  if (exponent === 0 || frac === 0) return String(whole);
  return `${whole}.${String(frac).padStart(exponent, "0")}`;
}

/**
 * Reads an amount the way people type it ("800", "$1,250.50", "40,5", " 1 200 ") into minor units.
 * Returns null when it is not a non-negative amount with at most the currency's decimals.
 */
export function parseMoney(input: string, code: string): number | null {
  const { exponent } = currencyOf(code);
  let text = input.replace(/[^\d.,-]/g, "");
  if (text === "" || text.includes("-")) return null;
  const lastDot = text.lastIndexOf(".");
  const lastComma = text.lastIndexOf(",");
  let decimalAt = -1;
  if (lastDot >= 0 && lastComma >= 0) {
    decimalAt = Math.max(lastDot, lastComma);
  } else if (lastDot >= 0 || lastComma >= 0) {
    const at = Math.max(lastDot, lastComma);
    const separator = text[at];
    const after = text.length - at - 1;
    const single = text.indexOf(separator) === at;
    // One separator followed by exactly three digits groups thousands ("1,200"); otherwise it marks decimals.
    decimalAt = single && after !== 3 ? at : -1;
    if (!single && after !== 3) return null;
  }
  let whole = decimalAt >= 0 ? text.slice(0, decimalAt) : text;
  let frac = decimalAt >= 0 ? text.slice(decimalAt + 1) : "";
  whole = whole.replace(/[.,]/g, "");
  if (!/^\d*$/.test(whole) || !/^\d*$/.test(frac)) return null;
  if (whole === "" && frac === "") return null;
  if (frac.length > exponent) return null;
  frac = frac.padEnd(exponent, "0");
  text = (whole === "" ? "0" : whole) + frac;
  if (text.length > 13) return null;
  return Number.parseInt(text, 10);
}

/**
 * Splits `total` across `count` parts that add up to it exactly. The first `total % count` parts carry one extra
 * minor unit, so a 10-lesson package of $800.00 earns $80.00 a session and one of $100.00 for 3 earns 33.34 + 33.33 + 33.33.
 */
export function allocate(total: number, count: number): number[] {
  if (count <= 0) return [];
  const base = Math.floor(total / count);
  const extra = total - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
}
