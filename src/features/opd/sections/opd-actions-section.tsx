import React, { useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAppTheme } from "../../../core/theme-preferences";
import { colors as baseColors, fonts } from "../../../theme";
import { Button } from "../../../components/ui";
import { DateField } from "../../../components/form-controls";
import { SectionCard, createSectionStyles } from "./opd-section-ui";
import type { OpdAppointmentSlot, OpdPatientInfo, OpdVitalsData } from "../types";

const DNA_REASONS = [
  "Patient did not show up",
  "Patient cancelled last minute",
  "Rescheduled by patient",
  "Unreachable on phone",
  "Other",
];

export function OpdActionsSection({
  patient,
  slot,
  vitals,
  followUpDate,
  clinicianId,
  busy,
  onChangeFollowUpDate,
  onUpdateStatus,
  onFinalComplete,
  onShiftToIpd,
  onNavigateTab,
  onOpenModal,
  onConfirmFollowUp,
}: {
  patient: OpdPatientInfo;
  slot?: OpdAppointmentSlot | null;
  vitals: OpdVitalsData | null;
  followUpDate: string;
  clinicianId: string;
  busy: string;
  onChangeFollowUpDate: (v: string) => void;
  onUpdateStatus: (
    status: "Arrived" | "Being Seen" | "Completed" | "DNA",
    extra?: { dnaReason?: string; dnaNotes?: string },
  ) => void;
  onFinalComplete: () => void;
  onShiftToIpd: () => void;
  onNavigateTab: (tab: "prescription" | "investigation" | "charge" | "clinical" | "notes") => void;
  onOpenModal: (
    modal:
      | "vitals"
      | "stats"
      | "edit"
      | "account"
      | "package"
      | "docs"
      | "note"
      | "declaration"
      | "barcode",
  ) => void;
  onConfirmFollowUp: () => void;
}) {
  const { colors: c, isDark } = useAppTheme();
  const s = useMemo(() => createStyles(c, isDark), [c, isDark]);
  const sec = useMemo(() => createSectionStyles(c, isDark), [c, isDark]);

  // DNA Reason & Notes Modal state (1:1 Web #dnaModal)
  const [dnaOpen, setDnaOpen] = useState(false);
  const [dnaReason, setDnaReason] = useState(DNA_REASONS[0]);
  const [dnaNotes, setDnaNotes] = useState("");

  const isCompleted = slot?.status === "Completed";
  const isArrived = slot?.status === "Arrived";
  const isBeingSeen = slot?.status === "Being Seen";
  const dnaDisabled = isCompleted || isArrived || isBeingSeen;

  return (
    <>
      {/* Live Status & Payment Banner */}
      {slot ? (
        <View style={s.statusBanner}>
          <View style={{ flex: 1 }}>
            <Text style={s.statusBannerEyebrow}>CURRENT SESSION STATUS</Text>
            <Text style={s.statusBannerValue}>
              {slot.status || "Booked"} • {slot.paymentStatus === 1 ? "Paid" : "Unpaid"}
            </Text>
          </View>
          {slot.sequenceNumber ? (
            <View style={s.tokenBadge}>
              <Text style={s.tokenBadgeText}>Token #{slot.sequenceNumber}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Clean Status Workflow List (Other actions moved to Open a Section menu) */}
      <SectionCard icon="git-branch-outline" title="Appointment Status Workflow">
        <View style={s.statusList}>
          <Pressable
            onPress={() => onUpdateStatus("Arrived")}
            style={({ pressed }) => [
              s.statusRow,
              isArrived && s.statusRowActive,
              pressed && { opacity: 0.78 },
            ]}
          >
            <View style={[s.statusIconBox, { backgroundColor: isDark ? "rgba(217,119,6,0.18)" : "#FEF3C7" }]}>
              <Ionicons name="walk-outline" size={18} color="#D97706" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.statusRowTitle}>Patient has Arrived</Text>
              <Text style={s.statusRowSub}>Check in patient to waiting queue</Text>
            </View>
            <Ionicons
              name={isArrived ? "checkmark-circle" : "chevron-forward"}
              size={18}
              color={isArrived ? "#16A34A" : c.muted}
            />
          </Pressable>

          <Pressable
            onPress={() => onUpdateStatus("Being Seen")}
            style={({ pressed }) => [
              s.statusRow,
              isBeingSeen && s.statusRowActive,
              pressed && { opacity: 0.78 },
            ]}
          >
            <View style={[s.statusIconBox, { backgroundColor: isDark ? "rgba(37,99,235,0.18)" : "#DBEAFE" }]}>
              <Ionicons name="eye-outline" size={18} color="#2563EB" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.statusRowTitle}>Client is Being Seen</Text>
              <Text style={s.statusRowSub}>Patient currently inside consultation</Text>
            </View>
            <Ionicons
              name={isBeingSeen ? "checkmark-circle" : "chevron-forward"}
              size={18}
              color={isBeingSeen ? "#16A34A" : c.muted}
            />
          </Pressable>

          <Pressable
            onPress={() => onUpdateStatus("Completed")}
            disabled={isCompleted}
            style={({ pressed }) => [
              s.statusRow,
              isCompleted && s.statusRowDisabled,
              pressed && !isCompleted && { opacity: 0.78 },
            ]}
          >
            <View style={[s.statusIconBox, { backgroundColor: isDark ? "rgba(5,150,105,0.18)" : "#D1FAE5" }]}>
              <Ionicons name="checkmark-circle-outline" size={18} color="#059669" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.statusRowTitle}>Complete Session</Text>
              <Text style={s.statusRowSub}>
                {isCompleted ? "Already marked Completed" : "Finish consultation session"}
              </Text>
            </View>
            <Ionicons
              name={isCompleted ? "checkmark-circle" : "chevron-forward"}
              size={18}
              color={isCompleted ? "#16A34A" : c.muted}
            />
          </Pressable>

          {isCompleted && slot?.paymentStatus === 1 ? (
            <Pressable
              onPress={onFinalComplete}
              style={({ pressed }) => [s.statusRow, pressed && { opacity: 0.78 }]}
            >
              <View style={[s.statusIconBox, { backgroundColor: isDark ? "rgba(13,148,136,0.18)" : "#CCFBF1" }]}>
                <Ionicons name="checkmark-done-circle-outline" size={18} color={c.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.statusRowTitle}>Final Complete</Text>
                <Text style={s.statusRowSub}>Close paid appointment completely</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.muted} />
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => {
              setDnaReason(DNA_REASONS[0]);
              setDnaNotes("");
              setDnaOpen(true);
            }}
            disabled={dnaDisabled}
            style={({ pressed }) => [
              s.statusRow,
              dnaDisabled && s.statusRowDisabled,
              pressed && !dnaDisabled && { opacity: 0.78 },
            ]}
          >
            <View style={[s.statusIconBox, { backgroundColor: isDark ? "rgba(220,38,38,0.18)" : "#FEE2E2" }]}>
              <Ionicons name="close-circle-outline" size={18} color="#DC2626" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.statusRowTitle}>Client did Not Attend (DNA)</Text>
              <Text style={s.statusRowSub}>Record reason & mark patient absent</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.muted} />
          </Pressable>

          <Pressable
            onPress={onShiftToIpd}
            style={({ pressed }) => [s.statusRow, pressed && { opacity: 0.78 }]}
          >
            <View style={[s.statusIconBox, { backgroundColor: isDark ? "rgba(124,58,237,0.18)" : "#F3E8FF" }]}>
              <Ionicons name="bed-outline" size={18} color="#7C3AED" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.statusRowTitle}>Shift to IPD</Text>
              <Text style={s.statusRowSub}>Admit patient directly to IPD ward</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.muted} />
          </Pressable>
        </View>
      </SectionCard>

      {/* Vitals Snapshot */}
      <SectionCard icon="pulse-outline" title="Vitals Snapshot">
        {vitals ? (
          <View style={sec.statGrid}>
            <View style={sec.stat}>
              <Text style={sec.statLabel}>Blood Pressure</Text>
              <Text style={sec.statValue}>
                {[vitals.sysBp, vitals.diaBp].filter(Boolean).join("/") || "—"}
              </Text>
            </View>
            <View style={sec.stat}>
              <Text style={sec.statLabel}>Pulse Rate</Text>
              <Text style={sec.statValue}>{vitals.pulse ? `${vitals.pulse} bpm` : "—"}</Text>
            </View>
            <View style={sec.stat}>
              <Text style={sec.statLabel}>SpO2 Level</Text>
              <Text style={sec.statValue}>{vitals.spo2 ? `${vitals.spo2}%` : "—"}</Text>
            </View>
            <View style={sec.stat}>
              <Text style={sec.statLabel}>Temperature</Text>
              <Text style={sec.statValue}>
                {vitals.temperature ? `${vitals.temperature} °F` : "—"}
              </Text>
            </View>
            <View style={sec.stat}>
              <Text style={sec.statLabel}>RBS / Sugar</Text>
              <Text style={sec.statValue}>{vitals.rbs ? `${vitals.rbs} mg/dL` : "—"}</Text>
            </View>
            <View style={sec.stat}>
              <Text style={sec.statLabel}>Weight / BMI</Text>
              <Text style={sec.statValue}>
                {vitals.weight ? `${vitals.weight} kg` : "—"}
                {vitals.bmi ? ` (${vitals.bmi})` : ""}
              </Text>
            </View>
          </View>
        ) : (
          <Text style={sec.help}>No vitals recorded for {patient.name} yet.</Text>
        )}

        <View style={sec.btnRow}>
          <Pressable
            onPress={() => onOpenModal("vitals")}
            style={[sec.btnPill, { backgroundColor: c.primary }]}
          >
            <Ionicons name="fitness-outline" size={15} color="#FFFFFF" />
            <Text style={sec.btnPillTextWhite}>Record Vitals</Text>
          </Pressable>
          <Pressable
            onPress={() => onOpenModal("stats")}
            style={[sec.btnPill, { backgroundColor: c.soft }]}
          >
            <Ionicons name="stats-chart-outline" size={15} color={c.ink} />
            <Text style={[sec.btnPillText, { color: c.ink }]}>Vitals History</Text>
          </Pressable>
        </View>
      </SectionCard>

      {/* Follow-up Booking */}
      <SectionCard icon="calendar-outline" title="Book Follow-up Appointment">
        <View style={sec.chipsRow}>
          {[
            { label: "+3 Days", days: 3 },
            { label: "+7 Days", days: 7 },
            { label: "+15 Days", days: 15 },
            { label: "+30 Days", days: 30 },
          ].map((preset) => {
            const target = new Date();
            target.setDate(target.getDate() + preset.days);
            const iso = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, "0")}-${String(
              target.getDate(),
            ).padStart(2, "0")}`;
            const active = followUpDate === iso;
            return (
              <Pressable
                key={preset.days}
                onPress={() => onChangeFollowUpDate(iso)}
                style={[sec.chip, active && sec.chipActive]}
              >
                <Text style={[sec.chipText, active && sec.chipTextActive]}>{preset.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <DateField
          label="Follow-up Date"
          value={followUpDate}
          onChange={onChangeFollowUpDate}
          hint="Select date for next follow-up consultation"
        />
        <Button
          title="Confirm Follow-up"
          busy={busy === "followup"}
          disabled={!followUpDate || !clinicianId}
          icon="calendar-outline"
          onPress={onConfirmFollowUp}
        />
      </SectionCard>

      {/* DNA Reason & Notes Modal (1:1 Web #dnaModal) */}
      <Modal
        visible={dnaOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDnaOpen(false)}
      >
        <KeyboardAvoidingView
          style={s.dnaOverlay}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setDnaOpen(false)} />
          <View style={s.dnaCard}>
            <View style={s.dnaHeader}>
              <Text style={s.dnaTitle}>Client did Not Attend (DNA)</Text>
              <Pressable onPress={() => setDnaOpen(false)} style={s.dnaClose}>
                <Ionicons name="close" size={18} color={c.muted} />
              </Pressable>
            </View>
            <View style={{ padding: 14, gap: 12 }}>
              <View style={{ gap: 6 }}>
                <Text style={s.dnaLabel}>Reason</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {DNA_REASONS.map((r) => {
                    const active = dnaReason === r;
                    return (
                      <Pressable
                        key={r}
                        onPress={() => setDnaReason(r)}
                        style={[
                          s.dnaChip,
                          active && { backgroundColor: c.primary, borderColor: c.primary },
                        ]}
                      >
                        <Text style={[s.dnaChipText, active && { color: "#FFFFFF" }]}>{r}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
              <View style={{ gap: 4 }}>
                <Text style={s.dnaLabel}>DNA Notes</Text>
                <TextInput
                  style={s.dnaInput}
                  value={dnaNotes}
                  onChangeText={setDnaNotes}
                  placeholder="Optional remarks..."
                  placeholderTextColor={c.muted}
                  multiline
                />
              </View>
              <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
                <Pressable onPress={() => setDnaOpen(false)} style={s.dnaCancelBtn}>
                  <Text style={s.dnaCancelText}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setDnaOpen(false);
                    onUpdateStatus("DNA", { dnaReason, dnaNotes: dnaNotes.trim() });
                  }}
                  style={s.dnaSubmitBtn}
                >
                  <Text style={s.dnaSubmitText}>Mark DNA</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

function createStyles(c: typeof baseColors, isDark: boolean) {
  return StyleSheet.create({
    statusBanner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      backgroundColor: c.white,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 11,
      borderWidth: 1,
      borderColor: c.line,
      marginBottom: 12,
    },
    statusBannerEyebrow: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: c.muted,
      letterSpacing: 0.6,
    },
    statusBannerValue: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: c.ink,
      marginTop: 2,
    },
    tokenBadge: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 10,
      backgroundColor: isDark ? "rgba(13,148,136,0.22)" : c.soft,
    },
    tokenBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: c.primary,
    },
    statusList: {
      gap: 8,
    },
    statusRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 12,
      paddingVertical: 11,
      borderRadius: 12,
      backgroundColor: c.background,
      borderWidth: 1,
      borderColor: c.line,
    },
    statusRowActive: {
      borderColor: "#16A34A",
      backgroundColor: isDark ? "rgba(22,163,74,0.1)" : "#F0FDF4",
    },
    statusRowDisabled: {
      opacity: 0.45,
    },
    statusIconBox: {
      width: 36,
      height: 36,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
    },
    statusRowTitle: {
      fontFamily: fonts.semibold,
      fontSize: 13.5,
      color: c.ink,
    },
    statusRowSub: {
      fontFamily: fonts.regular,
      fontSize: 11.5,
      color: c.muted,
      marginTop: 1,
    },
    dnaOverlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.55)",
      justifyContent: "center",
      alignItems: "center",
      padding: 16,
    },
    dnaCard: {
      width: "96%",
      maxWidth: 440,
      backgroundColor: c.white,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.line,
      overflow: "hidden",
    },
    dnaHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: c.line,
      backgroundColor: c.soft,
    },
    dnaTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: c.ink,
    },
    dnaClose: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: "center",
      justifyContent: "center",
    },
    dnaLabel: {
      fontFamily: fonts.semibold,
      fontSize: 12,
      color: c.ink,
    },
    dnaChip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.line,
      backgroundColor: c.background,
    },
    dnaChipText: {
      fontFamily: fonts.medium,
      fontSize: 11.5,
      color: c.ink,
    },
    dnaInput: {
      minHeight: 72,
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: 10,
      paddingHorizontal: 10,
      paddingVertical: 8,
      textAlignVertical: "top",
      fontFamily: fonts.regular,
      fontSize: 13,
      color: c.ink,
      backgroundColor: c.background,
    },
    dnaCancelBtn: {
      flex: 1,
      height: 42,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: c.line,
      alignItems: "center",
      justifyContent: "center",
    },
    dnaCancelText: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: c.ink,
    },
    dnaSubmitBtn: {
      flex: 1,
      height: 42,
      borderRadius: 10,
      backgroundColor: "#DC2626",
      alignItems: "center",
      justifyContent: "center",
    },
    dnaSubmitText: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: "#FFFFFF",
    },
  });
}
