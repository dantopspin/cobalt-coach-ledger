import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTabBarClearance } from "@/components/floating-tab-bar";

/**
 * Bottom padding for a tab screen's scroll content. The phone's native tab bar insets content itself; the browser's
 * floating stand-in does not, so it gets its clearance here.
 */
export function useTabBottomPadding(): number {
  const clearance = useTabBarClearance();
  return (Platform.OS === "web" ? clearance : 0) + 32;
}

/** Bottom padding for a pushed or modal screen: the home indicator plus breathing room. */
export function useBottomPadding(): number {
  return useSafeAreaInsets().bottom + 32;
}
