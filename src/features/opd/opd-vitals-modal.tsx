import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { fonts, type AppThemeName, type colors as ThemeColors } from "../../theme";
import { useAppTheme } from "../../core/theme-preferences";
import { swal } from "../../components/swal";
import { loadOpdVitals, saveOpdVitals } from "../../services/opd";
import type { OpdPatientInfo, OpdVitalsData } from "./types";

interface OpdVitalsModalProps {
  visible: boolean;
  patient: OpdPatientInfo | null;
  appointmentId?: string | number;
  onClose: () => void;
  onSaved?: () => void;
}

export function OpdVitalsModal({
  visible,
  patient,
  appointmentId,
  onClose,
  onSaved,
}: OpdVitalsModalProps) {
  const { colors: c, isDark, theme } = useAppTheme();
  const s = useMemo(() => createVitalsStyles(c, isDark, theme), [c, isDark, theme]);

  const patientId = patient?.patientId || "";
  const [loadedPatientId, setLoadedPatientId] = useState<string | null>(null);
  const loading = visible && Boolean(patientId) && loadedPatientId !== patientId;
  const [saving, setSaving] = useState(false);
  const [currentVitals, setCurrentVitals] = useState<OpdVitalsData | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  // Form states with standard unit handling
  const [temp, setTemp] = useState("");
  const [pulse, setPulse] = useState("");
  const [sysBp, setSysBp] = useState("");
  const [diaBp, setDiaBp] = useState("");
  const [spo2, setSpo2] = useState("");
  const [rbs, setRbs] = useState("");
  const [fastingSugar, setFastingSugar] = useState("");
  const [postMealSugar, setPostMealSugar] = useState("");
  const [weight, setWeight] = useState("");
  const [height, setHeight] = useState("");
  const [rr, setRr] = useState("");

  // Tab: Form entry vs Snapshot
  const [activeTab, setActiveTab] = useState<"entry" | "snapshot">("entry");

  useEffect(() => {
    if (!visible || !patientId) return;
    let active = true;

    loadOpdVitals(patientId)
      .then((data) => {
        if (!active) return;
        setCurrentVitals(data);
        if (data) {
          setTemp(data.temperature || "");
          setPulse(data.pulse || "");
          setSysBp(data.sysBp || "");
          setDiaBp(data.diaBp || "");
          setSpo2(data.spo2 || "");
          setRbs(data.rbs || "");
          setFastingSugar(data.fastingSugar || "");
          setPostMealSugar(data.postMealSugar || "");
          setWeight(data.weight || "");
          setHeight(data.height || "");
          setRr(data.respiratoryRate || "");
        }
      })
      .catch((e: any) => {
        if (active) setError(e?.message || "Could not load OPD vitals.");
      })
      .finally(() => {
        if (active) setLoadedPatientId(patientId);
      });

    return () => {
      active = false;
    };
  }, [visible, patientId]);

  const recordedBmi = currentVitals?.bmi;
  const bmiInfo = useMemo(() => {
    const w = parseFloat(weight);
    const h = parseFloat(height);
    if (w > 0 && h > 0) {
      const hMeter = h / 100;
      const val = parseFloat((w / (hMeter * hMeter)).toFixed(1));
      let category = "Normal";
      let color = "#16A34A";
      let bg = "#DCFCE7";

      if (val < 18.5) {
        category = "Underweight";
        color = "#2563EB";
        bg = "#DBEAFE";
      } else if (val >= 25 && val < 30) {
        category = "Overweight";
        color = "#D97706";
        bg = "#FEF3C7";
      } else if (val >= 30) {
        category = "Obese";
        color = "#DC2626";
        bg = "#FEE2E2";
      }
      return { value: val.toFixed(1), category, color, bg };
    }

    if (recordedBmi) {
      return {
        value: recordedBmi,
        category: "Recorded",
        color: "#475569",
        bg: "#F1F5F9",
      };
    }

    return { value: "—", category: "Enter Ht & Wt", color: "#94A3B8", bg: "#F8FAFC" };
  }, [weight, height, recordedBmi]);

  // Validation Warnings
  const bpWarning = useMemo(() => {
    const s = parseInt(sysBp, 10);
    const d = parseInt(diaBp, 10);
    if (s && d && d >= s) {
      return "Diastolic BP should typically be lower than Systolic BP.";
    }
    return null;
  }, [sysBp, diaBp]);

  function handleSave() {
    if (!patientId) return;

    if (bpWarning) {
      setError(bpWarning);
      swal.warning("Invalid Blood Pressure", bpWarning);
      return;
    }

    swal.confirm({
      title: "Save OPD Vitals?",
      text: `Are you sure you want to record vital signs for ${patient?.name || "this patient"}?`,
      confirmButtonText: "Yes, Save",
      cancelButtonText: "Cancel",
      onConfirm: async () => {
        setSaving(true);
        setError("");
        try {
          await saveOpdVitals({
            patientId,
            appointmentId,
            temperature: temp,
            pulse,
            sysBp,
            diaBp,
            spo2,
            rbs,
            fastingSugar,
            postMealSugar,
            weight,
            height,
            bmi: bmiInfo.value !== "—" ? bmiInfo.value : "",
            respiratoryRate: rr,
          });
          setSuccess(true);
          swal.success("Vitals Saved", "Patient vital signs have been recorded.");
          setTimeout(() => {
            onSaved?.();
            onClose();
          }, 1200);
        } catch (e: any) {
          const msg = e?.message || "Failed to save OPD vitals. Please try again.";
          setError(msg);
          swal.error("Save Failed", msg);
        } finally {
          setSaving(false);
        }
      },
    });
  }

  function handleReset() {
    setTemp("");
    setPulse("");
    setSysBp("");
    setDiaBp("");
    setSpo2("");
    setRbs("");
    setFastingSugar("");
    setPostMealSugar("");
    setWeight("");
    setHeight("");
    setRr("");
    setError("");
  }

  if (!patient) return null;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={s.overlay}
      >
        <View style={s.sheet}>
          {/* Header */}
          <View style={s.header}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={s.iconWrap}>
                <Ionicons name="pulse" size={22} color={c.primary} />
              </View>
              <View>
                <Text style={s.title}>OPD Vitals & Measurements</Text>
                <Text style={s.subtitle}>
                  {patient.name} • UHID: {patient.uhid}
                </Text>
              </View>
            </View>
            <Pressable onPress={onClose} style={s.closeButton} accessibilityLabel="Close vitals">
              <Ionicons name="close" size={20} color="#64748B" />
            </Pressable>
          </View>

          {/* Tab Selector */}
          <View style={s.tabRow}>
            <Pressable
              onPress={() => setActiveTab("entry")}
              style={[s.tabPill, activeTab === "entry" && s.tabPillActive]}
            >
              <Ionicons
                name="create-outline"
                size={15}
                color={activeTab === "entry" ? c.white : "#64748B"}
              />
              <Text style={[s.tabPillText, activeTab === "entry" && s.tabPillTextActive]}>
                Record / Edit Vitals
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setActiveTab("snapshot")}
              style={[s.tabPill, activeTab === "snapshot" && s.tabPillActive]}
            >
              <Ionicons
                name="stats-chart-outline"
                size={15}
                color={activeTab === "snapshot" ? c.white : "#64748B"}
              />
              <Text style={[s.tabPillText, activeTab === "snapshot" && s.tabPillTextActive]}>
                Clinical Summary
              </Text>
            </Pressable>
          </View>

          {loading ? (
            <View style={s.centerBox}>
              <ActivityIndicator size="large" color={c.primary} />
              <Text style={s.loadingText}>Loading recorded OPD vitals...</Text>
            </View>
          ) : (
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {error ? (
                <View style={s.errorBox}>
                  <Ionicons name="alert-circle" size={18} color={c.error} />
                  <Text style={s.errorText}>{error}</Text>
                </View>
              ) : null}

              {success ? (
                <View style={s.successBox}>
                  <Ionicons name="checkmark-circle" size={18} color="#166534" />
                  <Text style={s.successText}>OPD vitals recorded and saved successfully!</Text>
                </View>
              ) : null}

              {activeTab === "snapshot" ? (
                /* ---------------- CLINICAL SNAPSHOT VIEW ---------------- */
                <View>
                  <Text style={s.sectionHeader}>CURRENT CLINICAL SNAPSHOT</Text>
                  <View style={s.tilesGrid}>
                    <View style={s.snapshotCard}>
                      <Ionicons name="thermometer-outline" size={22} color="#D97706" />
                      <Text style={s.snapshotVal}>{temp ? `${temp} °F` : "—"}</Text>
                      <Text style={s.snapshotLbl}>Body Temp</Text>
                      <Text style={s.snapshotRef}>Normal: 97 - 99 °F</Text>
                    </View>

                    <View style={s.snapshotCard}>
                      <Ionicons name="heart-outline" size={22} color="#E11D48" />
                      <Text style={s.snapshotVal}>{pulse ? `${pulse} bpm` : "—"}</Text>
                      <Text style={s.snapshotLbl}>Heart Rate / Pulse</Text>
                      <Text style={s.snapshotRef}>Normal: 60 - 100 bpm</Text>
                    </View>

                    <View style={s.snapshotCard}>
                      <Ionicons name="speedometer-outline" size={22} color="#2563EB" />
                      <Text style={s.snapshotVal}>
                        {sysBp && diaBp ? `${sysBp}/${diaBp}` : sysBp || "—"}
                      </Text>
                      <Text style={s.snapshotLbl}>Blood Pressure (mmHg)</Text>
                      <Text style={s.snapshotRef}>Target: &lt; 120/80</Text>
                    </View>

                    <View style={s.snapshotCard}>
                      <Ionicons name="water-outline" size={22} color="#0D9488" />
                      <Text style={s.snapshotVal}>{spo2 ? `${spo2} %` : "—"}</Text>
                      <Text style={s.snapshotLbl}>Oxygen Saturation</Text>
                      <Text style={s.snapshotRef}>Target: 95 - 100 %</Text>
                    </View>

                    <View style={s.snapshotCard}>
                      <Ionicons name="fitness-outline" size={22} color="#059669" />
                      <Text style={s.snapshotVal}>{weight ? `${weight} kg` : "—"}</Text>
                      <Text style={s.snapshotLbl}>Body Weight</Text>
                      <Text style={s.snapshotRef}>Height: {height || "—"} cm</Text>
                    </View>

                    <View style={[s.snapshotCard, { backgroundColor: bmiInfo.bg }]}>
                      <Ionicons name="calculator-outline" size={22} color={bmiInfo.color} />
                      <Text style={[s.snapshotVal, { color: bmiInfo.color }]}>
                        {bmiInfo.value}
                      </Text>
                      <Text style={s.snapshotLbl}>BMI ({bmiInfo.category})</Text>
                      <Text style={s.snapshotRef}>Normal: 18.5 - 24.9</Text>
                    </View>
                  </View>
                </View>
              ) : (
                /* ---------------- STANDARD ENTRY FORM ---------------- */
                <View>
                  {/* Category 1: Cardiovascular & Vitals */}
                  <View style={s.groupHeader}>
                    <Ionicons name="heart" size={16} color="#E11D48" />
                    <Text style={s.groupTitle}>Primary Vitals</Text>
                  </View>

                  <View style={s.formRow}>
                    <View style={s.inputWrap}>
                      <Text style={s.inputLabel}>
                        Systolic BP <Text style={s.unitText}>(mmHg)</Text>
                      </Text>
                      <View style={s.inputBox}>
                        <TextInput
                          style={s.input}
                          value={sysBp}
                          onChangeText={setSysBp}
                          placeholder="e.g. 120"
                          keyboardType="numeric"
                          placeholderTextColor="#94A3B8"
                        />
                      </View>
                    </View>

                    <View style={s.inputWrap}>
                      <Text style={s.inputLabel}>
                        Diastolic BP <Text style={s.unitText}>(mmHg)</Text>
                      </Text>
                      <View style={s.inputBox}>
                        <TextInput
                          style={s.input}
                          value={diaBp}
                          onChangeText={setDiaBp}
                          placeholder="e.g. 80"
                          keyboardType="numeric"
                          placeholderTextColor="#94A3B8"
                        />
                      </View>
                    </View>
                  </View>

                  <View style={s.formRow}>
                    <View style={s.inputWrap}>
                      <Text style={s.inputLabel}>
                        Pulse / Heart Rate <Text style={s.unitText}>(bpm)</Text>
                      </Text>
                      <View style={s.inputBox}>
                        <TextInput
                          style={s.input}
                          value={pulse}
                          onChangeText={setPulse}
                          placeholder="e.g. 72"
                          keyboardType="numeric"
                          placeholderTextColor="#94A3B8"
                        />
                      </View>
                    </View>

                    <View style={s.inputWrap}>
                      <Text style={s.inputLabel}>
                        Temperature <Text style={s.unitText}>(°F)</Text>
                      </Text>
                      <View style={s.inputBox}>
                        <TextInput
                          style={s.input}
                          value={temp}
                          onChangeText={setTemp}
                          placeholder="e.g. 98.6"
                          keyboardType="decimal-pad"
                          placeholderTextColor="#94A3B8"
                        />
                      </View>
                    </View>
                  </View>

                  <View style={s.formRow}>
                    <View style={s.inputWrap}>
                      <Text style={s.inputLabel}>
                        SpO2 Oxygen <Text style={s.unitText}>(%)</Text>
                      </Text>
                      <View style={s.inputBox}>
                        <TextInput
                          style={s.input}
                          value={spo2}
                          onChangeText={setSpo2}
                          placeholder="e.g. 98"
                          keyboardType="numeric"
                          placeholderTextColor="#94A3B8"
                        />
                      </View>
                    </View>

                    <View style={s.inputWrap}>
                      <Text style={s.inputLabel}>
                        Resp. Rate <Text style={s.unitText}>(breaths/min)</Text>
                      </Text>
                      <View style={s.inputBox}>
                        <TextInput
                          style={s.input}
                          value={rr}
                          onChangeText={setRr}
                          placeholder="e.g. 16"
                          keyboardType="numeric"
                          placeholderTextColor="#94A3B8"
                        />
                      </View>
                    </View>
                  </View>

                  {/* Category 2: Body Metrics & Live BMI */}
                  <View style={[s.groupHeader, { marginTop: 18 }]}>
                    <Ionicons name="body" size={16} color="#059669" />
                    <Text style={s.groupTitle}>Body Metrics & BMI</Text>
                  </View>

                  <View style={s.formRow}>
                    <View style={s.inputWrap}>
                      <Text style={s.inputLabel}>
                        Height <Text style={s.unitText}>(cm)</Text>
                      </Text>
                      <View style={s.inputBox}>
                        <TextInput
                          style={s.input}
                          value={height}
                          onChangeText={setHeight}
                          placeholder="e.g. 170"
                          keyboardType="decimal-pad"
                          placeholderTextColor="#94A3B8"
                        />
                      </View>
                    </View>

                    <View style={s.inputWrap}>
                      <Text style={s.inputLabel}>
                        Weight <Text style={s.unitText}>(kg)</Text>
                      </Text>
                      <View style={s.inputBox}>
                        <TextInput
                          style={s.input}
                          value={weight}
                          onChangeText={setWeight}
                          placeholder="e.g. 68.5"
                          keyboardType="decimal-pad"
                          placeholderTextColor="#94A3B8"
                        />
                      </View>
                    </View>
                  </View>

                  {/* Live BMI Banner */}
                  <View style={[s.bmiBanner, { backgroundColor: bmiInfo.bg }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.bmiBannerLabel}>Calculated Body Mass Index (BMI)</Text>
                      <Text style={[s.bmiBannerValue, { color: bmiInfo.color }]}>
                        {bmiInfo.value} • {bmiInfo.category}
                      </Text>
                    </View>
                    <View style={[s.bmiBadge, { backgroundColor: bmiInfo.color }]}>
                      <Text style={s.bmiBadgeText}>{bmiInfo.category}</Text>
                    </View>
                  </View>

                  {/* Category 3: Blood Sugar */}
                  <View style={[s.groupHeader, { marginTop: 18 }]}>
                    <Ionicons name="nutrition" size={16} color="#9333EA" />
                    <Text style={s.groupTitle}>Blood Sugar (mg/dL)</Text>
                  </View>

                  <View style={s.formRow}>
                    <View style={s.inputWrap}>
                      <Text style={s.inputLabel}>Random Blood Sugar (RBS)</Text>
                      <View style={s.inputBox}>
                        <TextInput
                          style={s.input}
                          value={rbs}
                          onChangeText={setRbs}
                          placeholder="e.g. 110"
                          keyboardType="numeric"
                          placeholderTextColor="#94A3B8"
                        />
                      </View>
                    </View>

                    <View style={s.inputWrap}>
                      <Text style={s.inputLabel}>Fasting Blood Sugar</Text>
                      <View style={s.inputBox}>
                        <TextInput
                          style={s.input}
                          value={fastingSugar}
                          onChangeText={setFastingSugar}
                          placeholder="e.g. 95"
                          keyboardType="numeric"
                          placeholderTextColor="#94A3B8"
                        />
                      </View>
                    </View>
                  </View>

                  <View style={[s.formRow, { marginTop: 6 }]}>
                    <View style={s.inputWrap}>
                      <Text style={s.inputLabel}>Post-Meal (PP) Sugar</Text>
                      <View style={s.inputBox}>
                        <TextInput
                          style={s.input}
                          value={postMealSugar}
                          onChangeText={setPostMealSugar}
                          placeholder="e.g. 130"
                          keyboardType="numeric"
                          placeholderTextColor="#94A3B8"
                        />
                      </View>
                    </View>
                    <View style={[s.inputWrap, { justifyContent: "center", paddingTop: 16 }]}>
                      <Pressable onPress={handleReset} style={s.resetBtn}>
                        <Ionicons name="refresh-outline" size={14} color="#64748B" />
                        <Text style={s.resetBtnText}>Clear Fields</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              )}
            </ScrollView>
          )}

          {/* Footer Save Action */}
          <View style={s.footer}>
            <Pressable onPress={onClose} style={s.cancelBtn}>
              <Text style={s.cancelText}>Cancel</Text>
            </Pressable>

            <Pressable
              onPress={handleSave}
              disabled={saving}
              style={[s.saveBtn, saving && { opacity: 0.6 }]}
            >
              {saving ? (
                <ActivityIndicator size="small" color={c.white} />
              ) : (
                <>
                  <Ionicons name="checkmark-done" size={20} color={c.white} />
                  <Text style={s.saveBtnText}>Save OPD Vitals</Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function createVitalsStyles(
  c: typeof ThemeColors,
  isDark: boolean,
  _theme: AppThemeName,
) {
  return StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.65)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: c.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    height: "92%",
    paddingTop: 16,
    ...Platform.select({
      ios: { shadowColor: "#000", shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.15, shadowRadius: 16 },
      android: { elevation: 16 },
    }),
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: c.ink,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: "#64748B",
  },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  tabRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  tabPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#F1F5F9",
  },
  tabPillActive: {
    backgroundColor: c.primary,
  },
  tabPillText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: "#64748B",
  },
  tabPillTextActive: {
    color: c.white,
    fontFamily: fonts.semibold,
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 30,
    gap: 8,
  },
  loadingText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: "#64748B",
    marginTop: 8,
  },
  sectionHeader: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: "#64748B",
    letterSpacing: 0.5,
    marginBottom: 12,
  },
  tilesGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  snapshotCard: {
    width: "48%",
    backgroundColor: "#F8FAFC",
    borderWidth: 1.5,
    borderColor: c.line,
    borderRadius: 16,
    padding: 14,
  },
  snapshotVal: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: c.ink,
    marginTop: 8,
  },
  snapshotLbl: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: "#475569",
    marginTop: 2,
  },
  snapshotRef: {
    fontFamily: fonts.regular,
    fontSize: 10,
    color: "#94A3B8",
    marginTop: 4,
  },
  groupHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 10,
  },
  groupTitle: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: c.ink,
  },
  formRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 10,
  },
  inputWrap: {
    flex: 1,
  },
  inputLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: "#475569",
    marginBottom: 5,
  },
  unitText: {
    fontFamily: fonts.regular,
    color: "#94A3B8",
    fontSize: 11,
  },
  inputBox: {
    backgroundColor: "#F8FAFC",
    borderWidth: 1.5,
    borderColor: c.line,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  input: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: c.ink,
    paddingVertical: 10,
  },
  bmiBanner: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 14,
    padding: 12,
    marginTop: 4,
    marginBottom: 6,
  },
  bmiBannerLabel: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: "#475569",
  },
  bmiBannerValue: {
    fontFamily: fonts.bold,
    fontSize: 15,
    marginTop: 2,
  },
  bmiBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  bmiBadgeText: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    color: c.white,
  },
  resetBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#F1F5F9",
  },
  resetBtnText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: "#64748B",
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.error,
    flex: 1,
  },
  successBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#F0FDF4",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  successText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: "#166534",
    flex: 1,
  },
  footer: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === "ios" ? 30 : 16,
    borderTopWidth: 1,
    borderTopColor: c.line,
    backgroundColor: c.white,
  },
  cancelBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: "#F1F5F9",
  },
  cancelText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: "#475569",
  },
  saveBtn: {
    flex: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: c.primary,
  },
  saveBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: c.white,
  },
  });
}
