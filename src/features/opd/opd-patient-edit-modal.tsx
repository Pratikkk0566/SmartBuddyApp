/* These effects synchronize server-backed form state when a modal or appointment changes. */
/* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */
import React, { useEffect, useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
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
import { Button, ErrorNotice, Field, swal } from "../../components/ui";
import { TaskSelect } from "../../components/form-controls";
import { updateOpdPatient } from "../../services/opd";
import type { OpdPatientInfo } from "./types";

export function OpdPatientEditModal({
  visible,
  patient,
  onClose,
  onSaved,
}: {
  visible: boolean;
  patient: OpdPatientInfo | null;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const { colors: c, isDark, theme } = useAppTheme();
  const s = useMemo(() => createEditStyles(c, isDark, theme), [c, isDark, theme]);

  const [form, setForm] = useState({
    firstName: "",
    middleName: "",
    lastName: "",
    mobile: "",
    gender: "",
    address: "",
    email: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!visible || !patient) return;
    setForm({
      firstName: patient.firstName || patient.name.split(" ")[0] || "",
      middleName: patient.middleName || "",
      lastName: patient.lastName || patient.name.split(" ").slice(1).join(" ") || "",
      mobile: patient.contactNumber || "",
      gender: ["N/A", String.fromCharCode(0x2014)].includes(patient.gender)
        ? ""
        : patient.gender,
      address: patient.address || "",
      email: patient.email || "",
    });
    setError("");
    setNotice("");
  }, [visible, patient?.patientId]);

  const set = (key: keyof typeof form, value: string) =>
    setForm((old) => ({ ...old, [key]: value }));

  function handleConfirmSave() {
    if (!patient) return;
    const fullName = `${form.firstName} ${form.lastName}`.trim();
    swal.confirm({
      title: "Update Patient Details?",
      text: `Are you sure you want to update details for ${fullName || "this patient"} (UHID: ${patient.uhid})?`,
      confirmButtonText: "Yes, Update",
      cancelButtonText: "Cancel",
      onConfirm: async () => {
        setBusy(true);
        setError("");
        setNotice("");
        try {
          await updateOpdPatient({ patientId: patient.patientId, ...form }, patient.raw);
          setNotice("Patient details updated successfully.");
          swal.success("Updated", "Patient details updated successfully.");
          onSaved?.();
          setTimeout(onClose, 700);
        } catch (e: any) {
          const msg =
            e?.message ||
            "Unable to update patient details. The form is still safe.";
          setError(msg);
          swal.error("Update Failed", msg);
        } finally {
          setBusy(false);
        }
      },
    });
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={s.page}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={s.header}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Edit Patient Details</Text>
            <Text style={s.subtitle}>UHID {patient?.uhid || "N/A"}</Text>
          </View>
          <Pressable onPress={onClose} style={s.close}>
            <Ionicons name="close" size={21} color={c.ink} />
          </Pressable>
        </View>
        <ScrollView
          contentContainerStyle={s.body}
          keyboardShouldPersistTaps="handled"
        >
          <ErrorNotice message={error} />
          {notice ? (
            <View style={s.notice}>
              <Ionicons name="checkmark-circle" size={17} color="#047857" />
              <Text style={s.noticeText}>{notice}</Text>
            </View>
          ) : null}
          <Field
            label="First name"
            required
            placeholder="Patient first name"
            value={form.firstName}
            onChangeText={(v) => set("firstName", v)}
          />
          <Field
            label="Middle name"
            placeholder="Middle name"
            value={form.middleName}
            onChangeText={(v) => set("middleName", v)}
          />
          <Field
            label="Last name"
            required
            placeholder="Patient last name"
            value={form.lastName}
            onChangeText={(v) => set("lastName", v)}
          />
          <Field
            label="Mobile number"
            required
            placeholder="10-digit mobile number"
            keyboardType="phone-pad"
            value={form.mobile}
            onChangeText={(v) => set("mobile", v)}
          />
          <TaskSelect
            label="Gender"
            required
            value={form.gender}
            onChange={(v) => set("gender", v)}
            options={["Male", "Female", "Other"].map((v) => ({
              value: v,
              label: v,
            }))}
          />
          <Field
            label="Address"
            required
            placeholder="House / street / locality"
            multiline
            value={form.address}
            onChangeText={(v) => set("address", v)}
          />
          <Field
            label="Email"
            placeholder="name@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            value={form.email}
            onChangeText={(v) => set("email", v)}
          />
          <Button
            title="Save patient details"
            busy={busy}
            disabled={!patient}
            icon="save-outline"
            onPress={handleConfirmSave}
          />
          <Button
            title="Cancel"
            secondary
            disabled={busy}
            onPress={onClose}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function createEditStyles(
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
    notice: {
      padding: 11,
      borderRadius: 12,
      backgroundColor: isDark ? "#064E3B" : "#ECFDF5",
      flexDirection: "row",
      gap: 8,
      alignItems: "center",
      marginBottom: 12,
    },
    noticeText: {
      fontFamily: fonts.medium,
      color: isDark ? "#34D399" : "#047857",
      fontSize: 12,
      flex: 1,
    },
  });
}
