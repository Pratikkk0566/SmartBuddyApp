import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAppTheme } from "../../../core/theme-preferences";
import { fonts, type AppThemeName, colors as baseColors } from "../../../theme";
import { Button } from "../../../components/ui";
import { OverviewRow } from "./opd-section-ui";
import type { OpdAppointmentSlot, OpdPatientInfo, OpdVitalsData } from "../types";

export function OpdOverviewSection({
  patient,
  slot,
  vitals,
  onOpenActions,
  onEditPatient,
  onOpenBarcode,
  onOpenVitals,
  onOpenVitalsStats,
}: {
  patient: OpdPatientInfo;
  slot?: OpdAppointmentSlot | null;
  vitals?: OpdVitalsData | null;
  onOpenActions: () => void;
  onEditPatient?: () => void;
  onOpenBarcode?: () => void;
  onOpenVitals?: () => void;
  onOpenVitalsStats?: () => void;
}) {
  const { colors: c, isDark } = useAppTheme();
  const s = useMemo(() => createStyles(c, isDark), [c, isDark]);

  const hasVitals = Boolean(
    vitals &&
      (vitals.sysBp ||
        vitals.diaBp ||
        vitals.pulse ||
        vitals.temperature ||
        vitals.spo2 ||
        vitals.weight ||
        vitals.bmi),
  );

  return (
    <>
      {/* Quick Patient Tools — Clean 2x2 Responsive Grid for iOS & Android */}
      <View style={s.quickToolsGrid}>
        {onEditPatient ? (
          <Pressable
            onPress={onEditPatient}
            style={({ pressed }) => [s.quickToolCard, pressed && s.cardPressed]}
          >
            <View style={[s.quickToolIconBox, { backgroundColor: isDark ? "rgba(13,148,136,0.18)" : "#E6F4F1" }]}>
              <Ionicons name="create-outline" size={17} color={c.primary} />
            </View>
            <Text style={s.quickToolText} numberOfLines={1}>Edit Patient</Text>
          </Pressable>
        ) : null}
        {onOpenBarcode ? (
          <Pressable
            onPress={onOpenBarcode}
            style={({ pressed }) => [s.quickToolCard, pressed && s.cardPressed]}
          >
            <View style={[s.quickToolIconBox, { backgroundColor: isDark ? "rgba(37,99,235,0.18)" : "#EFF6FF" }]}>
              <Ionicons name="barcode-outline" size={17} color="#2563EB" />
            </View>
            <Text style={s.quickToolText} numberOfLines={1}>Barcode</Text>
          </Pressable>
        ) : null}
        {onOpenVitals ? (
          <Pressable
            onPress={onOpenVitals}
            style={({ pressed }) => [s.quickToolCard, pressed && s.cardPressed]}
          >
            <View style={[s.quickToolIconBox, { backgroundColor: isDark ? "rgba(220,38,38,0.18)" : "#FEF2F2" }]}>
              <Ionicons name="pulse-outline" size={17} color="#DC2626" />
            </View>
            <Text style={s.quickToolText} numberOfLines={1}>Vitals</Text>
          </Pressable>
        ) : null}
        {onOpenVitalsStats ? (
          <Pressable
            onPress={onOpenVitalsStats}
            style={({ pressed }) => [s.quickToolCard, pressed && s.cardPressed]}
          >
            <View style={[s.quickToolIconBox, { backgroundColor: isDark ? "rgba(124,58,237,0.18)" : "#F5F3FF" }]}>
              <Ionicons name="stats-chart-outline" size={17} color="#7C3AED" />
            </View>
            <Text style={s.quickToolText} numberOfLines={1}>Vitals Stats</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={s.overviewCard}>
        <View style={s.cardHead}>
          <Ionicons name="person-circle-outline" size={19} color={c.primary} />
          <Text style={s.cardHeadTitle}>Personal & Contact Details</Text>
        </View>

        <OverviewRow icon="call-outline" label="Contact number" value={patient.contactNumber || "—"} />
        <OverviewRow
          icon="male-female-outline"
          label="Gender / Age"
          value={`${patient.gender} (${patient.age})`}
        />
        <OverviewRow icon="location-outline" label="Address" value={patient.address || "—"} />
        <OverviewRow
          icon="card-outline"
          label="Payment category"
          value={patient.thirdPartyCompanyName || patient.whoPay || "Self"}
          isLast
        />

        <View style={[s.cardHead, { marginTop: 14 }]}>
          <Ionicons name="calendar-outline" size={19} color={c.primary} />
          <Text style={s.cardHeadTitle}>Appointment Details</Text>
        </View>

        <OverviewRow
          icon="document-text-outline"
          label="Token / Appointment"
          value={
            `${slot?.sequenceNumber ? `#${slot.sequenceNumber}` : "—"}${
              slot?.appointmentId ? ` (ID: ${slot.appointmentId})` : ""
            }`
          }
        />
        <OverviewRow
          icon="time-outline"
          label="Date & Time"
          value={slot ? `${slot.appointmentDate} ${slot.slotTime}` : "Walk-in"}
        />
        <OverviewRow
          icon="medkit-outline"
          label="Consultant"
          value={slot?.practitionerName || "Assigned Doctor"}
        />
        <OverviewRow
          icon="receipt-outline"
          label="Charge / Service"
          value={slot?.chargeName || "OPD Consultation"}
        />
        <OverviewRow
          icon="checkmark-circle-outline"
          label="Queue / Payment"
          value={`${slot?.status || "Booked"} • ${slot?.paymentStatus === 1 ? "Paid" : "Unpaid"}`}
          isLast
        />
      </View>

      {/* Latest Vitals Snapshot */}
      <View style={s.overviewCard}>
        <View style={[s.cardHead, { justifyContent: "space-between" }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Ionicons name="heart-outline" size={19} color={c.primary} />
            <Text style={s.cardHeadTitle}>Latest Vitals</Text>
          </View>
          {onOpenVitals ? (
            <Pressable onPress={onOpenVitals}>
              <Text style={s.cardActionLink}>{hasVitals ? "Update" : "+ Record"}</Text>
            </Pressable>
          ) : null}
        </View>

        {hasVitals ? (
          <View style={s.vitalsGrid}>
            <View style={s.vitalChip}>
              <Text style={s.vitalLabel}>BP</Text>
              <Text style={s.vitalVal}>
                {vitals?.sysBp || "—"}/{vitals?.diaBp || "—"} mmHg
              </Text>
            </View>
            <View style={s.vitalChip}>
              <Text style={s.vitalLabel}>Pulse</Text>
              <Text style={s.vitalVal}>{vitals?.pulse ? `${vitals.pulse} bpm` : "—"}</Text>
            </View>
            <View style={s.vitalChip}>
              <Text style={s.vitalLabel}>Temp</Text>
              <Text style={s.vitalVal}>{vitals?.temperature ? `${vitals.temperature} °F` : "—"}</Text>
            </View>
            <View style={s.vitalChip}>
              <Text style={s.vitalLabel}>SpO₂</Text>
              <Text style={s.vitalVal}>{vitals?.spo2 ? `${vitals.spo2}%` : "—"}</Text>
            </View>
            <View style={s.vitalChip}>
              <Text style={s.vitalLabel}>Weight</Text>
              <Text style={s.vitalVal}>{vitals?.weight ? `${vitals.weight} kg` : "—"}</Text>
            </View>
            <View style={s.vitalChip}>
              <Text style={s.vitalLabel}>BMI</Text>
              <Text style={s.vitalVal}>{vitals?.bmi || "—"}</Text>
            </View>
          </View>
        ) : (
          <Text style={s.emptyVitalsText}>
            No vitals recorded yet for this visit. Tap &quot;+ Record&quot; to enter vitals.
          </Text>
        )}
      </View>

      <Button
        title="Open Session Actions"
        icon="apps-outline"
        onPress={onOpenActions}
      />
    </>
  );
}

function createStyles(c: typeof baseColors, isDark: boolean, _theme?: AppThemeName) {
  return StyleSheet.create({
    quickToolsGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 10,
      marginBottom: 14,
    },
    quickToolCard: {
      width: "48%",
      flexGrow: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 12,
      paddingVertical: 11,
      borderRadius: 14,
      backgroundColor: c.white,
      borderWidth: 1,
      borderColor: c.line,
    },
    cardPressed: {
      opacity: 0.78,
      transform: [{ scale: 0.99 }],
    },
    quickToolIconBox: {
      width: 32,
      height: 32,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
    },
    quickToolText: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: c.ink,
      flex: 1,
    },
    overviewCard: {
      backgroundColor: c.white,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: c.line,
      marginBottom: 14,
    },
    cardHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginBottom: 8,
    },
    cardHeadTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: c.ink,
    },
    cardActionLink: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: c.primary,
    },
    vitalsGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      marginTop: 4,
    },
    vitalChip: {
      minWidth: "30%",
      flexGrow: 1,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: 12,
      backgroundColor: isDark ? "rgba(255,255,255,0.05)" : c.soft,
      borderWidth: 1,
      borderColor: c.line,
    },
    vitalLabel: {
      fontFamily: fonts.medium,
      fontSize: 11,
      color: c.muted,
    },
    vitalVal: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: c.ink,
      marginTop: 2,
    },
    emptyVitalsText: {
      fontFamily: fonts.regular,
      fontSize: 12.5,
      color: c.muted,
      marginTop: 2,
    },
  });
}
