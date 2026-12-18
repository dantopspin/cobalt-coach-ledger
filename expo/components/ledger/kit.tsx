// The app's shared building blocks: icons, text roles, buttons, fields and rows. Every screen is assembled from these,
// so spacing, type and colour come from the theme tokens in one place.

import { type SFSymbol, SymbolView } from "expo-symbols";
import type { AndroidSymbol } from "expo-symbols";
import type { ReactNode, Ref } from "react";
import { ActivityIndicator, Pressable, Text, type TextInputInstance, type TextInputProps, type TextProps, View } from "react-native";

import { Input } from "@/components/ui/Input";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

export function Icon({ name, size = 22, color, android }: { name: SFSymbol; size?: number; color?: string; android?: AndroidSymbol }) {
  const c = useThemeColors();
  // Keyed by name: off iPhone a mounted symbol never loads the font of a new weight, so a glyph that changes from
  // outline to filled would draw blank.
  return <SymbolView key={name} {...symbolProps(name, android ? { android } : undefined)} size={size} tintColor={color ?? c.foreground} />;
}

/** A monetary or counted figure: tabular digits, never broken across lines. */
export function Figure({ className, style, ...props }: TextProps) {
  return <Text numberOfLines={1} className={cn("text-[17px] text-foreground", className)} style={[{ fontVariant: ["tabular-nums"] }, style]} {...props} />;
}

export function SectionTitle({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <View className="mb-stack mt-group min-h-[28px] flex-row items-center justify-between px-margin">
      <Text accessibilityRole="header" className="flex-1 text-[22px] font-bold text-foreground">
        {children}
      </Text>
      {action}
    </View>
  );
}

/** A quiet text button for a secondary action beside a heading or inside a row. */
export function TextButton({ label, onPress, destructive }: { label: string; onPress: () => void; destructive?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="min-h-[44px] min-w-[44px] items-end justify-center active:opacity-60">
      <Text className={cn("text-[17px]", destructive ? "text-destructive" : "text-primary")}>{label}</Text>
    </Pressable>
  );
}

export function PrimaryButton({ label, onPress, busy, disabled, variant = "filled" }: { label: string; onPress: () => void; busy?: boolean; disabled?: boolean; variant?: "filled" | "tinted" | "destructive" }) {
  const c = useThemeColors();
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      className={cn(
        "min-h-[52px] flex-row items-center justify-center gap-stack rounded-control px-inset py-item",
        variant === "filled" && "bg-primary active:bg-primary/85",
        variant === "tinted" && "bg-secondary active:opacity-70",
        variant === "destructive" && "bg-destructive/10 active:opacity-70",
        off && "opacity-50",
      )}
    >
      {busy ? <ActivityIndicator color={variant === "filled" ? c.primaryForeground : c.primary} /> : null}
      <Text className={cn("text-center text-[17px] font-semibold", variant === "filled" && "text-primary-foreground", variant === "tinted" && "text-secondary-foreground", variant === "destructive" && "text-destructive")}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A labelled form field. The error, when there is one, is said in words beside the field. */
export function Field({ label, error, hint, children }: { label: string; error?: string | null; hint?: string; children: ReactNode }) {
  return (
    <View className="gap-stack">
      <Text className="text-[15px] font-medium text-foreground">{label}</Text>
      {children}
      {error ? (
        <Text accessibilityLiveRegion="polite" className="text-[13px] text-destructive">
          {error}
        </Text>
      ) : hint ? (
        <Text className="text-[13px] text-muted-foreground">{hint}</Text>
      ) : null}
    </View>
  );
}

export function TextField({ label, error, hint, ref, className, ...props }: TextInputProps & { label: string; error?: string | null; hint?: string; ref?: Ref<TextInputInstance> }) {
  return (
    <Field label={label} error={error} hint={hint}>
      <Input ref={ref} accessibilityLabel={label} className={cn("min-h-[50px] text-[17px]", error && "border-hairline border-destructive", className)} {...props} />
    </Field>
  );
}

/** An amount field with the currency symbol set before the figure. */
export function MoneyField({ label, symbol, error, hint, ...props }: TextInputProps & { label: string; symbol: string; error?: string | null; hint?: string }) {
  return (
    <Field label={label} error={error} hint={hint}>
      <View className={cn("min-h-[50px] flex-row items-center rounded-control bg-input pl-inset", error && "border-hairline border-destructive")}>
        <Text className="text-[17px] text-muted-foreground">{symbol}</Text>
        <Input accessibilityLabel={label} keyboardType="decimal-pad" inputMode="decimal" className="min-h-[50px] flex-1 bg-transparent pl-stack text-[17px]" style={{ fontVariant: ["tabular-nums"] }} {...props} />
      </View>
    </Field>
  );
}

/** A row that opens something: label on the left, current value and a chevron on the right. */
export function NavRow({ label, value, onPress, icon, destructive, last }: { label: string; value?: string; onPress: () => void; icon?: SFSymbol; destructive?: boolean; last?: boolean }) {
  const c = useThemeColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={value ? `${label}, ${value}` : label} onPress={onPress} className="active:bg-muted">
      <View className="ml-margin min-h-[56px] flex-row items-center gap-item py-stack pr-margin">
        {icon ? <Icon name={icon} color={destructive ? c.destructive : c.primary} /> : null}
        <Text className={cn("flex-1 text-[17px]", destructive ? "text-destructive" : "text-foreground")}>{label}</Text>
        {value ? <Text className="max-w-[55%] text-right text-[17px] text-muted-foreground">{value}</Text> : null}
        {destructive ? null : <Icon name="chevron.right" size={14} color={c.mutedForeground} />}
      </View>
      {last ? null : <View className="ml-margin h-hairline bg-border" />}
    </Pressable>
  );
}

export const Separator = ({ inset = 20 }: { inset?: number }) => <View style={{ marginLeft: inset }} className="h-hairline bg-border" />;

/** An inline message with an icon and words, for warnings and problems. Never colour alone. */
export function Notice({ tone = "warning", children }: { tone?: "warning" | "error" | "info"; children: string }) {
  const c = useThemeColors();
  const color = tone === "error" ? c.destructive : tone === "warning" ? c.warning : c.primary;
  return (
    <View accessibilityRole="alert" className={cn("flex-row gap-stack rounded-control p-item", tone === "error" ? "bg-destructive/10" : tone === "warning" ? "bg-warning/10" : "bg-secondary")}>
      <View className="pt-[1px]">
        <Icon name={tone === "info" ? "info.circle" : "exclamationmark.triangle"} size={18} color={color} />
      </View>
      <Text className="flex-1 text-[15px] text-foreground">{children}</Text>
    </View>
  );
}

/** One of a few choices, shown as a row of chips; the selected one carries a check as well as the fill. */
export function Chips<T extends string | number>({ options, value, onChange, label }: { options: { label: string; value: T }[]; value: T; onChange: (value: T) => void; label: string }) {
  const c = useThemeColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} className="flex-row flex-wrap gap-stack">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            className={cn("min-h-[44px] flex-row items-center justify-center gap-inline rounded-control px-inset active:opacity-70", selected ? "bg-primary" : "bg-muted")}
          >
            {selected ? <Icon name="checkmark" size={13} color={c.primaryForeground} /> : null}
            <Text className={cn("text-[15px] font-medium", selected ? "text-primary-foreground" : "text-foreground")}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = Array.from(words[0])[0] ?? "";
  const last = words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? "") : "";
  return (first + last).toUpperCase();
}

export function Avatar({ name, size = 44, dimmed }: { name: string; size?: number; dimmed?: boolean }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no" style={{ width: size, height: size, borderRadius: size / 2 }} className={cn("items-center justify-center", dimmed ? "bg-muted" : "bg-secondary")}>
      <Text allowFontScaling={false} style={{ fontSize: size * 0.38 }} className={cn("font-semibold", dimmed ? "text-muted-foreground" : "text-secondary-foreground")}>
        {initialsOf(name)}
      </Text>
    </View>
  );
}

/** A status said with an icon and a word. */
export function Status({ tone, label, icon }: { tone: "success" | "warning" | "danger" | "neutral" | "accent"; label: string; icon: SFSymbol }) {
  const c = useThemeColors();
  const color = { success: c.success, warning: c.warning, danger: c.destructive, neutral: c.mutedForeground, accent: c.primary }[tone];
  return (
    <View className="flex-row items-center gap-inline">
      <Icon name={icon} size={14} color={color} />
      <Text style={{ color }} className="text-[13px] font-medium">
        {label}
      </Text>
    </View>
  );
}

/** What a list shows before it has anything: one line on what will appear, and the action that adds the first. */
export function Empty({ title, detail, action, onAction }: { title: string; detail?: string; action?: string; onAction?: () => void }) {
  return (
    <View className="items-start gap-stack px-margin py-inset">
      <Text className="text-[17px] font-semibold text-foreground">{title}</Text>
      {detail ? <Text className="text-[15px] text-muted-foreground">{detail}</Text> : null}
      {action && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} className="mt-inline min-h-[44px] justify-center rounded-control bg-secondary px-inset active:opacity-70">
          <Text className="text-[15px] font-semibold text-secondary-foreground">{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
