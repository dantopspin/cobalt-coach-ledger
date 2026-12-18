import type { SFSymbol } from "expo-symbols";

import type { TabAction } from "@/components/tab-action-shared";

/** The four places of the app, defined once for the phone's native tab bar and the browser's stand-in. */
export const tabs: { name: string; title: string; sf: { default: SFSymbol; selected: SFSymbol }; md: string }[] = [
  { name: "today", title: "Today", sf: { default: "sun.max", selected: "sun.max.fill" }, md: "light_mode" },
  { name: "schedule", title: "Schedule", sf: { default: "calendar", selected: "calendar" }, md: "calendar_month" },
  { name: "students", title: "Students", sf: { default: "person.2", selected: "person.2.fill" }, md: "group" },
  { name: "income", title: "Income", sf: { default: "chart.bar", selected: "chart.bar.fill" }, md: "bar_chart" },
];

/** The app's main create action: a new lesson, beside the tab bar on every tab. */
export const tabAction: TabAction = { title: "New lesson", sf: "plus", md: "add", web: "add", href: "/lesson-form" };
