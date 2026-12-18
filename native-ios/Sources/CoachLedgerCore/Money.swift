import Foundation

public enum Money {
    // Matches the original record limit, while leaving headroom for aggregate Int64 arithmetic.
    public static let maximum: Minor = 10_000_000_000
    public static let currencies = ["USD", "EUR", "GBP", "CAD", "AUD", "NZD", "CHF", "SEK", "NOK", "DKK", "PLN", "JPY", "KRW", "SGD", "HKD", "INR", "AED", "ZAR", "MXN", "BRL", "KZT", "RUB", "CNY"]
    public static func exponent(_ code: String) -> Int { ["JPY", "KRW"].contains(code) ? 0 : 2 }
    public static func valid(_ amount: Minor) -> Bool { (0...maximum).contains(amount) }
    private static func factor(_ code: String) -> Minor { exponent(code) == 0 ? 1 : 100 }

    // Accept only an ungrouped amount written with the selected locale's decimal separator.
    // Never strip arbitrary text or infer whether a punctuation mark means grouping.
    public static func parse(_ input: String, currency: String, locale: Locale = .current) -> Minor? {
        guard currencies.contains(currency) else { return nil }
        let text = input.trimmingCharacters(in: .whitespacesAndNewlines)
        let separator = locale.decimalSeparator ?? "."
        let parts = text.components(separatedBy: separator)
        guard parts.count <= 2, let whole = parts.first, !whole.isEmpty,
              whole.utf8.allSatisfy({ (48...57).contains($0) }), let units = Minor(whole) else { return nil }
        let digits = exponent(currency)
        var fraction: Minor = 0
        if parts.count == 2 {
            let raw = parts[1]
            guard digits > 0, raw.count <= digits, !raw.isEmpty,
                  raw.utf8.allSatisfy({ (48...57).contains($0) }),
                  let value = Minor(raw + String(repeating: "0", count: digits - raw.count)) else { return nil }
            fraction = value
        }
        guard units <= maximum / factor(currency) else { return nil }
        let minor = units * factor(currency) + fraction
        return valid(minor) ? minor : nil
    }

    public static func input(_ minor: Minor, currency: String, locale: Locale = .current) -> String {
        let unit = UInt64(factor(currency))
        let whole = minor.magnitude / unit
        let remainder = minor.magnitude % unit
        let sign = minor < 0 ? "-" : ""
        guard remainder != 0 else { return sign + String(whole) }
        let fraction = String(remainder)
        return sign + String(whole) + (locale.decimalSeparator ?? ".") + String(repeating: "0", count: max(0, exponent(currency) - fraction.count)) + fraction
    }

    public static func format(_ minor: Minor, currency: String, locale: Locale = .current) -> String {
        let formatter = NumberFormatter()
        formatter.locale = locale
        formatter.numberStyle = .currency
        formatter.currencyCode = currency
        formatter.minimumFractionDigits = exponent(currency)
        formatter.maximumFractionDigits = exponent(currency)
        let amount = Decimal(minor) / Decimal(factor(currency))
        return formatter.string(from: NSDecimalNumber(decimal: amount)) ?? "\(currency) \(amount)"
    }

    public static func allocation(_ total: Minor, count: Int) -> [Minor] {
        guard valid(total), count > 0, count <= 500 else { return [] }
        return (0..<count).map { total / Minor(count) + ($0 < Int(total % Minor(count)) ? 1 : 0) }
    }
}
