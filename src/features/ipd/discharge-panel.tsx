/* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { swal } from "../../components/swal";
import { useAppTheme } from "../../core/theme-preferences";
import { fonts, type AppThemeName, colors as ThemeColors } from "../../theme";
import { text, type RecordData } from "../../core/contracts";
import {
  fetchDischargeProcessList,
  toggleDischargeStartStop,
  updateDischargeStatusDirect,
  completePatientDischarge,
  reAdmitPatient,
  type DischargeStepItem,
} from "../../services/discharge";
import { printOrShareDischargeCard } from "../../services/discharge-report";
import { DischargeFormModal } from "./discharge-form-modal";

interface DischargePanelProps {
  patient: RecordData;
  onBack?: () => void;
  onUpdated?: () => void;
}

export function DischargePanel({ patient, onBack, onUpdated }: DischargePanelProps) {
  const { colors: c, isDark, theme } = useAppTheme();
  const s = useMemo(() => createStyles(c, isDark, theme), [c, isDark, theme]);

  const patientId = text(patient, "patientid", "patientId", "id");
  const admissionId = text(patient, "admissionid", "admissionId", "addmissionId");
  const episodeId =
    text(
      patient,
      "dischargeid",
      "dischargeId",
      "treatmentEpisodeId",
      "tretatmneEpisodeId",
      "addmissionId",
      "admissionid",
    ) || admissionId;
  const bedId = text(patient, "bedid", "bedId");
  const wardId = text(patient, "wardid", "wardId");
  const wardName = text(patient, "wardname", "name") || "Ward";
  const bedName = text(patient, "bedname", "bedName") || "Bed";
  const doctorName =
    text(patient, "practitioner_name", "practitionerName", "doctorName") || "Consultant";
  const patientName =
    text(patient, "patient_name", "patientName") || "Patient";
  const uhid = text(patient, "uhid", "abrivationId");
  const whoPay = text(patient, "whopay", "whoPay", "payBy") || "Self";
  const admissionDate = text(patient, "admissiondate", "admissionDate");

  // Discharge status state
  const rawDischargeStatus = text(patient, "discharge_status", "dischargeStatus", "status");
  const isDischarged = rawDischargeStatus === "6" || text(patient, "active") === "0";
  const isInitiated = rawDischargeStatus === "1" || Number(rawDischargeStatus) > 0;

  // Local state
  const [initiated, setInitiated] = useState(isInitiated);
  const [discharged, setDischarged] = useState(isDischarged);
  const [, setSteps] = useState<DischargeStepItem[]>([]);
  const [loadingSteps, setLoadingSteps] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [printBusy, setPrintBusy] = useState(false);
  const [formModalOpen, setFormModalOpen] = useState(false);

  // Readmit modal state
  const [readmitModalOpen, setReadmitModalOpen] = useState(false);
  const [readmitNote, setReadmitNote] = useState("");
  const [readmitBusy, setReadmitBusy] = useState(false);

  // Load process checklist
  const loadChecklist = async () => {
    if (!episodeId) return;
    setLoadingSteps(true);
    try {
      const data = await fetchDischargeProcessList(episodeId);
      setSteps(data);
    } catch (err) {
      console.warn("DischargePanel checklist fetch error:", err);
    } finally {
      setLoadingSteps(false);
    }
  };

  useEffect(() => {
    if (initiated && !discharged && episodeId) {
      void loadChecklist();
    }
  }, [initiated, discharged, episodeId]);

  // Handle Initiate or Stop Discharge
  const handleToggleInitiate = () => {
    const nextFlag = initiated ? 0 : 1;
    const actionLabel = nextFlag === 1 ? "Initiate Discharge" : "Stop Discharge Workflow";
    const promptMsg =
      nextFlag === 1
        ? `Are you sure you want to begin the discharge process for ${patientName}?`
        : `Are you sure you want to cancel/stop the active discharge workflow for ${patientName}?`;

    swal.confirm({
      title: `${actionLabel}?`,
      text: promptMsg,
      confirmButtonText: `Yes, ${actionLabel}`,
      cancelButtonText: "Cancel",
      onConfirm: async () => {
        setActionBusy(true);
        try {
          await toggleDischargeStartStop({
            episodeId,
            flag: nextFlag,
            clientId: text(patient, "clientId") || 0,
          });
          setInitiated(nextFlag === 1);
          swal.success(
            "Workflow Updated",
            nextFlag === 1
              ? `Discharge initiated for ${patientName}. Complete the 4-step clearance below.`
              : `Discharge paused/stopped for ${patientName}.`,
          );
          if (nextFlag === 1) {
            void loadChecklist();
          }
          onUpdated?.();
        } catch (err: any) {
          swal.error("Action Failed", err?.message || "Could not update discharge status.");
        } finally {
          setActionBusy(false);
        }
      },
    });
  };

  // Step Clearance (Pharmacy = 1, Billing = 2, Nursing = 3)
  const handleClearStep = (stepNumber: 1 | 2 | 3, stepLabel: string) => {
    swal.confirm({
      title: `Clear ${stepLabel}?`,
      text: `Confirm department clearance for ${stepLabel} for patient ${patientName}?`,
      confirmButtonText: "Yes, Mark Cleared",
      cancelButtonText: "Cancel",
      onConfirm: async () => {
        setActionBusy(true);
        try {
          await updateDischargeStatusDirect({
            step: stepNumber,
            episodeId,
            item: {
              patientName,
              payBy: whoPay,
              addmissionId: admissionId,
              admissionDate,
              wardId,
              bedId,
            },
          });
          swal.success("Cleared", `${stepLabel} marked as completed.`);
          void loadChecklist();
          onUpdated?.();
        } catch (err: any) {
          swal.error("Clearance Error", err?.message || "Could not update department clearance.");
        } finally {
          setActionBusy(false);
        }
      },
    });
  };

  // Final Discharge Action
  const handleFinalDischarge = () => {
    swal.confirm({
      title: "Complete Final Discharge?",
      text: `Are you sure you want to finalize discharge for ${patientName} (${bedName})? This will unassign the bed and close the inpatient episode.`,
      confirmButtonText: "Yes, Discharge Patient",
      cancelButtonText: "Cancel",
      onConfirm: async () => {
        setActionBusy(true);
        try {
          await completePatientDischarge({
            episodeId,
            patientId,
            admissionId,
            bedId,
          });
          setDischarged(true);
          setInitiated(false);
          swal.success(
            "Patient Discharged",
            `${patientName} has been discharged successfully. Bed ${bedName} is now pending cleaning.`,
          );
          onUpdated?.();
        } catch (err: any) {
          swal.error("Discharge Failed", err?.message || "Could not complete discharge.");
        } finally {
          setActionBusy(false);
        }
      },
    });
  };

  // Re-admit Patient
  const handleReAdmit = async () => {
    if (!bedId || !wardId) {
      swal.error("Cannot Re-admit", "Ward or Bed identifier is missing for this admission.");
      return;
    }
    setReadmitBusy(true);
    try {
      await reAdmitPatient({
        wardId,
        bedId,
        admissionId,
        episodeId,
        note: readmitNote.trim() || "Readmitted from discharge dashboard",
      });
      setReadmitModalOpen(false);
      setReadmitNote("");
      setDischarged(false);
      setInitiated(false);
      swal.success("Patient Re-admitted", `${patientName} has been re-admitted to ${bedName}.`);
      onUpdated?.();
    } catch (err: any) {
      swal.error("Re-admit Failed", err?.message || "Could not re-admit patient.");
    } finally {
      setReadmitBusy(false);
    }
  };

  // Print / Share
  const handlePrintCard = async (action: "print" | "share" = "print") => {
    if (printBusy) return;
    setPrintBusy(true);
    try {
      await printOrShareDischargeCard(admissionId, patient, action);
    } catch (err: any) {
      swal.error("Print Failed", err?.message || "Could not print discharge card.");
    } finally {
      setPrintBusy(false);
    }
  };

  return (
    <ScrollView style={s.container} contentContainerStyle={s.content}>
      {/* Header Profile / Summary */}
      <View style={s.card}>
        <View style={s.cardHeader}>
          <View style={{ flex: 1 }}>
            <Text style={s.patientTitle}>{patientName}</Text>
            <Text style={s.subText}>
              {wardName} • {bedName} • IPD #{admissionId}
              {uhid ? ` • UHID ${uhid}` : ""}
            </Text>
          </View>
          <View
            style={[
              s.statusBadge,
              discharged
                ? s.statusDischarged
                : initiated
                ? s.statusInitiated
                : s.statusPending,
            ]}
          >
            <Ionicons
              name={
                discharged
                  ? "checkmark-done-circle"
                  : initiated
                  ? "play-circle"
                  : "time-outline"
              }
              size={14}
              color="#FFF"
            />
            <Text style={s.statusBadgeText}>
              {discharged
                ? "DISCHARGED"
                : initiated
                ? "DISCHARGE INITIATED"
                : "NOT INITIATED"}
            </Text>
          </View>
        </View>

        {/* Quick Clinical Meta */}
        <View style={s.metaGrid}>
          <View style={s.metaItem}>
            <Text style={s.metaLabel}>Consultant</Text>
            <Text style={s.metaValue} numberOfLines={1}>
              {doctorName}
            </Text>
          </View>
          <View style={s.metaItem}>
            <Text style={s.metaLabel}>Admitted On</Text>
            <Text style={s.metaValue} numberOfLines={1}>
              {admissionDate || "—"}
            </Text>
          </View>
          <View style={s.metaItem}>
            <Text style={s.metaLabel}>Payee</Text>
            <Text style={s.metaValue} numberOfLines={1}>
              {whoPay}
            </Text>
          </View>
        </View>

        {/* Primary Action Row */}
        <View style={s.actionRow}>
          {!discharged && (
            <Pressable
              style={[
                s.actionBtn,
                initiated ? s.btnDanger : s.btnPrimary,
                actionBusy && s.btnDisabled,
              ]}
              onPress={handleToggleInitiate}
              disabled={actionBusy}
            >
              {actionBusy ? (
                <ActivityIndicator size="small" color="#FFF" />
              ) : (
                <>
                  <Ionicons
                    name={initiated ? "stop-circle-outline" : "play-circle-outline"}
                    size={16}
                    color="#FFF"
                  />
                  <Text style={s.actionBtnText}>
                    {initiated ? "Stop Discharge" : "Initiate Discharge"}
                  </Text>
                </>
              )}
            </Pressable>
          )}

          <Pressable
            style={[s.actionBtn, s.btnSecondary]}
            onPress={() => setFormModalOpen(true)}
          >
            <Ionicons name="document-text-outline" size={16} color={c.ink} />
            <Text style={[s.actionBtnText, { color: c.ink }]}>
              Discharge Form
            </Text>
          </Pressable>

          <Pressable
            style={[s.actionBtn, s.btnOutline, printBusy && s.btnDisabled]}
            onPress={() => handlePrintCard("print")}
            disabled={printBusy}
          >
            {printBusy ? (
              <ActivityIndicator size="small" color={c.primary} />
            ) : (
              <>
                <Ionicons name="print-outline" size={16} color={c.primary} />
                <Text style={[s.actionBtnText, { color: c.primary }]}>Print</Text>
              </>
            )}
          </Pressable>

          <Pressable
            style={[s.iconBtn, printBusy && s.btnDisabled]}
            onPress={() => handlePrintCard("share")}
            disabled={printBusy}
          >
            <Ionicons name="share-social-outline" size={18} color={c.primary} />
          </Pressable>
        </View>
      </View>

      {/* Discharge Checklist Section */}
      {initiated && !discharged && (
        <View style={s.card}>
          <View style={s.sectionHeader}>
            <View>
              <Text style={s.sectionTitle}>Department Clearances</Text>
              <Text style={s.sectionSub}>
                All 4 steps must be completed before finalizing discharge.
              </Text>
            </View>
            <Pressable
              style={s.refreshBtn}
              onPress={loadChecklist}
              disabled={loadingSteps}
            >
              <Ionicons
                name="refresh-outline"
                size={18}
                color={loadingSteps ? c.muted : c.primary}
              />
            </Pressable>
          </View>

          {loadingSteps ? (
            <View style={s.loadingBox}>
              <ActivityIndicator size="small" color={c.primary} />
              <Text style={s.loadingText}>Fetching clearance status...</Text>
            </View>
          ) : (
            <View style={s.stepsContainer}>
              {/* Step 1: Discharge Form (Doctor) */}
              <View style={s.stepRow}>
                <View
                  style={[
                    s.stepIconBox,
                    { backgroundColor: isDark ? "#1E1B4B" : "#EEF2FF" },
                  ]}
                >
                  <Ionicons name="document-text" size={20} color="#6366F1" />
                </View>
                <View style={s.stepContent}>
                  <Text style={s.stepName}>1. Clinical Summary & Form</Text>
                  <Text style={s.stepHint}>
                    Doctor diagnoses, hospital course, and home meds.
                  </Text>
                </View>
                <Pressable
                  style={s.stepActionBtn}
                  onPress={() => setFormModalOpen(true)}
                >
                  <Text style={s.stepActionText}>Edit Form</Text>
                </Pressable>
              </View>

              {/* Step 2: Pharmacy Clearance */}
              <View style={s.stepRow}>
                <View
                  style={[
                    s.stepIconBox,
                    { backgroundColor: isDark ? "#3B0764" : "#FAF5FF" },
                  ]}
                >
                  <Ionicons name="medkit" size={20} color="#A855F7" />
                </View>
                <View style={s.stepContent}>
                  <Text style={s.stepName}>2. Pharmacy & Medicine Return</Text>
                  <Text style={s.stepHint}>Return unconsumed inpatient meds.</Text>
                </View>
                <Pressable
                  style={[s.stepActionBtn, { backgroundColor: "#A855F7" }]}
                  onPress={() => handleClearStep(1, "Pharmacy Clearance")}
                >
                  <Text style={[s.stepActionText, { color: "#FFF" }]}>Clear</Text>
                </Pressable>
              </View>

              {/* Step 3: Billing & Accounts */}
              <View style={s.stepRow}>
                <View
                  style={[
                    s.stepIconBox,
                    { backgroundColor: isDark ? "#451A03" : "#FFFBEB" },
                  ]}
                >
                  <Ionicons name="wallet" size={20} color="#F59E0B" />
                </View>
                <View style={s.stepContent}>
                  <Text style={s.stepName}>3. Billing & Accounts Clearance</Text>
                  <Text style={s.stepHint}>Settle invoices, dues and deposits.</Text>
                </View>
                <Pressable
                  style={[s.stepActionBtn, { backgroundColor: "#F59E0B" }]}
                  onPress={() => handleClearStep(2, "Billing Clearance")}
                >
                  <Text style={[s.stepActionText, { color: "#FFF" }]}>Clear</Text>
                </Pressable>
              </View>

              {/* Step 4: Nursing Advice */}
              <View style={s.stepRow}>
                <View
                  style={[
                    s.stepIconBox,
                    { backgroundColor: isDark ? "#064E3B" : "#ECFDF5" },
                  ]}
                >
                  <Ionicons name="heart" size={20} color="#10B981" />
                </View>
                <View style={s.stepContent}>
                  <Text style={s.stepName}>4. Nursing Care & Advice</Text>
                  <Text style={s.stepHint}>Patient handed over with instructions.</Text>
                </View>
                <Pressable
                  style={[s.stepActionBtn, { backgroundColor: "#10B981" }]}
                  onPress={() => handleClearStep(3, "Nursing Clearance")}
                >
                  <Text style={[s.stepActionText, { color: "#FFF" }]}>Clear</Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Final Complete Button */}
          <View style={s.finalBox}>
            <Pressable
              style={[s.finalBtn, actionBusy && s.btnDisabled]}
              onPress={handleFinalDischarge}
              disabled={actionBusy}
            >
              {actionBusy ? (
                <ActivityIndicator size="small" color="#FFF" />
              ) : (
                <>
                  <Ionicons
                    name="checkmark-done-circle-outline"
                    size={20}
                    color="#FFF"
                  />
                  <Text style={s.finalBtnText}>Complete Final Discharge</Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      )}

      {/* Discharged Notice & Readmit */}
      {discharged && (
        <View style={[s.card, s.dischargedBanner]}>
          <Ionicons name="shield-checkmark" size={32} color="#10B981" />
          <View style={{ flex: 1 }}>
            <Text style={s.dischargedBannerTitle}>Patient Discharged</Text>
            <Text style={s.dischargedBannerSub}>
              This inpatient episode is closed. You can print the summary card or
              re-admit the patient if necessary.
            </Text>
          </View>
          <Pressable
            style={s.readmitBtn}
            onPress={() => setReadmitModalOpen(true)}
          >
            <Ionicons name="return-up-back-outline" size={16} color="#FFF" />
            <Text style={s.readmitBtnText}>Re-admit</Text>
          </Pressable>
        </View>
      )}

      {/* Full Clinical Discharge Form Modal */}
      <DischargeFormModal
        visible={formModalOpen}
        admissionId={admissionId}
        patientId={patientId}
        patientData={patient}
        onClose={() => setFormModalOpen(false)}
        onSaved={() => {
          void loadChecklist();
          onUpdated?.();
        }}
      />

      {/* Re-admit Patient Modal */}
      <Modal
        visible={readmitModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setReadmitModalOpen(false)}
      >
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <View style={s.modalHeader}>
              <View>
                <Text style={s.modalTitle}>Confirm Re-admission</Text>
                <Text style={s.modalSub}>
                  Re-admit {patientName} back to {wardName} / {bedName}?
                </Text>
              </View>
              <Pressable
                onPress={() => setReadmitModalOpen(false)}
                style={s.closeIconBtn}
              >
                <Ionicons name="close" size={22} color={c.ink} />
              </Pressable>
            </View>

            <Text style={s.fieldLabel}>Re-admission Note</Text>
            <TextInput
              style={s.noteInput}
              placeholder="e.g. Discharged by mistake or post-discharge complications..."
              placeholderTextColor={c.muted}
              multiline
              numberOfLines={3}
              value={readmitNote}
              onChangeText={setReadmitNote}
            />

            <View style={s.modalBtnRow}>
              <Pressable
                style={[s.modalBtn, s.modalCancelBtn]}
                onPress={() => setReadmitModalOpen(false)}
              >
                <Text style={[s.modalBtnText, { color: c.ink }]}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[s.modalBtn, s.modalConfirmBtn, readmitBusy && s.btnDisabled]}
                onPress={handleReAdmit}
                disabled={readmitBusy}
              >
                {readmitBusy ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <Text style={[s.modalBtnText, { color: "#FFF" }]}>
                    Confirm Re-admit
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

function createStyles(c: typeof ThemeColors, isDark: boolean, theme: AppThemeName) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.background,
    },
    content: {
      padding: 16,
      paddingBottom: 60,
      gap: 16,
    },
    card: {
      backgroundColor: c.white,
      borderRadius: 14,
      padding: 16,
      borderWidth: 1,
      borderColor: isDark ? "rgba(255,255,255,0.08)" : c.line,
      gap: 14,
    },
    cardHeader: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 12,
    },
    patientTitle: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: c.ink,
    },
    subText: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: c.muted,
      marginTop: 2,
    },
    statusBadge: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 16,
    },
    statusDischarged: {
      backgroundColor: "#059669",
    },
    statusInitiated: {
      backgroundColor: "#3B82F6",
    },
    statusPending: {
      backgroundColor: "#6B7280",
    },
    statusBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: "#FFF",
      letterSpacing: 0.5,
    },
    metaGrid: {
      flexDirection: "row",
      backgroundColor: isDark ? "rgba(255,255,255,0.03)" : c.soft,
      borderRadius: 8,
      padding: 10,
      gap: 8,
    },
    metaItem: {
      flex: 1,
    },
    metaLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: c.muted,
    },
    metaValue: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: c.ink,
      marginTop: 2,
    },
    actionRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 8,
      marginTop: 4,
    },
    actionBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: 8,
    },
    btnPrimary: {
      backgroundColor: c.primary,
    },
    btnDanger: {
      backgroundColor: "#DC2626",
    },
    btnSecondary: {
      backgroundColor: isDark ? "rgba(255,255,255,0.08)" : c.soft,
      borderWidth: 1,
      borderColor: isDark ? "rgba(255,255,255,0.12)" : c.line,
    },
    btnOutline: {
      backgroundColor: "transparent",
      borderWidth: 1.5,
      borderColor: c.primary,
    },
    iconBtn: {
      padding: 8,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: isDark ? "rgba(255,255,255,0.12)" : c.line,
      alignItems: "center",
      justifyContent: "center",
    },
    btnDisabled: {
      opacity: 0.5,
    },
    actionBtnText: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: "#FFF",
    },
    sectionHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: c.ink,
    },
    sectionSub: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: c.muted,
      marginTop: 2,
    },
    refreshBtn: {
      padding: 6,
    },
    loadingBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingVertical: 14,
      justifyContent: "center",
    },
    loadingText: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: c.muted,
    },
    stepsContainer: {
      gap: 10,
    },
    stepRow: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: isDark ? "rgba(255,255,255,0.03)" : c.soft,
      borderRadius: 8,
      padding: 12,
      gap: 12,
      borderWidth: 1,
      borderColor: isDark ? "rgba(255,255,255,0.05)" : c.line,
    },
    stepIconBox: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: "center",
      justifyContent: "center",
    },
    stepContent: {
      flex: 1,
    },
    stepName: {
      fontFamily: fonts.semibold,
      fontSize: 14,
      color: c.ink,
    },
    stepHint: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: c.muted,
      marginTop: 1,
    },
    stepActionBtn: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: isDark ? "rgba(255,255,255,0.08)" : "#E0E7FF",
    },
    stepActionText: {
      fontFamily: fonts.semibold,
      fontSize: 12,
      color: isDark ? "#A5B4FC" : "#4338CA",
    },
    finalBox: {
      marginTop: 8,
      borderTopWidth: 1,
      borderTopColor: isDark ? "rgba(255,255,255,0.08)" : c.line,
      paddingTop: 14,
    },
    finalBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      backgroundColor: "#059669",
      paddingVertical: 12,
      borderRadius: 8,
    },
    finalBtnText: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: "#FFF",
    },
    dischargedBanner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      backgroundColor: isDark ? "#064E3B" : "#ECFDF5",
      borderColor: "#059669",
    },
    dischargedBannerTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: isDark ? "#A7F3D0" : "#065F46",
    },
    dischargedBannerSub: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: isDark ? "#D1FAE5" : "#047857",
      marginTop: 2,
    },
    readmitBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      backgroundColor: "#059669",
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 8,
    },
    readmitBtnText: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: "#FFF",
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.5)",
      justifyContent: "center",
      alignItems: "center",
      padding: 20,
    },
    modalCard: {
      width: "100%",
      maxWidth: 440,
      backgroundColor: c.white,
      borderRadius: 14,
      padding: 20,
      borderWidth: 1,
      borderColor: isDark ? "rgba(255,255,255,0.1)" : c.line,
      gap: 12,
    },
    modalHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
    },
    modalTitle: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: c.ink,
    },
    modalSub: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: c.muted,
      marginTop: 2,
    },
    closeIconBtn: {
      padding: 4,
    },
    fieldLabel: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: c.ink,
      marginTop: 6,
    },
    noteInput: {
      borderWidth: 1,
      borderColor: isDark ? "rgba(255,255,255,0.12)" : c.line,
      borderRadius: 8,
      padding: 10,
      fontFamily: fonts.regular,
      fontSize: 14,
      color: c.ink,
      backgroundColor: isDark ? "rgba(255,255,255,0.04)" : "#FAFAFA",
      textAlignVertical: "top",
      minHeight: 80,
    },
    modalBtnRow: {
      flexDirection: "row",
      justifyContent: "flex-end",
      gap: 10,
      marginTop: 10,
    },
    modalBtn: {
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
    },
    modalCancelBtn: {
      backgroundColor: isDark ? "rgba(255,255,255,0.08)" : c.soft,
    },
    modalConfirmBtn: {
      backgroundColor: "#059669",
    },
    modalBtnText: {
      fontFamily: fonts.semibold,
      fontSize: 14,
    },
  });
}
