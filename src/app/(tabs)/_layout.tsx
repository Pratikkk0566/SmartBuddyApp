import React from "react";
import {
  Image,
  Platform,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { router, Tabs } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors as c, fonts } from "../../theme";
import { useAppTheme } from "../../core/theme-preferences";
import {
  type BottomNavModuleKey,
  isModuleEnabled,
} from "../../config/modules";
import { ConfiguredBottomNav } from "../../components/bottom-nav";

const TAB_ROUTE_TO_KEY: Record<string, BottomNavModuleKey> = {
  index: "home",
  ipd: "ipd",
  hr: "hr",
  tasks: "tasks",
};

export default function TabLayout() {
  const { theme, mode, isDark } = useAppTheme();
  const { width } = useWindowDimensions();
  const compactHeader = width < 375;
  const headerActions = [
    {
      enabled: isModuleEnabled("support"),
      label: "Help and Support Chat",
      icon: "headset-outline" as const,
      onPress: () => router.push("/support"),
    },
    {
      enabled: isModuleEnabled("settings"),
      label: "Settings",
      icon: "settings-outline" as const,
      onPress: () => router.push("/settings"),
    },
    {
      enabled: isModuleEnabled("profile"),
      label: "My profile",
      icon: "person-outline" as const,
      onPress: () => router.push("/profile"),
    },
  ].filter((item) => item.enabled);

  return (
    <Tabs
      key={`tab-layout-${theme}-${mode}-${isDark ? "dark" : "light"}`}
      tabBar={({ state }) => (
        <ConfiguredBottomNav
          activeKey={TAB_ROUTE_TO_KEY[state.routes[state.index]?.name ?? "index"]}
        />
      )}
      screenOptions={{
        headerTintColor: c.ink,
        headerShadowVisible: false,
        headerTitleAlign: "left",
        headerStyle: { backgroundColor: c.background },
        headerTitleStyle: { fontFamily: fonts.semibold, fontSize: 18, color: c.ink },
        headerRight: () => {
          if (headerActions.length === 0) return null;
          const btnSize = compactHeader ? 33 : 36;
          const iconSize = compactHeader ? 16 : 18;
          return (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: compactHeader ? 6 : 8,
                marginRight: compactHeader
                  ? 12
                  : Platform.OS === "ios"
                    ? 16
                    : 18,
              }}
            >
              {headerActions.map((action) => (
                <Pressable
                  key={action.label}
                  accessibilityRole="button"
                  accessibilityLabel={action.label}
                  hitSlop={6}
                  onPress={action.onPress}
                  style={({ pressed }) => [
                    {
                      width: btnSize,
                      height: btnSize,
                      borderRadius: 12,
                      backgroundColor: c.white,
                      alignItems: "center",
                      justifyContent: "center",
                      borderColor: c.line,
                      borderWidth: 1,
                    },
                    pressed && { opacity: 0.72 },
                  ]}
                >
                  <Ionicons name={action.icon} size={iconSize} color={c.primary} />
                </Pressable>
              ))}
            </View>
          );
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "SmartBuddy",
          tabBarLabel: "Home",
          headerTitle: () => (
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
            >
              <Image
                source={require("../../../assets/images/welcomesm.png")}
                style={{ width: 26, height: 26 }}
                resizeMode="contain"
              />
              <Text
                style={{
                  fontFamily: fonts.semibold,
                  fontSize: 18,
                  color: c.ink,
                }}
              >
                SmartBuddy
              </Text>
            </View>
          ),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? "home" : "home-outline"}
              color={typeof color === "string" ? color : c.primary}
              size={22}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="ipd"
        options={{
          href: isModuleEnabled("ipd") ? undefined : null,
          title: "IPD patients",
          tabBarLabel: "IPD Patients",
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? "bed" : "bed-outline"}
              color={typeof color === "string" ? color : c.primary}
              size={22}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="hr"
        options={{
          href: isModuleEnabled("hr") ? undefined : null,
          title: "My HR",
          tabBarLabel: "My HR",
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? "people" : "people-outline"}
              color={typeof color === "string" ? color : c.primary}
              size={22}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="tasks"
        options={{
          href: isModuleEnabled("tasks") ? undefined : null,
          title: "My tasks",
          tabBarLabel: "My Tasks",
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? "checkbox" : "checkbox-outline"}
              color={typeof color === "string" ? color : c.primary}
              size={22}
            />
          ),
        }}
      />
    </Tabs>
  );
}
