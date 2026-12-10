import React from "react";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors as c, fonts } from "../theme";
import { MotionView } from "./motion";
import { useKeyboard } from "../hooks/useKeyboard";
export function AuthShell({ children }: React.PropsWithChildren) {
  const { width, height } = useWindowDimensions();
  const wide = width >= 920;
  const compact = !wide && height < 760;
  const keyboard = useKeyboard();
  const extraPadding = keyboard.isVisible
    ? (Platform.OS === "android"
        ? Math.max(keyboard.keyboardHeight, 140) + 30
        : 80)
    : !wide
    ? 16
    : 36;
  return (
    <SafeAreaView style={s.screen}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="never"
          bounces={false}
          overScrollMode="never"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            s.scroll,
            !wide && { padding: 16 },
            { paddingBottom: extraPadding },
          ]}
        >
          <View style={[s.layout, wide && s.desktop]}>
            {wide ? (
              <View style={s.story}>
                <View pointerEvents="none" style={s.orbit} />
                <View
                  pointerEvents="none"
                  style={[
                    s.orbit,
                    {
                      width: 260,
                      height: 260,
                      bottom: -120,
                      left: -120,
                      top: undefined,
                    },
                  ]}
                />
                <Brand light />
                <MotionView delay={60}>
                  <Text style={s.storyEyebrow}>A BETTER WORKDAY, TOGETHER</Text>
                  <Text style={s.storyTitle}>
                    More connected.{"\n"}More time to care.
                  </Text>
                  <Text style={s.storyBody}>
                    Your patients, your team and your everyday essentials. One
                    thoughtful workspace.
                  </Text>
                </MotionView>
                <MotionView delay={130} style={s.art}>
                  <View style={s.artRing}>
                    <View style={s.artInner}>
                      <Image
                        source={require("../../assets/images/welcomesm.png")}
                        style={{ width: 132, height: 132 }}
                        resizeMode="contain"
                      />
                    </View>
                  </View>
                </MotionView>
                <View style={s.storyFoot}>
                  {[
                    ["heart-outline", "Patient care"],
                    ["people-outline", "People & HR"],
                    ["checkmark-circle-outline", "Daily tasks"],
                  ].map(([icon, title]) => (
                    <View key={title} style={s.storyPill}>
                      <Ionicons
                        name={icon as keyof typeof Ionicons.glyphMap}
                        size={15}
                        color="#C5F3F1"
                      />
                      <Text style={s.storyPillText}>{title}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : (
              <View style={[s.mobileBrand, compact && { marginBottom: 18 }]}>
                <Brand />
                <View style={s.staffTag}>
                  <View style={s.dot} />
                  <Text style={s.staffTagText}>STAFF APP</Text>
                </View>
              </View>
            )}
            <View style={[s.formArea, !wide && s.mobileForm]}>
              <MotionView
                delay={wide ? 90 : 50}
                style={{ width: "100%", maxWidth: 400, alignSelf: "center" }}
              >
                {children}
              </MotionView>
            </View>
          </View>
          <Text style={s.copyright}>
            SmartBuddy by SmartCare | Built around your workday
          </Text>
        </ScrollView>

        {keyboard.isVisible ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Hide keyboard"
            onPress={keyboard.dismiss}
            style={s.floatingKeyboardDismiss}
            hitSlop={8}
          >
            <Ionicons name="chevron-down-circle" size={17} color="white" />
            <Text style={s.floatingKeyboardDismissText}>Hide Keyboard</Text>
          </Pressable>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
export function Brand({ light = false }: { light?: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 11 }}>
      <View style={[s.brandIcon, light && { backgroundColor: "#FFFFFF" }]}>
        <Image
          source={require("../../assets/images/welcomesm.png")}
          style={{ width: 30, height: 30 }}
          resizeMode="contain"
        />
      </View>
      <View>
        <Text style={[s.brand, light && { color: "white" }]}>SmartBuddy</Text>
        <Text style={[s.brandCaption, light && { color: "#C0C9F3" }]}>
          Your staff companion
        </Text>
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.background },
  scroll: { flexGrow: 1, padding: 36, justifyContent: "center" },
  layout: { width: "100%", maxWidth: 1120, alignSelf: "center" },
  desktop: {
    flexDirection: "row",
    borderRadius: 32,
    overflow: "hidden",
    minHeight: 700,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: c.line,
  },
  story: {
    flex: 1,
    backgroundColor: c.primaryDeep,
    padding: 38,
    justifyContent: "space-between",
    overflow: "hidden",
    minWidth: 0,
  },
  orbit: {
    position: "absolute",
    width: 430,
    height: 430,
    borderRadius: 230,
    borderWidth: 1,
    borderColor: "#FFFFFF10",
    right: -170,
    top: -150,
  },
  storyEyebrow: {
    color: "#9DDAD9",
    fontFamily: fonts.medium,
    letterSpacing: 2,
    fontSize: 10,
    marginTop: 43,
  },
  storyTitle: {
    fontFamily: fonts.semibold,
    color: "white",
    fontSize: 35,
    lineHeight: 48,
    letterSpacing: -1,
    marginTop: 15,
  },
  storyBody: {
    color: "#BBC6EA",
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 24,
    marginTop: 16,
    maxWidth: 350,
  },
  art: { alignItems: "center", justifyContent: "center", paddingVertical: 27 },
  artRing: {
    width: 225,
    height: 225,
    borderRadius: 120,
    borderWidth: 1,
    borderColor: "#FFFFFF17",
    padding: 22,
  },
  artInner: {
    flex: 1,
    borderRadius: 100,
    backgroundColor: "#FFFFFF0B",
    alignItems: "center",
    justifyContent: "center",
  },
  storyFoot: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  storyPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    padding: 8,
    borderRadius: 10,
    backgroundColor: "#FFFFFF0C",
  },
  storyPillText: { color: "#DCE5FF", fontFamily: fonts.regular, fontSize: 10 },
  formArea: {
    flex: 1.05,
    paddingVertical: 52,
    paddingHorizontal: 42,
    justifyContent: "center",
    minWidth: 0,
  },
  mobileForm: {
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 26,
    paddingHorizontal: 20,
    paddingVertical: 22,
    flex: undefined,
  },
  mobileBrand: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 24,
    gap: 12,
  },
  brandIcon: {
    width: 47,
    height: 47,
    backgroundColor: c.white,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E9EDF6",
  },
  brand: {
    fontFamily: fonts.semibold,
    fontSize: 18,
    color: c.ink,
    letterSpacing: -0.5,
  },
  brandCaption: {
    fontFamily: fonts.regular,
    fontSize: 10,
    color: c.muted,
    marginTop: 1,
  },
  staffTag: {
    flexDirection: "row",
    gap: 5,
    alignItems: "center",
    paddingVertical: 7,
    paddingHorizontal: 9,
    backgroundColor: c.tealSoft,
    borderRadius: 8,
  },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: c.accent },
  staffTagText: {
    color: c.accent,
    fontFamily: fonts.semibold,
    fontSize: 8,
    letterSpacing: 0.8,
  },
  copyright: {
    textAlign: "center",
    fontFamily: fonts.regular,
    color: "#8893AA",
    fontSize: 10,
    marginTop: 16,
  },
  floatingKeyboardDismiss: {
    position: "absolute",
    right: 16,
    bottom: Platform.OS === "android" ? 16 : 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: c.primary,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 20,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
    zIndex: 999,
  },
  floatingKeyboardDismissText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: "white",
  },
});
