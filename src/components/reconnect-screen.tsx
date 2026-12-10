import React, { useState } from "react";
import {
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
import { Button, IconBadge, type IconName } from "./ui";
import { MotionView } from "./motion";
import { useAppTheme } from "../core/theme-preferences";
import { colors as c, elevation, fonts, radius } from "../theme";

type SessionErrorKind = "session" | "network" | "server";

type ErrorCopy = {
  kind: SessionErrorKind;
  eyebrow: string;
  title: string;
  subtitle: string;
  friendlyMessage: string;
  icon: IconName;
  tone: "indigo" | "teal" | "amber";
  primaryAction: "retry" | "logout";
  primaryLabel: string;
  primaryIcon: IconName;
  secondaryLabel: string;
  secondaryIcon: IconName;
};

export function describeSessionError(rawError: string): ErrorCopy {
  const normalized = rawError.trim();

  if (
    /jwt|token|unauthori|forbidden|401|403|session|expired|incomplete refresh|cannot be null/i.test(
      normalized,
    )
  ) {
    return {
      kind: "session",
      eyebrow: "SESSION EXPIRED",
      title: "Please sign in again",
      subtitle:
        "Your login session is no longer active. Sign in again to continue safely.",
      friendlyMessage:
        "Your saved credentials could not be refreshed automatically. Signing in again will restore your access.",
      icon: "key-outline",
      tone: "amber",
      primaryAction: "logout",
      primaryLabel: "Sign in again",
      primaryIcon: "log-in-outline",
      secondaryLabel: "Try reconnecting",
      secondaryIcon: "refresh-outline",
    };
  }

  if (
    /network|internet|offline|timeout|timed out|abort|failed to fetch|unable to connect|econn|enotfound/i.test(
      normalized,
    )
  ) {
    return {
      kind: "network",
      eyebrow: "CONNECTION ISSUE",
      title: "Unable to reach server",
      subtitle:
        "Your saved sign-in is kept safely on this device while we wait for a connection.",
      friendlyMessage:
        "Check your Wi-Fi or mobile data connection, then tap Retry connection.",
      icon: "cloud-offline-outline",
      tone: "teal",
      primaryAction: "retry",
      primaryLabel: "Retry connection",
      primaryIcon: "refresh-outline",
      secondaryLabel: "Sign out",
      secondaryIcon: "log-out-outline",
    };
  }

  return {
    kind: "server",
    eyebrow: "TEMPORARY ISSUE",
    title: "Reconnect to continue",
    subtitle:
      "Your saved sign-in is kept safely while the server is unavailable.",
    friendlyMessage:
      "We could not verify your session with the server right now. Please try again in a moment.",
    icon: "alert-circle-outline",
    tone: "indigo",
    primaryAction: "retry",
    primaryLabel: "Retry connection",
    primaryIcon: "refresh-outline",
    secondaryLabel: "Sign out",
    secondaryIcon: "log-out-outline",
  };
}

export function ReconnectScreen({
  error,
  onRetry,
  onLogout,
}: {
  error: string;
  onRetry: () => Promise<void>;
  onLogout: () => Promise<void>;
}) {
  const { width, height } = useWindowDimensions();
  const { isDark } = useAppTheme();
  const [busyAction, setBusyAction] = useState<"retry" | "logout" | null>(null);
  const [showDetails, setShowDetails] = useState(false);

  const wide = width >= 600;
  const compact = height < 680;
  const copy = describeSessionError(error);

  const handleAction = async (action: "retry" | "logout") => {
    if (busyAction) return;
    setBusyAction(action);
    try {
      if (action === "retry") {
        await onRetry();
      } else {
        await onLogout();
      }
    } catch {
      // Errors are surfaced through AuthProvider state or safely ignored on logout.
    } finally {
      setBusyAction(null);
    }
  };

  const noticeBg =
    copy.kind === "session"
      ? isDark
        ? "rgba(251, 191, 36, 0.14)"
        : c.amberSoft
      : copy.kind === "network"
        ? isDark
          ? "rgba(56, 189, 248, 0.12)"
          : c.tealSoft
        : isDark
          ? "rgba(248, 113, 113, 0.14)"
          : "#FFF0F1";

  const noticeBorder =
    copy.kind === "session"
      ? isDark
        ? "rgba(251, 191, 36, 0.35)"
        : "#FDE68A"
      : copy.kind === "network"
        ? isDark
          ? "rgba(56, 189, 248, 0.3)"
          : "#BCE3DF"
        : isDark
          ? "rgba(248, 113, 113, 0.35)"
          : "#FECDD3";

  const noticeColor =
    copy.kind === "session"
      ? c.amber
      : copy.kind === "network"
        ? c.accent
        : c.error;

  const secondaryAction = copy.primaryAction === "retry" ? "logout" : "retry";

  return (
    <SafeAreaView
      edges={["top", "bottom", "left", "right"]}
      style={[s.safe, { backgroundColor: c.background }]}
    >
      <ScrollView
        style={s.scroll}
        bounces={false}
        overScrollMode="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          s.scrollContent,
          {
            paddingHorizontal: wide ? 32 : 20,
            paddingVertical: compact ? 16 : 28,
          },
        ]}
      >
        <MotionView
          style={[
            s.card,
            {
              backgroundColor: c.white,
              borderColor: c.line,
              padding: compact ? 20 : wide ? 32 : 24,
            },
          ]}
        >
          <View style={s.header}>
            <IconBadge
              name={copy.icon}
              tone={copy.tone}
              size={compact ? 50 : 56}
            />
            <Text style={[s.eyebrow, { color: c.primary }]}>
              {copy.eyebrow}
            </Text>
            <Text
              accessibilityRole="header"
              style={[
                s.title,
                { color: c.ink },
                compact && { fontSize: 22, lineHeight: 29 },
              ]}
            >
              {copy.title}
            </Text>
            <Text style={[s.subtitle, { color: c.muted }]}>
              {copy.subtitle}
            </Text>
          </View>

          <View
            style={[
              s.notice,
              {
                backgroundColor: noticeBg,
                borderColor: noticeBorder,
              },
            ]}
          >
            <Ionicons
              name="information-circle-outline"
              size={19}
              color={noticeColor}
              style={{ marginTop: 1 }}
            />
            <Text style={[s.noticeText, { color: noticeColor }]}>
              {copy.friendlyMessage}
            </Text>
          </View>

          <View style={s.actions}>
            <Button
              title={copy.primaryLabel}
              icon={copy.primaryIcon}
              busy={busyAction === copy.primaryAction}
              disabled={busyAction !== null}
              onPress={() => {
                void handleAction(copy.primaryAction);
              }}
            />
            <Button
              title={copy.secondaryLabel}
              icon={copy.secondaryIcon}
              secondary
              busy={busyAction === secondaryAction}
              disabled={busyAction !== null}
              onPress={() => {
                void handleAction(secondaryAction);
              }}
            />
          </View>

          {/* {error.trim() ? (
            <View style={[s.detailsWrap, { borderTopColor: c.line }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  showDetails
                    ? "Hide technical details"
                    : "Show technical details"
                }
                onPress={() => setShowDetails((prev) => !prev)}
                hitSlop={8}
                style={s.detailsToggle}
              >
                <Text style={[s.detailsToggleText, { color: c.muted }]}>
                  {showDetails
                    ? "Hide technical details"
                    : "Show technical details"}
                </Text>
                <Ionicons
                  name={showDetails ? "chevron-up" : "chevron-down"}
                  size={15}
                  color={c.muted}
                />
              </Pressable>
              {showDetails ? (
                <View
                  style={[
                    s.detailsBox,
                    {
                      backgroundColor: c.background,
                      borderColor: c.line,
                    },
                  ]}
                >
                  <Text
                    selectable
                    style={[s.detailsCode, { color: c.muted }]}
                  >
                    {error}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null} */}
        </MotionView>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  card: {
    width: "100%",
    maxWidth: 440,
    borderRadius: radius.card,
    borderWidth: 1,
    ...elevation,
    ...(Platform.OS === "ios"
      ? { shadowOpacity: 0.08, shadowRadius: 18 }
      : { elevation: 3 }),
  },
  header: {
    alignItems: "center",
    marginBottom: 18,
  },
  eyebrow: {
    fontFamily: fonts.semibold,
    fontSize: 10.5,
    letterSpacing: 1.6,
    marginTop: 14,
    marginBottom: 6,
  },
  title: {
    fontFamily: fonts.semibold,
    fontSize: 24,
    lineHeight: 32,
    letterSpacing: -0.5,
    textAlign: "center",
    marginBottom: 8,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: "center",
    maxWidth: 340,
  },
  notice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 18,
  },
  noticeText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 19,
  },
  actions: {
    gap: 2,
  },
  detailsWrap: {
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
  },
  detailsToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 4,
  },
  detailsToggleText: {
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  detailsBox: {
    marginTop: 10,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  detailsCode: {
    fontFamily: Platform.select({
      ios: "Menlo",
      android: "monospace",
      default: "monospace",
    }),
    fontSize: 11.5,
    lineHeight: 17,
  },
});
