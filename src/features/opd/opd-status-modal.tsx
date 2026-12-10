import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { fonts, radius, type AppThemeName, type colors as ThemeColors } from "../../theme";
import { useAppTheme } from "../../core/theme-preferences";
import { swal } from "../../components/swal";
import { updateOpdAppointmentActivity } from "../../services/opd";
import type { OpdAppointmentSlot, OpdAppointmentStatus } from "./types";

interface StatusOption {
  status: "Arrived" | "Being Seen" | "Completed" | "Cancelled" | "DNA";
  label: string;
  desc: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  bgColor: string;
}

const statusOptions: StatusOption[] = [
  {
    status: "Arrived",
    label: "Check-in (Arrived)",
    desc: "Patient has reached the OPD waiting area",
    icon: "walk-outline",
    color: "#D97706",
    bgColor: "#FEF3C7",
  },
  {
    status: "Being Seen",
    label: "Call Patient (Being Seen)",
    desc: "Doctor is currently consulting with the patient",
    icon: "medkit-outline",
    color: "#2563EB",
    bgColor: "#DBEAFE",
  },
  {
    status: "Completed",
    label: "Mark Completed",
    desc: "Consultation and prescription finished",
    icon: "checkmark-circle-outline",
    color: "#059669",
    bgColor: "#D1FAE5",
  },
  {
    status: "DNA",
    label: "Did Not Attend (DNA)",
    desc: "Patient missed appointment or skipped turn",
    icon: "person-remove-outline",
    color: "#9333EA",
    bgColor: "#F3E8FF",
  },
  {
    status: "Cancelled",
    label: "Cancel Appointment",
    desc: "Cancel this OPD appointment session",
    icon: "close-circle-outline",
    color: "#E11D48",
    bgColor: "#FFE4E6",
  },
];

export function OpdStatusModal({
  visible,
  slot,
  onClose,
  onUpdated,
}: {
  visible: boolean;
  slot: OpdAppointmentSlot | null;
  onClose: () => void;
  onUpdated?: (newStatus: OpdAppointmentStatus) => void;
}) {
  const { colors: c, isDark, theme } = useAppTheme();
  const s = useMemo(() => createStatusStyles(c, isDark, theme), [c, isDark, theme]);

  const [updating, setUpdating] = useState<string | null>(null);
  const [error, setError] = useState("");

  if (!slot) return null;

  function handleSelect(opt: StatusOption) {
    if (!slot) return;
    swal.confirm({
      title: `${opt.label}?`,
      text: `Are you sure you want to change status to "${opt.status}" for Token #${slot.sequenceNumber} (${slot.patientName})?`,
      confirmButtonText: `Yes, ${opt.status}`,
      cancelButtonText: "Cancel",
      onConfirm: async () => {
        setUpdating(opt.status);
        setError("");
        try {
          await updateOpdAppointmentActivity({
            appointmentId: slot.appointmentId,
            patientId: slot.patientId,
            status: opt.status,
            doctorId: slot.practitionerId,
            doctorName: slot.practitionerName,
            chargeName: slot.chargeName,
          });
          swal.success("Status Updated", `Appointment status changed to ${opt.status}.`);
          onUpdated?.(opt.status);
          onClose();
        } catch (e: any) {
          const msg = e?.message || "Failed to update appointment status.";
          setError(msg);
          swal.error("Update Failed", msg);
        } finally {
          setUpdating(null);
        }
      },
    });
  }

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={s.overlay}>
        <View style={s.card}>
          <View style={s.header}>
            <View>
              <Text style={s.title}>Update Queue Status</Text>
              <Text style={s.subtitle}>
                Token #{slot.sequenceNumber} • {slot.patientName}
              </Text>
            </View>
            <Pressable onPress={onClose} style={s.closeButton}>
              <Ionicons name="close" size={20} color={c.ink} />
            </Pressable>
          </View>

          {error ? (
            <View style={s.errorBox}>
              <Ionicons name="alert-circle" size={16} color={c.error} />
              <Text style={s.errorText}>{error}</Text>
            </View>
          ) : null}

          <View style={s.optionsList}>
            {statusOptions.map((opt) => {
              const isCurrent = slot.status === opt.status;
              const isBusy = updating === opt.status;
              return (
                <Pressable
                  key={opt.status}
                  disabled={updating !== null}
                  onPress={() => handleSelect(opt)}
                  style={({ pressed }) => [
                    s.optionRow,
                    isCurrent && s.currentOption,
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <View style={[s.iconBox, { backgroundColor: opt.bgColor }]}>
                    <Ionicons name={opt.icon} size={22} color={opt.color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Text style={[s.optionLabel, isCurrent && { color: opt.color }]}>
                        {opt.label}
                      </Text>
                      {isCurrent ? (
                        <View style={[s.badge, { backgroundColor: opt.bgColor }]}>
                          <Text style={[s.badgeText, { color: opt.color }]}>Current</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={s.optionDesc}>{opt.desc}</Text>
                  </View>
                  {isBusy ? (
                    <ActivityIndicator size="small" color={opt.color} />
                  ) : (
                    <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
                  )}
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

function createStatusStyles(
  c: typeof ThemeColors,
  isDark: boolean,
  _theme: AppThemeName,
) {
  return StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  card: {
    backgroundColor: c.white,
    borderRadius: radius.card,
    width: "100%",
    maxWidth: 420,
    overflow: "hidden",
    padding: 20,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: c.ink,
  },
  subtitle: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: "#64748B",
    marginTop: 2,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FEE2E2",
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.error,
    flex: 1,
  },
  optionsList: {
    gap: 10,
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  currentOption: {
    borderColor: c.primary,
    backgroundColor: "#EEF2FF",
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  optionLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: c.ink,
  },
  optionDesc: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: "#64748B",
    marginTop: 2,
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeText: {
    fontFamily: fonts.semibold,
    fontSize: 9,
  },
  });
}
