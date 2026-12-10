/* These effects synchronize server-backed form state when a modal or appointment changes. */
/* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { fonts, type AppThemeName, type colors as ThemeColors } from "../../theme";
import { useAppTheme } from "../../core/theme-preferences";
import { ErrorNotice, Muted } from "../../components/ui";
import { loadOpdVitalsHistory } from "../../services/opd";
import type { OpdPatientInfo, OpdVitalsData } from "./types";

export function OpdVitalsStatisticsModal({
  visible,
  patient,
  onClose,
}: {
  visible: boolean;
  patient: OpdPatientInfo | null;
  onClose: () => void;
}) {
  const { colors: c, isDark, theme } = useAppTheme();
  const s = useMemo(() => createStatsStyles(c, isDark, theme), [c, isDark, theme]);

  const [rows, setRows] = useState<OpdVitalsData[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!visible || !patient) return;
    let active = true;
    setBusy(true);
    setError("");
    loadOpdVitalsHistory(patient.patientId)
      .then((data) => {
        if (active) setRows(data);
      })
      .catch((e: any) => {
        if (active) setError(e?.message || "Unable to load the vitals report.");
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [visible, patient?.patientId]);

  const latest = rows[0];
  const value = (v: unknown) => String(v ?? "").trim() || "N/A";

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={s.page}>
        <View style={s.header}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>OPD Vitals Report</Text>
            <Text style={s.subtitle}>
              {patient?.name || "Patient"} — UHID {patient?.uhid || "N/A"}
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            style={s.close}
            accessibilityLabel="Close vitals report"
          >
            <Ionicons name="close" size={21} color={c.ink} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={s.body}>
          <ErrorNotice message={error} />
          {busy ? (
            <View style={s.loading}>
              <ActivityIndicator color={c.primary} />
              <Text style={s.muted}>Loading complete vitals history...</Text>
            </View>
          ) : null}
          {!busy && !error && !rows.length ? (
            <Muted>No OPD vitals have been recorded for this patient yet.</Muted>
          ) : null}
          {latest ? (
            <View style={s.latest}>
              <Text style={s.sectionTitle}>Latest reading</Text>
              <View style={s.grid}>
                {[
                  ["Temperature", latest.temperature],
                  [
                    "BP",
                    [latest.sysBp, latest.diaBp].filter(Boolean).join("/"),
                  ],
                  ["Pulse", latest.pulse],
                  ["SpO2", latest.spo2],
                  ["RBS", latest.rbs],
                  ["Weight", latest.weight],
                  ["BMI", latest.bmi],
                  ["Recorded", latest.dateTime],
                ].map(([label, val]) => (
                  <View key={String(label)} style={s.metric}>
                    <Text style={s.label}>{label}</Text>
                    <Text style={s.metricValue}>{value(val)}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
          {rows.length > 1 ? (
            <View style={s.history}>
              <Text style={s.sectionTitle}>History</Text>
              <View style={s.tableHead}>
                <Text style={[s.tableCell, s.headCell]}>Date / time</Text>
                <Text style={[s.tableCell, s.headCell]}>BP</Text>
                <Text style={[s.tableCell, s.headCell]}>Pulse</Text>
                <Text style={[s.tableCell, s.headCell]}>SpO2</Text>
                <Text style={[s.tableCell, s.headCell]}>Temp</Text>
              </View>
              {rows.map((row, index) => (
                <View key={String(row.id || index)} style={s.tableRow}>
                  <Text style={s.tableCell}>{value(row.dateTime)}</Text>
                  <Text style={s.tableCell}>
                    {value([row.sysBp, row.diaBp].filter(Boolean).join("/"))}
                  </Text>
                  <Text style={s.tableCell}>{value(row.pulse)}</Text>
                  <Text style={s.tableCell}>{value(row.spo2)}</Text>
                  <Text style={s.tableCell}>{value(row.temperature)}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

function createStatsStyles(
  c: typeof ThemeColors,
  isDark: boolean,
  _theme: AppThemeName,
) {
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: c.background },
    header: {
      paddingTop: Platform.OS === "ios" ? 58 : 24,
      paddingHorizontal: 18,
      paddingBottom: 14,
      backgroundColor: c.white,
      borderBottomWidth: 1,
      borderColor: c.line,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    title: { fontFamily: fonts.bold, fontSize: 19, color: c.ink },
    subtitle: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: c.muted,
      marginTop: 3,
    },
    close: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: c.soft,
      alignItems: "center",
      justifyContent: "center",
    },
    body: { padding: 16, paddingBottom: 40 },
    loading: { padding: 22, alignItems: "center", gap: 8 },
    muted: { fontFamily: fonts.regular, color: c.muted, fontSize: 13 },
    latest: {
      backgroundColor: c.white,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.line,
      padding: 15,
      marginBottom: 12,
    },
    history: {
      backgroundColor: c.white,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.line,
      padding: 15,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: c.ink,
      marginBottom: 12,
    },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    metric: {
      width: "48%",
      minHeight: 60,
      padding: 10,
      borderRadius: 12,
      backgroundColor: c.soft,
    },
    label: { fontFamily: fonts.medium, fontSize: 11, color: c.muted },
    metricValue: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: c.ink,
      marginTop: 4,
    },
    tableHead: {
      flexDirection: "row",
      backgroundColor: c.soft,
      borderRadius: 8,
      paddingVertical: 9,
    },
    tableRow: {
      flexDirection: "row",
      borderBottomWidth: 1,
      borderColor: isDark ? c.line : "#F1F5F9",
      paddingVertical: 10,
    },
    tableCell: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 10,
      color: c.ink,
      paddingHorizontal: 3,
    },
    headCell: { fontFamily: fonts.semibold, color: c.muted },
  });
}
