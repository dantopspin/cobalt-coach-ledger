import { Stack } from "expo-router";
import type { SFSymbol } from "expo-symbols";

/** A single icon button in the native toolbar's leading edge. */
export function HeaderLeftAction({ icon, label, onPress }: { icon: SFSymbol; label: string; onPress: () => void }) {
  return (
    <Stack.Toolbar placement="left">
      <Stack.Toolbar.Button icon={icon} accessibilityLabel={label} onPress={onPress} />
    </Stack.Toolbar>
  );
}
