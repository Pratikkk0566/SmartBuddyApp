import React from "react";
import { Image, Pressable, Text, View } from "react-native";
import { router, Tabs } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors as c, fonts } from "../../theme";
import { useAppTheme } from "../../core/theme-preferences";

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const { theme, mode, isDark } = useAppTheme();

  return (
    <Tabs
      key={`tab-layout-${theme}-${mode}-${isDark ? "dark" : "light"}`}
      screenOptions={{
        headerTintColor: c.ink,
        headerShadowVisible: false,
        headerStyle: { backgroundColor: c.background },
        headerTitleStyle: { fontFamily: fonts.semibold, fontSize: 18, color: c.ink },
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: isDark ? "#64748B" : "#8B96AC",
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          backgroundColor: c.white,
          borderTopWidth: 1,
          borderTopColor: c.line,
          borderTopLeftRadius: 22,
          borderTopRightRadius: 22,
          marginHorizontal: 0,
          marginBottom: 0,
          height: 64 + insets.bottom,
          paddingTop: 6,
          paddingBottom: Math.max(insets.bottom, 8),
          shadowColor: "#1C2852",
          shadowOpacity: isDark ? 0.25 : 0.08,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: -3 },
          elevation: 10,
        },
        tabBarIconStyle: { marginTop: 1 },
        tabBarLabelStyle: {
          fontFamily: fonts.medium,
          fontSize: 10,
          lineHeight: 13,
          marginBottom: 1,
        },
        tabBarItemStyle: {
          minHeight: 48,
          borderRadius: 14,
          overflow: "hidden",
          marginHorizontal: 3,
          marginVertical: 1,
        },
        tabBarActiveBackgroundColor: c.soft,
        headerRight: () => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginRight: 20 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Help and Support Chat"
              onPress={() => router.push("/support")}
              style={{
                width: 35,
                height: 35,
                borderRadius: 12,
                backgroundColor: c.white,
                alignItems: "center",
                justifyContent: "center",
                borderColor: c.line,
                borderWidth: 1,
              }}
            >
              <Ionicons name="headset-outline" size={17} color={c.primary} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="My profile"
              onPress={() => router.push("/profile")}
              style={{
                width: 35,
                height: 35,
                borderRadius: 12,
                backgroundColor: c.white,
                alignItems: "center",
                justifyContent: "center",
                borderColor: c.line,
                borderWidth: 1,
              }}
            >
              <Ionicons name="person-outline" size={17} color={c.primary} />
            </Pressable>
          </View>
        ),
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
