import { Text, View } from "react-native";

import { cn } from "@/lib/utils";

import { Figure } from "./kit";

export interface SummaryItem {
  label: string;
  value: string;
  /** Read by VoiceOver in place of the label and value. */
  spoken?: string;
}

/** The lead figure of a financial summary: a prominent amount under an understated label. */
export function LeadFigure({ label, value, detail }: SummaryItem & { detail?: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value}${detail ? `. ${detail}` : ""}`} className="px-margin">
      <Text className="text-[15px] text-muted-foreground">{label}</Text>
      <Figure adjustsFontSizeToFit minimumFontScale={0.6} className="text-[34px] font-bold" style={{ lineHeight: 41, letterSpacing: -0.4 }}>
        {value}
      </Figure>
      {detail ? <Text className="text-[13px] text-muted-foreground">{detail}</Text> : null}
    </View>
  );
}

/** Supporting figures set side by side on the ground, unboxed. They wrap to rows at large text sizes. */
export function FigureRow({ items, className }: { items: SummaryItem[]; className?: string }) {
  return (
    <View className={cn("flex-row flex-wrap gap-x-item px-margin", className)}>
      {items.map((item) => (
        <View key={item.label} accessible accessibilityLabel={item.spoken ?? `${item.label}: ${item.value}`} className="min-w-[96px] flex-1 py-inline">
          <Figure adjustsFontSizeToFit minimumFontScale={0.7} className="text-[17px] font-semibold">
            {item.value}
          </Figure>
          <Text className="text-[13px] text-muted-foreground">{item.label}</Text>
        </View>
      ))}
    </View>
  );
}
