import { DarkTheme, DefaultTheme, type Theme } from "expo-router";
import { colorScheme, useColorScheme } from "nativewind";
import { type ColorValue, DynamicColorIOS, Platform, StyleSheet } from "react-native";

export { innerRadius, radius } from "./radius";

// Spacing steps in pt on the 4 pt grid; the same names as the Tailwind spacing tokens.
export const space = { inline: 4, stack: 8, item: 12, inset: 16, margin: 20, section: 24, group: 32, pause: 48, hero: 96 } as const;

// Text sizes by role, in pt; all scale with the reader's text size setting.
export const type = { caption: 13, secondary: 15, body: 17, title: 22, figure: 28, display: 34 } as const;

// Sizes of controls, in pt.
export const size = { hit: 44, input: 50, button: 52, row: 56, icon: 22 } as const;

// Durations of the app's own state changes, in ms; navigation uses the system's transitions.
export const motion = { minor: 180, content: 280 } as const;

// One device pixel: the width of every separator line (`border-hairline`, `h-hairline` in classes).
export const hairline = StyleSheet.hairlineWidth;

// Hex mirror of the RGB channels in global.css — change a token in both places.
// Cobalt, the app's idea: a white page of plain ink figures, with one cobalt blue kept for what is primary, selected or
// counted down (a package's sessions). Motion verb: settle.
export const palette = {
  light: {
    background: "#ffffff",
    foreground: "#15171b",
    card: "#f6f7f9",
    cardForeground: "#15171b",
    primary: "#2855e8",
    primaryForeground: "#ffffff",
    secondary: "#eef2ff",
    secondaryForeground: "#1f45c4",
    muted: "#f1f3f6",
    mutedForeground: "#68707d",
    destructive: "#c62828",
    destructiveForeground: "#ffffff",
    border: "#e8ebf0",
    input: "#f1f3f6",
    success: "#18794e",
    warning: "#8a5300",
  },
  dark: {
    background: "#0d0f13",
    foreground: "#f3f5f8",
    card: "#16191f",
    cardForeground: "#f3f5f8",
    primary: "#7c97ff",
    primaryForeground: "#0b1026",
    secondary: "#1a2242",
    secondaryForeground: "#b4c3ff",
    muted: "#1d2129",
    mutedForeground: "#a0a7b4",
    destructive: "#ff6b60",
    destructiveForeground: "#1a0504",
    border: "#272b34",
    input: "#1d2129",
    success: "#4fcb8f",
    warning: "#f0b04a",
  },
} as const;

export type ColorScheme = keyof typeof palette;
export type ThemeColors = (typeof palette)[ColorScheme];

// NativeWind's store is what `dark:` utilities read, so hook colors and utilities cannot disagree.
export function useAppColorScheme(): ColorScheme {
  return useColorScheme().colorScheme === "dark" ? "dark" : "light";
}

export function useThemeColors(): ThemeColors {
  return palette[useAppColorScheme()];
}

/**
 * A color with a light and a dark value, for style props on every platform (`DynamicColorIOS` throws on Android).
 *
 * iOS swaps it natively when the appearance changes. Android and web return the value for the scheme at the time
 * of the call, so call it while rendering a component that re-renders on a scheme change (one using `useThemeColors`).
 */
export function dynamicColor(light: string, dark: string): ColorValue {
  if (Platform.OS === "ios") return DynamicColorIOS({ light, dark });
  return colorScheme.get() === "dark" ? dark : light;
}

function navigationTheme(scheme: ColorScheme, base: Theme): Theme {
  const colors = palette[scheme];
  return {
    ...base,
    colors: {
      primary: colors.primary,
      background: colors.background,
      card: colors.card,
      text: colors.foreground,
      border: colors.border,
      notification: colors.destructive,
    },
  };
}

export const navigationThemes: Record<ColorScheme, Theme> = {
  light: navigationTheme("light", DefaultTheme),
  dark: navigationTheme("dark", DarkTheme),
};
