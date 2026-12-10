import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAppTheme } from "../../../core/theme-preferences";
import { colors as baseColors, fonts } from "../../../theme";

export function SectionCard({
  icon,
  title,
  badge,
  children,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  badge?: number;
  children: React.ReactNode;
}) {
  const { colors: c, isDark } = useAppTheme();
  const s = useMemo(() => createSectionStyles(c, isDark), [c, isDark]);
  return (
    <View style={s.card}>
      <View style={s.cardHead}>
        <Ionicons name={icon} size={18} color={c.primary} />
        <Text style={[s.cardHeadTitle, { flex: 1 }]}>{title}</Text>
        {typeof badge === "number" ? (
          <View style={s.badgePill}>
            <Text style={s.badgePillText}>{badge}</Text>
          </View>
        ) : null}
      </View>
      <View style={s.cardBody}>{children}</View>
    </View>
  );
}

export function OverviewRow({
  icon,
  label,
  value,
  isLast = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  isLast?: boolean;
}) {
  const { colors: c, isDark } = useAppTheme();
  const s = useMemo(() => createSectionStyles(c, isDark), [c, isDark]);
  return (
    <View style={[s.overviewRow, isLast && s.overviewRowLast]}>
      <View style={s.overviewLabelWrap}>
        <Ionicons name={icon} size={15} color={c.primary} style={{ marginRight: 8 }} />
        <Text style={s.overviewLabel}>{label}</Text>
      </View>
      <Text selectable style={s.overviewVal}>
        {value || "—"}
      </Text>
    </View>
  );
}

export function createSectionStyles(c: typeof baseColors, isDark: boolean) {
  return StyleSheet.create({
    card: {
      backgroundColor: c.white,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: c.line,
      marginBottom: 14,
      gap: 10,
    },
    cardHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    cardHeadTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: c.ink,
    },
    cardBody: {
      gap: 10,
    },
    overviewRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: c.line,
      gap: 12,
    },
    overviewRowLast: {
      borderBottomWidth: 0,
    },
    overviewLabelWrap: {
      flexDirection: "row",
      alignItems: "center",
    },
    overviewLabel: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: c.muted,
    },
    overviewVal: {
      flex: 1,
      textAlign: "right",
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: c.ink,
    },
    help: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: c.muted,
      lineHeight: 18,
    },
    chipsRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    chip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderRadius: 16,
      backgroundColor: isDark ? "rgba(255,255,255,0.04)" : c.background,
      borderWidth: 1,
      borderColor: c.line,
    },
    chipActive: {
      backgroundColor: c.primary,
      borderColor: c.primary,
    },
    chipText: {
      fontFamily: fonts.medium,
      fontSize: 12,
      color: c.ink,
    },
    chipTextActive: {
      color: "#FFFFFF",
    },
    row2: {
      flexDirection: "row",
      gap: 10,
    },
    presetWrap: {
      gap: 6,
    },
    presetLabel: {
      fontFamily: fonts.medium,
      fontSize: 12,
      color: c.muted,
    },
    itemRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      padding: 12,
      borderRadius: 12,
      backgroundColor: c.background,
      borderWidth: 1,
      borderColor: c.line,
    },
    itemTitle: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: c.ink,
    },
    itemSub: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: c.muted,
      marginTop: 2,
    },
    deleteBtn: {
      padding: 8,
    },
    totalRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingVertical: 12,
      borderTopWidth: 2,
      borderColor: c.line,
      marginTop: 4,
    },
    totalLabel: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: c.ink,
    },
    totalAmount: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: c.primary,
    },
    statGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    pair: {
      flexDirection: "row",
      gap: 10,
    },
    badgePill: {
      minWidth: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: c.soft,
      paddingHorizontal: 8,
      alignItems: "center",
      justifyContent: "center",
    },
    badgePillText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: c.primary,
    },
    stat: {
      width: "48%",
      backgroundColor: c.background,
      borderRadius: 12,
      padding: 10,
      borderWidth: 1,
      borderColor: c.line,
    },
    statLabel: {
      fontFamily: fonts.medium,
      fontSize: 11,
      color: c.muted,
    },
    statValue: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: c.ink,
      marginTop: 2,
    },
    btnRow: {
      flexDirection: "row",
      gap: 10,
      marginTop: 4,
    },
    btnPill: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      height: 42,
      borderRadius: 12,
    },
    btnPillText: {
      fontFamily: fonts.semibold,
      fontSize: 13,
    },
    btnPillTextWhite: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: "#FFFFFF",
    },
    bmiBox: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      padding: 10,
      borderRadius: 10,
      backgroundColor: c.soft,
    },
    bmiLabel: {
      fontFamily: fonts.semibold,
      fontSize: 12,
      color: c.primary,
    },
    bmiValue: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: c.primary,
    },
  });
}
