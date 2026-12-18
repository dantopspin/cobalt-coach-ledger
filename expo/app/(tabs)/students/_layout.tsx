import { Stack } from "expo-router";

import { useStackOptions } from "@/lib/nav";

export default function StudentsLayout() {
  const options = useStackOptions();
  return (
    <Stack screenOptions={options}>
      <Stack.Screen name="index" options={{ title: "Students", headerLargeTitleEnabled: true }} />
    </Stack>
  );
}
