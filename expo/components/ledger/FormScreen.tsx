import { Stack, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HeaderActions } from "@/components/native";
import { readable } from "@/lib/layout";
import { useThemeColors } from "@/lib/theme";

/**
 * The frame of every form sheet: a native title bar with Close, fields that scroll clear of the keyboard, a tap on
 * empty space to put the keyboard away, and room above the home indicator.
 */
export function FormScreen({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const headerHeight = useHeaderHeight();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={Platform.OS === "ios" ? headerHeight : 0}>
      <Stack.Screen options={{ title }} />
      <HeaderActions actions={[{ icon: "xmark", label: "Close", onPress: () => router.back() }]} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[readable, { paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }]}
      >
        {/* A press on the space between fields lands here and, unhandled, lets the scroll view dismiss the keyboard. */}
        <Pressable accessible={false} className="gap-section">
          {children}
          {footer ? <View className="gap-item pt-stack">{footer}</View> : null}
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
