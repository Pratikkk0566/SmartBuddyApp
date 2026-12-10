import React, { useMemo } from "react";
import {
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors as c, fonts } from "../theme";
import { useAppTheme } from "../core/theme-preferences";
import { useKeyboard } from "../hooks/useKeyboard";
import { MotionPressable } from "./motion";
import {
  type BottomNavModuleKey,
  getVisibleBottomTabs,
} from "../config/modules";

const TAB_SCREEN_KEYS = new Set<BottomNavModuleKey>([
  "home",
  "ipd",
  "hr",
  "tasks",
]);

export function ConfiguredBottomNav({
  activeKey,
}: {
  activeKey?: BottomNavModuleKey;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const keyboard = useKeyboard();
  const { isDark } = useAppTheme();
  const visibleTabs = useMemo(() => getVisibleBottomTabs(), []);

  if (keyboard.isVisible || visibleTabs.length === 0) return null;

  const inactiveTint = isDark ? "#64748B" : "#8B96AC";
  const compactLabels = visibleTabs.length >= 5 || width < 360;
  const isWide = width >= 600;
  const bottomPad =
    Platform.OS === "ios"
      ? Math.max(insets.bottom, 10)
      : Math.max(insets.bottom, 8);

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: c.white,
          borderTopColor: c.line,
          minHeight: 62 + bottomPad,
          paddingBottom: bottomPad,
          shadowOpacity: isDark ? 0.25 : 0.08,
        },
      ]}
    >
      <View style={[styles.inner, isWide && styles.innerWide]}>
        {visibleTabs.map((item) => {
          const isFocused = item.key === activeKey;
          const tint = isFocused ? c.primary : inactiveTint;

          return (
            <MotionPressable
              key={item.key}
              containerStyle={styles.itemWrap}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: isFocused }}
              android_ripple={{
                color: isDark
                  ? "rgba(255, 255, 255, 0.08)"
                  : "rgba(41, 52, 163, 0.10)",
                borderless: false,
              }}
              onPress={() => {
                if (isFocused) return;
                if (item.tabRouteName) {
                  router.navigate(item.href);
                  return;
                }
                if (activeKey && !TAB_SCREEN_KEYS.has(activeKey)) {
                  router.replace(item.href);
                } else {
                  router.navigate(item.href);
                }
              }}
              style={({ pressed }) => [
                styles.item,
                isFocused && { backgroundColor: c.soft },
                pressed && !isFocused && { opacity: 0.78 },
              ]}
            >
              <Ionicons
                name={isFocused ? item.activeIcon : item.icon}
                size={compactLabels ? 20 : 22}
                color={tint}
              />
              <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={[
                  styles.label,
                  {
                    color: tint,
                    fontSize: compactLabels ? 9.5 : 10,
                  },
                ]}
              >
                {item.label}
              </Text>
            </MotionPressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    borderTopWidth: 1,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 6,
    paddingHorizontal: 6,
    shadowColor: "#1C2852",
    shadowRadius: 14,
    shadowOffset: { width: 0, height: -3 },
    elevation: 10,
  },
  inner: {
    flexDirection: "row",
    alignItems: "center",
    width: "100%",
  },
  innerWide: {
    maxWidth: 640,
    alignSelf: "center",
  },
  itemWrap: {
    flex: 1,
  },
  item: {
    minHeight: 48,
    borderRadius: 14,
    marginHorizontal: 3,
    marginVertical: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 5,
    paddingHorizontal: 4,
    overflow: "hidden",
  },
  label: {
    fontFamily: fonts.medium,
    lineHeight: 13,
    marginTop: 2,
    textAlign: "center",
  },
});
