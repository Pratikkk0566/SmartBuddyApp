/* These effects synchronize server-backed form state when a modal or appointment changes. */
/* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */
import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import * as Print from "expo-print";
import { Button, ErrorNotice, swal } from "../../components/ui";
import { useAppTheme } from "../../core/theme-preferences";
import { fonts, type AppThemeName, colors as baseColors } from "../../theme";
import { text, type RecordData } from "../../core/contracts";
import {
  addOpdCharges,
  completeOpdConsultation,
  finalCompleteOpdAppointment,
  isOpdPatientAdmitted,
  loadOpdChargeMasters,
  loadOpdChargeTypes,
  loadOpdInvestigationTypes,
  loadOpdPatientNotes,
  loadOpdVitals,
  saveOpdAllergy,
  saveOpdClinicalNote,
  saveOpdFollowUp,
  saveOpdInvestigationRequest,
  saveOpdPrescription,
  saveOpdVitals,
  searchOpdInvestigationTests,
  searchOpdMedicines,
  updateOpdAppointmentActivity,
  type OpdPatientNoteItem,
} from "../../services/opd";
import { OpdVitalsModal } from "./opd-vitals-modal";
import { OpdVitalsStatisticsModal } from "./opd-vitals-statistics-modal";
import { OpdPatientEditModal } from "./opd-patient-edit-modal";
import { OpdBarcodeCard } from "./opd-barcode-card";
import {
  OpdAddNoteModal,
  OpdApplyPackageModal,
  OpdDeclarationModal,
  OpdUploadDocsModal,
  OpdViewAccountModal,
} from "./opd-action-panels";
import { OpdOverviewSection } from "./sections/opd-overview-section";
import { OpdActionsSection } from "./sections/opd-actions-section";
import { OpdNotesSection } from "./sections/opd-notes-section";
import { OpdPrescriptionSection } from "./sections/opd-prescription-section";
import { OpdInvestigationSection } from "./sections/opd-investigation-section";
import { OpdChargeSection } from "./sections/opd-charge-section";
import { OpdClinicalSection } from "./sections/opd-clinical-section";
import type {
  OpdAppointmentSlot,
  OpdInvestigationDraft,
  OpdPatientInfo,
  OpdVitalsData,
} from "./types";

type ThemeColors = typeof baseColors;
type Tab = "home" | "actions" | "prescription" | "investigation" | "charge" | "clinical" | "notes";
type SectionActionKey =
  | Tab
  | "arrived"
  | "being_seen"
  | "complete_session"
  | "final_complete"
  | "dna"
  | "vitals"
  | "stats"
  | "edit"
  | "barcode"
  | "add_note"
  | "account"
  | "package"
  | "docs"
  | "declaration"
  | "to_ipd";

const OPD_SECTIONS: {
  key: SectionActionKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  isModal?: boolean;
}[] = [
  { key: "home", label: "Overview", icon: "reader-outline" },
  { key: "actions", label: "Session Status & Follow-up", icon: "git-branch-outline" },
  { key: "arrived", label: "Patient has Arrived", icon: "walk-outline", isModal: true },
  { key: "being_seen", label: "Client is Being Seen", icon: "eye-outline", isModal: true },
  { key: "complete_session", label: "Complete Session", icon: "checkmark-circle-outline", isModal: true },
  { key: "final_complete", label: "Final Complete", icon: "checkmark-done-circle-outline", isModal: true },
  { key: "dna", label: "Client did Not Attend (DNA)", icon: "close-circle-outline", isModal: true },
  { key: "vitals", label: "Vitals & History", icon: "pulse-outline", isModal: true },
  { key: "stats", label: "Vitals Statistics", icon: "stats-chart-outline", isModal: true },
  { key: "prescription", label: "Request Prescription", icon: "medkit-outline" },
  { key: "investigation", label: "Request Investigation", icon: "flask-outline" },
  { key: "charge", label: "Add Charge", icon: "receipt-outline" },
  { key: "clinical", label: "Clinical Assessment", icon: "clipboard-outline" },
  { key: "notes", label: "Notes", icon: "document-text-outline" },
  { key: "add_note", label: "Add Note", icon: "add-circle-outline", isModal: true },
  { key: "account", label: "View Account", icon: "wallet-outline", isModal: true },
  { key: "package", label: "Apply Package", icon: "cube-outline", isModal: true },
  { key: "docs", label: "Upload Docs", icon: "cloud-upload-outline", isModal: true },
  { key: "declaration", label: "Declaration Form", icon: "document-attach-outline", isModal: true },
  { key: "edit", label: "Edit Patient", icon: "create-outline", isModal: true },
  { key: "barcode", label: "Patient Barcode", icon: "barcode-outline", isModal: true },
  { key: "to_ipd", label: "Shift to IPD", icon: "bed-outline", isModal: true },
];

const toItems = (value: string) =>
  value
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);

const valueOf = (row: RecordData, ...keys: string[]) => text(row, ...keys);

interface PrescribedMedicineItem {
  id: string;
  medicine: RecordData;
  medicineName: string;
  dosage: string;
  days: string;
  quantity: string;
  frequency: string;
  route: string;
  instructions: string;
}

interface AddedChargeItem {
  id: string;
  chargeId: string;
  chargeName: string;
  chargeTypeId: string;
  chargeTypeName: string;
  unitPrice: number;
  quantity: number;
  discount: number;
  total: number;
}

export function OpdWorkspace({
  visible,
  patient,
  slot,
  onClose,
  onStatusUpdated,
}: {
  visible: boolean;
  patient: OpdPatientInfo | null;
  slot?: OpdAppointmentSlot | null;
  onClose: () => void;
  onStatusUpdated?: () => void;
}) {
  const { isDark, theme, colors: c } = useAppTheme();
  const s = useMemo(() => createWorkspaceStyles(c, isDark, theme), [c, isDark, theme]);

  const [tab, setTab] = useState<Tab>("home");
  const [vitalsOpen, setVitalsOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [viewAccountOpen, setViewAccountOpen] = useState(false);
  const [applyPackageOpen, setApplyPackageOpen] = useState(false);
  const [uploadDocsOpen, setUploadDocsOpen] = useState(false);
  const [addNoteOpen, setAddNoteOpen] = useState(false);
  const [declarationOpen, setDeclarationOpen] = useState(false);
  const [barcodeOpen, setBarcodeOpen] = useState(false);
  const [sectionMenuOpen, setSectionMenuOpen] = useState(false);
  const [notesList, setNotesList] = useState<OpdPatientNoteItem[]>([]);
  const [vitals, setVitals] = useState<OpdVitalsData | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [localSlotStatus, setLocalSlotStatus] = useState<string>("");

  useEffect(() => {
    setLocalSlotStatus("");
  }, [slot?.appointmentId, slot?.status]);

  const effectiveSlot = useMemo(
    () => (slot ? { ...slot, status: (localSlotStatus || slot.status) as any } : slot),
    [slot, localSlotStatus],
  );

  // Clinical Assessment state
  const [clinical, setClinical] = useState({
    complaints: "",
    diagnosis: "",
    allergies: "",
    prescription: "",
    investigations: "",
    followUpDate: "",
    history: "",
    examination: "",
    plan: "",
  });

  // Inline vitals in assessment tab
  const [inlineVitals, setInlineVitals] = useState({
    sysBp: "",
    diaBp: "",
    pulse: "",
    spo2: "",
    temperature: "",
    rbs: "",
    height: "",
    weight: "",
    bmi: "",
  });

  // Allergy state
  const [allergy, setAllergy] = useState({
    name: "",
    severity: "Moderate",
    reaction: "",
    onset: "",
  });

  // Prescription state
  const [medicineQuery, setMedicineQuery] = useState("");
  const [medicineOptions, setMedicineOptions] = useState<RecordData[]>([]);
  const [searchingMed, setSearchingMed] = useState(false);
  const [selectedMedId, setSelectedMedId] = useState("");
  const [dosage, setDosage] = useState("1-0-1");
  const [days, setDays] = useState("5");
  const [quantity, setQuantity] = useState("10");
  const [frequency, setFrequency] = useState("After Meals");
  const [route, setRoute] = useState("Oral");
  const [instructions, setInstructions] = useState("");
  const [prescribedList, setPrescribedList] = useState<PrescribedMedicineItem[]>([]);

  // Investigation state
  const [invTypes, setInvTypes] = useState<{ id: string; name: string }[]>([]);
  const [selectedInvTypeId, setSelectedInvTypeId] = useState("1");
  const [invTestOptions, setInvTestOptions] = useState<RecordData[]>([]);
  const [searchingInvTests, setSearchingInvTests] = useState(false);
  const [selectedTestId, setSelectedTestId] = useState("");
  const [invPriority, setInvPriority] = useState<string>("Routine");
  const [invIndication, setInvIndication] = useState("");
  const [requestedInvList, setRequestedInvList] = useState<OpdInvestigationDraft[]>([]);

  // Charge state
  const [chargeTypes, setChargeTypes] = useState<RecordData[]>([]);
  const [chargeMasters, setChargeMasters] = useState<RecordData[]>([]);
  const [loadingChargeMasters, setLoadingChargeMasters] = useState(false);
  const [chargeTypeId, setChargeTypeId] = useState("");
  const [chargeMasterId, setChargeMasterId] = useState("");
  const [chargeUnitPrice, setChargeUnitPrice] = useState("0");
  const [chargeQty, setChargeQty] = useState("1");
  const [chargeDiscount, setChargeDiscount] = useState("0");
  const [paymentMode, setPaymentMode] = useState("Cash");
  const [chargesList, setChargesList] = useState<AddedChargeItem[]>([]);

  const reloadVitals = () => {
    if (patient?.patientId) {
      loadOpdVitals(patient.patientId)
        .then((v) => {
          setVitals(v);
          if (v) {
            setInlineVitals({
              sysBp: v.sysBp || "",
              diaBp: v.diaBp || "",
              pulse: v.pulse || "",
              spo2: v.spo2 || "",
              temperature: v.temperature || "",
              rbs: v.rbs || "",
              height: v.height || "",
              weight: v.weight || "",
              bmi: v.bmi || "",
            });
          }
        })
        .catch(() => setVitals(null));
    }
  };

  const reloadNotes = () => {
    if (patient?.patientId) {
      loadOpdPatientNotes(patient.patientId)
        .then(setNotesList)
        .catch(() => setNotesList([]));
    }
  };

  useEffect(() => {
    if (visible) {
      setError("");
      setNotice("");
      setTab("home");
      reloadVitals();
      reloadNotes();
      loadOpdChargeTypes().then(setChargeTypes).catch(() => setChargeTypes([]));
      loadOpdInvestigationTypes().then(setInvTypes).catch(() => setInvTypes([]));
    }
  }, [visible, patient?.patientId]);

  // Load charge masters when charge type changes
  useEffect(() => {
    if (chargeTypeId) {
      setLoadingChargeMasters(true);
      loadOpdChargeMasters(chargeTypeId)
        .then((masters) => {
          setChargeMasters(masters);
          if (masters.length > 0) {
            const first = masters[0];
            const id = valueOf(first, "id", "chargeid", "chargeId");
            const price = valueOf(first, "unitprice", "amount", "rate") || "0";
            setChargeMasterId(id);
            setChargeUnitPrice(price);
          } else {
            setChargeMasterId("");
            setChargeUnitPrice("0");
          }
        })
        .catch(() => {
          setChargeMasters([]);
          setChargeMasterId("");
          setChargeUnitPrice("0");
        })
        .finally(() => setLoadingChargeMasters(false));
    } else {
      setChargeMasters([]);
      setChargeMasterId("");
      setChargeUnitPrice("0");
    }
  }, [chargeTypeId]);

  // Load investigation tests when investigation type changes
  useEffect(() => {
    if (selectedInvTypeId) {
      setSearchingInvTests(true);
      searchOpdInvestigationTests(selectedInvTypeId)
        .then((tests) => {
          setInvTestOptions(tests);
          if (tests.length > 0) {
            const firstId = valueOf(tests[0], "id", "investigationId", "testId");
            setSelectedTestId(firstId);
          } else {
            setSelectedTestId("");
          }
        })
        .catch(() => {
          setInvTestOptions([]);
          setSelectedTestId("");
        })
        .finally(() => setSearchingInvTests(false));
    }
  }, [selectedInvTypeId]);

  // Auto-calculate BMI
  useEffect(() => {
    const h = parseFloat(inlineVitals.height);
    const w = parseFloat(inlineVitals.weight);
    if (h > 0 && w > 0) {
      const heightInMeters = h / 100;
      const computed = (w / (heightInMeters * heightInMeters)).toFixed(1);
      setInlineVitals((prev) => ({ ...prev, bmi: computed }));
    }
  }, [inlineVitals.height, inlineVitals.weight]);

  const typeOptions = useMemo(
    () =>
      chargeTypes
        .map((row) => ({
          value: valueOf(row, "id", "chargeTypeId"),
          label: valueOf(row, "name", "chargeTypeName", "chargetype"),
        }))
        .filter((item) => item.value && item.label),
    [chargeTypes],
  );

  const masterOptions = useMemo(
    () =>
      chargeMasters
        .map((row) => ({
          value: valueOf(row, "id", "chargeid", "chargeId"),
          label: valueOf(row, "chargeName", "name", "chargename"),
          detail: valueOf(row, "unitprice", "amount", "rate")
            ? "₹" + valueOf(row, "unitprice", "amount", "rate")
            : undefined,
        }))
        .filter((item) => item.value && item.label),
    [chargeMasters],
  );

  const medicineSelectOptions = useMemo(
    () =>
      medicineOptions
        .map((row) => ({
          value: valueOf(row, "id", "medicine_id", "productMasterId"),
          label: valueOf(row, "fullMedicineName", "medicine_name", "medicineName", "name"),
          detail: valueOf(row, "strength", "type"),
        }))
        .filter((item) => item.value && item.label),
    [medicineOptions],
  );

  const invTypeOptions = useMemo(
    () =>
      invTypes.map((t) => ({
        value: String(t.id),
        label: t.name,
      })),
    [invTypes],
  );

  const invTestSelectOptions = useMemo(
    () =>
      invTestOptions
        .map((row) => ({
          value: valueOf(row, "id", "investigationId", "testId", "test_id"),
          label: valueOf(row, "investigationName", "testName", "name", "parametername"),
        }))
        .filter((item) => item.value && item.label),
    [invTestOptions],
  );

  if (!patient) return null;

  const updateClinical = (key: keyof typeof clinical, value: string) =>
    setClinical((old) => ({ ...old, [key]: value }));

  const addComplaintPreset = (tag: string) => {
    setClinical((prev) => {
      const existing = prev.complaints.trim();
      if (!existing) return { ...prev, complaints: tag };
      if (existing.toLowerCase().includes(tag.toLowerCase())) return prev;
      return { ...prev, complaints: `${existing}, ${tag}` };
    });
  };

  const run = async (key: string, action: () => Promise<unknown>, success: string) => {
    setBusy(key);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(success);
      swal.success("Success", success);
      onStatusUpdated?.();
    } catch (e: any) {
      const msg =
        e?.message ||
        "The server could not complete this action. Your form data is still here.";
      setError(msg);
      swal.error("Action Failed", msg);
    } finally {
      setBusy("");
    }
  };

  const confirmRun = (
    key: string,
    title: string,
    textMsg: string,
    action: () => Promise<unknown>,
    success: string,
  ) => {
    swal.confirm({
      title,
      text: textMsg,
      confirmButtonText: "Yes, Confirm",
      cancelButtonText: "Cancel",
      onConfirm: () => void run(key, action, success),
    });
  };

  const clinicianId = slot?.practitionerId || "";
  const clinicianName = slot?.practitionerName || "";

  const noteInput = () => ({
    patientId: patient.patientId,
    appointmentId: slot?.appointmentId,
    practitionerId: clinicianId,
    departmentName: "",
    complaints: toItems(clinical.complaints),
    diagnosis: toItems(clinical.diagnosis),
    allergies: clinical.allergies,
    prescription: clinical.prescription,
    investigations: toItems(clinical.investigations),
    followUpDate: clinical.followUpDate,
    history: clinical.history,
    examination: clinical.examination,
    plan: clinical.plan,
  });

  // Status transitions (supports DNA reason & notes matching Web)
  const handleUpdateStatus = (
    newStatus: "Arrived" | "Being Seen" | "Completed" | "DNA" | "Cancelled",
    extra?: { dnaReason?: string; dnaNotes?: string },
  ) => {
    if (!slot?.appointmentId) {
      swal.error("Notice", "No active appointment slot is linked to this patient session.");
      return;
    }
    const runStatusUpdate = async () => {
      await updateOpdAppointmentActivity({
        appointmentId: slot.appointmentId,
        patientId: patient.patientId,
        patientName: patient.name,
        status: newStatus,
        doctorId: slot.practitionerId,
        doctorName: slot.practitionerName,
        chargeName: slot.chargeName,
        appointmentDate: slot.appointmentDate,
        startTime: slot.startTime,
        treatmentEpisodeId: Number(slot.raw?.treatmentEpisodeId || 0),
        dnaReason: extra?.dnaReason,
        dnaNotes: extra?.dnaNotes,
      });
      setLocalSlotStatus(newStatus);
    };

    if (newStatus === "DNA" && extra?.dnaReason) {
      confirmRun(
        "status_DNA",
        "Confirm Did Not Attend (DNA)?",
        `Mark token #${slot.sequenceNumber || "—"} (${patient.name}) as DNA?\nReason: ${extra.dnaReason}`,
        runStatusUpdate,
        "Appointment marked as DNA.",
      );
      return;
    }

    confirmRun(
      "status_" + newStatus,
      `Update Status to "${newStatus}"?`,
      `Mark token #${slot.sequenceNumber || "—"} (${patient.name}) as ${newStatus}?`,
      runStatusUpdate,
      `Appointment marked as ${newStatus}.`,
    );
  };

  // Add medicine to local prescription list
  const handleAddMedicine = () => {
    const selected = medicineOptions.find(
      (x) => valueOf(x, "id", "medicine_id", "productMasterId") === selectedMedId,
    );
    if (!selected) {
      swal.error("Select Medicine", "Please search and select a medicine from the master.");
      return;
    }
    const name = valueOf(selected, "fullMedicineName", "medicine_name", "medicineName", "name");
    const item: PrescribedMedicineItem = {
      id: "med_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
      medicine: selected,
      medicineName: name,
      dosage: dosage.trim() || "1-0-1",
      days: days.trim() || "5",
      quantity: quantity.trim() || "10",
      frequency: frequency.trim() || "After Meals",
      route: route.trim() || "Oral",
      instructions: instructions.trim(),
    };
    setPrescribedList((prev) => [...prev, item]);
    setSelectedMedId("");
    setInstructions("");
    swal.success("Added", `${name} added to prescription list.`);
  };

  const handleRemoveMedicine = (id: string) => {
    setPrescribedList((prev) => prev.filter((m) => m.id !== id));
  };

  // Save all prescriptions
  const handleSaveAllPrescriptions = async (andPrint = false) => {
    if (prescribedList.length === 0) {
      swal.error("Empty Prescription", "Please add at least one medicine to the prescription.");
      return;
    }
    confirmRun(
      "save_prescription",
      "Save Prescription?",
      `Save ${prescribedList.length} medicines for ${patient.name}?`,
      async () => {
        await saveOpdPrescription({
          patient,
          slot,
          items: prescribedList.map((item) => ({
            medicine: item.medicine,
            dosage: item.dosage,
            days: item.days,
            quantity: item.quantity,
            frequency: item.frequency,
            route: item.route,
            instructions: item.instructions,
          })),
        });
        if (andPrint) {
          await handlePrintPrescription();
        }
        setPrescribedList([]);
      },
      "Prescription saved successfully.",
    );
  };

  const handlePrintPrescription = async () => {
    try {
      const html = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta name="viewport" content="width=device-width, initial-scale=1.0" />
            <style>
              body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; padding: 24px; color: #1e293b; margin: 0; }
              .header { border-bottom: 2px solid #2934A3; padding-bottom: 12px; margin-bottom: 18px; }
              h1 { color: #2934A3; margin: 0 0 6px 0; font-size: 20px; }
              .clinic-meta { font-size: 11px; color: #64748b; margin-bottom: 12px; }
              .patient-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; margin-bottom: 18px; }
              .row { display: flex; justify-content: space-between; margin-bottom: 6px; font-size: 13px; }
              table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 12px; }
              th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
              th { background-color: #f1f5f9; color: #334155; font-weight: 600; }
              .footer { margin-top: 40px; border-top: 1px solid #e2e8f0; padding-top: 14px; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; }
              .rx-symbol { font-size: 24px; font-weight: bold; color: #2934A3; margin-bottom: 8px; }
            </style>
          </head>
          <body>
            <div class="header">
              <h1>SmartCare Healthcare — OPD Prescription</h1>
              <div class="clinic-meta">Consultant: <strong>${slot?.practitionerName || "Attending Consultant"}</strong> • Date: <strong>${new Date().toLocaleDateString("en-IN")}</strong></div>
            </div>
            <div class="patient-box">
              <div class="row">
                <span><strong>Patient:</strong> ${patient.name}</span>
                <span><strong>UHID:</strong> ${patient.uhid}</span>
              </div>
              <div class="row">
                <span><strong>Age / Gender:</strong> ${patient.age} / ${patient.gender}</span>
                <span><strong>Token:</strong> #${slot?.sequenceNumber || "—"}</span>
              </div>
              ${patient.contactNumber ? `<div class="row"><span><strong>Contact:</strong> ${patient.contactNumber}</span></div>` : ""}
            </div>
            <div class="rx-symbol">℞</div>
            <table>
              <thead>
                <tr>
                  <th style="width: 30px;">#</th>
                  <th>Medicine</th>
                  <th>Dosage</th>
                  <th>Days</th>
                  <th>Frequency</th>
                  <th>Route</th>
                  <th>Instructions</th>
                </tr>
              </thead>
              <tbody>
                ${prescribedList
                  .map(
                    (m, idx) => `
                  <tr>
                    <td>${idx + 1}</td>
                    <td><strong>${m.medicineName}</strong></td>
                    <td>${m.dosage}</td>
                    <td>${m.days} D</td>
                    <td>${m.frequency}</td>
                    <td>${m.route}</td>
                    <td>${m.instructions || "—"}</td>
                  </tr>`,
                  )
                  .join("")}
              </tbody>
            </table>
            <div class="footer">
              <span>Generated via SmartCare Mobile OPD</span>
              <span>Doctor's Signature: _______________________</span>
            </div>
          </body>
        </html>
      `;
      await Print.printAsync({ html });
    } catch (e: any) {
      Alert.alert("Print Error", e?.message || "Could not print prescription.");
    }
  };

  // Add investigation test
  const handleAddInvestigation = () => {
    const selected = invTestOptions.find(
      (t) => valueOf(t, "id", "investigationId", "testId", "test_id") === selectedTestId,
    );
    if (!selected) {
      swal.error("Select Test", "Please select an investigation test.");
      return;
    }
    const name = valueOf(selected, "investigationName", "testName", "name", "parametername");
    const currentType = invTypes.find((t) => t.id === selectedInvTypeId);

    const draft: OpdInvestigationDraft = {
      testId: selectedTestId,
      testName: name,
      typeId: selectedInvTypeId,
      typeName: currentType?.name || "Pathology",
      priority: invPriority as any,
      indication: invIndication.trim(),
    };
    setRequestedInvList((prev) => [...prev, draft]);
    setInvIndication("");
    swal.success("Added", `${name} added to test requests.`);
  };

  const handleRemoveInvestigation = (index: number) => {
    setRequestedInvList((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSaveInvestigations = async () => {
    if (requestedInvList.length === 0) {
      swal.error("Empty Request", "Please add at least one investigation test.");
      return;
    }
    confirmRun(
      "save_investigations",
      "Request Investigations?",
      `Submit request for ${requestedInvList.length} tests for ${patient.name}?`,
      async () => {
        await saveOpdInvestigationRequest({
          patient,
          appointmentId: slot?.appointmentId,
          doctorId: slot?.practitionerId,
          doctorName: slot?.practitionerName,
          tests: requestedInvList.map((t) => ({
            testId: t.testId || 0,
            testName: t.testName,
            investigationTypeId: t.typeId,
            priority: t.priority,
            indication: t.indication,
          })),
        });
        setRequestedInvList([]);
      },
      "Investigation request created successfully.",
    );
  };

  // Add charge to bill
  const handleAddChargeItem = () => {
    const selectedMaster = chargeMasters.find(
      (m) => valueOf(m, "id", "chargeid", "chargeId") === chargeMasterId,
    );
    if (!selectedMaster) {
      swal.error("Select Charge", "Please select a charge service from the master.");
      return;
    }
    const name = valueOf(selectedMaster, "chargeName", "name", "chargename");
    const selectedType = chargeTypes.find((t) => valueOf(t, "id", "chargeTypeId") === chargeTypeId);
    const typeName = selectedType
      ? valueOf(selectedType, "name", "chargeTypeName", "chargetype")
      : "OPD";

    const price = Number(chargeUnitPrice) || 0;
    const qty = Number(chargeQty) || 1;
    const disc = Number(chargeDiscount) || 0;
    const gross = price * qty;
    const net = gross - (gross * disc) / 100;

    const item: AddedChargeItem = {
      id: "chg_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
      chargeId: chargeMasterId,
      chargeName: name,
      chargeTypeId,
      chargeTypeName: typeName,
      unitPrice: price,
      quantity: qty,
      discount: disc,
      total: Math.round(net * 100) / 100,
    };
    setChargesList((prev) => [...prev, item]);
    swal.success("Added", `${name} (₹${item.total}) added to bill.`);
  };

  const handleRemoveCharge = (id: string) => {
    setChargesList((prev) => prev.filter((c) => c.id !== id));
  };

  const handleSaveCharges = async () => {
    if (chargesList.length === 0) {
      swal.error("Empty Bill", "Please add at least one charge.");
      return;
    }
    const totalAmount = chargesList.reduce((sum, item) => sum + item.total, 0);
    confirmRun(
      "save_charges",
      "Record OPD Charge?",
      `Create OPD invoice for ₹${totalAmount.toFixed(2)} via ${paymentMode} for ${patient.name}?`,
      async () => {
        await addOpdCharges({
          patient,
          appointmentId: slot?.appointmentId,
          practitionerId: slot?.practitionerId,
          practitionerName: slot?.practitionerName,
          charges: chargesList.map((c) => ({
            chargeId: c.chargeId,
            chargeName: c.chargeName,
            chargeTypeId: c.chargeTypeId,
            chargeType: c.chargeTypeName,
            unitPrice: c.unitPrice,
            quantity: c.quantity,
            discountPercent: c.discount,
          })),
        });
        setChargesList([]);
      },
      "OPD Charge recorded successfully.",
    );
  };

  // Save inline vitals
  const handleSaveInlineVitals = async () => {
    confirmRun(
      "save_vitals",
      "Save Vitals?",
      `Save vital parameters for ${patient.name}?`,
      async () => {
        await saveOpdVitals({
          patientId: patient.patientId,
          appointmentId: slot?.appointmentId,
          temperature: inlineVitals.temperature,
          sysBp: inlineVitals.sysBp,
          diaBp: inlineVitals.diaBp,
          pulse: inlineVitals.pulse,
          spo2: inlineVitals.spo2,
          rbs: inlineVitals.rbs,
          height: inlineVitals.height,
          weight: inlineVitals.weight,
          bmi: inlineVitals.bmi,
        });
        reloadVitals();
      },
      "Vitals saved successfully.",
    );
  };

  const currentSection = OPD_SECTIONS.find((sec) => sec.key === tab) || OPD_SECTIONS[0];

  const handleSelectSection = (key: SectionActionKey) => {
    setSectionMenuOpen(false);
    if (key === "arrived") {
      handleUpdateStatus("Arrived");
      return;
    }
    if (key === "being_seen") {
      handleUpdateStatus("Being Seen");
      return;
    }
    if (key === "complete_session") {
      handleUpdateStatus("Completed");
      return;
    }
    if (key === "final_complete") {
      if (!slot) {
        swal.error("Notice", "No active appointment slot is linked to this patient session.");
        return;
      }
      confirmRun(
        "finalComplete",
        "Final Complete?",
        `Mark appointment #${slot.sequenceNumber} as Finally Completed?`,
        async () => {
          await finalCompleteOpdAppointment(slot);
          setLocalSlotStatus("Completed");
        },
        "Appointment marked as Finally Completed.",
      );
      return;
    }
    if (key === "dna") {
      setTab("actions");
      return;
    }
    if (key === "vitals") {
      setVitalsOpen(true);
      return;
    }
    if (key === "stats") {
      setStatsOpen(true);
      return;
    }
    if (key === "edit") {
      setEditOpen(true);
      return;
    }
    if (key === "barcode") {
      setBarcodeOpen(true);
      return;
    }
    if (key === "add_note") {
      setAddNoteOpen(true);
      return;
    }
    if (key === "account") {
      setViewAccountOpen(true);
      return;
    }
    if (key === "package") {
      setApplyPackageOpen(true);
      return;
    }
    if (key === "docs") {
      setUploadDocsOpen(true);
      return;
    }
    if (key === "declaration") {
      setDeclarationOpen(true);
      return;
    }
    if (key === "to_ipd") {
      confirmRun(
        "ipd",
        "Shift to IPD?",
        `Start IPD admission workflow for ${patient.name}?`,
        async () => {
          if (await isOpdPatientAdmitted(patient.patientId)) {
            throw new Error("This patient already has an active IPD admission.");
          }
          onClose();
          router.push({
            pathname: "/ipd/admit",
            params: {
              initialSearch: patient.uhid || patient.patientId,
              patientId: patient.patientId,
              uhid: patient.uhid,
              patientName: patient.name,
            },
          });
        },
        "Opening IPD admission...",
      );
      return;
    }
    setTab(key);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView edges={["top", "bottom", "left", "right"]} style={s.safeArea}>
        <KeyboardAvoidingView
          style={s.page}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          {/* IPD-Style Top Header */}
          <View style={s.ipdTopBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close OPD workspace"
              onPress={onClose}
              style={s.ipdBackBtn}
            >
              <Ionicons name="arrow-back" size={20} color={c.primary} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={s.ipdTopName} numberOfLines={1}>
                {patient.name}
              </Text>
              <Text style={s.ipdTopUhid} numberOfLines={1}>
                {patient.uhid}
              </Text>
            </View>
          </View>

          <ScrollView
            contentContainerStyle={s.body}
            keyboardShouldPersistTaps="handled"
          >
            {/* IPD-Style Hero Patient Card */}
            <View style={s.ipdHeroCard}>
              <View style={s.ipdHeroTop}>
                <View style={s.ipdAvatar}>
                  <Ionicons name="person" size={26} color={c.primary} />
                  <View style={s.ipdAvatarBadge}>
                    <Ionicons name="add" size={11} color="#FFFFFF" />
                  </View>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.ipdHeroName} numberOfLines={1}>
                    {patient.name}
                  </Text>
                  <Text style={s.ipdHeroMeta}>{patient.uhid}</Text>
                  <Text style={s.ipdHeroMeta}>
                    {patient.age} • {patient.gender}
                  </Text>
                </View>
                <Ionicons name="medical-outline" size={34} color={c.soft} />
              </View>

              <View style={s.ipdSelectedBox}>
                <View style={s.ipdSelectedHead}>
                  <Ionicons name="calendar-outline" size={16} color={c.primary} />
                  <Text style={s.ipdSelectedHeadText}>Selected appointment</Text>
                </View>
                <View style={s.ipdSelectedLine}>
                  <Ionicons name="medical-outline" size={14} color={c.primary} />
                  <Text style={s.ipdSelectedVal} numberOfLines={1}>
                    {[
                      slot?.sequenceNumber ? `Token #${slot.sequenceNumber}` : null,
                      slot?.slotTime || "Walk-in",
                      slot?.practitionerName || "Assigned Doctor",
                    ]
                      .filter(Boolean)
                      .join(" / ")}
                  </Text>
                </View>
              </View>
            </View>

            {/* IPD-Style CURRENT SECTION Bar with [Clinicals] Picker Button */}
            <View style={s.ipdSectionBar}>
              <View style={s.ipdSectionIcon}>
                <Ionicons name={currentSection.icon} size={18} color={c.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.ipdSectionEyebrow}>CURRENT SECTION</Text>
                <Text style={s.ipdSectionTitle}>{currentSection.label}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open OPD sections"
                onPress={() => setSectionMenuOpen(true)}
                style={({ pressed }) => [s.ipdClinicalsBtn, pressed && { opacity: 0.8 }]}
              >
                <Ionicons name="grid-outline" size={15} color={c.primary} />
                <Text style={s.ipdClinicalsText}>Clinicals</Text>
              </Pressable>
            </View>

            <ErrorNotice message={error} />
            {notice ? (
              <View style={s.notice}>
                <Ionicons name="checkmark-circle" size={18} color="#047857" />
                <Text style={s.noticeText}>{notice}</Text>
              </View>
            ) : null}

            {/* TAB 1: OVERVIEW */}
            {tab === "home" ? (
              <OpdOverviewSection
                patient={patient}
                slot={effectiveSlot}
                vitals={vitals}
                onOpenActions={() => setSectionMenuOpen(true)}
                onEditPatient={() => setEditOpen(true)}
                onOpenBarcode={() => setBarcodeOpen(true)}
                onOpenVitals={() => setVitalsOpen(true)}
                onOpenVitalsStats={() => setStatsOpen(true)}
              />
            ) : null}

            {/* TAB 2: SESSION ACTIONS */}
            {tab === "actions" ? (
              <OpdActionsSection
                patient={patient}
                slot={effectiveSlot}
                vitals={vitals}
                followUpDate={clinical.followUpDate}
                clinicianId={clinicianId}
                busy={busy}
                onChangeFollowUpDate={(v) => updateClinical("followUpDate", v)}
                onUpdateStatus={handleUpdateStatus}
                onFinalComplete={() => {
                  if (!slot) return;
                  confirmRun(
                    "finalComplete",
                    "Final Complete?",
                    `Mark appointment #${slot.sequenceNumber} as Finally Completed?`,
                    async () => {
                      await finalCompleteOpdAppointment(slot);
                      setLocalSlotStatus("Completed");
                    },
                    "Appointment marked as Finally Completed.",
                  );
                }}
                onShiftToIpd={() => handleSelectSection("to_ipd")}
                onNavigateTab={(t) => setTab(t)}
                onOpenModal={(m) => {
                  if (m === "vitals") setVitalsOpen(true);
                  else if (m === "stats") setStatsOpen(true);
                  else if (m === "edit") setEditOpen(true);
                  else if (m === "account") setViewAccountOpen(true);
                  else if (m === "package") setApplyPackageOpen(true);
                  else if (m === "docs") setUploadDocsOpen(true);
                  else if (m === "note") setAddNoteOpen(true);
                  else if (m === "declaration") setDeclarationOpen(true);
                  else if (m === "barcode") setBarcodeOpen(true);
                }}
                onConfirmFollowUp={() =>
                  confirmRun(
                    "followup",
                    "Book Follow-up?",
                    `Book follow-up appointment on ${clinical.followUpDate} for ${patient.name}?`,
                    () =>
                      saveOpdFollowUp({
                        patientId: patient.patientId,
                        practitionerId: clinicianId,
                        appointmentId: slot?.appointmentId,
                        specializationId: Number(
                          slot?.raw?.parctitionerSpecId ||
                            slot?.raw?.specialization_id ||
                            slot?.raw?.condition_id ||
                            0,
                        ),
                        specialization: text(slot?.raw ?? {}, "parctitionerSpec", "specialization"),
                        patientName: patient.name,
                        practitionerName: clinicianName,
                        payee: patient.whoPay,
                        thirdPartyId: Number(patient.thirdPartyId || slot?.raw?.thirdpartyid || 0),
                        followUpDate: clinical.followUpDate,
                      }),
                    "Follow-up booked successfully.",
                  )
                }
              />
            ) : null}

            {/* TAB 2: REQUEST PRESCRIPTION */}
            {/* TAB 2: REQUEST PRESCRIPTION */}
            {tab === "prescription" ? (
              <OpdPrescriptionSection
                medicineQuery={medicineQuery}
                onChangeMedicineQuery={setMedicineQuery}
                searchingMed={searchingMed}
                onSearchMedicines={async () => {
                  setSearchingMed(true);
                  try {
                    const list = await searchOpdMedicines(medicineQuery);
                    setMedicineOptions(list);
                    if (!list.length) {
                      swal.error("Not Found", "No medicine matched that search keyword.");
                    } else {
                      const firstId = valueOf(list[0], "id", "medicine_id", "productMasterId");
                      setSelectedMedId(firstId);
                    }
                  } catch (e: any) {
                    swal.error("Search Failed", e?.message || "Could not search medicines.");
                  } finally {
                    setSearchingMed(false);
                  }
                }}
                medicineOptions={medicineOptions}
                medicineSelectOptions={medicineSelectOptions}
                selectedMedId={selectedMedId}
                onChangeSelectedMedId={setSelectedMedId}
                dosage={dosage}
                onChangeDosage={setDosage}
                days={days}
                onChangeDays={setDays}
                quantity={quantity}
                onChangeQuantity={setQuantity}
                route={route}
                onChangeRoute={setRoute}
                frequency={frequency}
                onChangeFrequency={setFrequency}
                instructions={instructions}
                onChangeInstructions={setInstructions}
                onAddMedicine={handleAddMedicine}
                prescribedList={prescribedList}
                onRemoveMedicine={handleRemoveMedicine}
                saving={busy === "save_prescription"}
                onSavePrescriptions={handleSaveAllPrescriptions}
              />
            ) : null}

            {/* TAB 3: REQUEST INVESTIGATION */}
            {tab === "investigation" ? (
              <OpdInvestigationSection
                selectedInvTypeId={selectedInvTypeId}
                onChangeInvTypeId={setSelectedInvTypeId}
                invTypeOptions={invTypeOptions}
                searchingInvTests={searchingInvTests}
                selectedTestId={selectedTestId}
                onChangeSelectedTestId={setSelectedTestId}
                invTestSelectOptions={invTestSelectOptions}
                invPriority={invPriority}
                onChangeInvPriority={setInvPriority}
                invIndication={invIndication}
                onChangeInvIndication={setInvIndication}
                onAddInvestigation={handleAddInvestigation}
                requestedInvList={requestedInvList}
                onRemoveInvestigation={handleRemoveInvestigation}
                saving={busy === "save_investigations"}
                onSaveInvestigations={handleSaveInvestigations}
              />
            ) : null}

            {/* TAB 4: ADD CHARGE */}
            {tab === "charge" ? (
              <OpdChargeSection
                chargeTypeId={chargeTypeId}
                onChangeChargeTypeId={setChargeTypeId}
                typeOptions={typeOptions}
                loadingChargeMasters={loadingChargeMasters}
                chargeMasterId={chargeMasterId}
                onSelectChargeMaster={(v) => {
                  setChargeMasterId(v);
                  const m = chargeMasters.find(
                    (x) => valueOf(x, "id", "chargeid", "chargeId") === v,
                  );
                  if (m) {
                    setChargeUnitPrice(valueOf(m, "unitprice", "amount", "rate") || "0");
                  }
                }}
                masterOptions={masterOptions}
                chargeUnitPrice={chargeUnitPrice}
                onChangeChargeUnitPrice={setChargeUnitPrice}
                chargeQty={chargeQty}
                onChangeChargeQty={setChargeQty}
                chargeDiscount={chargeDiscount}
                onChangeChargeDiscount={setChargeDiscount}
                paymentMode={paymentMode}
                onChangePaymentMode={setPaymentMode}
                onAddChargeItem={handleAddChargeItem}
                chargesList={chargesList}
                onRemoveCharge={handleRemoveCharge}
                saving={busy === "save_charges"}
                onSaveCharges={handleSaveCharges}
              />
            ) : null}

            {/* TAB 5: CLINICAL ASSESSMENT */}
            {tab === "clinical" ? (
              <OpdClinicalSection
                inlineVitals={inlineVitals}
                onChangeInlineVitals={setInlineVitals}
                onSaveInlineVitals={handleSaveInlineVitals}
                clinical={clinical}
                onChangeClinical={updateClinical}
                onAddComplaintPreset={addComplaintPreset}
                allergy={allergy}
                onChangeAllergy={setAllergy}
                clinicianId={clinicianId}
                hasSlot={Boolean(slot)}
                busy={busy}
                onSaveClinicalNote={() =>
                  confirmRun(
                    "clinical",
                    "Save Clinical Assessment?",
                    `Save OPD clinical note for ${patient.name}?`,
                    () => saveOpdClinicalNote(noteInput()),
                    "Clinical note saved successfully.",
                  )
                }
                onCompleteConsultation={() =>
                  confirmRun(
                    "complete",
                    "Complete Consultation?",
                    `Complete OPD consultation and update queue for ${patient.name}?`,
                    () =>
                      completeOpdConsultation({
                        slot: slot!,
                        clinical: noteInput(),
                      }),
                    "Consultation completed and queue updated.",
                  )
                }
                onSaveAllergy={() =>
                  confirmRun(
                    "allergy",
                    "Save Allergy Record?",
                    `Record allergy ${allergy.name} for ${patient.name}?`,
                    () =>
                      saveOpdAllergy({
                        patientId: patient.patientId,
                        appointmentId: slot?.appointmentId,
                        allergyName: allergy.name,
                        severity: allergy.severity,
                        reaction: allergy.reaction,
                        onset: allergy.onset,
                      }),
                    "Allergy record saved.",
                  )
                }
              />
            ) : null}

            {/* TAB 6: NOTES (Web Notes Tab + Add Note) */}
            {tab === "notes" ? (
              <OpdNotesSection
                patientId={patient.patientId}
                notesList={notesList}
                onSaved={reloadNotes}
              />
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>

        {/* Child Modals */}
        <OpdVitalsModal
          visible={vitalsOpen}
          patient={patient}
          appointmentId={slot?.appointmentId}
          onClose={() => {
            setVitalsOpen(false);
            reloadVitals();
          }}
          onSaved={() => {
            reloadVitals();
            onStatusUpdated?.();
          }}
        />

        <OpdVitalsStatisticsModal
          visible={statsOpen}
          patient={patient}
          onClose={() => setStatsOpen(false)}
        />

        <OpdPatientEditModal
          visible={editOpen}
          patient={patient}
          onClose={() => setEditOpen(false)}
          onSaved={() => {
            onStatusUpdated?.();
          }}
        />

        <OpdViewAccountModal
          visible={viewAccountOpen}
          patient={patient}
          onClose={() => setViewAccountOpen(false)}
        />

        <OpdApplyPackageModal
          visible={applyPackageOpen}
          patient={patient}
          slot={slot}
          onClose={() => setApplyPackageOpen(false)}
          onApplied={() => onStatusUpdated?.()}
        />

        <OpdUploadDocsModal
          visible={uploadDocsOpen}
          patient={patient}
          slot={slot}
          onClose={() => setUploadDocsOpen(false)}
          onUploaded={() => onStatusUpdated?.()}
        />

        <OpdAddNoteModal
          visible={addNoteOpen}
          patient={patient}
          onClose={() => setAddNoteOpen(false)}
          onSaved={() => {
            reloadNotes();
            onStatusUpdated?.();
          }}
        />

        <OpdDeclarationModal
          visible={declarationOpen}
          patient={patient}
          slot={slot}
          onClose={() => setDeclarationOpen(false)}
        />

        <Modal
          visible={barcodeOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setBarcodeOpen(false)}
        >
          <View style={s.barcodeOverlay}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setBarcodeOpen(false)} />
            <View style={s.barcodeCardWrap}>
              <OpdBarcodeCard
                patient={patient}
                doctorName={slot?.practitionerName}
                tokenNumber={slot?.sequenceNumber}
              />
              <Button title="Close" secondary onPress={() => setBarcodeOpen(false)} />
            </View>
          </View>
        </Modal>

        {/* IPD-Style Section Picker Modal ([Clinicals]) */}
        <Modal
          visible={sectionMenuOpen}
          transparent
          animationType="slide"
          onRequestClose={() => setSectionMenuOpen(false)}
        >
          <View style={s.sheetModalRoot}>
            <Pressable style={s.sheetBackdrop} onPress={() => setSectionMenuOpen(false)} />
            <View style={s.sectionSheet}>
              <View style={s.sheetHandle} />
              <View style={s.sheetHeader}>
                <View>
                  <Text style={s.sheetEyebrow}>OPD WORKSPACE</Text>
                  <Text style={s.sheetTitle}>Open a section</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close sections"
                  onPress={() => setSectionMenuOpen(false)}
                  style={s.sheetCloseBtn}
                >
                  <Ionicons name="close" size={21} color={c.ink} />
                </Pressable>
              </View>
              <Text style={s.sheetHint}>
                Choose what you want to review or update for this OPD visit.
              </Text>
              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, paddingBottom: 16 }}
              >
                {OPD_SECTIONS.map((item) => {
                  const isSelected = !item.isModal && tab === item.key;
                  return (
                    <Pressable
                      key={item.key}
                      accessibilityRole="button"
                      accessibilityLabel={item.label}
                      onPress={() => handleSelectSection(item.key)}
                      style={({ pressed }) => [
                        s.sectionRow,
                        isSelected && s.sectionRowSelected,
                        pressed && { opacity: 0.78 },
                      ]}
                    >
                      <View style={[s.sectionRowIcon, isSelected && s.sectionRowIconSelected]}>
                        <Ionicons
                          name={item.icon}
                          size={18}
                          color={isSelected ? "#FFFFFF" : c.primary}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            s.sectionRowLabel,
                            isSelected && { color: c.primary, fontFamily: fonts.semibold },
                          ]}
                        >
                          {item.label}
                        </Text>
                        {isSelected ? (
                          <Text style={s.sectionRowCurrent}>Currently open</Text>
                        ) : null}
                      </View>
                      <Ionicons
                        name={isSelected ? "checkmark-circle" : "chevron-forward"}
                        size={20}
                        color={isSelected ? c.primary : c.muted}
                      />
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </Modal>
  );
}

function createWorkspaceStyles(c: ThemeColors, isDark: boolean, _theme: AppThemeName) {
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: c.background,
    },
    page: {
      flex: 1,
      backgroundColor: c.background,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: c.white,
      borderBottomWidth: 1,
      borderColor: c.line,
    },
    headerTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      flexWrap: "wrap",
    },
    title: {
      fontSize: 17,
      color: c.ink,
      fontFamily: fonts.bold,
    },
    uhidPill: {
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 6,
      backgroundColor: isDark ? c.soft : "#EDF0FF",
    },
    uhidPillText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: c.primary,
    },
    subtitle: {
      fontSize: 12,
      color: c.muted,
      fontFamily: fonts.medium,
      marginTop: 2,
    },
    close: {
      padding: 6,
      borderRadius: 18,
      backgroundColor: isDark ? c.soft : "#F1F5F9",
    },
    identity: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 8,
      backgroundColor: isDark ? c.soft : "#F8FAFC",
      borderBottomWidth: 1,
      borderColor: c.line,
    },
    identityLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      flex: 1,
    },
    identityRight: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    tokenBadge: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 5,
      backgroundColor: c.primary,
    },
    tokenBadgeText: {
      color: "#FFFFFF",
      fontFamily: fonts.bold,
      fontSize: 11,
    },
    identityText: {
      color: c.ink,
      fontFamily: fonts.medium,
      fontSize: 12,
      flex: 1,
    },
    paidBadge: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      backgroundColor: isDark ? "#064E3B" : "#D1FAE5",
    },
    paidBadgeText: {
      fontSize: 10,
      fontFamily: fonts.bold,
      color: "#059669",
    },
    unpaidBadge: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      backgroundColor: isDark ? "#4C0519" : "#FFE4E6",
    },
    unpaidBadgeText: {
      fontSize: 10,
      fontFamily: fonts.bold,
      color: "#E11D48",
    },
    tabsWrapper: {
      backgroundColor: c.white,
      borderBottomWidth: 1,
      borderColor: c.line,
    },
    tabsContainer: {
      flexDirection: "row",
      paddingHorizontal: 12,
      paddingVertical: 8,
      gap: 8,
    },
    tab: {
      paddingHorizontal: 13,
      paddingVertical: 7,
      borderRadius: 20,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      backgroundColor: isDark ? c.soft : "#F1F5F9",
    },
    tabActive: {
      backgroundColor: c.primary,
    },
    tabText: {
      color: c.muted,
      fontFamily: fonts.medium,
      fontSize: 12,
    },
    tabTextActive: {
      color: "#FFFFFF",
      fontFamily: fonts.semibold,
    },
    tabCountBadge: {
      backgroundColor: isDark ? "#334155" : "#E2E8F0",
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: 10,
    },
    tabCountBadgeActive: {
      backgroundColor: "rgba(255,255,255,0.3)",
    },
    tabCountText: {
      fontSize: 10,
      fontFamily: fonts.bold,
      color: c.muted,
    },
    tabCountTextActive: {
      color: "#FFFFFF",
    },
    body: {
      padding: 14,
      paddingBottom: 50,
    },
    section: {
      padding: 16,
      backgroundColor: c.white,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.line,
      marginBottom: 14,
    },
    sectionTitle: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 12,
    },
    sectionTitleLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      flex: 1,
    },
    sectionHeading: {
      fontSize: 15,
      color: c.ink,
      fontFamily: fonts.bold,
    },
    sectionBadge: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 12,
      backgroundColor: isDark ? c.soft : "#EDF0FF",
    },
    sectionBadgeText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: c.primary,
    },
    help: {
      fontFamily: fonts.regular,
      color: c.muted,
      lineHeight: 18,
      fontSize: 12,
      marginBottom: 10,
    },
    notice: {
      padding: 12,
      borderRadius: 12,
      gap: 8,
      flexDirection: "row",
      backgroundColor: isDark ? "#064E3B" : "#ECFDF5",
      marginBottom: 12,
      alignItems: "center",
    },
    noticeText: {
      fontFamily: fonts.medium,
      color: isDark ? "#34D399" : "#047857",
      flex: 1,
      fontSize: 12,
    },
    info: {
      flexDirection: "row",
      justifyContent: "space-between",
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderColor: isDark ? c.line : "#F1F5F9",
    },
    infoLabel: {
      color: c.muted,
      fontFamily: fonts.medium,
      fontSize: 12,
    },
    infoValue: {
      color: c.ink,
      fontFamily: fonts.semibold,
      fontSize: 12,
      flex: 1,
      textAlign: "right",
    },
    actionGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      marginTop: 4,
    },
    statusActionBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 10,
      width: "48%",
    },
    statusActionText: {
      fontSize: 12,
      fontFamily: fonts.semibold,
    },
    statGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      marginBottom: 10,
    },
    stat: {
      width: "48%",
      padding: 10,
      borderRadius: 12,
      backgroundColor: isDark ? c.soft : "#F8FAFC",
      borderWidth: 1,
      borderColor: isDark ? "transparent" : "#E2E8F0",
    },
    statLabel: {
      color: c.muted,
      fontFamily: fonts.medium,
      fontSize: 11,
    },
    statValue: {
      color: c.ink,
      fontFamily: fonts.bold,
      fontSize: 13,
      marginTop: 4,
    },
    btnRow: {
      flexDirection: "row",
      gap: 10,
      marginTop: 10,
    },
    btnPill: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderRadius: 10,
    },
    btnPillText: {
      fontFamily: fonts.semibold,
      fontSize: 12,
    },
    btnPillTextWhite: {
      fontFamily: fonts.semibold,
      fontSize: 12,
      color: "#FFFFFF",
    },
    pair: {
      flexDirection: "row",
      gap: 10,
    },
    presetWrap: {
      marginVertical: 6,
    },
    presetLabel: {
      fontSize: 11,
      fontFamily: fonts.medium,
      color: c.muted,
      marginBottom: 5,
    },
    chipsRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
    },
    chip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 16,
      backgroundColor: isDark ? c.soft : "#F1F5F9",
      borderWidth: 1,
      borderColor: isDark ? c.line : "#E2E8F0",
    },
    chipActive: {
      backgroundColor: c.primary,
      borderColor: c.primary,
    },
    chipText: {
      fontSize: 11,
      fontFamily: fonts.medium,
      color: c.ink,
    },
    chipTextActive: {
      color: "#FFFFFF",
      fontFamily: fonts.semibold,
    },
    bmiBox: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      padding: 10,
      borderRadius: 10,
      backgroundColor: isDark ? c.soft : "#EDF0FF",
      marginVertical: 8,
    },
    bmiLabel: {
      fontSize: 12,
      fontFamily: fonts.semibold,
      color: c.primary,
    },
    bmiValue: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: c.primary,
    },
    itemRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderColor: isDark ? c.line : "#F1F5F9",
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
      marginTop: 8,
      marginBottom: 12,
    },
    totalLabel: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: c.ink,
    },
    totalAmount: {
      fontSize: 18,
      fontFamily: fonts.bold,
      color: c.primary,
    },
    webTileGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    webTile: {
      width: "31.5%",
      minWidth: 96,
      minHeight: 74,
      borderRadius: 12,
      backgroundColor: c.primary,
      paddingHorizontal: 8,
      paddingVertical: 10,
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
    },
    webTileActive: {
      borderWidth: 2,
      borderColor: "#16A34A",
    },
    webTileDisabled: {
      opacity: 0.45,
    },
    webTileText: {
      fontFamily: fonts.semibold,
      fontSize: 11,
      color: "#FFFFFF",
      textAlign: "center",
      lineHeight: 14,
    },
    noteCard: {
      padding: 12,
      borderRadius: 12,
      backgroundColor: c.background,
      borderWidth: 1,
      borderColor: c.line,
      gap: 4,
    },
    noteBody: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: c.ink,
      lineHeight: 19,
    },
    noteMeta: {
      fontFamily: fonts.medium,
      fontSize: 11,
      color: c.muted,
    },
    barcodeOverlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.55)",
      justifyContent: "center",
      alignItems: "center",
      padding: 20,
    },
    barcodeCardWrap: {
      width: "100%",
      maxWidth: 400,
      backgroundColor: c.white,
      borderRadius: 18,
      padding: 16,
      gap: 12,
    },
    ipdTopBar: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 14,
      paddingVertical: 10,
      backgroundColor: c.background,
      gap: 12,
    },
    ipdBackBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: c.white,
      borderWidth: 1,
      borderColor: c.line,
      alignItems: "center",
      justifyContent: "center",
    },
    ipdTopName: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: c.ink,
    },
    ipdTopUhid: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: c.muted,
    },
    ipdHeroCard: {
      backgroundColor: c.white,
      borderRadius: 20,
      padding: 16,
      borderWidth: 1,
      borderColor: c.line,
      marginBottom: 12,
      gap: 14,
    },
    ipdHeroTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    ipdAvatar: {
      width: 54,
      height: 54,
      borderRadius: 27,
      backgroundColor: c.soft,
      alignItems: "center",
      justifyContent: "center",
      position: "relative",
    },
    ipdAvatarBadge: {
      position: "absolute",
      bottom: 0,
      right: 0,
      width: 18,
      height: 18,
      borderRadius: 9,
      backgroundColor: c.primary,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 2,
      borderColor: c.white,
    },
    ipdHeroName: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: c.ink,
    },
    ipdHeroMeta: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: c.muted,
      marginTop: 1,
    },
    ipdSelectedBox: {
      backgroundColor: isDark ? "rgba(255,255,255,0.04)" : c.soft,
      borderRadius: 14,
      padding: 12,
      gap: 4,
    },
    ipdSelectedHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    ipdSelectedHeadText: {
      fontFamily: fonts.semibold,
      fontSize: 12,
      color: c.primary,
    },
    ipdSelectedLine: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginTop: 2,
    },
    ipdSelectedVal: {
      flex: 1,
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: c.ink,
    },
    ipdSectionBar: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: c.white,
      borderRadius: 16,
      paddingHorizontal: 14,
      paddingVertical: 11,
      borderWidth: 1,
      borderColor: c.line,
      marginBottom: 12,
      gap: 10,
    },
    ipdSectionIcon: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: c.soft,
      alignItems: "center",
      justifyContent: "center",
    },
    ipdSectionEyebrow: {
      fontFamily: fonts.semibold,
      fontSize: 10,
      color: c.primary,
      letterSpacing: 0.5,
    },
    ipdSectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: c.ink,
    },
    ipdClinicalsBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: c.background,
      borderWidth: 1,
      borderColor: c.line,
    },
    ipdClinicalsText: {
      fontFamily: fonts.semibold,
      fontSize: 12,
      color: c.ink,
    },
    ipdOverviewCard: {
      backgroundColor: c.white,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: c.line,
      marginBottom: 14,
    },
    ipdCardHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginBottom: 8,
    },
    ipdCardHeadTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: c.ink,
    },
    ipdOverviewRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 11,
      borderBottomWidth: 1,
      borderBottomColor: c.line,
      gap: 12,
    },
    ipdOverviewRowLast: {
      borderBottomWidth: 0,
    },
    ipdOverviewLabelWrap: {
      flexDirection: "row",
      alignItems: "center",
    },
    ipdOverviewLabel: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: c.muted,
    },
    ipdOverviewVal: {
      flex: 1,
      textAlign: "right",
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: c.ink,
    },
    sheetModalRoot: {
      flex: 1,
      justifyContent: "flex-end",
    },
    sheetBackdrop: {
      ...StyleSheet.absoluteFill,
      backgroundColor: "rgba(0,0,0,0.45)",
    },
    sectionSheet: {
      backgroundColor: c.white,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingHorizontal: 18,
      paddingTop: 10,
      paddingBottom: 20,
      maxHeight: "82%",
    },
    sheetHandle: {
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: c.line,
      alignSelf: "center",
      marginBottom: 12,
    },
    sheetHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    sheetEyebrow: {
      fontFamily: fonts.semibold,
      fontSize: 10,
      color: c.primary,
      letterSpacing: 0.6,
    },
    sheetTitle: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: c.ink,
    },
    sheetCloseBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: c.background,
      alignItems: "center",
      justifyContent: "center",
    },
    sheetHint: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: c.muted,
      marginTop: 4,
      marginBottom: 12,
    },
    sectionRow: {
      flexDirection: "row",
      alignItems: "center",
      padding: 12,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.line,
      backgroundColor: c.background,
      gap: 12,
    },
    sectionRowSelected: {
      borderColor: c.primary,
      backgroundColor: c.soft,
    },
    sectionRowIcon: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: c.soft,
      alignItems: "center",
      justifyContent: "center",
    },
    sectionRowIconSelected: {
      backgroundColor: c.primary,
    },
    sectionRowLabel: {
      fontFamily: fonts.medium,
      fontSize: 14,
      color: c.ink,
    },
    sectionRowCurrent: {
      fontFamily: fonts.medium,
      fontSize: 11,
      color: c.primary,
      marginTop: 1,
    },
  });
}

export default OpdWorkspace;
