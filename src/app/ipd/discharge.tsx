import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Stack, router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SafeAreaView } from "react-native-safe-area-context";
import { swal } from "../../components/swal";
import {
  fetchDischargeDashboard,
  fetchDischargeProcessList,
  toggleDischargeStartStop,
  updateDischargeStatusDirect,
  completePatientDischarge,
  reAdmitPatient,
  type DischargePatientItem,
  type DischargeStepItem,
  type DischargeFilters,
} from "../../services/discharge";
import {
  exportDischargeExcel,
  exportDischargePDF,
  formatDateDDMMYYYY,
  printOrShareDischargeCard,
} from "../../services/discharge-report";
import { DischargeFormModal } from "../../features/ipd/discharge-form-modal";
import { getUserInformation } from "../../core/client";
import { colors as c } from "../../theme";
import { useAppTheme } from "../../core/theme-preferences";

// Status Filter Tabs matching web DischargeDashboard.js
const STATUS_TABS = [
  { id: "1", label: "Initiated", icon: "play-circle-outline", color: "#3B82F6" },
  { id: "", label: "All Patients", icon: "people-outline", color: "#6B7280" },
  { id: "2", label: "Form Done", icon: "document-text-outline", color: "#8B5CF6" },
  { id: "3", label: "Pharmacy", icon: "medkit-outline", color: "#EC4899" },
  { id: "4", label: "Billing", icon: "wallet-outline", color: "#F59E0B" },
  { id: "5", label: "Nursing", icon: "heart-circle-outline", color: "#10B981" },
  { id: "6", label: "Discharged", icon: "checkmark-done-circle-outline", color: "#059669" },
];

const PAY_TYPES = [
  { id: "", label: "All Payers" },
  { id: "1", label: "Self" },
  { id: "2", label: "TPA / Insurance" },
];

const formatDateToYMD = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

export default function DischargeDashboardScreen() {
  const { isDark } = useAppTheme();

  // Filters State
  const todayStr = useMemo(() => formatDateToYMD(new Date()), []);
  const [fromDate, setFromDate] = useState(todayStr);
  const [toDate, setToDate] = useState(todayStr);
  const [activeDatePreset, setActiveDatePreset] = useState<"today" | "yesterday" | "7days" | "month">("today");
  const [selectedStatus, setSelectedStatus] = useState("1"); // Default: Initiated
  const [selectedPayType, setSelectedPayType] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [reloadToken, setReloadToken] = useState(0);

  // Data State
  const [patients, setPatients] = useState<DischargePatientItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | number | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  // Checklist Modal State
  const [checklistModalOpen, setChecklistModalOpen] = useState(false);
  const [checklistLoading, setChecklistLoading] = useState(false);
  const [selectedPatientForChecklist, setSelectedPatientForChecklist] = useState<DischargePatientItem | null>(null);
  const [checklistSteps, setChecklistSteps] = useState<DischargeStepItem[]>([]);

  // Re-admit Modal State
  const [readmitModalOpen, setReadmitModalOpen] = useState(false);
  const [selectedPatientForReadmit, setSelectedPatientForReadmit] = useState<DischargePatientItem | null>(null);
  const [readmitNote, setReadmitNote] = useState("");
  const [readmitBusy, setReadmitBusy] = useState(false);

  // Form Modal & Print State
  const [selectedPatientForForm, setSelectedPatientForForm] = useState<DischargePatientItem | null>(null);
  const [printBusyId, setPrintBusyId] = useState<string | number | null>(null);

  // Load Discharge Patients asynchronously
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const filters: DischargeFilters = {
          fromDate,
          toDate,
          dischargeStatus: selectedStatus,
          patientType: selectedPayType,
          patientSearchName: searchQuery.trim(),
          pagination: "0,25",
        };

        const result = await fetchDischargeDashboard(filters);
        if (active) {
          setPatients(result);
          setLoading(false);
          setRefreshing(false);
        }
      } catch (err: any) {
        if (active) {
          console.error("Discharge load error:", err);
          swal.error("Failed to Load Discharges", err?.message || "Please check connection.");
          setLoading(false);
          setRefreshing(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [fromDate, toDate, selectedStatus, selectedPayType, searchQuery, reloadToken]);

  const refreshList = (isPull = false) => {
    if (isPull) setRefreshing(true);
    else setLoading(true);
    setReloadToken((prev) => prev + 1);
  };

  // Date Presets Handler
  const handleDatePreset = (preset: "today" | "yesterday" | "7days" | "month") => {
    setActiveDatePreset(preset);
    const now = new Date();
    if (preset === "today") {
      const d = formatDateToYMD(now);
      setFromDate(d);
      setToDate(d);
    } else if (preset === "yesterday") {
      const yest = new Date(now);
      yest.setDate(yest.getDate() - 1);
      const d = formatDateToYMD(yest);
      setFromDate(d);
      setToDate(d);
    } else if (preset === "7days") {
      const past = new Date(now);
      past.setDate(past.getDate() - 7);
      setFromDate(formatDateToYMD(past));
      setToDate(formatDateToYMD(now));
    } else if (preset === "month") {
      const past = new Date(now);
      past.setDate(past.getDate() - 30);
      setFromDate(formatDateToYMD(past));
      setToDate(formatDateToYMD(now));
    }
  };

  // Start / Stop Discharge Handler
  const handleToggleStartStop = async (item: DischargePatientItem, start: boolean) => {
    const episodeId = item.tretatmneEpisodeId;
    if (!episodeId) {
      swal.error("Missing Episode ID", "Cannot process discharge for this patient.");
      return;
    }

    const actionName = start ? "Start Discharge" : "Stop Discharge";
    swal.confirm(
      `${actionName}?`,
      `Are you sure you want to ${start ? "initiate" : "pause/stop"} discharge for ${item.patientName || "patient"}?`,
      async () => {
        try {
          setActionBusyId(episodeId);
          const ok = await toggleDischargeStartStop({
            episodeId,
            flag: start ? 1 : 0,
            clientId: item.clientId,
          });
          if (ok) {
            swal.success(
              `${actionName} Successful`,
              `Discharge workflow ${start ? "initiated" : "stopped"} for ${item.patientName}.`,
            );
            refreshList(true);
          } else {
            swal.error("Operation Failed", "Could not update discharge status. Please try again.");
          }
        } catch (err: any) {
          swal.error("Error", err?.message || "Operation failed.");
        } finally {
          setActionBusyId(null);
        }
      },
    );
  };

  // Direct Step Clearance Handler
  const handleClearStep = async (
    item: DischargePatientItem,
    step: 1 | 2 | 3,
    stepLabel: string,
  ) => {
    const episodeId = item.tretatmneEpisodeId;
    if (!episodeId) return;

    swal.confirm(
      `Clear ${stepLabel}?`,
      `Do you want to confirm ${stepLabel} clearance for ${item.patientName}?`,
      async () => {
        try {
          setActionBusyId(episodeId);
          await updateDischargeStatusDirect({
            step,
            episodeId,
            item,
          });
          swal.success(
            "Clearance Updated",
            `${stepLabel} clearance recorded successfully for ${item.patientName}.`,
          );
          refreshList(true);
        } catch (err: any) {
          swal.error("Clearance Failed", err?.message || "Unable to save clearance status.");
        } finally {
          setActionBusyId(null);
        }
      },
    );
  };

  // Complete / Final Discharge Handler
  const handleFinalDischarge = (item: DischargePatientItem) => {
    const episodeId = item.tretatmneEpisodeId;
    if (!episodeId) {
      swal.error("Invalid Episode", "Patient episode record is missing.");
      return;
    }

    if (!item.bedId || String(item.bedId).toLowerCase() === "discharged") {
      swal.warning("Already Discharged", "This patient has already been discharged.");
      return;
    }

    // Step 1 summary must be complete
    const isFormDone = Number(item.disFormStatus) === 1;
    if (!isFormDone) {
      swal.warning(
        "Discharge Form Pending",
        "Please ensure the Discharge Form / Summary is completed before finalizing discharge.",
      );
      return;
    }

    swal.confirm(
      "Confirm Final Discharge?",
      `This will mark ${item.patientName} (UHID: ${item.abrivationId || item.clientId}) as fully discharged and free Bed ${item.bedName || ""}. Proceed?`,
      async () => {
        try {
          setActionBusyId(episodeId);
          const ok = await completePatientDischarge({
            episodeId,
            patientId: item.clientId,
            admissionId: item.addmissionId,
            bedId: item.bedId,
          });

          if (ok) {
            swal.success(
              "Discharge Complete!",
              `${item.patientName} has been successfully discharged. Bed ${item.bedName} is now available.`,
            );
            refreshList(true);
          } else {
            swal.error("Discharge Failed", "The server did not complete the discharge. Please verify clearance steps.");
          }
        } catch (err: any) {
          swal.error("Error Finalizing Discharge", err?.message || "Server request failed.");
        } finally {
          setActionBusyId(null);
        }
      },
    );
  };

  // Open Checklist Modal
  const handleOpenChecklist = async (item: DischargePatientItem) => {
    setSelectedPatientForChecklist(item);
    setChecklistModalOpen(true);
    setChecklistLoading(true);
    try {
      const episodeId = item.tretatmneEpisodeId;
      if (episodeId) {
        const steps = await fetchDischargeProcessList(episodeId);
        setChecklistSteps(steps);
      } else {
        setChecklistSteps([]);
      }
    } catch (err: any) {
      console.error("fetchDischargeProcessList err:", err);
      setChecklistSteps([]);
    } finally {
      setChecklistLoading(false);
    }
  };

  // Re-admit Patient Handler
  const handleConfirmReadmit = async () => {
    if (!selectedPatientForReadmit) return;
    setReadmitBusy(true);
    try {
      const res = await reAdmitPatient({
        wardId: selectedPatientForReadmit.wardId,
        bedId: selectedPatientForReadmit.bedId,
        admissionId: selectedPatientForReadmit.addmissionId,
        episodeId: selectedPatientForReadmit.tretatmneEpisodeId || 0,
        note: readmitNote.trim() || "Re-admitted from Discharge Dashboard",
      });

      if (res === 1) {
        swal.success(
          "Patient Re-admitted",
          `${selectedPatientForReadmit.patientName} has been re-admitted successfully.`,
        );
        setReadmitModalOpen(false);
        setReadmitNote("");
        setSelectedPatientForReadmit(null);
        refreshList(true);
      } else {
        swal.error("Bed Occupied", "The previous bed is not empty. Please assign another bed from IPD.");
      }
    } catch (err: any) {
      swal.error("Re-admission Failed", err?.message || "Could not re-admit patient.");
    } finally {
      setReadmitBusy(false);
    }
  };

  // Print / Share Discharge Summary Card
  const handlePrintDischargeCard = async (
    item: DischargePatientItem,
    action: "print" | "share" = "print",
  ) => {
    const admissionId = item.addmissionId;
    if (!admissionId) {
      swal.error("Print Error", "Admission ID is missing for this patient.");
      return;
    }
    const busyKey = item.tretatmneEpisodeId || admissionId;
    try {
      setPrintBusyId(busyKey);
      await printOrShareDischargeCard(admissionId, item, action);
    } catch (err: any) {
      swal.error("Print Failed", err?.message || "Could not generate discharge card.");
    } finally {
      setPrintBusyId(null);
    }
  };

  // Report Export Handlers (PDF & Excel)
  const handleExportPDF = async () => {
    if (patients.length === 0) {
      swal.warning(
        "No Records to Export",
        "There are no patient records currently matching the selected filters.",
      );
      return;
    }

    try {
      setExportingPdf(true);
      const activeStatusObj = STATUS_TABS.find((t) => t.id === selectedStatus);
      const activePayObj = PAY_TYPES.find((p) => p.id === selectedPayType);
      const userInfo = getUserInformation();
      const clinicName =
        (userInfo as any)?.clinicName ||
        (userInfo as any)?.hospitalName ||
        "SmartCare Health System";

      await exportDischargePDF({
        patients,
        fromDate,
        toDate,
        statusLabel: activeStatusObj ? activeStatusObj.label : "All Patients",
        payTypeLabel: activePayObj ? activePayObj.label : "All Payers",
        searchQuery: searchQuery.trim(),
        clinicName,
      });
      swal.success(
        "PDF Generated",
        `Discharge report with ${patients.length} patient records is ready to share/print.`,
      );
    } catch (err: any) {
      console.error("PDF export error:", err);
      swal.error("Export Failed", err?.message || "Could not generate PDF report.");
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportExcel = async () => {
    if (patients.length === 0) {
      swal.warning(
        "No Records to Export",
        "There are no patient records currently matching the selected filters.",
      );
      return;
    }

    try {
      setExportingExcel(true);
      const activeStatusObj = STATUS_TABS.find((t) => t.id === selectedStatus);
      const activePayObj = PAY_TYPES.find((p) => p.id === selectedPayType);
      const userInfo = getUserInformation();
      const clinicName =
        (userInfo as any)?.clinicName ||
        (userInfo as any)?.hospitalName ||
        "SmartCare Health System";

      await exportDischargeExcel({
        patients,
        fromDate,
        toDate,
        statusLabel: activeStatusObj ? activeStatusObj.label : "All Patients",
        payTypeLabel: activePayObj ? activePayObj.label : "All Payers",
        searchQuery: searchQuery.trim(),
        clinicName,
      });
      swal.success(
        "Excel Export Ready",
        `Discharge report spreadsheet with ${patients.length} records is ready to share.`,
      );
    } catch (err: any) {
      console.error("Excel export error:", err);
      swal.error("Export Failed", err?.message || "Could not generate Excel spreadsheet.");
    } finally {
      setExportingExcel(false);
    }
  };

  // Render Patient Card
  const renderPatientCard = ({ item }: { item: DischargePatientItem }) => {
    const isBusy = actionBusyId === item.tretatmneEpisodeId;
    const isInitiated = Number(item.disInitiateStatus) === 1;
    const isFormDone = Number(item.disFormStatus) === 1;
    const isMedDone = Number(item.disMedicineStatus) === 1;
    const isBillDone = Number(item.disBillStatus) === 1;
    const isNurseDone = Number(item.disNursingStatus) === 1;
    const isDischarged = selectedStatus === "6" || !item.bedId || item.dischargeEndDate != null;

    return (
      <View style={[styles.card, isDark && styles.cardDark]}>
        {/* Top Badges & Meta */}
        <View style={styles.cardHeader}>
          <View style={{ flex: 1 }}>
            <View style={styles.badgeRow}>
              <View style={[styles.badge, { backgroundColor: "#EEF2FF" }]}>
                <Ionicons name="finger-print" size={11} color="#4F46E5" />
                <Text style={[styles.badgeText, { color: "#4F46E5" }]}>
                  {item.abrivationId || item.clientId || "UHID"}
                </Text>
              </View>
              <View style={[styles.badge, { backgroundColor: "#F0FDF4" }]}>
                <Ionicons name="bed-outline" size={11} color="#15803D" />
                <Text style={[styles.badgeText, { color: "#15803D" }]}>
                  {item.bedName || "Bed"} • {item.wardName || "Ward"}
                </Text>
              </View>
              {item.payBy ? (
                <View style={[styles.badge, { backgroundColor: "#FFF7ED" }]}>
                  <Ionicons name="card-outline" size={11} color="#C2410C" />
                  <Text style={[styles.badgeText, { color: "#C2410C" }]}>
                    {item.payBy}
                  </Text>
                </View>
              ) : null}
            </View>

            <Text style={[styles.patientName, isDark && styles.textWhite]}>
              {item.patientName || "Patient"}
            </Text>

            <Text style={styles.subInfoText}>
              {item.age ? `${item.age} yrs` : ""} {item.gender ? `• ${item.gender}` : ""}{" "}
              {item.practitionerName ? `• Dr. ${item.practitionerName}` : ""}
            </Text>
          </View>

          {/* Turnaround Time (TAT) Badge */}
          {item.diffTime ? (
            <View style={styles.tatBox}>
              <Ionicons name="time-outline" size={12} color="#4B5563" />
              <Text style={styles.tatText}>{item.diffTime}</Text>
            </View>
          ) : null}
        </View>

        {/* 4-Step Discharge Progress Stepper */}
        <View style={styles.stepperContainer}>
          <Text style={styles.stepperHeader}>DISCHARGE CLEARANCE WORKFLOW</Text>

          <View style={styles.stepGrid}>
            {/* Step 1: Summary Form */}
            <View style={[styles.stepItem, isFormDone ? styles.stepItemDone : styles.stepItemPending]}>
              <View style={styles.stepTitleRow}>
                <Ionicons
                  name={isFormDone ? "checkmark-circle" : "ellipse-outline"}
                  size={14}
                  color={isFormDone ? "#10B981" : "#9CA3AF"}
                />
                <Text style={[styles.stepTitle, isFormDone && styles.stepTitleDone]}>
                  1. Form / Summary
                </Text>
              </View>
              <Text style={styles.stepSubText}>
                {isFormDone ? (formatDateDDMMYYYY(item.disFormTime, true) || "Completed") : "Pending"}
              </Text>
              <Pressable
                onPress={() => setSelectedPatientForForm(item)}
                style={[styles.stepMiniBtn, { backgroundColor: isFormDone ? "#ECFDF5" : "#EEF2FF" }]}
              >
                <Text style={[styles.stepMiniBtnText, { color: isFormDone ? "#059669" : "#4338CA" }]}>
                  {isFormDone ? "Edit Form" : "Fill Form"}
                </Text>
              </Pressable>
            </View>

            {/* Step 2: Medicine Clearance */}
            <View style={[styles.stepItem, isMedDone ? styles.stepItemDone : styles.stepItemPending]}>
              <View style={styles.stepTitleRow}>
                <Ionicons
                  name={isMedDone ? "checkmark-circle" : "ellipse-outline"}
                  size={14}
                  color={isMedDone ? "#10B981" : "#9CA3AF"}
                />
                <Text style={[styles.stepTitle, isMedDone && styles.stepTitleDone]}>
                  2. Pharmacy
                </Text>
              </View>
              <Text style={styles.stepSubText}>
                {isMedDone ? (formatDateDDMMYYYY(item.disMdicineTime, true) || "Cleared") : "Pending"}
              </Text>
              {!isMedDone && isInitiated ? (
                <Pressable
                  onPress={() => handleClearStep(item, 1, "Pharmacy / Medicine")}
                  disabled={isBusy}
                  style={styles.stepMiniBtn}
                >
                  <Text style={styles.stepMiniBtnText}>Clear Now</Text>
                </Pressable>
              ) : null}
            </View>

            {/* Step 3: Billing Clearance */}
            <View style={[styles.stepItem, isBillDone ? styles.stepItemDone : styles.stepItemPending]}>
              <View style={styles.stepTitleRow}>
                <Ionicons
                  name={isBillDone ? "checkmark-circle" : "ellipse-outline"}
                  size={14}
                  color={isBillDone ? "#10B981" : "#9CA3AF"}
                />
                <Text style={[styles.stepTitle, isBillDone && styles.stepTitleDone]}>
                  3. Billing
                </Text>
              </View>
              <Text style={styles.stepSubText}>
                {isBillDone ? (formatDateDDMMYYYY(item.disBillTime, true) || "Settled") : "Pending"}
              </Text>
              {!isBillDone && isInitiated ? (
                <Pressable
                  onPress={() => handleClearStep(item, 2, "Billing / Settlement")}
                  disabled={isBusy}
                  style={[styles.stepMiniBtn, { backgroundColor: "#FEF3C7" }]}
                >
                  <Text style={[styles.stepMiniBtnText, { color: "#B45309" }]}>Clear Now</Text>
                </Pressable>
              ) : null}
            </View>

            {/* Step 4: Nursing Advice */}
            <View style={[styles.stepItem, isNurseDone ? styles.stepItemDone : styles.stepItemPending]}>
              <View style={styles.stepTitleRow}>
                <Ionicons
                  name={isNurseDone ? "checkmark-circle" : "ellipse-outline"}
                  size={14}
                  color={isNurseDone ? "#10B981" : "#9CA3AF"}
                />
                <Text style={[styles.stepTitle, isNurseDone && styles.stepTitleDone]}>
                  4. Nursing
                </Text>
              </View>
              <Text style={styles.stepSubText}>
                {isNurseDone ? (formatDateDDMMYYYY(item.disNursingTime, true) || "Cleared") : "Pending"}
              </Text>
              {!isNurseDone && isInitiated ? (
                <Pressable
                  onPress={() => handleClearStep(item, 3, "Nursing Advice")}
                  disabled={isBusy}
                  style={[styles.stepMiniBtn, { backgroundColor: "#D1FAE5" }]}
                >
                  <Text style={[styles.stepMiniBtnText, { color: "#065F46" }]}>Clear Now</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>

        {/* Action Controls Bar */}
        <View style={styles.cardActionsContainer}>
          {/* Secondary Actions (Checklist, Form, Print, Pause) */}
          <View style={styles.secondaryActionsRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="View checklist"
              onPress={() => handleOpenChecklist(item)}
              style={styles.checklistBtn}
            >
              <Ionicons name="list-outline" size={15} color="#4F46E5" />
              <Text style={styles.checklistBtnText}>Checklist</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open discharge form"
              onPress={() => setSelectedPatientForForm(item)}
              style={[styles.checklistBtn, { backgroundColor: isDark ? "#312E81" : "#EEF2FF" }]}
            >
              <Ionicons name="document-text-outline" size={15} color="#4F46E5" />
              <Text style={styles.checklistBtnText}>Form</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Print discharge card"
              onPress={() => handlePrintDischargeCard(item, "print")}
              disabled={printBusyId === (item.tretatmneEpisodeId || item.addmissionId)}
              style={[styles.checklistBtn, { backgroundColor: isDark ? "#064E3B" : "#ECFDF5" }]}
            >
              {printBusyId === (item.tretatmneEpisodeId || item.addmissionId) ? (
                <ActivityIndicator size="small" color="#059669" />
              ) : (
                <>
                  <Ionicons name="print-outline" size={15} color="#059669" />
                  <Text style={[styles.checklistBtnText, { color: "#059669" }]}>Print</Text>
                </>
              )}
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Share discharge card"
              onPress={() => handlePrintDischargeCard(item, "share")}
              disabled={printBusyId === (item.tretatmneEpisodeId || item.addmissionId)}
              style={styles.iconActionBtn}
            >
              <Ionicons name="share-social-outline" size={15} color={c.primary} />
            </Pressable>

            {isInitiated && !isDischarged ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Pause discharge"
                onPress={() => handleToggleStartStop(item, false)}
                disabled={isBusy}
                style={styles.stopBtn}
              >
                <Ionicons name="pause" size={13} color="#B45309" />
                <Text style={styles.stopBtnText}>Pause</Text>
              </Pressable>
            ) : null}
          </View>

          {/* Primary Action Button (Full Width) */}
          {isDischarged ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Re-admit patient"
              onPress={() => {
                setSelectedPatientForReadmit(item);
                setReadmitModalOpen(true);
              }}
              style={styles.readmitBtn}
            >
              <Ionicons name="refresh-circle-outline" size={16} color="#DC2626" />
              <Text style={styles.readmitBtnText}>Re-admit Patient</Text>
            </Pressable>
          ) : isInitiated ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Final discharge"
              onPress={() => handleFinalDischarge(item)}
              disabled={isBusy}
              style={styles.finalBtn}
            >
              {isBusy ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="checkmark-done" size={16} color="#FFFFFF" />
                  <Text style={styles.finalBtnText}>Complete Discharge</Text>
                </>
              )}
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Start discharge"
              onPress={() => handleToggleStartStop(item, true)}
              disabled={isBusy}
              style={styles.startBtn}
            >
              {isBusy ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="play" size={15} color="#FFFFFF" />
                  <Text style={styles.startBtnText}>Start Discharge</Text>
                </>
              )}
            </Pressable>
          )}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.safeArea, isDark && styles.safeAreaDark]} edges={["top", "bottom"]}>
      {/* Header with Custom Back Button */}
      <Stack.Screen
        options={{
          headerShown: false,
        }}
      />
      <View style={[styles.header, isDark && styles.headerDark]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))}
          hitSlop={10}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={22} color={isDark ? "#FFFFFF" : c.ink} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, isDark && styles.textWhite]}>
            Discharge Dashboard
          </Text>
          <Text style={styles.headerSubtitle}>
            {patients.length} Patient{patients.length !== 1 ? "s" : ""} in clearance pipeline
          </Text>
        </View>

        <Pressable
          onPress={() => refreshList(true)}
          style={styles.headerRefreshBtn}
          accessibilityRole="button"
          accessibilityLabel="Refresh list"
        >
          <Ionicons name="refresh" size={20} color={c.primary} />
        </Pressable>
      </View>

      {/* Date Filter Presets */}
      <View style={styles.datePresetRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
          {[
            { id: "today", label: "Today" },
            { id: "yesterday", label: "Yesterday" },
            { id: "7days", label: "Last 7 Days" },
            { id: "month", label: "Last 30 Days" },
          ].map((preset) => {
            const active = activeDatePreset === preset.id;
            return (
              <Pressable
                key={preset.id}
                onPress={() => handleDatePreset(preset.id as any)}
                style={[styles.datePresetChip, active && styles.datePresetChipActive]}
              >
                <Text style={[styles.datePresetText, active && styles.datePresetTextActive]}>
                  {preset.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={styles.dateRangeBadgeContainer}>
          <Ionicons name="calendar-outline" size={12} color={isDark ? "#94A3B8" : "#64748B"} />
          <Text style={[styles.dateRangeBadgeText, isDark && styles.textWhite]}>
            Active Range: <Text style={{ fontFamily: "Poppins_600SemiBold" }}>{formatDateDDMMYYYY(fromDate)}</Text> to <Text style={{ fontFamily: "Poppins_600SemiBold" }}>{formatDateDDMMYYYY(toDate)}</Text>
          </Text>
        </View>
      </View>

      {/* Search Input Bar */}
      <View style={styles.searchContainer}>
        <Ionicons name="search" size={17} color={c.muted} style={{ marginLeft: 10 }} />
        <TextInput
          style={[styles.searchInput, isDark && styles.textWhite]}
          placeholder="Search by Patient Name, UHID, or IPD No..."
          placeholderTextColor={c.muted}
          value={searchQuery}
          onChangeText={setSearchQuery}
          onSubmitEditing={() => refreshList()}
          returnKeyType="search"
        />
        {searchQuery.length > 0 ? (
          <Pressable onPress={() => setSearchQuery("")} hitSlop={8} style={{ paddingRight: 10 }}>
            <Ionicons name="close-circle" size={18} color={c.muted} />
          </Pressable>
        ) : null}
      </View>

      {/* Status Filter Horizontal Tabs */}
      <View style={styles.statusTabsWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.statusTabsScroll}
        >
          {STATUS_TABS.map((tab) => {
            const isSelected = selectedStatus === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => setSelectedStatus(tab.id)}
                style={[
                  styles.statusTabPill,
                  isSelected && { backgroundColor: tab.color, borderColor: tab.color },
                ]}
              >
                <Ionicons
                  name={tab.icon as any}
                  size={14}
                  color={isSelected ? "#FFFFFF" : tab.color}
                />
                <Text
                  style={[
                    styles.statusTabPillText,
                    isSelected ? { color: "#FFFFFF", fontFamily: "Poppins_600SemiBold" } : { color: tab.color },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Patient Type Segmented Tabs */}
      <View style={styles.payTypeRow}>
        {PAY_TYPES.map((pt) => {
          const isSelected = selectedPayType === pt.id;
          return (
            <Pressable
              key={pt.id}
              onPress={() => setSelectedPayType(pt.id)}
              style={[styles.payTypePill, isSelected && styles.payTypePillActive]}
            >
              <Text
                style={[
                  styles.payTypePillText,
                  isSelected && styles.payTypePillTextActive,
                ]}
              >
                {pt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Export & Summary Bar */}
      <View style={[styles.exportBar, isDark && styles.exportBarDark]}>
        <View style={styles.exportCountContainer}>
          <Ionicons name="people" size={14} color={isDark ? "#94A3B8" : "#64748B"} />
          <Text style={[styles.exportCountText, isDark && styles.textWhite]}>
            {patients.length} Patient{patients.length !== 1 ? "s" : ""}
          </Text>
        </View>

        <View style={styles.exportBtnGroup}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Export PDF"
            onPress={handleExportPDF}
            disabled={exportingPdf || loading}
            style={[
              styles.exportBtn,
              styles.exportBtnPdf,
              (exportingPdf || loading) && { opacity: 0.6 },
            ]}
          >
            {exportingPdf ? (
              <ActivityIndicator size="small" color="#DC2626" />
            ) : (
              <>
                <Ionicons name="document-text" size={14} color="#DC2626" />
                <Text style={styles.exportBtnPdfText}>PDF</Text>
              </>
            )}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Export Excel"
            onPress={handleExportExcel}
            disabled={exportingExcel || loading}
            style={[
              styles.exportBtn,
              styles.exportBtnExcel,
              (exportingExcel || loading) && { opacity: 0.6 },
            ]}
          >
            {exportingExcel ? (
              <ActivityIndicator size="small" color="#059669" />
            ) : (
              <>
                <Ionicons name="grid" size={14} color="#059669" />
                <Text style={styles.exportBtnExcelText}>Excel</Text>
              </>
            )}
          </Pressable>
        </View>
      </View>

      {/* Main List */}
      {loading ? (
        <View style={styles.loadingCenter}>
          <ActivityIndicator size="large" color={c.primary} />
          <Text style={styles.loadingText}>Fetching discharge records...</Text>
        </View>
      ) : (
        <FlatList
          data={patients}
          keyExtractor={(item, index) =>
            String(item.tretatmneEpisodeId || item.addmissionId || index)
          }
          renderItem={renderPatientCard}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => refreshList(true)}
              tintColor={c.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIconCircle}>
                <Ionicons name="folder-open-outline" size={38} color={c.muted} />
              </View>
              <Text style={[styles.emptyTitle, isDark && styles.textWhite]}>
                No Patients Found
              </Text>
              <Text style={styles.emptySubtitle}>
                No discharge records match your chosen date and filter criteria.
              </Text>
              {(searchQuery || selectedStatus !== "1") ? (
                <Pressable
                  onPress={() => {
                    setSearchQuery("");
                    setSelectedStatus("1");
                    setSelectedPayType("");
                  }}
                  style={styles.emptyResetBtn}
                >
                  <Text style={styles.emptyResetBtnText}>Reset Filters</Text>
                </Pressable>
              ) : null}
            </View>
          }
        />
      )}

      {/* Checklist Bottom Sheet / Modal */}
      <Modal
        visible={checklistModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setChecklistModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, isDark && styles.modalSheetDark]}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, isDark && styles.textWhite]}>
                  Discharge Checklist
                </Text>
                <Text style={styles.modalSubtitle}>
                  {selectedPatientForChecklist?.patientName || "Patient"} •{" "}
                  {selectedPatientForChecklist?.abrivationId || "UHID"}
                </Text>
              </View>
              <Pressable
                onPress={() => setChecklistModalOpen(false)}
                hitSlop={8}
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={22} color={c.ink} />
              </Pressable>
            </View>

            <ScrollView style={styles.modalScroll}>
              {checklistLoading ? (
                <View style={{ padding: 30, alignItems: "center" }}>
                  <ActivityIndicator size="small" color={c.primary} />
                  <Text style={{ marginTop: 10, color: c.muted }}>
                    Loading checklist items...
                  </Text>
                </View>
              ) : checklistSteps.length === 0 ? (
                <View style={{ padding: 30, alignItems: "center" }}>
                  <Ionicons name="checkbox-outline" size={36} color={c.muted} />
                  <Text style={{ marginTop: 10, color: c.muted, textAlign: "center" }}>
                    No specific checklist items defined for this discharge episode.
                  </Text>
                </View>
              ) : (
                checklistSteps.map((step, sIdx) => (
                  <View key={String(step.stepid || sIdx)} style={styles.stepGroupCard}>
                    <View style={styles.stepGroupHeader}>
                      <Ionicons
                        name={Number(step.status) === 1 ? "checkmark-circle" : "ellipse-outline"}
                        size={18}
                        color={Number(step.status) === 1 ? "#10B981" : "#9CA3AF"}
                      />
                      <Text style={styles.stepGroupTitle}>
                        Step {step.stepid}: {step.stepname || "Clearance Check"}
                      </Text>
                    </View>

                    {step.discharge_checklist_name_array?.map((item, cIdx) => (
                      <View
                        key={String(item.discharge_check_name_id_patient || cIdx)}
                        style={styles.checklistRow}
                      >
                        <Ionicons
                          name={Number(item.status) === 1 ? "checkbox" : "square-outline"}
                          size={18}
                          color={Number(item.status) === 1 ? c.primary : c.muted}
                        />
                        <Text
                          style={[
                            styles.checklistLabel,
                            Number(item.status) === 1 && styles.checklistLabelDone,
                          ]}
                        >
                          {item.discharge_check_name}
                        </Text>
                      </View>
                    ))}
                  </View>
                ))
              )}
            </ScrollView>

            <Pressable
              onPress={() => setChecklistModalOpen(false)}
              style={styles.modalDoneBtn}
            >
              <Text style={styles.modalDoneBtnText}>Done</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Re-admit Modal */}
      <Modal
        visible={readmitModalOpen}
        animationType="fade"
        transparent
        onRequestClose={() => setReadmitModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.dialogCard, isDark && styles.cardDark]}>
            <View style={styles.dialogHeader}>
              <Ionicons name="refresh-circle" size={32} color="#DC2626" />
              <Text style={[styles.dialogTitle, isDark && styles.textWhite]}>
                Re-admit Patient
              </Text>
              <Text style={styles.dialogSubtitle}>
                Re-admit {selectedPatientForReadmit?.patientName} to Ward{" "}
                {selectedPatientForReadmit?.wardName} (Bed {selectedPatientForReadmit?.bedName})?
              </Text>
            </View>

            <TextInput
              style={styles.dialogInput}
              placeholder="Enter re-admission note / reason..."
              placeholderTextColor={c.muted}
              value={readmitNote}
              onChangeText={setReadmitNote}
              multiline
              numberOfLines={3}
            />

            <View style={styles.dialogActions}>
              <Pressable
                onPress={() => setReadmitModalOpen(false)}
                style={styles.dialogCancelBtn}
              >
                <Text style={styles.dialogCancelText}>Cancel</Text>
              </Pressable>

              <Pressable
                onPress={handleConfirmReadmit}
                disabled={readmitBusy}
                style={styles.dialogConfirmBtn}
              >
                {readmitBusy ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.dialogConfirmText}>Re-admit Now</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Discharge Form Modal */}
      <DischargeFormModal
        visible={!!selectedPatientForForm}
        admissionId={selectedPatientForForm?.addmissionId || ""}
        patientId={selectedPatientForForm?.clientId}
        patientData={selectedPatientForForm}
        onClose={() => setSelectedPatientForForm(null)}
        onSaved={() => {
          refreshList(true);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#F8FAFC",
  },
  safeAreaDark: {
    backgroundColor: "#0B1120",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
    gap: 12,
  },
  headerDark: {
    backgroundColor: "#1E293B",
    borderBottomColor: "#334155",
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F1F5F9",
  },
  headerTitle: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 18,
    color: "#0F172A",
  },
  headerSubtitle: {
    fontFamily: "Poppins_400Regular",
    fontSize: 11,
    color: "#64748B",
    marginTop: -2,
  },
  headerRefreshBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EEF2FF",
  },
  datePresetRow: {
    paddingVertical: 10,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  datePresetChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: "#F1F5F9",
  },
  datePresetChipActive: {
    backgroundColor: c.primary,
  },
  datePresetText: {
    fontFamily: "Poppins_500Medium",
    fontSize: 12,
    color: "#475569",
  },
  datePresetTextActive: {
    color: "#FFFFFF",
  },
  dateRangeBadgeContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 8,
    paddingHorizontal: 16,
  },
  dateRangeBadgeText: {
    fontFamily: "Poppins_400Regular",
    fontSize: 11,
    color: "#64748B",
  },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginTop: 10,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontFamily: "Poppins_400Regular",
    fontSize: 13,
    color: "#0F172A",
    paddingHorizontal: 10,
  },
  statusTabsWrapper: {
    marginVertical: 10,
  },
  statusTabsScroll: {
    paddingHorizontal: 16,
    gap: 8,
  },
  statusTabPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "#FFFFFF",
  },
  statusTabPillText: {
    fontFamily: "Poppins_500Medium",
    fontSize: 12,
  },
  payTypeRow: {
    flexDirection: "row",
    paddingHorizontal: 16,
    marginBottom: 8,
    gap: 8,
  },
  payTypePill: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#E2E8F0",
  },
  payTypePillActive: {
    backgroundColor: "#1E293B",
  },
  payTypePillText: {
    fontFamily: "Poppins_500Medium",
    fontSize: 11,
    color: "#475569",
  },
  payTypePillTextActive: {
    color: "#FFFFFF",
  },
  exportBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: "#F8FAFC",
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#E2E8F0",
    marginBottom: 8,
  },
  exportBarDark: {
    backgroundColor: "#1E293B",
    borderColor: "#334155",
  },
  exportCountContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  exportCountText: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 12,
    color: "#334155",
  },
  exportBtnGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  exportBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  exportBtnPdf: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
  },
  exportBtnPdfText: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 11,
    color: "#DC2626",
  },
  exportBtnExcel: {
    backgroundColor: "#ECFDF5",
    borderColor: "#A7F3D0",
  },
  exportBtnExcelText: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 11,
    color: "#059669",
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 40,
    gap: 12,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  cardDark: {
    backgroundColor: "#1E293B",
    borderColor: "#334155",
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 6,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeText: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 10,
  },
  patientName: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 15,
    color: "#0F172A",
  },
  textWhite: {
    color: "#F8FAFC",
  },
  subInfoText: {
    fontFamily: "Poppins_400Regular",
    fontSize: 11,
    color: "#64748B",
    marginTop: 2,
  },
  tatBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "#F1F5F9",
  },
  tatText: {
    fontFamily: "Poppins_500Medium",
    fontSize: 10,
    color: "#475569",
  },
  stepperContainer: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  stepperHeader: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 10,
    color: "#94A3B8",
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  stepGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  stepItem: {
    flex: 1,
    minWidth: "46%",
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  stepItemDone: {
    backgroundColor: "#F0FDF4",
    borderColor: "#BBF7D0",
  },
  stepItemPending: {
    backgroundColor: "#F8FAFC",
    borderColor: "#E2E8F0",
  },
  stepTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  stepTitle: {
    fontFamily: "Poppins_500Medium",
    fontSize: 11,
    color: "#64748B",
  },
  stepTitleDone: {
    color: "#15803D",
  },
  stepSubText: {
    fontFamily: "Poppins_400Regular",
    fontSize: 9,
    color: "#94A3B8",
    marginTop: 2,
    marginLeft: 18,
  },
  stepMiniBtn: {
    marginTop: 6,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
    backgroundColor: "#FCE7F3",
    alignSelf: "flex-start",
    marginLeft: 18,
  },
  stepMiniBtnText: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 9,
    color: "#BE185D",
  },
  cardActionsContainer: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
    gap: 10,
  },
  secondaryActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  checklistBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: "#EEF2FF",
  },
  checklistBtnText: {
    fontFamily: "Poppins_500Medium",
    fontSize: 12,
    color: "#4F46E5",
  },
  iconActionBtn: {
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  stopBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: "#FEF3C7",
  },
  stopBtnText: {
    fontFamily: "Poppins_500Medium",
    fontSize: 12,
    color: "#B45309",
  },
  finalBtn: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: "#059669",
  },
  finalBtnText: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 13,
    color: "#FFFFFF",
  },
  startBtn: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: c.primary,
  },
  startBtnText: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 13,
    color: "#FFFFFF",
  },
  readmitBtn: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: "#FEE2E2",
  },
  readmitBtnText: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 12,
    color: "#DC2626",
  },
  loadingCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 30,
  },
  loadingText: {
    fontFamily: "Poppins_400Regular",
    fontSize: 13,
    color: "#64748B",
    marginTop: 10,
  },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
    paddingHorizontal: 20,
  },
  emptyIconCircle: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  emptyTitle: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 16,
    color: "#0F172A",
  },
  emptySubtitle: {
    fontFamily: "Poppins_400Regular",
    fontSize: 12,
    color: "#64748B",
    textAlign: "center",
    marginTop: 4,
    maxWidth: 260,
  },
  emptyResetBtn: {
    marginTop: 14,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: c.primary,
  },
  emptyResetBtnText: {
    fontFamily: "Poppins_500Medium",
    fontSize: 12,
    color: "#FFFFFF",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: "80%",
    padding: 16,
  },
  modalSheetDark: {
    backgroundColor: "#1E293B",
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  modalTitle: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 16,
    color: "#0F172A",
  },
  modalSubtitle: {
    fontFamily: "Poppins_400Regular",
    fontSize: 12,
    color: "#64748B",
  },
  modalCloseBtn: {
    padding: 6,
  },
  modalScroll: {
    marginVertical: 12,
  },
  stepGroupCard: {
    marginBottom: 14,
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  stepGroupHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  stepGroupTitle: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 13,
    color: "#1E293B",
  },
  checklistRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
    paddingLeft: 10,
  },
  checklistLabel: {
    fontFamily: "Poppins_400Regular",
    fontSize: 12,
    color: "#334155",
    flex: 1,
  },
  checklistLabelDone: {
    color: "#10B981",
  },
  modalDoneBtn: {
    backgroundColor: c.primary,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  modalDoneBtnText: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 14,
    color: "#FFFFFF",
  },
  dialogCard: {
    backgroundColor: "#FFFFFF",
    marginHorizontal: 24,
    marginBottom: "auto",
    marginTop: "auto",
    borderRadius: 16,
    padding: 20,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 5,
  },
  dialogHeader: {
    alignItems: "center",
    marginBottom: 14,
  },
  dialogTitle: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 16,
    color: "#0F172A",
    marginTop: 8,
  },
  dialogSubtitle: {
    fontFamily: "Poppins_400Regular",
    fontSize: 12,
    color: "#64748B",
    textAlign: "center",
    marginTop: 4,
  },
  dialogInput: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 10,
    padding: 10,
    fontFamily: "Poppins_400Regular",
    fontSize: 12,
    color: "#0F172A",
    minHeight: 70,
    textAlignVertical: "top",
    marginBottom: 16,
  },
  dialogActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
  },
  dialogCancelBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: "#F1F5F9",
  },
  dialogCancelText: {
    fontFamily: "Poppins_500Medium",
    fontSize: 12,
    color: "#475569",
  },
  dialogConfirmBtn: {
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 8,
    backgroundColor: "#DC2626",
  },
  dialogConfirmText: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 12,
    color: "#FFFFFF",
  },
});

