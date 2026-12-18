import { Tabs } from "expo-router/js-tabs";
import { SymbolView } from "expo-symbols";

import { FloatingTabBar } from "@/components/floating-tab-bar";
import { tabAction, tabs } from "@/lib/tabs";
import { useThemeColors } from "@/lib/theme";

export default function TabsLayout() {
  const c = useThemeColors();
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: c.primary }} tabBar={(props) => <FloatingTabBar {...props} action={tabAction} />}>
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{ title: tab.title, tabBarIcon: ({ color, size }) => <SymbolView name={{ web: tab.md } as never} tintColor={color} size={size} /> }}
        />
      ))}
      <Tabs.Screen name="action" options={{ href: null }} />
    </Tabs>
  );
}
