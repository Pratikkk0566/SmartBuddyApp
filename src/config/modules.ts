import type Ionicons from "@expo/vector-icons/Ionicons";
import type { Href } from "expo-router";

/**
 * Common module visibility configuration for SmartBuddyApp.
 *
 * Set any module to `true` to show it in the app, or `false` to hide it.
 * Tabs, Home slides, Quick Access shortcuts, Today's Events cards,
 * header actions, and Stay Connected links automatically rearrange
 * based on these flags.
 */
export type AppModuleKey =
  | "opd"
  | "ipd"
  | "discharge"
  | "indent"
  | "hr"
  | "tasks"
  | "events"
  | "support"
  | "profile"
  | "settings";

export const MODULE_CONFIG: Record<AppModuleKey, boolean> = {
  opd: true,
  ipd: true,
  discharge: true,
  indent: true,
  hr: false,
  tasks: true,
  events: true,
  support: true,
  profile: true,
  settings: true,
};

export function isModuleEnabled(module: AppModuleKey): boolean {
  return Boolean(MODULE_CONFIG[module]);
}

/**
 * Bottom navigation bar configuration.
 *
 * Set any item to `true` to show it in the bottom navigation bar, or `false`
 * to hide it. Non-home modules also respect `MODULE_CONFIG` above — if a
 * module is `false` in `MODULE_CONFIG`, it stays hidden from the bottom bar.
 */
export type BottomNavModuleKey = "home" | AppModuleKey;

export const BOTTOM_NAV_CONFIG: Record<BottomNavModuleKey, boolean> = {
  home: true,
  opd: true,
  ipd: true,
  discharge: false,
  indent: false,
  hr: false,
  tasks: true,
  events: false,
  support: false,
  profile: false,
  settings: false,
};

/**
 * Controls the left-to-right display order of items in the bottom navigation bar.
 */
export const BOTTOM_NAV_ORDER: BottomNavModuleKey[] = [
  "home",
  "opd",
  "ipd",
  "discharge",
  "indent",
  "hr",
  "tasks",
  "events",
  "support",
  "profile",
  "settings",
];

export type BottomNavItem = {
  key: BottomNavModuleKey;
  label: string;
  tabRouteName?: "index" | "ipd" | "hr" | "tasks";
  href: Href;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
};

const BOTTOM_NAV_META: Record<BottomNavModuleKey, Omit<BottomNavItem, "key">> = {
  home: {
    label: "Home",
    tabRouteName: "index",
    href: "/(tabs)",
    icon: "home-outline",
    activeIcon: "home",
  },
  opd: {
    label: "OPD",
    href: "/opd",
    icon: "medkit-outline",
    activeIcon: "medkit",
  },
  ipd: {
    label: "IPD Patients",
    tabRouteName: "ipd",
    href: "/(tabs)/ipd",
    icon: "bed-outline",
    activeIcon: "bed",
  },
  discharge: {
    label: "Discharges",
    href: "/ipd/discharge",
    icon: "log-out-outline",
    activeIcon: "log-out",
  },
  indent: {
    label: "Indents",
    href: "/inventory/indent",
    icon: "document-text-outline",
    activeIcon: "document-text",
  },
  hr: {
    label: "My HR",
    tabRouteName: "hr",
    href: "/(tabs)/hr",
    icon: "people-outline",
    activeIcon: "people",
  },
  tasks: {
    label: "My Tasks",
    tabRouteName: "tasks",
    href: "/(tabs)/tasks",
    icon: "checkbox-outline",
    activeIcon: "checkbox",
  },
  events: {
    label: "Events",
    href: "/events",
    icon: "calendar-outline",
    activeIcon: "calendar",
  },
  support: {
    label: "Support",
    href: "/support",
    icon: "headset-outline",
    activeIcon: "headset",
  },
  profile: {
    label: "Profile",
    href: "/profile",
    icon: "person-outline",
    activeIcon: "person",
  },
  settings: {
    label: "Settings",
    href: "/settings",
    icon: "settings-outline",
    activeIcon: "settings",
  },
};

export function isBottomNavEnabled(key: BottomNavModuleKey): boolean {
  if (!BOTTOM_NAV_CONFIG[key]) return false;
  return key === "home" || isModuleEnabled(key);
}

export function getVisibleBottomTabs(): BottomNavItem[] {
  const seen = new Set<BottomNavModuleKey>();
  const result: BottomNavItem[] = [];
  for (const key of BOTTOM_NAV_ORDER) {
    if (seen.has(key) || !isBottomNavEnabled(key)) continue;
    seen.add(key);
    result.push({ key, ...BOTTOM_NAV_META[key] });
  }
  return result;
}
