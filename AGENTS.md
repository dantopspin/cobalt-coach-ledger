# Coach Ledger

- The app is the Expo phone app in `expo/`; there is no backend. Why: the product is local-only by specification.
- All business rules (packages, completion, payments, balances) are pure functions in `expo/lib/ledger/logic.ts`, tested in `logic.test.ts` (`bun test lib/ledger`); screens only call store actions. Why: financial correctness is checked in one place.
- Money is integer minor units everywhere; format and parse only through `expo/lib/ledger/money.ts`, never `Intl` currency formatting. Why: no float drift, and iPhone's engine prints "USD" instead of the symbol.
- Data persists as one versioned document through `expo/lib/ledger/storage.ts` and the store in `store.ts`. Why: one write path keeps saves atomic and migratable.
- Shared screen pieces live in `expo/components/ledger/`; draw icons through its `Icon`. Why: one design system for the Cobalt look.
