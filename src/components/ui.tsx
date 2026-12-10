import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { colors as c, elevation, fonts, radius } from "../theme";
import { MotionPressable, MotionView } from "./motion";
import { useKeyboard } from "../hooks/useKeyboard";
export { swal, type SwalOptions, type SwalIcon } from "./swal";
export type IconName = keyof typeof Ionicons.glyphMap;
export function Screen({
  children,
  bottomInset = true,
  topInset = false,
  contentStyle,
  keyboardAvoiding = true,
  showDismissPill = true,
}: React.PropsWithChildren<{
  bottomInset?: boolean;
  topInset?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  keyboardAvoiding?: boolean;
  showDismissPill?: boolean;
}>) {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboard();
  const extraBottomPadding = keyboard.isVisible
    ? (Platform.OS === "android"
        ? Math.max(keyboard.keyboardHeight, 140) + 40
        : 90)
    : 36;

  const computedTopPadding = topInset
    ? Math.max(
        insets.top,
        Platform.OS === "ios" ? 48 : (StatusBar.currentHeight || 20),
      )
    : 0;

  const edges: ("bottom" | "left" | "right")[] = ["left", "right"];
  if (bottomInset) edges.push("bottom");

  return (
    <SafeAreaView
      edges={edges}
      style={[
        styles.screen,
        { backgroundColor: c.background, paddingTop: computedTopPadding },
      ]}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 12 : 0}
        enabled={keyboardAvoiding}
      >
        <ScrollView
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentInsetAdjustmentBehavior="never"
          bounces={false}
          overScrollMode="never"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.content,
            contentStyle,
            { paddingBottom: extraBottomPadding },
          ]}
        >
          <MotionView>{children}</MotionView>
        </ScrollView>

        {keyboard.isVisible && showDismissPill ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Hide keyboard"
            onPress={keyboard.dismiss}
            style={styles.floatingKeyboardDismiss}
            hitSlop={8}
          >
            <Ionicons name="chevron-down-circle" size={17} color="white" />
            <Text style={styles.floatingKeyboardDismissText}>Hide Keyboard</Text>
          </Pressable>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
export function Heading({
  title,
  subtitle,
  eyebrow,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
}) {
  return (
    <View style={{ marginBottom: 22 }}>
      {eyebrow ? (
        <Text style={[styles.eyebrow, { color: c.primary }]}>{eyebrow}</Text>
      ) : null}
      <Text accessibilityRole="header" style={[styles.heading, { color: c.ink }]}>
        {title}
      </Text>
      {subtitle ? (
        <Text style={[styles.muted, { color: c.muted }]}>{subtitle}</Text>
      ) : null}
    </View>
  );
}
export function Card({
  children,
  style,
}: React.PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: c.white, borderColor: c.line },
        style,
      ]}
    >
      {children}
    </View>
  );
}
export function Label({
  children,
  style,
}: React.PropsWithChildren<{ style?: StyleProp<TextStyle> }>) {
  return <Text style={[styles.label, { color: c.ink }, style]}>{children}</Text>;
}
export function Muted({
  children,
  style,
}: React.PropsWithChildren<{ style?: StyleProp<TextStyle> }>) {
  return <Text style={[styles.muted, { color: c.muted }, style]}>{children}</Text>;
}
export function IconBadge({
  name,
  tone = "indigo",
  size = 46,
}: {
  name: IconName;
  tone?: "indigo" | "teal" | "amber";
  size?: number;
}) {
  const color =
    tone === "teal" ? c.accent : tone === "amber" ? c.amber : c.primary;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.32,
        backgroundColor:
          tone === "teal"
            ? c.tealSoft
            : tone === "amber"
              ? c.amberSoft
              : c.soft,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons name={name} color={color} size={size * 0.48} />
    </View>
  );
}
export function Button({
  title,
  onPress,
  busy,
  secondary,
  disabled,
  icon,
}: {
  title: string;
  onPress: () => void;
  busy?: boolean;
  secondary?: boolean;
  disabled?: boolean;
  icon?: IconName;
}) {
  return (
    <MotionPressable
      containerStyle={{ marginVertical: 6 }}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!(busy || disabled), busy: !!busy }}
      disabled={busy || disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: secondary ? c.soft : c.primary },
        secondary && styles.secondary,
        (busy || disabled) && { opacity: 0.5 },
        pressed && { opacity: 0.85 },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={secondary ? c.primary : "white"} />
      ) : (
        <>
          <Text style={[styles.buttonText, secondary && { color: c.primary }]}>
            {title}
          </Text>
          {icon ? (
            <Ionicons
              name={icon}
              size={19}
              color={secondary ? c.primary : "white"}
            />
          ) : null}
        </>
      )}
    </MotionPressable>
  );
}
export function FormRow({
  children,
  style,
}: React.PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  return (
    <View style={[{ flexDirection: "row", gap: 10, alignItems: "flex-start" }, style]}>
      {children}
    </View>
  );
}

export function Field({
  label,
  icon,
  trailing,
  hint,
  required,
  hideLabel,
  compact,
  ...props
}: TextInputProps & {
  label?: string;
  icon?: IconName;
  trailing?: React.ReactNode;
  hint?: string;
  required?: boolean;
  hideLabel?: boolean;
  compact?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ marginBottom: hideLabel ? 0 : 10 }}>
      {label && !hideLabel ? (
        <Text style={[styles.fieldLabel, { color: c.ink }]}>
          {label}
          {required ? <Text style={{ color: c.error }}> *</Text> : null}
        </Text>
      ) : null}
      <View
        style={[
          styles.inputWrap,
          compact && { minHeight: 38 },
          { borderColor: c.line, backgroundColor: c.white },
          focused && [styles.inputFocused, { borderColor: c.primary, backgroundColor: c.white }],
          props.editable === false && { backgroundColor: c.soft },
        ]}
      >
        {icon ? (
          <Ionicons
            name={icon}
            size={compact ? 16 : 18}
            color={focused ? c.primary : c.muted}
            style={{ marginLeft: 12 }}
          />
        ) : null}
        <TextInput
          placeholderTextColor={c.muted}
          accessibilityLabel={label || props.placeholder}
          {...props}
          placeholder={
            props.placeholder ??
            (label ? "Enter " + label.toLowerCase() : undefined)
          }
          onFocus={(event) => {
            setFocused(true);
            props.onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            props.onBlur?.(event);
          }}
          style={[
            styles.input,
            compact && { minHeight: 36, paddingVertical: 6, fontSize: 13 },
            { color: c.ink },
            props.multiline && { minHeight: 90, textAlignVertical: "top" },
            props.style,
          ]}
        />
        {trailing ? <View style={{ paddingRight: 8 }}>{trailing}</View> : null}
      </View>
      {hint ? (
        <Text style={[styles.fieldHint, { color: c.muted }]}>{hint}</Text>
      ) : null}
    </View>
  );
}
export function ErrorNotice({ message }: { message: string }) {
  return message ? (
    <View accessibilityRole="alert" style={styles.error}>
      <Ionicons name="alert-circle-outline" size={20} color={c.error} />
      <Text
        style={{
          color: c.error,
          lineHeight: 21,
          fontFamily: fonts.regular,
          flex: 1,
        }}
      >
        {message}
      </Text>
    </View>
  ) : null;
}
export function Loading() {
  return (
    <View
      accessibilityLabel="Loading"
      style={{ padding: 36, alignItems: "center", gap: 12 }}
    >
      <ActivityIndicator size="large" color={c.primary} />
      <Text style={styles.muted}>Just a moment...</Text>
    </View>
  );
}
export function Empty({
  title = "No records found",
  description = "Refresh to check for updates.",
  icon = "file-tray-outline",
}: {
  title?: string;
  description?: string;
  icon?: IconName;
}) {
  return (
    <View style={styles.empty}>
      <IconBadge name={icon} size={64} />
      <Text style={[styles.label, { marginTop: 18, textAlign: "center" }]}>
        {title}
      </Text>
      <Text style={[styles.muted, { textAlign: "center", maxWidth: 285 }]}>
        {description}
      </Text>
    </View>
  );
}
export function RowLink({
  title,
  detail,
  onPress,
  icon = "chevron-forward-outline",
  tone = "indigo",
}: {
  title: string;
  detail?: string;
  onPress: () => void;
  icon?: IconName;
  tone?: "indigo" | "teal" | "amber";
}) {
  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: c.soft },
      ]}
    >
      {icon !== "chevron-forward-outline" ? (
        <IconBadge name={icon} tone={tone} size={43} />
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={[styles.label, { color: c.ink, marginBottom: detail ? 3 : 0 }]}>
          {title}
        </Text>
        {detail ? (
          <Text style={[styles.muted, { color: c.muted, fontSize: 12, lineHeight: 19 }]}>
            {detail}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.muted} />
    </MotionPressable>
  );
}
export function FilterChip({
  title,
  selected,
  onPress,
}: {
  title: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        { backgroundColor: c.white, borderColor: c.line },
        selected && { backgroundColor: c.primary, borderColor: c.primary },
      ]}
    >
      <Text
        style={{
          fontFamily: fonts.medium,
          color: selected ? "white" : c.muted,
          fontSize: 12,
        }}
      >
        {title}
      </Text>
    </MotionPressable>
  );
}
export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.background },
  content: {
    flexGrow: 1,
    padding: 16,
    maxWidth: 940,
    width: "100%",
    alignSelf: "center",
  },
  eyebrow: {
    color: c.accent,
    fontFamily: fonts.semibold,
    fontSize: 10,
    letterSpacing: 1.7,
    marginBottom: 8,
  },
  heading: {
    fontSize: 27,
    lineHeight: 37,
    color: c.ink,
    marginBottom: 7,
    fontFamily: fonts.semibold,
    letterSpacing: -0.65,
  },
  muted: {
    color: c.muted,
    lineHeight: 23,
    fontSize: 13,
    fontFamily: fonts.regular,
  },
  label: {
    color: c.ink,
    fontSize: 13,
    fontFamily: fonts.semibold,
    marginBottom: 5,
  },
  fieldLabel: {
    color: c.ink,
    fontFamily: fonts.medium,
    fontSize: 12,
    marginBottom: 5,
  },
  fieldHint: {
    color: c.muted,
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },
  card: {
    backgroundColor: c.white,
    borderRadius: radius.card,
    padding: 14,
    marginBottom: 10,
    borderColor: c.line,
    borderWidth: 1,
    ...elevation,
  },
  button: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.control,
    backgroundColor: c.primary,
  },
  secondary: { backgroundColor: c.soft },
  buttonText: { color: "white", fontSize: 13.5, fontFamily: fonts.semibold },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FAFBFE",
    borderColor: c.line,
    borderWidth: 1,
    borderRadius: radius.control,
    minHeight: 44,
  },
  inputFocused: { borderColor: c.primary, backgroundColor: c.white },
  input: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: c.ink,
    fontSize: 13.5,
    fontFamily: fonts.regular,
    minHeight: 42,
  },
  error: {
    backgroundColor: "#FFF0F1",
    flexDirection: "row",
    gap: 9,
    padding: 14,
    borderRadius: 13,
    marginVertical: 10,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    paddingVertical: 16,
    borderBottomColor: "#F0F2F7",
    borderBottomWidth: 1,
    borderRadius: 10,
  },
  empty: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 44,
    paddingHorizontal: 24,
  },
  chip: {
    borderWidth: 1,
    borderColor: c.line,
    paddingHorizontal: 16,
    minHeight: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 13,
    backgroundColor: c.white,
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
