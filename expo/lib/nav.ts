import type { NativeStackNavigationOptions } from "expo-router/native-stack";
import { Platform } from "react-native";

import { platformStackOptions } from "@/components/native";

import { useThemeColors } from "./theme";

/** Header and background options shared by every stack, so all bars read the same. */
export function useStackOptions(): NativeStackNavigationOptions {
  const c = useThemeColors();
  return {
    ...platformStackOptions,
    headerShown: true,
    headerShadowVisible: false,
    headerTintColor: c.primary,
    headerTitleStyle: { color: c.foreground },
    headerLargeTitleStyle: { color: c.foreground },
    headerBackButtonDisplayMode: "minimal",
    contentStyle: { backgroundColor: c.background },
    // The system's own bar material on iPhone; a plain ground in the browser, which has none.
    headerStyle: Platform.OS === "web" ? { backgroundColor: c.background } : undefined,
  };
}
