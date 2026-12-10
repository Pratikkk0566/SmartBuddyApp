import React, { useMemo } from "react";
import {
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
import { PatientRegistration } from "../ipd/patient-registration";
import { normalizeOpdPatient } from "../../services/opd";
import type { OpdPatientInfo } from "./types";

export function OpdPatientRegistrationModal({
  visible,
  onClose,
  onSelected,
}: {
  visible: boolean;
  onClose: () => void;
  onSelected: (patient: OpdPatientInfo) => void;
}) {
  const { colors: c, isDark, theme } = useAppTheme();
  const s = useMemo(() => createRegistrationStyles(c, isDark, theme), [c, isDark, theme]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={s.page}>
        <View style={s.header}>
          <View>
            <Text style={s.title}>Register OPD Patient</Text>
            <Text style={s.subtitle}>
              Create or select an existing SmartCare patient before booking.
            </Text>
          </View>
          <Pressable onPress={onClose} style={s.close}>
            <Ionicons name="close" size={21} color={c.ink} />
          </Pressable>
        </View>
        <ScrollView
          contentContainerStyle={s.body}
          keyboardShouldPersistTaps="handled"
        >
          <PatientRegistration
            workflowLabel="OPD booking"
            onCancel={onClose}
            onLookup={() => {}}
            onSelected={(record) => {
              onSelected(normalizeOpdPatient(record));
              onClose();
            }}
          />
        </ScrollView>
      </View>
    </Modal>
  );
}

function createRegistrationStyles(
  c: typeof ThemeColors,
  _isDark: boolean,
  _theme: AppThemeName,
) {
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: c.background },
    header: {
      paddingTop: Platform.OS === "ios" ? 56 : 24,
      paddingHorizontal: 18,
      paddingBottom: 14,
      backgroundColor: c.white,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderBottomWidth: 1,
      borderColor: c.line,
    },
    title: { fontFamily: fonts.bold, fontSize: 19, color: c.ink },
    subtitle: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: c.muted,
      marginTop: 3,
      maxWidth: 280,
    },
    close: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: c.soft,
      alignItems: "center",
      justifyContent: "center",
    },
    body: { padding: 14, paddingBottom: 36 },
  });
}
