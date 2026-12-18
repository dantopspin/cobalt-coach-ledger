import { Text, View } from "react-native";

import type { PackageStats } from "@/lib/ledger/logic";
import { cn } from "@/lib/utils";

const MAX_SEGMENTS = 24;

/**
 * The app's signature: a package drawn as one segment per session. Used sessions are spent (hollow), the ones left are
 * solid cobalt, so the bar empties from the left as lessons are taught. Above 24 sessions it becomes one continuous bar.
 */
export function PackageProgress({ stats, compact }: { stats: Pick<PackageStats, "used" | "remaining" | "low" | "finished"> & { pkg: { lessonCount: number } }; compact?: boolean }) {
  const total = stats.pkg.lessonCount;
  const height = compact ? 6 : 10;
  const label = `${stats.remaining} of ${total} sessions left`;
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: total, now: stats.remaining }}>
      {total <= MAX_SEGMENTS ? (
        <View className="flex-row" style={{ gap: total > 14 ? 2 : 3 }}>
          {Array.from({ length: total }, (_, i) => (
            <View key={i} style={{ height, borderRadius: height / 2 }} className={cn("flex-1", i < stats.used ? "bg-border" : "bg-primary")} />
          ))}
        </View>
      ) : (
        <View style={{ height, borderRadius: height / 2 }} className="flex-row overflow-hidden bg-border">
          <View style={{ flex: stats.used }} />
          <View style={{ flex: stats.remaining, borderRadius: height / 2 }} className="bg-primary" />
        </View>
      )}
    </View>
  );
}

/** "7 of 10 left" with the count leading, set as words so the state never rests on colour. */
export function SessionsLeft({ stats, className }: { stats: Pick<PackageStats, "remaining" | "low" | "finished"> & { pkg: { lessonCount: number } }; className?: string }) {
  const text = stats.finished ? `All ${stats.pkg.lessonCount} sessions used` : `${stats.remaining} of ${stats.pkg.lessonCount} left`;
  return (
    <Text style={{ fontVariant: ["tabular-nums"] }} className={cn("text-[15px]", stats.low ? "font-semibold text-warning" : "text-muted-foreground", className)}>
      {stats.low ? `${text}, running low` : text}
    </Text>
  );
}
