import { Stack } from "expo-router";
import type { SFSymbol } from "expo-symbols";
import { Pressable } from "react-native";

import { useThemeColors } from "@/lib/theme";

import { Icon } from "./kit";

/** A single icon button at the leading edge of the bar (Android and the browser draw it in `headerLeft`). */
export function HeaderLeftAction({ icon, label, onPress }: { icon: SFSymbol; label: string; onPress: () => void }) {
  const c = useThemeColors();
  return (
    <Stack.Screen
      options={{
        headerLeft: () => (
          <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} className="min-h-[44px] min-w-[44px] items-center justify-center active:opacity-60">
            <Icon name={icon} size={24} color={c.foreground} />
          </Pressable>
        ),
      }}
    />
  );
}
