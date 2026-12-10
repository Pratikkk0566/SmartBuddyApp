/* Complete, fully mobile-responsive IPD Discharge Form matching web DischargeForm.js & DischargeFormDefaultValue.json */
/* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { swal } from "../../components/swal";
import { useAppTheme } from "../../core/theme-preferences";
import { fonts, type AppThemeName, colors as ThemeColors } from "../../theme";
import { printOrShareDischargeCard } from "../../services/discharge-report";
import { request, getSession } from "../../core/client";
import { ipdUrl } from "../../config/ipd-api";
import { text, type RecordData } from "../../core/contracts";

interface DischargeFormModalProps {
  visible: boolean;
  admissionId: string | number;
  patientId?: string;
  patientData?: any;
  onClose: () => void;
  onSaved?: () => void;
}

interface DiagnosisItem {
  id?: string | number;
  name: string;
  icdCode?: string;
  checked?: boolean;
}

interface PrescriptionItem {
  id?: string | number;
  fullMedicineName: string;
  type?: string;
  dose?: string;
  route?: string;
  frequency?: string;
  days?: string;
  instructions?: string;
}

interface FormTemplateItem {
  admissionid: number | string;
  patientname?: string;
  dischargedate?: string;
  consultantname?: string;
}

const DISCHARGE_OUTCOME_OPTIONS = [
  "RECOVERED",
  "IMPROVED",
  "UNCHANGED",
  "NOT RECOVERED",
  "REFERRED",
  "DEATH / EXPIRED",
];

const DISCHARGE_STATUS_OPTIONS = [
  "TREATMENT COMPLETED",
  "RECOVERED",
  "DISCHARGE AGAINST MEDICAL ADVICE (DAMA)",
  "LEFT AGAINST MEDICAL ADVICE (LAMA)",
  "TRANSFERRED TO HIGHER FACILITY",
  "EXPIRED",
];

const FREQUENCY_PRESETS = [
  "1-0-1",
  "1-1-1",
  "1-0-0",
  "0-0-1",
  "0-1-0",
  "1-0-0-1",
  "SOS",
  "Stat",
];

const ROUTE_PRESETS = [
  "Oral",
  "IV",
  "IM",
  "Sublingual",
  "Topical",
  "Inhalation",
  "Drops",
];

const MED_TYPE_PRESETS = [
  "Tab",
  "Cap",
  "Inj",
  "Syp",
  "Oint",
  "Drops",
  "Inhaler",
  "Lotion",
];

const INSTRUCTION_PRESETS = [
  "After Meals",
  "Before Meals",
  "Empty Stomach",
  "At Bedtime",
  "With Warm Water",
];

export function DischargeFormModal({
  visible,
  admissionId,
  patientId,
  patientData,
  onClose,
  onSaved,
}: DischargeFormModalProps) {
  const { colors: c, isDark, theme } = useAppTheme();
  const s = useMemo(() => createFormStyles(c, isDark, theme), [c, isDark, theme]);
  const scrollViewRef = useRef<any>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [activeTab, setActiveTab] = useState("admin");

  // Dynamic field names (Supports hospital custom and Hindi regional names)
  const [ipdFieldList, setIpdFieldList] = useState<Record<string, string>>({});

  const getFieldLabel = (key: string, fallback: string) => {
    return (ipdFieldList && ipdFieldList[key]) || fallback;
  };

  // Access rights state from IPDFORMACCESS
  const [accessKeys, setAccessKeys] = useState<Record<string, any>>({});

  // Templates
  const [templates, setTemplates] = useState<FormTemplateItem[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [loadingTemplate, setLoadingTemplate] = useState(false);

  // Dynamic Navigation Pills
  const sectionTabs = useMemo(
    () => [
      {
        key: "admin",
        label: getFieldLabel("admission_details", "Personal & Admin"),
        icon: "person-outline",
      },
      {
        key: "diagnosis",
        label: getFieldLabel("diagnosis_heading_name", "Diagnosis"),
        icon: "medkit-outline",
      },
      {
        key: "summary",
        label: getFieldLabel("admission_summary_heading_name", "Summary"),
        icon: "document-text-outline",
      },
      {
        key: "history",
        label: getFieldLabel("pastHistory", "Past History"),
        icon: "time-outline",
      },
      {
        key: "family",
        label: getFieldLabel("familyHistory", "Family History"),
        icon: "people-outline",
      },
      {
        key: "habits",
        label: getFieldLabel("substance_history_heading_name", "Habits"),
        icon: "wine-outline",
      },
      {
        key: "obgyn",
        label: getFieldLabel("obstetric_history_heading_name", "OB/GYN & NICU"),
        icon: "heart-outline",
      },
      {
        key: "exam",
        label: getFieldLabel("examination_admission_heading_name", "Examination"),
        icon: "body-outline",
      },
      {
        key: "course",
        label: getFieldLabel("course_hospital_heading_name", "Course & Surgery"),
        icon: "fitness-outline",
      },
      {
        key: "investigation",
        label: getFieldLabel("investigation_heading_name", "Labs & Rx Given"),
        icon: "flask-outline",
      },
      {
        key: "vitals",
        label: getFieldLabel("conditionon_discharge_heading_name", "Discharge Vitals"),
        icon: "pulse-outline",
      },
      {
        key: "prescriptions",
        label: getFieldLabel("drugon_discharge_heading_name", "Rx Discharge"),
        icon: "clipboard-outline",
      },
      {
        key: "advice",
        label: getFieldLabel("followup_on_heading_name", "Advice & Follow-Up"),
        icon: "checkmark-circle-outline",
      },
      {
        key: "eye",
        label: getFieldLabel("ophthalmology_surgery_heading_name", "Eye Surgery"),
        icon: "eye-outline",
      },
    ],
    [ipdFieldList],
  );

  // Collapsible section accordions state
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({
    admin: false,
    diagnosis: false,
    summary: false,
    history: false,
    family: true,
    habits: true,
    obgyn: true,
    exam: true,
    course: false,
    investigation: false,
    vitals: false,
    prescriptions: false,
    advice: false,
    eye: true,
  });

  const toggleSection = (key: string) => {
    setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const expandAll = () => {
    const allExpanded: Record<string, boolean> = {};
    Object.keys(collapsed).forEach((k) => (allExpanded[k] = false));
    setCollapsed(allExpanded);
  };

  const collapseAll = () => {
    const allCollapsed: Record<string, boolean> = {};
    Object.keys(collapsed).forEach((k) => (allCollapsed[k] = true));
    setCollapsed(allCollapsed);
  };

  // 1. Personal & Administration Fields
  const now = new Date();
  const todayYMD = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const nowTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`;

  const [dischargeDate, setDischargeDate] = useState(todayYMD);
  const [dischargeTime, setDischargeTime] = useState(nowTime);
  const [weightOnAdmission, setWeightOnAdmission] = useState("");
  const [weightOnDischarge, setWeightOnDischarge] = useState("");
  const [dischargeOutcome, setDischargeOutcome] = useState("RECOVERED");
  const [dischargeStatus, setDischargeStatus] = useState("TREATMENT COMPLETED");
  const [reasonLamaDama, setReasonLamaDama] = useState("");
  const [causeOfDeath, setCauseOfDeath] = useState("");

  // 2. Diagnosis & Autocomplete
  const [diagnosisInput, setDiagnosisInput] = useState("");
  const [icdCodeInput, setIcdCodeInput] = useState("");
  const [diagnoses, setDiagnoses] = useState<DiagnosisItem[]>([]);
  const [provisionalDiagnosis, setProvisionalDiagnosis] = useState("");
  const [diagSuggestions, setDiagSuggestions] = useState<any[]>([]);
  const [searchingDiag, setSearchingDiag] = useState(false);

  // 3. Admission Summary
  const [chiefComplaints, setChiefComplaints] = useState("");
  const [presentIllness, setPresentIllness] = useState("");
  const [treatmentHistory, setTreatmentHistory] = useState("");
  const [earlyInvestigation, setEarlyInvestigation] = useState("");
  const [localExamination, setLocalExamination] = useState("");
  const [localRelevantArea, setLocalRelevantArea] = useState("");

  // 4. Past History
  const [htnCheck, setHtnCheck] = useState(false);
  const [htnText, setHtnText] = useState("");
  const [dmCheck, setDmCheck] = useState(false);
  const [dmText, setDmText] = useState("");
  const [ihdCheck, setIhdCheck] = useState(false);
  const [ihdText, setIhdText] = useState("");
  const [asthmaCheck, setAsthmaCheck] = useState(false);
  const [asthmaText, setAsthmaText] = useState("");
  const [pastSurgeriesText, setPastSurgeriesText] = useState("");
  const [otherPastCheck, setOtherPastCheck] = useState(false);
  const [otherPastText, setOtherPastText] = useState("");

  // Family History
  const [famHtnCheck, setFamHtnCheck] = useState(false);
  const [famHtnText, setFamHtnText] = useState("");
  const [famDmCheck, setFamDmCheck] = useState(false);
  const [famDmText, setFamDmText] = useState("");
  const [famHeartCheck, setFamHeartCheck] = useState(false);
  const [famHeartText, setFamHeartText] = useState("");
  const [famStrokeCheck, setFamStrokeCheck] = useState(false);
  const [famStrokeText, setFamStrokeText] = useState("");
  const [famAsthmaCheck, setFamAsthmaCheck] = useState(false);
  const [famAsthmaText, setFamAsthmaText] = useState("");
  const [famCancerCheck, setFamCancerCheck] = useState(false);
  const [famCancerText, setFamCancerText] = useState("");
  const [famEpilepsyCheck, setFamEpilepsyCheck] = useState(false);
  const [famEpilepsyText, setFamEpilepsyText] = useState("");
  const [famArthritisCheck, setFamArthritisCheck] = useState(false);
  const [famArthritisText, setFamArthritisText] = useState("");
  const [famTbCheck, setFamTbCheck] = useState(false);
  const [famTbText, setFamTbText] = useState("");
  const [famOtherCheck, setFamOtherCheck] = useState(false);
  const [famOtherText, setFamOtherText] = useState("");

  // 5. Substance & Personal Habits
  const [smokingCheck, setSmokingCheck] = useState(false);
  const [smokingText, setSmokingText] = useState("");
  const [tobaccoCheck, setTobaccoCheck] = useState(false);
  const [tobaccoText, setTobaccoText] = useState("");
  const [alcoholCheck, setAlcoholCheck] = useState(false);
  const [alcoholText, setAlcoholText] = useState("");
  const [drugCheck, setDrugCheck] = useState(false);
  const [drugText, setDrugText] = useState("");
  const [epilepsyCheck, setEpilepsyCheck] = useState(false);
  const [epilepsyText, setEpilepsyText] = useState("");

  // 6. OB/GYN & Pediatric / NICU History
  const [menarche, setMenarche] = useState("");
  const [menopause, setMenopause] = useState("");
  const [cycleLength, setCycleLength] = useState("");
  const [durationFlow, setDurationFlow] = useState("");
  const [amountFlow, setAmountFlow] = useState("");
  const [dysmenorrhea, setDysmenorrhea] = useState("");
  const [dyspareunia, setDyspareunia] = useState("");
  const [lmp, setLmp] = useState("");
  const [currentPregnant, setCurrentPregnant] = useState(false);
  const [whiteDischarge, setWhiteDischarge] = useState("");
  const [galactorrhea, setGalactorrhea] = useState("");
  const [contraceptionHistory, setContraceptionHistory] = useState("");
  const [passingClots, setPassingClots] = useState("");

  // Obstetric
  const [gravida, setGravida] = useState("");
  const [para, setPara] = useState("");
  const [live, setLive] = useState("");
  const [abortion, setAbortion] = useState("");
  const [iud, setIud] = useState("");
  const [stillbirths, setStillbirths] = useState("");
  const [liveBoys, setLiveBoys] = useState("");
  const [liveGirls, setLiveGirls] = useState("");
  const [deathChild, setDeathChild] = useState("");
  const [gplaNotes, setGplaNotes] = useState("");

  // Pediatric / Neonatal
  const [gestationalAge, setGestationalAge] = useState("");
  const [birthWeight, setBirthWeight] = useState("");
  const [headCircumference, setHeadCircumference] = useState("");
  const [length, setLength] = useState("");
  const [birthHistory, setBirthHistory] = useState("");
  const [dietHistory, setDietHistory] = useState("");
  const [immunizationHistory, setImmunizationHistory] = useState("");
  const [developmentHistory, setDevelopmentHistory] = useState("");
  const [maternalHistory, setMaternalHistory] = useState("");
  const [perinatalHistory, setPerinatalHistory] = useState("");

  // 7. Examination on Admission & General Appearance
  const [pallor, setPallor] = useState("");
  const [clubbing, setClubbing] = useState("");
  const [cyanosis, setCyanosis] = useState("");
  const [icterus, setIcterus] = useState("");
  const [oedema, setOedema] = useState("");
  const [peripheralPulse, setPeripheralPulse] = useState("");
  const [cvp, setCvp] = useState("");

  // Systemic
  const [cvsExam, setCvsExam] = useState("");
  const [rsExam, setRsExam] = useState("");
  const [cnsExam, setCnsExam] = useState("");
  const [paExam, setPaExam] = useState("");
  const [pvPsPrExam, setPvPsPrExam] = useState("");
  const [otherExam, setOtherExam] = useState("");

  // 8. Course in Hospital & Operative Details
  const [hospitalCourse, setHospitalCourse] = useState("");
  const [surgeryDate, setSurgeryDate] = useState("");
  const [proceduresPerformed, setProceduresPerformed] = useState("");
  const [operativeNotes, setOperativeNotes] = useState("");
  const [disExtraNotes, setDisExtraNotes] = useState("");

  // 9. Investigations & Inpatient Treatment Given
  const [investigations, setInvestigations] = useState("");
  const [treatmentGiven, setTreatmentGiven] = useState("");

  // 10. Condition on Discharge & Discharge Vitals
  const [generalCondition, setGeneralCondition] = useState("");
  const [vitalPulse, setVitalPulse] = useState("");
  const [vitalSysBp, setVitalSysBp] = useState("");
  const [vitalDiaBp, setVitalDiaBp] = useState("");
  const [vitalTemp, setVitalTemp] = useState("");
  const [vitalSpo2, setVitalSpo2] = useState("");
  const [vitalRr, setVitalRr] = useState("");
  const [vitalRbs, setVitalRbs] = useState("");
  const [nutritionStatus, setNutritionStatus] = useState("");
  const [built, setBuilt] = useState("");
  const [tubesDrains, setTubesDrains] = useState("");

  // 11. Prescriptions (Drug on Discharge) & Medicine Autocomplete
  const [medicines, setMedicines] = useState<PrescriptionItem[]>([]);
  const [newMedName, setNewMedName] = useState("");
  const [newMedType, setNewMedType] = useState("Tab");
  const [newMedDose, setNewMedDose] = useState("");
  const [newMedRoute, setNewMedRoute] = useState("Oral");
  const [newMedFreq, setNewMedFreq] = useState("1-0-1");
  const [newMedDays, setNewMedDays] = useState("5");
  const [newMedInstructions, setNewMedInstructions] = useState("After Meals");
  const [medSuggestions, setMedSuggestions] = useState<any[]>([]);
  const [searchingMed, setSearchingMed] = useState(false);

  // 12. Discharge Advice & Follow-Up
  const [dischargeAdvice, setDischargeAdvice] = useState("");
  const [dietaryAdvice, setDietaryAdvice] = useState("");
  const [physioAdvice, setPhysioAdvice] = useState("");
  const [physioMobilization, setPhysioMobilization] = useState("");
  const [physioDriving, setPhysioDriving] = useState("");
  const [physioFallRisk, setPhysioFallRisk] = useState("");
  const [physioSexual, setPhysioSexual] = useState("");
  const [emergencyWarning, setEmergencyWarning] = useState("");
  const [emergencyHelpline, setEmergencyHelpline] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [followUpDoctor, setFollowUpDoctor] = useState("");
  const [consentSignNote, setConsentSignNote] = useState("");

  // 13. Ophthalmology Surgery Module
  const [showEyeModule, setShowEyeModule] = useState(false);
  const [eyePrimaryDiagnosis, setEyePrimaryDiagnosis] = useState("");
  const [eyeFinalDiagnosis, setEyeFinalDiagnosis] = useState("");
  const [eyeAdmissionDate, setEyeAdmissionDate] = useState("");
  const [eyeAdmissionTime, setEyeAdmissionTime] = useState("");
  const [eyeSurgeryDate, setEyeSurgeryDate] = useState("");
  const [eyeSurgeryTime, setEyeSurgeryTime] = useState("");
  const [eyeOperationRE, setEyeOperationRE] = useState("");
  const [eyeOperationLE, setEyeOperationLE] = useState("");
  const [eyeLensCPN, setEyeLensCPN] = useState("");
  const [eyeLensPower, setEyeLensPower] = useState("");
  const [eyeLensQty, setEyeLensQty] = useState("");
  const [eyeAnaesthesia, setEyeAnaesthesia] = useState("");
  const [eyeDischargeType, setEyeDischargeType] = useState("");
  const [eyeSurgeryAdvise, setEyeSurgeryAdvise] = useState("");
  const [eyeSurgeryStatus, setEyeSurgeryStatus] = useState("");
  const [eyeSurgeryPlanDate, setEyeSurgeryPlanDate] = useState("");
  const [eyeMedicineInstructionsBy, setEyeMedicineInstructionsBy] = useState("");
  const [eyeDischargeDoneBy, setEyeDischargeDoneBy] = useState("");
  const [eyeNotes, setEyeNotes] = useState("");

  // Raw Server Data
  const [rawServerData, setRawServerData] = useState<RecordData>({});

  // Patient Meta
  const patientName =
    patientData?.patientName ||
    patientData?.patient_name ||
    patientData?.name ||
    "Inpatient";
  const uhid =
    patientData?.abrivationId ||
    patientData?.uhid ||
    patientData?.patientUhid ||
    "-";
  const ipdNo =
    patientData?.addmissionId ||
    patientData?.admissionId ||
    String(admissionId);
  const age =
    patientData?.age ||
    patientData?.childAge ||
    "Age unavailable";
  const gender =
    patientData?.gender ||
    "";
  const address =
    patientData?.address ||
    patientData?.city ||
    "";
  const mobile =
    patientData?.contact_number ||
    patientData?.phone ||
    patientData?.mobile ||
    "";
  const primaryConsultant =
    patientData?.practitionerName ||
    patientData?.practitioner_name ||
    patientData?.seenByDrName ||
    "Dr. In-Charge";
  const consultantQual =
    patientData?.qualification ||
    patientData?.doctorQualification ||
    "";
  const admissionDate =
    patientData?.admissionDate ||
    patientData?.admissiondate ||
    "";
  const payee =
    patientData?.whopay ||
    patientData?.whoPay ||
    patientData?.payBy ||
    "Self";
  const referredFrom =
    patientData?.refrence_from ||
    patientData?.referredFrom ||
    patientData?.referenceFrom ||
    "—";
  const associateConsultants =
    patientData?.associate_counsultants ||
    "None";

  // Check whether an access field is enabled from IPDFORMACCESS
  const isSectionVisible = (key: string) => {
    if (!accessKeys || Object.keys(accessKeys).length === 0) return true;
    const val = accessKeys[key];
    if (val === undefined || val === null) return true;
    return Number(val) !== 0;
  };

  // Helper to map data into form state
  const populateFormData = (d: Record<string, any>) => {
    if (d.dischargeDate || d.commencing) {
      setDischargeDate(String(d.dischargeDate || d.commencing).slice(0, 10));
    }
    if (d.dischargeTime || d.currTime) {
      setDischargeTime(String(d.dischargeTime || d.currTime).slice(0, 8));
    }
    if (d.wt_on_addmission || d.wtonaddmission) {
      setWeightOnAdmission(String(d.wt_on_addmission || d.wtonaddmission));
    }
    if (d.wtdischarge || d.wt_on_discharge || d.weightDischarge) {
      setWeightOnDischarge(String(d.wtdischarge || d.wt_on_discharge || d.weightDischarge));
    }
    if (d.discharge_outcome_name) {
      setDischargeOutcome(d.discharge_outcome_name);
    }
    if (d.discharge_status_name) {
      setDischargeStatus(d.discharge_status_name);
    }
    setReasonLamaDama(d.reasonlamadama || "");
    setCauseOfDeath(d.deathnote || "");

    // Diagnosis
    const finalDiag = d.final_diagnosis_text || d.diagnosis || "";
    if (finalDiag) {
      const split = finalDiag.split(/[,;\n]+/).filter(Boolean);
      if (split.length > 0) {
        setDiagnoses(
          split.map((item: string, idx: number) => ({
            id: idx,
            name: item.trim(),
            checked: true,
          })),
        );
      } else {
        setDiagnoses([{ id: 1, name: finalDiag, checked: true }]);
      }
    }
    setProvisionalDiagnosis(
      d.provisonal_diagnosis_list
        ? Array.isArray(d.provisonal_diagnosis_list)
          ? d.provisonal_diagnosis_list.map((p: any) => p.name || p).join("\n")
          : String(d.provisonal_diagnosis_list)
        : d.provisional_diagnosis || "",
    );

    // Admission Summary
    setChiefComplaints(d.chief_complaints || d.admission_summary || "");
    setPresentIllness(d.presentillness || "");
    setTreatmentHistory(d.treatment_history || d.pasthistory || "");
    setEarlyInvestigation(d.early_investigation || "");
    setLocalExamination(d.local_examination || "");
    setLocalRelevantArea(d.local_relevant_area || "");

    // Past History
    setHtnCheck(Number(d.past_history_htn_check) === 1);
    setHtnText(d.past_hist_htn_text || "");
    setDmCheck(Number(d.past_history_dm_check) === 1);
    setDmText(d.past_hist_dm_text || "");
    setIhdCheck(Number(d.past_history_ihd_check) === 1);
    setIhdText(d.past_hist_ihd_text || "");
    setAsthmaCheck(Number(d.past_hist_tb_asthama_check) === 1);
    setAsthmaText(d.past_hist_tb_asthama_text || "");
    setPastSurgeriesText(d.past_history_past_surgeory_text || "");
    setOtherPastCheck(Number(d.past_history_other_check) === 1);
    setOtherPastText(d.past_history_other_text || "");

    // Family History
    setFamHtnCheck(Number(d.family_history_hypertension_check) === 1);
    setFamHtnText(d.family_history_hypertension_text || "");
    setFamDmCheck(Number(d.family_history_diabetes_check) === 1);
    setFamDmText(d.family_history_diabetes_text || "");
    setFamHeartCheck(Number(d.family_history_heart_disease_check) === 1);
    setFamHeartText(d.family_history_heart_disease_text || "");
    setFamStrokeCheck(Number(d.family_history_stroke_check) === 1);
    setFamStrokeText(d.family_history_stroke_text || "");
    setFamAsthmaCheck(Number(d.family_history_asthma_check) === 1);
    setFamAsthmaText(d.family_history_asthma_text || "");
    setFamCancerCheck(Number(d.family_history_cancer_check) === 1);
    setFamCancerText(d.family_history_cancer_text || "");
    setFamEpilepsyCheck(Number(d.family_history_epilepsy_check) === 1);
    setFamEpilepsyText(d.family_history_epilepsy_text || "");
    setFamArthritisCheck(Number(d.family_history_arthritis_gout_check) === 1);
    setFamArthritisText(d.family_history_arthritis_gout_text || "");
    setFamTbCheck(Number(d.family_history_tuberculosis_check) === 1);
    setFamTbText(d.family_history_tuberculosis_text || "");
    setFamOtherCheck(Number(d.fm_hist_other_chronic_check) === 1);
    setFamOtherText(d.fm_hist_other_chronic_text || "");

    // Substance
    setSmokingCheck(Number(d.personal_history_smoking_check) === 1);
    setSmokingText(d.personal_history_smoking_text || d.smoking || "");
    setTobaccoCheck(Number(d.personal_history_tobacco_check) === 1);
    setTobaccoText(d.personal_history_tobacco_text || d.tobaco_notes || "");
    setAlcoholCheck(Number(d.personal_history_alchohol_check) === 1);
    setAlcoholText(d.personal_history_alchohol_text || d.alcohal || "");
    setDrugCheck(Number(d.personal_history_drug_check) === 1);
    setDrugText(d.personal_history_drug_text || d.drugs || "");
    setEpilepsyCheck(Number(d.personal_history_epilepsy_check) === 1);
    setEpilepsyText(d.personal_history_epilepsy_text || "");

    // OB/GYN & NICU
    setMenarche(d.menarche || "");
    setMenopause(d.menopause || "");
    setCycleLength(d.cycle_length || "");
    setDurationFlow(d.duration_flow || "");
    setAmountFlow(d.amount_flow || "");
    setDysmenorrhea(d.dysmenorrhea || "");
    setDyspareunia(d.dyspareunia || "");
    setLmp(d.lmp || "");
    setCurrentPregnant(Number(d.current_pregnent) === 1);
    setWhiteDischarge(d.white_disc_itching || "");
    setGalactorrhea(d.galactorea || "");
    setContraceptionHistory(d.hocontrarec || "");
    setPassingClots(d.hopassingclots || "");

    // Obstetric
    setGravida(d.g || "");
    setPara(d.p || "");
    setLive(d.l || "");
    setAbortion(d.a || "");
    setIud(d.iud || "");
    setStillbirths(d.stillbirths || "");
    setLiveBoys(d.liveboys || "");
    setLiveGirls(d.livegirls || "");
    setDeathChild(d.death_child || "");
    setGplaNotes(d.parity_abortion_notes || d.obng_gpla_history || "");

    // Pediatric / Neonatal
    setGestationalAge(d.gstureage || "");
    setBirthWeight(d.wtonbirth || "");
    setHeadCircumference(d.head_circumference || "");
    setLength(d.length || "");
    setBirthHistory(d.birth_history || "");
    setDietHistory(d.diet_history || "");
    setImmunizationHistory(d.immunization_history || "");
    setDevelopmentHistory(d.development_history || "");
    setMaternalHistory(d.maternal_history || "");
    setPerinatalHistory(d.perinatal_history || "");

    // Examination on Admission
    setPallor(d.apearnace_pallor || "");
    setClubbing(d.apearnace_clubbing || "");
    setCyanosis(d.apearnace_cynosis || "");
    setIcterus(d.apearnace_icterus || "");
    setOedema(d.apearnace_oedema || "");
    setPeripheralPulse(d.apearnace_peripheral_pulse || "");
    setCvp(d.apearnace_cvp || "");

    setCvsExam(d.systemic_examination_cvs || "");
    setRsExam(d.systemic_examination_rs || "");
    setCnsExam(d.systemic_examination_cns || "");
    setPaExam(d.systemic_examination_pa || "");
    setPvPsPrExam(d.systemic_examination_pvpspr || "");
    setOtherExam(d.systemic_examination_others || "");

    // Course & Operative
    setHospitalCourse(d.hospitalcourse || "");
    setSurgeryDate(d.operative_details_date || "");
    setProceduresPerformed(d.procedures || d.procedure_name || "");
    setOperativeNotes(d.operative_notes || d.operative_procedure || "");
    setDisExtraNotes(d.dis_extra_note || "");

    // Investigations & Treatment
    setInvestigations(d.investigation || "");
    setTreatmentGiven(d.treatment_given || "");

    // Vitals on Discharge
    setGeneralCondition(d.general_condition_others || d.condition_on_discharge || "");
    setVitalPulse(String(d.vitals_heart_rate || d.general_condition_pulse || ""));
    setVitalSysBp(String(d.vitals_systolic_bp || ""));
    setVitalDiaBp(String(d.vitals_diastolic_bp || ""));
    setVitalTemp(String(d.vitals_temprature || d.general_condition_temp || ""));
    setVitalSpo2(String(d.vitals_oxygen_saturation || ""));
    setVitalRr(String(d.vitals_respiratory_rate || ""));
    setVitalRbs(String(d.rbs || ""));
    setNutritionStatus(d.vitals_nutrition_status || "");
    setBuilt(d.vitals_built || "");
    setTubesDrains(d.line_tube_drains || "");

    // Prescriptions
    const rx = d.drug_on_discharge_priscription || d.prescriptions || [];
    if (Array.isArray(rx) && rx.length > 0) {
      setMedicines(
        rx.map((item: any, idx: number) => ({
          id: item.id || idx,
          fullMedicineName:
            item.fullMedicineName || item.medicine_name || item.name || "Medicine",
          type: item.type || item.medicineType || "Tab",
          dose: item.dose || item.dosage || "",
          route: item.route || "Oral",
          frequency: item.frequency || "1-0-1",
          days: String(item.days || item.duration || "5"),
          instructions: item.instructions || item.instruction || "After Meals",
        })),
      );
    }

    // Advice & Follow-up
    setDischargeAdvice(d.discharge_adv_notes || d.care_on_discharge || "");
    setDietaryAdvice(d.dietary_advice || "");
    setPhysioAdvice(d.physiotherapy_advice || "");
    setPhysioMobilization(d.physio_th_adv_mobilization || "");
    setPhysioDriving(d.physio_th_adv_driving || "");
    setPhysioFallRisk(d.physio_th_adv_fallrisk || "");
    setPhysioSexual(d.physio_th_adv_sexual_activity || "");
    setEmergencyWarning(d.emergencydetail || d.when_to_get_help || "");
    setEmergencyHelpline(d.how_to_get_help || "");
    setFollowUpDate(d.call_for_appointment || d.followUpDate || "");
    setFollowUpDoctor(d.followUpDoctor || primaryConsultant);
    setConsentSignNote(d.consent_sign || "");

    // Eye Surgery (if exists)
    const eyeDetails = d.eye_surgery_details;
    if (Array.isArray(eyeDetails) && eyeDetails.length > 0) {
      const eyeLast = eyeDetails[eyeDetails.length - 1];
      setShowEyeModule(true);
      setEyePrimaryDiagnosis(eyeLast.primaryDiagnosisName || eyeLast.primaryDiagnosis || "");
      setEyeFinalDiagnosis(eyeLast.finalDiagnosisName || eyeLast.finalDiagnosis || "");
      setEyeAdmissionDate(eyeLast.admissionDate || "");
      setEyeAdmissionTime(eyeLast.admissionTime || "");
      setEyeSurgeryDate(eyeLast.surgeryDate || "");
      setEyeSurgeryTime(eyeLast.surgeryTime || "");
      setEyeOperationRE(eyeLast.operationRE || eyeLast.reProcedureName || "");
      setEyeOperationLE(eyeLast.operationLE || eyeLast.leProcedureName || "");
      setEyeLensCPN(eyeLast.lensCPN || eyeLast.lensName || "");
      setEyeLensPower(eyeLast.lensPower || eyeLast.lensPowerName || "");
      setEyeLensQty(String(eyeLast.lensQty || "1"));
      setEyeAnaesthesia(eyeLast.anaesthesia || eyeLast.anaesthesiaName || "");
      setEyeDischargeType(eyeLast.dischargeType || eyeLast.dischargeTypeName || "");
      setEyeSurgeryAdvise(eyeLast.surgeryAdvise || eyeLast.surgeryAdviseName || "");
      setEyeSurgeryStatus(eyeLast.surgeryStatus || eyeLast.surgeryStatusName || "");
      setEyeSurgeryPlanDate(eyeLast.surgeryPlanDate || "");
      setEyeMedicineInstructionsBy(eyeLast.medicineInstructionBy || "");
      setEyeDischargeDoneBy(eyeLast.dischargeById || eyeLast.dischargeDoneBy || "");
      setEyeNotes(eyeLast.notes || "");
    }
  };

  // Initial Load: Fetch Discharge Form Data, Dynamic Field Names, Access, and Templates
  useEffect(() => {
    if (!visible || !admissionId) return;

    let active = true;
    setLoading(true);

    void (async () => {
      try {
        // 1. Fetch Dynamic Field Names (IPDFORMFIELDLIST) for custom & Hindi labels
        try {
          const session = getSession();
          const branchId = session?.branchId || 1;
          const fieldRes = await request(ipdUrl("IPDFORMFIELDLIST", String(branchId)));
          const fieldData = (fieldRes as any)?.data || fieldRes || {};
          if (Array.isArray(fieldData)) {
            const map: Record<string, string> = {};
            fieldData.forEach((item: any) => {
              const k = item.keyName || item.key;
              const v = item.regionalName || item.fieldName || item.name;
              if (k && v) map[k] = v;
            });
            setIpdFieldList(map);
          } else if (fieldData && typeof fieldData === "object") {
            setIpdFieldList(fieldData);
          }
        } catch (e) {
          console.warn("IPDFORMFIELDLIST load fallback:", e);
        }

        // 2. Fetch Discharge Form Data
        const res = await request(ipdUrl("DISCHARGECARDPRINT", String(admissionId)));
        if (!active) return;
        const d = (res as any)?.data || res || {};
        setRawServerData(d);

        // 3. Fetch Field Access based on Doctor Speciality
        const specId = d.docSpeciality || patientData?.specialityId || 0;
        try {
          const accRes = await request(ipdUrl("IPDFORMACCESS", String(specId)));
          if (accRes && typeof accRes === "object") {
            const keys = (accRes as any).dischargeFieldKeys || accRes;
            setAccessKeys(keys);
          }
        } catch (e) {
          console.warn("IPDFORMACCESS load fallback:", e);
        }

        // 4. Fetch Form Templates
        const clientId = patientData?.clientId || patientData?.clientid || d.clientId || 0;
        try {
          const tmplRes = await request(ipdUrl("DISCHARGEFORMTEMPLATE", String(clientId)));
          const tmplList = Array.isArray(tmplRes)
            ? tmplRes
            : (tmplRes as any)?.data || [];
          if (Array.isArray(tmplList)) {
            // Filter out current admission
            const filtered = tmplList.filter(
              (item: any) => String(item.admissionid) !== String(admissionId),
            );
            setTemplates(filtered);
          }
        } catch (e) {
          console.warn("DISCHARGEFORMTEMPLATE load fallback:", e);
        }

        // 5. Populate form data
        populateFormData(d);
      } catch (err) {
        console.warn("DischargeFormModal load error:", err);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [visible, admissionId, patientData]);

  // Handle template selection
  const handleSelectTemplate = async (admissionTmplId: string) => {
    if (!admissionTmplId) {
      setSelectedTemplateId("");
      return;
    }
    setSelectedTemplateId(admissionTmplId);
    setLoadingTemplate(true);
    const session = getSession();
    const clinicId = session?.clinicId || patientData?.clinicId || "1";

    try {
      const res = await request(ipdUrl("IPDPATIENTDATA"), {
        method: "POST",
        body: {
          addmissionid: Number(admissionTmplId),
          clinicUserId: String(clinicId),
        },
      });
      const data = (res as any)?.data || res || {};
      if (data && typeof data === "object") {
        populateFormData(data);
        swal.success(
          "Template Loaded",
          "Clinical details populated from selected previous discharge template.",
        );
      }
    } catch (err: any) {
      swal.error("Template Error", err?.message || "Could not load template data.");
    } finally {
      setLoadingTemplate(false);
    }
  };

  // Live Search Diagnosis ICD API
  const handleSearchDiagnosis = async (query: string) => {
    setDiagnosisInput(query);
    if (!query || query.trim().length < 2) {
      setDiagSuggestions([]);
      return;
    }
    setSearchingDiag(true);
    try {
      const res = await request(ipdUrl("SEARCHFINALDIAGNOSIS"), {
        method: "POST",
        body: { searchName: query.trim() },
      });
      const list = Array.isArray(res) ? res : (res as any)?.data || [];
      setDiagSuggestions(Array.isArray(list) ? list.slice(0, 8) : []);
    } catch (e) {
      console.warn("SEARCHFINALDIAGNOSIS error:", e);
    } finally {
      setSearchingDiag(false);
    }
  };

  const addDiagnosisItem = (item?: any) => {
    const name = (item?.diagnosisName || item?.name || diagnosisInput).trim();
    const code = (item?.icdCode || item?.code || icdCodeInput).trim();
    if (!name) return;

    if (!diagnoses.some((d) => d.name.toLowerCase() === name.toLowerCase())) {
      setDiagnoses((prev) => [
        ...prev,
        {
          id: Date.now(),
          name: code ? `${name} / ${code}` : name,
          icdCode: code,
          checked: true,
        },
      ]);
    }
    setDiagnosisInput("");
    setIcdCodeInput("");
    setDiagSuggestions([]);
  };

  const toggleDiagnosisItem = (index: number) => {
    setDiagnoses((prev) =>
      prev.map((d, i) => (i === index ? { ...d, checked: !d.checked } : d)),
    );
  };

  const removeDiagnosisItem = (index: number) => {
    setDiagnoses((prev) => prev.filter((_, i) => i !== index));
  };

  // Live Search Medicine API
  const handleSearchMedicine = async (query: string) => {
    setNewMedName(query);
    if (!query || query.trim().length < 2) {
      setMedSuggestions([]);
      return;
    }
    setSearchingMed(true);
    try {
      const res = await request(ipdUrl("MEDICINENAMELIST"), {
        method: "POST",
        body: { searchName: query.trim() },
      });
      const list = Array.isArray(res) ? res : (res as any)?.data || [];
      setMedSuggestions(Array.isArray(list) ? list.slice(0, 8) : []);
    } catch (e) {
      console.warn("MEDICINENAMELIST error:", e);
    } finally {
      setSearchingMed(false);
    }
  };

  const selectMedicineSuggestion = (item: any) => {
    setNewMedName(item.medicineName || item.name || "");
    if (item.type || item.medicineType) {
      setNewMedType(item.type || item.medicineType);
    }
    if (item.strength) {
      setNewMedDose(item.strength);
    }
    if (item.route) {
      setNewMedRoute(item.route);
    }
    if (item.frequency) {
      setNewMedFreq(item.frequency);
    }
    setMedSuggestions([]);
  };

  const addMedicine = () => {
    if (!newMedName.trim()) {
      swal.error("Medicine Name Required", "Please enter or select a medicine name.");
      return;
    }
    const full = `${newMedType} ${newMedName.trim()}${newMedDose ? ` (${newMedDose})` : ""}`;
    setMedicines((prev) => [
      ...prev,
      {
        id: Date.now(),
        fullMedicineName: full,
        type: newMedType,
        dose: newMedDose.trim(),
        route: newMedRoute,
        frequency: newMedFreq,
        days: newMedDays.trim() || "5",
        instructions: newMedInstructions,
      },
    ]);
    setNewMedName("");
    setNewMedDose("");
    setMedSuggestions([]);
  };

  const removeMedicine = (index: number) => {
    setMedicines((prev) => prev.filter((_, i) => i !== index));
  };

  // Save Discharge Form to Server
  const handleSaveForm = async () => {
    setSaving(true);
    const session = getSession();
    const userId = session?.userId ? String(session.userId) : "0";

    const finalDiagnosisText = diagnoses
      .filter((d) => d.checked !== false)
      .map((d) => d.name)
      .join(", ");

    try {
      const payload: Record<string, any> = {
        ...rawServerData,
        admissionid: admissionId,
        addmissionId: admissionId,
        clientId: patientId || text(patientData, "clientId"),
        commencing: dischargeDate,
        currTime: dischargeTime,
        wtdischarge: weightOnDischarge,
        weightDischarge: weightOnDischarge,
        wt_on_discharge: weightOnDischarge,
        wt_on_addmission: weightOnAdmission,
        discharge_status_name: dischargeStatus,
        discharge_outcome_name: dischargeOutcome,
        reasonlamadama: reasonLamaDama,
        deathnote: causeOfDeath,
        final_diagnosis_text: finalDiagnosisText,
        provisonal_diagnosis_list: provisionalDiagnosis,
        chief_complaints: chiefComplaints,
        presentillness: presentIllness,
        treatment_history: treatmentHistory,
        early_investigation: earlyInvestigation,
        local_examination: localExamination,
        local_relevant_area: localRelevantArea,

        // Past History
        past_history_htn_check: htnCheck ? 1 : 0,
        past_hist_htn_text: htnText,
        past_history_dm_check: dmCheck ? 1 : 0,
        past_hist_dm_text: dmText,
        past_history_ihd_check: ihdCheck ? 1 : 0,
        past_hist_ihd_text: ihdText,
        past_hist_tb_asthama_check: asthmaCheck ? 1 : 0,
        past_hist_tb_asthama_text: asthmaText,
        past_history_past_surgeory_text: pastSurgeriesText,
        past_history_other_check: otherPastCheck ? 1 : 0,
        past_history_other_text: otherPastText,

        // Family History
        family_history_hypertension_check: famHtnCheck ? 1 : 0,
        family_history_hypertension_text: famHtnText,
        family_history_diabetes_check: famDmCheck ? 1 : 0,
        family_history_diabetes_text: famDmText,
        family_history_heart_disease_check: famHeartCheck ? 1 : 0,
        family_history_heart_disease_text: famHeartText,
        family_history_stroke_check: famStrokeCheck ? 1 : 0,
        family_history_stroke_text: famStrokeText,
        family_history_asthma_check: famAsthmaCheck ? 1 : 0,
        family_history_asthma_text: famAsthmaText,
        family_history_cancer_check: famCancerCheck ? 1 : 0,
        family_history_cancer_text: famCancerText,
        family_history_epilepsy_check: famEpilepsyCheck ? 1 : 0,
        family_history_epilepsy_text: famEpilepsyText,
        family_history_arthritis_gout_check: famArthritisCheck ? 1 : 0,
        family_history_arthritis_gout_text: famArthritisText,
        family_history_tuberculosis_check: famTbCheck ? 1 : 0,
        family_history_tuberculosis_text: famTbText,
        fm_hist_other_chronic_check: famOtherCheck ? 1 : 0,
        fm_hist_other_chronic_text: famOtherText,

        // Personal Habits
        personal_history_smoking_check: smokingCheck ? 1 : 0,
        personal_history_smoking_text: smokingText,
        smoking: smokingText,
        personal_history_tobacco_check: tobaccoCheck ? 1 : 0,
        personal_history_tobacco_text: tobaccoText,
        tobaco_notes: tobaccoText,
        personal_history_alchohol_check: alcoholCheck ? 1 : 0,
        personal_history_alchohol_text: alcoholText,
        alcohal: alcoholText,
        personal_history_drug_check: drugCheck ? 1 : 0,
        personal_history_drug_text: drugText,
        drugs: drugText,
        personal_history_epilepsy_check: epilepsyCheck ? 1 : 0,
        personal_history_epilepsy_text: epilepsyText,

        // OB/GYN & NICU
        menarche,
        menopause,
        cycle_length: cycleLength,
        duration_flow: durationFlow,
        amount_flow: amountFlow,
        dysmenorrhea,
        dyspareunia,
        lmp,
        current_pregnent: currentPregnant ? 1 : 0,
        white_disc_itching: whiteDischarge,
        galactorea: galactorrhea,
        hocontrarec: contraceptionHistory,
        hopassingclots: passingClots,

        // Obstetric
        g: gravida,
        p: para,
        l: live,
        a: abortion,
        iud,
        stillbirths,
        liveboys: liveBoys,
        livegirls: liveGirls,
        death_child: deathChild,
        parity_abortion_notes: gplaNotes,
        obng_gpla_history: gplaNotes,

        // Pediatric
        gstureage: gestationalAge,
        wtonbirth: birthWeight,
        head_circumference: headCircumference,
        length,
        birth_history: birthHistory,
        diet_history: dietHistory,
        immunization_history: immunizationHistory,
        development_history: developmentHistory,
        maternal_history: maternalHistory,
        perinatal_history: perinatalHistory,

        // Examination on Admission
        apearnace_pallor: pallor,
        apearnace_clubbing: clubbing,
        apearnace_cynosis: cyanosis,
        apearnace_icterus: icterus,
        apearnace_oedema: oedema,
        apearnace_peripheral_pulse: peripheralPulse,
        apearnace_cvp: cvp,

        systemic_examination_cvs: cvsExam,
        systemic_examination_rs: rsExam,
        systemic_examination_cns: cnsExam,
        systemic_examination_pa: paExam,
        systemic_examination_pvpspr: pvPsPrExam,
        systemic_examination_others: otherExam,

        // Course & Operative
        hospitalcourse: hospitalCourse,
        operative_details_date: surgeryDate,
        procedures: proceduresPerformed,
        procedure_name: proceduresPerformed,
        operative_notes: operativeNotes,
        dis_extra_note: disExtraNotes,

        // Investigations & Treatment Given
        investigation: investigations,
        treatment_given: treatmentGiven,

        // Vitals
        general_condition_others: generalCondition,
        vitals_heart_rate: vitalPulse,
        general_condition_pulse: vitalPulse,
        vitals_systolic_bp: vitalSysBp,
        vitals_diastolic_bp: vitalDiaBp,
        vitals_temprature: vitalTemp,
        general_condition_temp: vitalTemp,
        vitals_oxygen_saturation: vitalSpo2,
        vitals_respiratory_rate: vitalRr,
        rbs: vitalRbs,
        vitals_nutrition_status: nutritionStatus,
        vitals_built: built,
        line_tube_drains: tubesDrains,

        // Prescriptions
        drug_on_discharge_priscription: medicines.map((m, idx) => ({
          id: m.id || idx,
          fullMedicineName: m.fullMedicineName,
          medicine_name: m.fullMedicineName,
          medicineType: m.type || "Tab",
          dose: m.dose || "",
          route: m.route || "Oral",
          frequency: m.frequency || "1-0-1",
          days: m.days || "5",
          instructions: m.instructions || "After Meals",
        })),

        // Advice & Follow-Up
        discharge_adv_notes: dischargeAdvice,
        care_on_discharge: dischargeAdvice,
        dietary_advice: dietaryAdvice,
        physiotherapy_advice: physioAdvice,
        physio_th_adv_mobilization: physioMobilization,
        physio_th_adv_driving: physioDriving,
        physio_th_adv_fallrisk: physioFallRisk,
        physio_th_adv_sexual_activity: physioSexual,
        emergencydetail: emergencyWarning,
        when_to_get_help: emergencyWarning,
        how_to_get_help: emergencyHelpline,
        call_for_appointment: followUpDate,
        followUpDate: followUpDate,
        followUpDoctor: followUpDoctor,
        consent_sign: consentSignNote,

        // Eye Surgery (Ophthalmology module)
        eye_surgery_details: showEyeModule
          ? [
              {
                primaryDiagnosisName: eyePrimaryDiagnosis,
                finalDiagnosisName: eyeFinalDiagnosis,
                admissionDate: eyeAdmissionDate,
                admissionTime: eyeAdmissionTime,
                surgeryDate: eyeSurgeryDate,
                surgeryTime: eyeSurgeryTime,
                operationRE: eyeOperationRE,
                operationLE: eyeOperationLE,
                lensCPN: eyeLensCPN,
                lensPower: eyeLensPower,
                lensQty: Number(eyeLensQty) || 1,
                anaesthesia: eyeAnaesthesia,
                dischargeType: eyeDischargeType,
                surgeryAdvise: eyeSurgeryAdvise,
                surgeryStatus: eyeSurgeryStatus,
                surgeryPlanDate: eyeSurgeryPlanDate,
                medicineInstructionBy: eyeMedicineInstructionsBy,
                dischargeById: eyeDischargeDoneBy,
                notes: eyeNotes,
              },
            ]
          : undefined,

        updatedby: userId,
        userid: userId,
      };

      await request(ipdUrl("SAVEDISCHARGEFORM"), {
        method: "POST",
        body: payload,
      });

      swal.success(
        "Discharge Form Saved",
        `Discharge record for ${patientName} updated successfully.`,
      );
      onSaved?.();
      onClose();
    } catch (err: any) {
      swal.error("Save Failed", err?.message || "Could not save discharge form.");
    } finally {
      setSaving(false);
    }
  };

  // Print Discharge Card Slip
  const handlePrintCard = async () => {
    if (printing) return;
    setPrinting(true);
    try {
      await printOrShareDischargeCard(
        admissionId,
        {
          ...rawServerData,
          ...patientData,
          patient_name: patientName,
          uhid,
          addmissionId: admissionId,
          admissionDate,
          dischargeDate,
          dischargeTime,
          weightOnDischarge,
          discharge_status_name: dischargeStatus,
          discharge_outcome_name: dischargeOutcome,
          final_diagnosis_text: diagnoses
            .filter((d) => d.checked !== false)
            .map((d) => d.name)
            .join(", "),
          provisonal_diagnosis_list: provisionalDiagnosis,
          chief_complaints: chiefComplaints,
          presentillness: presentIllness,
          treatment_history: treatmentHistory,
          investigation: investigations,
          treatment_given: treatmentGiven,
          vitals_heart_rate: vitalPulse,
          vitals_systolic_bp: vitalSysBp,
          vitals_diastolic_bp: vitalDiaBp,
          vitals_temprature: vitalTemp,
          vitals_oxygen_saturation: vitalSpo2,
          vitals_respiratory_rate: vitalRr,
          general_condition_others: generalCondition,
          drug_on_discharge_priscription: medicines,
          discharge_adv_notes: dischargeAdvice,
          dietary_advice: dietaryAdvice,
          emergencydetail: emergencyWarning,
          call_for_appointment: followUpDate,
        },
        "print",
      );
    } catch (err: any) {
      swal.error("Print Error", err?.message || "Could not generate discharge card.");
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={s.screen}
      >
        {/* Top Header Bar */}
        <View style={s.topBar}>
          <Pressable onPress={onClose} style={s.backBtn} hitSlop={12}>
            <Ionicons name="arrow-back" size={22} color={c.ink} />
          </Pressable>
          <View style={s.topBarTitleBlock}>
            <View style={s.titleRow}>
              <Text style={s.topBarTitle} numberOfLines={1}>
                {getFieldLabel("discharge_form_title", "Discharge Form")}
              </Text>
              <View style={s.uhidBadge}>
                <Text style={s.uhidBadgeText}>IPD #{ipdNo}</Text>
              </View>
            </View>
            <Text style={s.topBarSub} numberOfLines={1}>
              {patientName} • {uhid}
            </Text>
          </View>
          <View style={s.topBarActions}>
            <Pressable
              onPress={handlePrintCard}
              disabled={printing}
              style={[s.topActionBtn, { borderColor: c.primary }]}
              hitSlop={8}
            >
              {printing ? (
                <ActivityIndicator size="small" color={c.primary} />
              ) : (
                <Ionicons name="print-outline" size={18} color={c.primary} />
              )}
            </Pressable>
            <Pressable
              onPress={handleSaveForm}
              disabled={saving}
              style={[s.topSaveBtn, { backgroundColor: c.primary }]}
              hitSlop={8}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <>
                  <Ionicons name="checkmark" size={16} color="#fff" />
                  <Text style={s.topSaveBtnText}>Save</Text>
                </>
              )}
            </Pressable>
          </View>
        </View>

        {/* Quick Nav / Category Pill Bar with Dynamic Labels */}
        <View style={s.navPillsWrapper}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.navPillsContent}
          >
            {sectionTabs.map((tab) => {
              const isSelected = activeTab === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => {
                    setActiveTab(tab.key);
                    setCollapsed((prev) => ({ ...prev, [tab.key]: false }));
                  }}
                  style={[
                    s.navPill,
                    isSelected && { backgroundColor: c.primary, borderColor: c.primary },
                  ]}
                >
                  <Ionicons
                    name={tab.icon as any}
                    size={14}
                    color={isSelected ? "#fff" : c.muted}
                  />
                  <Text
                    style={[
                      s.navPillText,
                      isSelected && { color: "#fff", fontWeight: "700" },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={s.toggleAllRow}>
            <Pressable onPress={expandAll} hitSlop={6}>
              <Text style={s.toggleAllText}>Expand All</Text>
            </Pressable>
            <Text style={{ color: c.muted }}>•</Text>
            <Pressable onPress={collapseAll} hitSlop={6}>
              <Text style={s.toggleAllText}>Collapse All</Text>
            </Pressable>
          </View>
        </View>

        {loading ? (
          <View style={s.loadingContainer}>
            <ActivityIndicator size="large" color={c.primary} />
            <Text style={s.loadingText}>Loading Discharge Form & Clinical Records...</Text>
          </View>
        ) : (
          <ScrollView
            ref={scrollViewRef}
            contentContainerStyle={s.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {/* 1. PERSONAL AND ADMINISTRATION DETAILS */}
            <View style={s.card}>
              <Pressable
                onPress={() => toggleSection("admin")}
                style={s.cardHeaderRow}
              >
                <View style={s.cardHeaderLeft}>
                  <View style={[s.sectionIconBox, { backgroundColor: "#3b82f620" }]}>
                    <Ionicons name="person-outline" size={18} color="#2563eb" />
                  </View>
                  <View>
                    <Text style={s.cardHeaderTitle}>
                      {getFieldLabel("admission_details", "PERSONAL AND ADMINISTRATION DETAILS")}
                    </Text>
                    <Text style={s.cardHeaderSubtitle}>
                      Patient Demographics, Timings & Status
                    </Text>
                  </View>
                </View>
                <Ionicons
                  name={collapsed.admin ? "chevron-down" : "chevron-up"}
                  size={20}
                  color={c.muted}
                />
              </Pressable>

              {!collapsed.admin && (
                <View style={s.cardBody}>
                  {/* Blue Patient Header Banner matching web exactly */}
                  <View style={s.patientBlueBanner}>
                    <View style={s.patientBlueAvatar}>
                      <Ionicons name="person" size={26} color="#2563eb" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.patientBlueName}>{patientName}</Text>
                      {address ? <Text style={s.patientBlueSub}>{address}</Text> : null}
                      {mobile ? <Text style={s.patientBlueSub}>{mobile}</Text> : null}
                      <View style={s.patientBlueDivider} />
                      <Text style={s.patientBlueConsultantLabel}>Primary Consultant</Text>
                      <Text style={s.patientBlueConsultantName}>{primaryConsultant}</Text>
                      {consultantQual ? (
                        <Text style={s.patientBlueConsultantQual}>{consultantQual}</Text>
                      ) : null}
                    </View>
                  </View>

                  {/* Administrative Grid matching web names 100% */}
                  <View style={s.grid2Col}>
                    <View style={s.readOnlyField}>
                      <Text style={s.readOnlyLabel}>
                        {getFieldLabel("age_sex_label", "Age / Sex")}
                      </Text>
                      <Text style={s.readOnlyValue}>
                        {age} / {gender || "—"}
                      </Text>
                    </View>
                    <View style={s.readOnlyField}>
                      <Text style={s.readOnlyLabel}>
                        {getFieldLabel("uhid_label", "UHID")}
                      </Text>
                      <Text style={s.readOnlyValue}>{uhid}</Text>
                    </View>
                  </View>

                  <View style={s.grid2Col}>
                    <View style={s.readOnlyField}>
                      <Text style={s.readOnlyLabel}>
                        {getFieldLabel("admission_id_label", "Admission Id")}
                      </Text>
                      <Text style={s.readOnlyValue}>{ipdNo}</Text>
                    </View>
                    <View style={s.readOnlyField}>
                      <Text style={s.readOnlyLabel}>
                        {getFieldLabel("admission_date_label", "Admission Date")}
                      </Text>
                      <Text style={s.readOnlyValue}>{admissionDate || "—"}</Text>
                    </View>
                  </View>

                  <View style={s.grid2Col}>
                    <View style={s.readOnlyField}>
                      <Text style={s.readOnlyLabel}>
                        {getFieldLabel("payee_label", "Payee")}
                      </Text>
                      <Text style={s.readOnlyValue}>{payee}</Text>
                    </View>
                    <View style={s.readOnlyField}>
                      <Text style={s.readOnlyLabel}>
                        {getFieldLabel("referred_from_label", "Referred from")}
                      </Text>
                      <Text style={s.readOnlyValue}>{referredFrom}</Text>
                    </View>
                  </View>

                  <View style={s.readOnlyField}>
                    <Text style={s.readOnlyLabel}>
                      {getFieldLabel("associate_consultants_label", "Associate Consultants")}
                    </Text>
                    <Text style={s.readOnlyValue}>
                      {typeof associateConsultants === "string"
                        ? associateConsultants
                        : Array.isArray(associateConsultants)
                          ? associateConsultants
                              .map((x: any) => x.practitionername || x.name || x)
                              .join(", ")
                          : "None"}
                    </Text>
                  </View>

                  {/* Form Template Selector (Web feature) */}
                  {templates.length > 0 && (
                    <View style={s.inputGroup}>
                      <View style={s.rowBetween}>
                        <Text style={s.inputLabel}>
                          {getFieldLabel("select_template_label", "Select Template")}
                        </Text>
                        {loadingTemplate && (
                          <ActivityIndicator size="small" color={c.primary} />
                        )}
                      </View>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        <View style={s.chipsRow}>
                          <Pressable
                            onPress={() => handleSelectTemplate("")}
                            style={[
                              s.choiceChip,
                              !selectedTemplateId && s.choiceChipActive,
                            ]}
                          >
                            <Text
                              style={[
                                s.choiceChipText,
                                !selectedTemplateId && s.choiceChipTextActive,
                              ]}
                            >
                              Standard
                            </Text>
                          </Pressable>
                          {templates.map((tmpl) => {
                            const isChosen = selectedTemplateId === String(tmpl.admissionid);
                            return (
                              <Pressable
                                key={tmpl.admissionid}
                                onPress={() => handleSelectTemplate(String(tmpl.admissionid))}
                                style={[
                                  s.choiceChip,
                                  isChosen && s.choiceChipActive,
                                ]}
                              >
                                <Ionicons
                                  name="document-text-outline"
                                  size={13}
                                  color={isChosen ? "#fff" : c.muted}
                                />
                                <Text
                                  style={[
                                    s.choiceChipText,
                                    isChosen && s.choiceChipTextActive,
                                  ]}
                                >
                                  {tmpl.patientname || `Admission #${tmpl.admissionid}`}
                                  {tmpl.dischargedate ? ` (${tmpl.dischargedate.slice(0, 10)})` : ""}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </ScrollView>
                    </View>
                  )}

                  {/* Discharge Date & Time Pickers */}
                  <View style={s.grid2Col}>
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>
                        {getFieldLabel("discharge_date_label", "Discharge Date")}
                      </Text>
                      <TextInput
                        value={dischargeDate}
                        onChangeText={setDischargeDate}
                        placeholder="YYYY-MM-DD"
                        placeholderTextColor={c.muted}
                        style={s.textInput}
                      />
                    </View>
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>
                        {getFieldLabel("discharge_time_label", "Discharge Time")}
                      </Text>
                      <TextInput
                        value={dischargeTime}
                        onChangeText={setDischargeTime}
                        placeholder="HH:MM:SS"
                        placeholderTextColor={c.muted}
                        style={s.textInput}
                      />
                    </View>
                  </View>

                  {/* Weights */}
                  <View style={s.grid2Col}>
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>
                        {getFieldLabel("weight_label", "Weight (kg)")}
                      </Text>
                      <TextInput
                        value={weightOnAdmission}
                        onChangeText={setWeightOnAdmission}
                        placeholder="Enter kg"
                        keyboardType="numeric"
                        placeholderTextColor={c.muted}
                        style={s.textInput}
                      />
                    </View>
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>
                        {getFieldLabel("weight_on_discharge_label", "Weight On Discharge")}
                      </Text>
                      <TextInput
                        value={weightOnDischarge}
                        onChangeText={setWeightOnDischarge}
                        placeholder="Enter kg"
                        keyboardType="numeric"
                        placeholderTextColor={c.muted}
                        style={s.textInput}
                      />
                    </View>
                  </View>

                  {/* Discharge Outcomes */}
                  <View style={s.inputGroup}>
                    <Text style={s.inputLabel}>
                      {getFieldLabel("discharge_outcomes_label", "Discharge Outcomes")} *
                    </Text>
                    <View style={s.chipsRow}>
                      {DISCHARGE_OUTCOME_OPTIONS.map((opt) => {
                        const isChosen = dischargeOutcome === opt;
                        return (
                          <Pressable
                            key={opt}
                            onPress={() => setDischargeOutcome(opt)}
                            style={[
                              s.choiceChip,
                              isChosen && s.choiceChipActive,
                            ]}
                          >
                            <Text
                              style={[
                                s.choiceChipText,
                                isChosen && s.choiceChipTextActive,
                              ]}
                            >
                              {opt}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>

                  {/* Discharge Status */}
                  <View style={s.inputGroup}>
                    <Text style={s.inputLabel}>
                      {getFieldLabel("discharge_status_label", "Discharge Status")} *
                    </Text>
                    <View style={s.chipsRow}>
                      {DISCHARGE_STATUS_OPTIONS.map((opt) => {
                        const isChosen = dischargeStatus === opt;
                        return (
                          <Pressable
                            key={opt}
                            onPress={() => setDischargeStatus(opt)}
                            style={[
                              s.choiceChip,
                              isChosen && s.choiceChipActive,
                            ]}
                          >
                            <Text
                              style={[
                                s.choiceChipText,
                                isChosen && s.choiceChipTextActive,
                              ]}
                            >
                              {opt}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>

                  {/* Conditional LAMA / DAMA Reason */}
                  {(dischargeStatus.includes("LAMA") || dischargeStatus.includes("DAMA")) && (
                    <View style={s.inputGroup}>
                      <Text style={[s.inputLabel, { color: c.error }]}>
                        {getFieldLabel("reason_lama_dama_label", "Reason for LAMA / DAMA")} *
                      </Text>
                      <TextInput
                        value={reasonLamaDama}
                        onChangeText={setReasonLamaDama}
                        placeholder="Enter clinical & social justification for LAMA/DAMA"
                        placeholderTextColor={c.muted}
                        multiline
                        style={[s.textInput, s.textAreaSm, { borderColor: c.error }]}
                      />
                    </View>
                  )}

                  {/* Conditional Death Cause */}
                  {(dischargeStatus.includes("EXPIRED") || dischargeOutcome.includes("DEATH")) && (
                    <View style={s.inputGroup}>
                      <Text style={[s.inputLabel, { color: c.error }]}>
                        {getFieldLabel("cause_of_death_label", "Cause of Death / Death Notes")} *
                      </Text>
                      <TextInput
                        value={causeOfDeath}
                        onChangeText={setCauseOfDeath}
                        placeholder="Enter primary and secondary causes of death"
                        placeholderTextColor={c.muted}
                        multiline
                        style={[s.textInput, s.textAreaSm, { borderColor: c.error }]}
                      />
                    </View>
                  )}
                </View>
              )}
            </View>

            {/* 2. DIAGNOSIS (Live API Search & Dynamic Labels) */}
            <View style={s.card}>
              <Pressable
                onPress={() => toggleSection("diagnosis")}
                style={s.cardHeaderRow}
              >
                <View style={s.cardHeaderLeft}>
                  <View style={[s.sectionIconBox, { backgroundColor: "#10b98120" }]}>
                    <Ionicons name="medkit-outline" size={18} color="#059669" />
                  </View>
                  <View>
                    <Text style={s.cardHeaderTitle}>
                      {getFieldLabel("diagnosis_heading_name", "DIAGNOSIS")}
                    </Text>
                    <Text style={s.cardHeaderSubtitle}>
                      Final (ICD-10) & Provisional Diagnoses
                    </Text>
                  </View>
                </View>
                <Ionicons
                  name={collapsed.diagnosis ? "chevron-down" : "chevron-up"}
                  size={20}
                  color={c.muted}
                />
              </Pressable>

              {!collapsed.diagnosis && (
                <View style={s.cardBody}>
                  {/* Final Diagnosis live search input */}
                  <View style={s.inputGroup}>
                    <Text style={s.inputLabel}>
                      {getFieldLabel("final_diagnosis", "Final Diagnosis")}
                    </Text>
                    <View style={s.searchBarRow}>
                      <TextInput
                        value={diagnosisInput}
                        onChangeText={handleSearchDiagnosis}
                        placeholder="Enter Diagnosis or search ICD..."
                        placeholderTextColor={c.muted}
                        style={[s.textInput, { flex: 1 }]}
                      />
                      <Pressable
                        onPress={() => addDiagnosisItem()}
                        style={s.iconAddBtn}
                        hitSlop={8}
                      >
                        <Ionicons name="add" size={22} color="#fff" />
                      </Pressable>
                    </View>
                    {searchingDiag && (
                      <View style={s.inlineSearching}>
                        <ActivityIndicator size="small" color={c.primary} />
                        <Text style={s.inlineSearchingText}>Searching ICD database...</Text>
                      </View>
                    )}
                  </View>

                  {/* Autocomplete Dropdown suggestions */}
                  {diagSuggestions.length > 0 && (
                    <View style={s.suggestionsBox}>
                      {diagSuggestions.map((item, idx) => (
                        <Pressable
                          key={item.id || idx}
                          onPress={() => addDiagnosisItem(item)}
                          style={s.suggestionItem}
                        >
                          <Ionicons name="add-circle-outline" size={16} color={c.primary} />
                          <View style={{ flex: 1, marginLeft: 8 }}>
                            <Text style={s.suggestionText}>
                              {item.diagnosisName || item.name}
                            </Text>
                            {item.icdCode && (
                              <Text style={s.suggestionSub}>ICD: {item.icdCode}</Text>
                            )}
                          </View>
                        </Pressable>
                      ))}
                    </View>
                  )}

                  {/* Selected diagnoses checkboxes matching web screenshot */}
                  {diagnoses.length > 0 && (
                    <View style={s.diagnosesList}>
                      <Text style={s.subSectionTitle}>Active Diagnoses</Text>
                      {diagnoses.map((d, index) => (
                        <View key={d.id || index} style={s.diagnosisCheckRow}>
                          <Pressable
                            onPress={() => toggleDiagnosisItem(index)}
                            style={s.checkboxToggle}
                          >
                            <Ionicons
                              name={d.checked ? "checkbox" : "square-outline"}
                              size={20}
                              color={d.checked ? c.primary : c.muted}
                            />
                            <Text
                              style={[
                                s.diagnosisCheckText,
                                !d.checked && { color: c.muted, textDecorationLine: "line-through" },
                              ]}
                            >
                              {d.name}
                            </Text>
                          </Pressable>
                          <Pressable
                            onPress={() => removeDiagnosisItem(index)}
                            hitSlop={8}
                          >
                            <Ionicons name="trash-outline" size={17} color={c.error} />
                          </Pressable>
                        </View>
                      ))}
                    </View>
                  )}

                  {/* Provisional Diagnosis */}
                  <View style={s.inputGroup}>
                    <Text style={s.inputLabel}>
                      {getFieldLabel("provisional_diagnosis", "Provisional Diagnosis")}
                    </Text>
                    <TextInput
                      value={provisionalDiagnosis}
                      onChangeText={setProvisionalDiagnosis}
                      placeholder="Enter provisional clinical impressions..."
                      placeholderTextColor={c.muted}
                      multiline
                      style={[s.textInput, s.textAreaSm]}
                    />
                  </View>
                </View>
              )}
            </View>

            {/* 3. ADMISSION SUMMARY */}
            <View style={s.card}>
              <Pressable
                onPress={() => toggleSection("summary")}
                style={s.cardHeaderRow}
              >
                <View style={s.cardHeaderLeft}>
                  <View style={[s.sectionIconBox, { backgroundColor: "#f59e0b20" }]}>
                    <Ionicons name="document-text-outline" size={18} color="#d97706" />
                  </View>
                  <View>
                    <Text style={s.cardHeaderTitle}>
                      {getFieldLabel("admission_summary_heading_name", "ADMISSION SUMMARY")}
                    </Text>
                    <Text style={s.cardHeaderSubtitle}>
                      Complaints, Present Illness & Examinations
                    </Text>
                  </View>
                </View>
                <Ionicons
                  name={collapsed.summary ? "chevron-down" : "chevron-up"}
                  size={20}
                  color={c.muted}
                />
              </Pressable>

              {!collapsed.summary && (
                <View style={s.cardBody}>
                  {isSectionVisible("chief_complaints_show") && (
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>
                        {getFieldLabel("chief_complaints_show", "Clinical Presentation on Admission")}
                      </Text>
                      <TextInput
                        value={chiefComplaints}
                        onChangeText={setChiefComplaints}
                        placeholder="e.g. Pain in abdomen x 3 days, vomiting..."
                        placeholderTextColor={c.muted}
                        multiline
                        style={[s.textInput, s.textAreaSm]}
                      />
                    </View>
                  )}

                  {isSectionVisible("present_illness_editor_show") && (
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>
                        {getFieldLabel("present_illness_editor_show", "History of Present Illness")}
                      </Text>
                      <TextInput
                        value={presentIllness}
                        onChangeText={setPresentIllness}
                        placeholder="Chronological course of present symptoms..."
                        placeholderTextColor={c.muted}
                        multiline
                        style={[s.textInput, s.textAreaSm]}
                      />
                    </View>
                  )}

                  {isSectionVisible("treatment_history_show") && (
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>
                        {getFieldLabel("treatment_history_editor_show", "Treatment History")}
                      </Text>
                      <TextInput
                        value={treatmentHistory}
                        onChangeText={setTreatmentHistory}
                        placeholder="Prior medical consultations, outpatient Rx..."
                        placeholderTextColor={c.muted}
                        multiline
                        style={[s.textInput, s.textAreaSm]}
                      />
                    </View>
                  )}

                  {isSectionVisible("early_investigation_show") && (
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>
                        {getFieldLabel("early_investigation_editor_show", "Earlier Investigations")}
                      </Text>
                      <TextInput
                        value={earlyInvestigation}
                        onChangeText={setEarlyInvestigation}
                        placeholder="Prior ultrasound, blood tests, CT scans..."
                        placeholderTextColor={c.muted}
                        multiline
                        style={[s.textInput, s.textAreaSm]}
                      />
                    </View>
                  )}

                  {isSectionVisible("local_examination_show") && (
                    <>
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>
                          {getFieldLabel("local_examination", "Local Examination")}
                        </Text>
                        <TextInput
                          value={localExamination}
                          onChangeText={setLocalExamination}
                          placeholder="Local site inspection, palpation findings..."
                          placeholderTextColor={c.muted}
                          multiline
                          style={[s.textInput, s.textAreaSm]}
                        />
                      </View>
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>
                          {getFieldLabel("local_relevant_editor_show", "Local Relevant Area")}
                        </Text>
                        <TextInput
                          value={localRelevantArea}
                          onChangeText={setLocalRelevantArea}
                          placeholder="Specific quadrant or anatomical site..."
                          placeholderTextColor={c.muted}
                          style={s.textInput}
                        />
                      </View>
                    </>
                  )}
                </View>
              )}
            </View>

            {/* 4. PAST HISTORY */}
            {isSectionVisible("past_history_show") && (
              <View style={s.card}>
                <Pressable
                  onPress={() => toggleSection("history")}
                  style={s.cardHeaderRow}
                >
                  <View style={s.cardHeaderLeft}>
                    <View style={[s.sectionIconBox, { backgroundColor: "#8b5cf620" }]}>
                      <Ionicons name="time-outline" size={18} color="#7c3aed" />
                    </View>
                    <View>
                      <Text style={s.cardHeaderTitle}>
                        {getFieldLabel("pastHistory", "PAST HISTORY")}
                      </Text>
                      <Text style={s.cardHeaderSubtitle}>
                        Comorbidities, Prior Hospitalizations
                      </Text>
                    </View>
                  </View>
                  <Ionicons
                    name={collapsed.history ? "chevron-down" : "chevron-up"}
                    size={20}
                    color={c.muted}
                  />
                </Pressable>

                {!collapsed.history && (
                  <View style={s.cardBody}>
                    {/* HTN */}
                    <View style={s.toggleRowCard}>
                      <View style={s.toggleRowLeft}>
                        <Switch
                          value={htnCheck}
                          onValueChange={setHtnCheck}
                          trackColor={{ false: c.line, true: c.primary }}
                        />
                        <Text style={s.toggleLabel}>Hypertension (HTN)</Text>
                      </View>
                      {htnCheck && (
                        <TextInput
                          value={htnText}
                          onChangeText={setHtnText}
                          placeholder="Duration, current antihypertensives..."
                          placeholderTextColor={c.muted}
                          style={[s.textInput, s.toggleTextInput]}
                        />
                      )}
                    </View>

                    {/* DM */}
                    <View style={s.toggleRowCard}>
                      <View style={s.toggleRowLeft}>
                        <Switch
                          value={dmCheck}
                          onValueChange={setDmCheck}
                          trackColor={{ false: c.line, true: c.primary }}
                        />
                        <Text style={s.toggleLabel}>Diabetes Mellitus (DM)</Text>
                      </View>
                      {dmCheck && (
                        <TextInput
                          value={dmText}
                          onChangeText={setDmText}
                          placeholder="Type, insulin/OHAs, control status..."
                          placeholderTextColor={c.muted}
                          style={[s.textInput, s.toggleTextInput]}
                        />
                      )}
                    </View>

                    {/* IHD */}
                    <View style={s.toggleRowCard}>
                      <View style={s.toggleRowLeft}>
                        <Switch
                          value={ihdCheck}
                          onValueChange={setIhdCheck}
                          trackColor={{ false: c.line, true: c.primary }}
                        />
                        <Text style={s.toggleLabel}>Ischemic Heart Disease (IHD)</Text>
                      </View>
                      {ihdCheck && (
                        <TextInput
                          value={ihdText}
                          onChangeText={setIhdText}
                          placeholder="CAD, Stent, CABG, Antiplatelets..."
                          placeholderTextColor={c.muted}
                          style={[s.textInput, s.toggleTextInput]}
                        />
                      )}
                    </View>

                    {/* Asthma / TB */}
                    <View style={s.toggleRowCard}>
                      <View style={s.toggleRowLeft}>
                        <Switch
                          value={asthmaCheck}
                          onValueChange={setAsthmaCheck}
                          trackColor={{ false: c.line, true: c.primary }}
                        />
                        <Text style={s.toggleLabel}>Asthma / Tuberculosis</Text>
                      </View>
                      {asthmaCheck && (
                        <TextInput
                          value={asthmaText}
                          onChangeText={setAsthmaText}
                          placeholder="Inhalers, ATT completion details..."
                          placeholderTextColor={c.muted}
                          style={[s.textInput, s.toggleTextInput]}
                        />
                      )}
                    </View>

                    {/* Past Surgeries */}
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>Past Surgeries & Procedures</Text>
                      <TextInput
                        value={pastSurgeriesText}
                        onChangeText={setPastSurgeriesText}
                        placeholder="e.g. Appendectomy (2018), LSCS (2021)..."
                        placeholderTextColor={c.muted}
                        style={s.textInput}
                      />
                    </View>

                    {/* Other Past History */}
                    <View style={s.toggleRowCard}>
                      <View style={s.toggleRowLeft}>
                        <Switch
                          value={otherPastCheck}
                          onValueChange={setOtherPastCheck}
                          trackColor={{ false: c.line, true: c.primary }}
                        />
                        <Text style={s.toggleLabel}>Other Past History</Text>
                      </View>
                      {otherPastCheck && (
                        <TextInput
                          value={otherPastText}
                          onChangeText={setOtherPastText}
                          placeholder="Thyroid, Renal, Hepatic conditions..."
                          placeholderTextColor={c.muted}
                          style={[s.textInput, s.toggleTextInput]}
                        />
                      )}
                    </View>
                  </View>
                )}
              </View>
            )}

            {/* 5. FAMILY HISTORY */}
            {isSectionVisible("family_history_show") && (
              <View style={s.card}>
                <Pressable
                  onPress={() => toggleSection("family")}
                  style={s.cardHeaderRow}
                >
                  <View style={s.cardHeaderLeft}>
                    <View style={[s.sectionIconBox, { backgroundColor: "#ec489920" }]}>
                      <Ionicons name="people-outline" size={18} color="#db2777" />
                    </View>
                    <View>
                      <Text style={s.cardHeaderTitle}>
                        {getFieldLabel("familyHistory", "FAMILY HISTORY")}
                      </Text>
                      <Text style={s.cardHeaderSubtitle}>
                        Heritable & Chronic Family Conditions
                      </Text>
                    </View>
                  </View>
                  <Ionicons
                    name={collapsed.family ? "chevron-down" : "chevron-up"}
                    size={20}
                    color={c.muted}
                  />
                </Pressable>

                {!collapsed.family && (
                  <View style={s.cardBody}>
                    <View style={s.toggleRowCard}>
                      <View style={s.toggleRowLeft}>
                        <Switch
                          value={famHtnCheck}
                          onValueChange={setFamHtnCheck}
                          trackColor={{ false: c.line, true: c.primary }}
                        />
                        <Text style={s.toggleLabel}>Family HTN</Text>
                      </View>
                      {famHtnCheck && (
                        <TextInput
                          value={famHtnText}
                          onChangeText={setFamHtnText}
                          placeholder="Father, mother, details..."
                          placeholderTextColor={c.muted}
                          style={[s.textInput, s.toggleTextInput]}
                        />
                      )}
                    </View>

                    <View style={s.toggleRowCard}>
                      <View style={s.toggleRowLeft}>
                        <Switch
                          value={famDmCheck}
                          onValueChange={setFamDmCheck}
                          trackColor={{ false: c.line, true: c.primary }}
                        />
                        <Text style={s.toggleLabel}>Family Diabetes</Text>
                      </View>
                      {famDmCheck && (
                        <TextInput
                          value={famDmText}
                          onChangeText={setFamDmText}
                          placeholder="Family members affected..."
                          placeholderTextColor={c.muted}
                          style={[s.textInput, s.toggleTextInput]}
                        />
                      )}
                    </View>

                    <View style={s.toggleRowCard}>
                      <View style={s.toggleRowLeft}>
                        <Switch
                          value={famHeartCheck}
                          onValueChange={setFamHeartCheck}
                          trackColor={{ false: c.line, true: c.primary }}
                        />
                        <Text style={s.toggleLabel}>Heart Disease</Text>
                      </View>
                      {famHeartCheck && (
                        <TextInput
                          value={famHeartText}
                          onChangeText={setFamHeartText}
                          placeholder="Early MI, CAD in family..."
                          placeholderTextColor={c.muted}
                          style={[s.textInput, s.toggleTextInput]}
                        />
                      )}
                    </View>

                    <View style={s.toggleRowCard}>
                      <View style={s.toggleRowLeft}>
                        <Switch
                          value={famStrokeCheck}
                          onValueChange={setFamStrokeCheck}
                          trackColor={{ false: c.line, true: c.primary }}
                        />
                        <Text style={s.toggleLabel}>Stroke</Text>
                      </View>
                      {famStrokeCheck && (
                        <TextInput
                          value={famStrokeText}
                          onChangeText={setFamStrokeText}
                          placeholder="Family stroke history..."
                          placeholderTextColor={c.muted}
                          style={[s.textInput, s.toggleTextInput]}
                        />
                      )}
                    </View>

                    <View style={s.toggleRowCard}>
                      <View style={s.toggleRowLeft}>
                        <Switch
                          value={famAsthmaCheck}
                          onValueChange={setFamAsthmaCheck}
                          trackColor={{ false: c.line, true: c.primary }}
                        />
                        <Text style={s.toggleLabel}>Asthma</Text>
                      </View>
                      {famAsthmaCheck && (
                        <TextInput
                          value={famAsthmaText}
                          onChangeText={setFamAsthmaText}
                          placeholder="Family asthma history..."
                          placeholderTextColor={c.muted}
                          style={[s.textInput, s.toggleTextInput]}
                        />
                      )}
                    </View>

                    <View style={s.toggleRowCard}>
                      <View style={s.toggleRowLeft}>
                        <Switch
                          value={famCancerCheck}
                          onValueChange={setFamCancerCheck}
                          trackColor={{ false: c.line, true: c.primary }}
                        />
                        <Text style={s.toggleLabel}>Cancer</Text>
                      </View>
                      {famCancerCheck && (
                        <TextInput
                          value={famCancerText}
                          onChangeText={setFamCancerText}
                          placeholder="Type of malignancy..."
                          placeholderTextColor={c.muted}
                          style={[s.textInput, s.toggleTextInput]}
                        />
                      )}
                    </View>

                    <View style={s.toggleRowCard}>
                      <View style={s.toggleRowLeft}>
                        <Switch
                          value={famOtherCheck}
                          onValueChange={setFamOtherCheck}
                          trackColor={{ false: c.line, true: c.primary }}
                        />
                        <Text style={s.toggleLabel}>Other Chronic Diseases</Text>
                      </View>
                      {famOtherCheck && (
                        <TextInput
                          value={famOtherText}
                          onChangeText={setFamOtherText}
                          placeholder="Other hereditary conditions..."
                          placeholderTextColor={c.muted}
                          style={[s.textInput, s.toggleTextInput]}
                        />
                      )}
                    </View>
                  </View>
                )}
              </View>
            )}

            {/* 6. SUBSTANCE & PERSONAL HABITS */}
            {isSectionVisible("personal_history_show") && (
              <View style={s.card}>
                <Pressable
                  onPress={() => toggleSection("habits")}
                  style={s.cardHeaderRow}
                >
                  <View style={s.cardHeaderLeft}>
                    <View style={[s.sectionIconBox, { backgroundColor: "#6366f120" }]}>
                      <Ionicons name="wine-outline" size={18} color="#4f46e5" />
                    </View>
                    <View>
                      <Text style={s.cardHeaderTitle}>
                        {getFieldLabel("substance_history_heading_name", "SUBSTANCE HISTORY")}
                      </Text>
                      <Text style={s.cardHeaderSubtitle}>
                        Smoking, Alcohol, Allergies & Addictions
                      </Text>
                    </View>
                  </View>
                  <Ionicons
                    name={collapsed.habits ? "chevron-down" : "chevron-up"}
                    size={20}
                    color={c.muted}
                  />
                </Pressable>

                {!collapsed.habits && (
                  <View style={s.cardBody}>
                    <View style={s.toggleRowCard}>
                      <View style={s.toggleRowLeft}>
                        <Switch
                          value={smokingCheck}
                          onValueChange={setSmokingCheck}
                          trackColor={{ false: c.line, true: c.primary }}
                        />
                        <Text style={s.toggleLabel}>Smoking</Text>
                      </View>
                      {smokingCheck && (
                        <TextInput
                          value={smokingText}
                          onChangeText={setSmokingText}
                          placeholder="Pack years, frequency..."
                          placeholderTextColor={c.muted}
                          style={[s.textInput, s.toggleTextInput]}
                        />
                      )}
                    </View>

                    <View style={s.toggleRowCard}>
                      <View style={s.toggleRowLeft}>
                        <Switch
                          value={alcoholCheck}
                          onValueChange={setAlcoholCheck}
                          trackColor={{ false: c.line, true: c.primary }}
                        />
                        <Text style={s.toggleLabel}>Alcohol</Text>
                      </View>
                      {alcoholCheck && (
                        <TextInput
                          value={alcoholText}
                          onChangeText={setAlcoholText}
                          placeholder="Units/week, duration..."
                          placeholderTextColor={c.muted}
                          style={[s.textInput, s.toggleTextInput]}
                        />
                      )}
                    </View>

                    <View style={s.toggleRowCard}>
                      <View style={s.toggleRowLeft}>
                        <Switch
                          value={tobaccoCheck}
                          onValueChange={setTobaccoCheck}
                          trackColor={{ false: c.line, true: c.primary }}
                        />
                        <Text style={s.toggleLabel}>Tobacco Chewing</Text>
                      </View>
                      {tobaccoCheck && (
                        <TextInput
                          value={tobaccoText}
                          onChangeText={setTobaccoText}
                          placeholder="Frequency / gutkha / kharra..."
                          placeholderTextColor={c.muted}
                          style={[s.textInput, s.toggleTextInput]}
                        />
                      )}
                    </View>

                    <View style={s.toggleRowCard}>
                      <View style={s.toggleRowLeft}>
                        <Switch
                          value={drugCheck}
                          onValueChange={setDrugCheck}
                          trackColor={{ false: c.line, true: c.primary }}
                        />
                        <Text style={s.toggleLabel}>Drug Allergies / Addictions</Text>
                      </View>
                      {drugCheck && (
                        <TextInput
                          value={drugText}
                          onChangeText={setDrugText}
                          placeholder="Known drug hypersensitivities..."
                          placeholderTextColor={c.muted}
                          style={[s.textInput, s.toggleTextInput]}
                        />
                      )}
                    </View>
                  </View>
                )}
              </View>
            )}

            {/* 7. OB/GYN & PEDIATRIC / NICU HISTORY */}
            {isSectionVisible("obstre_gaynic_show") && (
              <View style={s.card}>
                <Pressable
                  onPress={() => toggleSection("obgyn")}
                  style={s.cardHeaderRow}
                >
                  <View style={s.cardHeaderLeft}>
                    <View style={[s.sectionIconBox, { backgroundColor: "#f43f5e20" }]}>
                      <Ionicons name="heart-outline" size={18} color="#e11d48" />
                    </View>
                    <View>
                      <Text style={s.cardHeaderTitle}>
                        {getFieldLabel("obstetric_history_heading_name", "OBSTRETIC HISTORY")}
                      </Text>
                      <Text style={s.cardHeaderSubtitle}>
                        Menstrual, Obstetric & Developmental Milestones
                      </Text>
                    </View>
                  </View>
                  <Ionicons
                    name={collapsed.obgyn ? "chevron-down" : "chevron-up"}
                    size={20}
                    color={c.muted}
                  />
                </Pressable>

                {!collapsed.obgyn && (
                  <View style={s.cardBody}>
                    <Text style={s.subSectionTitle}>
                      {getFieldLabel("menstrual_history_heading_name", "MENSTRUAL HISTORY")}
                    </Text>
                    <View style={s.grid2Col}>
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Menarche</Text>
                        <TextInput
                          value={menarche}
                          onChangeText={setMenarche}
                          placeholder="Age in yrs"
                          placeholderTextColor={c.muted}
                          style={s.textInput}
                        />
                      </View>
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>LMP (Last Menstrual Period)</Text>
                        <TextInput
                          value={lmp}
                          onChangeText={setLmp}
                          placeholder="DD/MM/YYYY"
                          placeholderTextColor={c.muted}
                          style={s.textInput}
                        />
                      </View>
                    </View>

                    <View style={s.grid2Col}>
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Cycle Length (days)</Text>
                        <TextInput
                          value={cycleLength}
                          onChangeText={setCycleLength}
                          placeholder="e.g. 28-30"
                          placeholderTextColor={c.muted}
                          style={s.textInput}
                        />
                      </View>
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Duration of Flow</Text>
                        <TextInput
                          value={durationFlow}
                          onChangeText={setDurationFlow}
                          placeholder="e.g. 4-5 days"
                          placeholderTextColor={c.muted}
                          style={s.textInput}
                        />
                      </View>
                    </View>

                    <Text style={s.subSectionTitle}>
                      {getFieldLabel("obstetrics_history", "Obstetric History (GPLA)")}
                    </Text>
                    <View style={s.grid4Col}>
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Gravida (G)</Text>
                        <TextInput
                          value={gravida}
                          onChangeText={setGravida}
                          keyboardType="numeric"
                          placeholder="0"
                          placeholderTextColor={c.muted}
                          style={s.textInput}
                        />
                      </View>
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Para (P)</Text>
                        <TextInput
                          value={para}
                          onChangeText={setPara}
                          keyboardType="numeric"
                          placeholder="0"
                          placeholderTextColor={c.muted}
                          style={s.textInput}
                        />
                      </View>
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Live (L)</Text>
                        <TextInput
                          value={live}
                          onChangeText={setLive}
                          keyboardType="numeric"
                          placeholder="0"
                          placeholderTextColor={c.muted}
                          style={s.textInput}
                        />
                      </View>
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Abort (A)</Text>
                        <TextInput
                          value={abortion}
                          onChangeText={setAbortion}
                          keyboardType="numeric"
                          placeholder="0"
                          placeholderTextColor={c.muted}
                          style={s.textInput}
                        />
                      </View>
                    </View>

                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>GPLA & Parity Notes</Text>
                      <TextInput
                        value={gplaNotes}
                        onChangeText={setGplaNotes}
                        placeholder="Detailed parity and delivery notes..."
                        placeholderTextColor={c.muted}
                        multiline
                        style={[s.textInput, s.textAreaSm]}
                      />
                    </View>

                    <Text style={s.subSectionTitle}>
                      {getFieldLabel("nicu_history_heading_name", "NICU HISTORY")}
                    </Text>
                    <View style={s.grid2Col}>
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Birth Weight (kg)</Text>
                        <TextInput
                          value={birthWeight}
                          onChangeText={setBirthWeight}
                          placeholder="e.g. 3.1"
                          placeholderTextColor={c.muted}
                          style={s.textInput}
                        />
                      </View>
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Gestational Age (wks)</Text>
                        <TextInput
                          value={gestationalAge}
                          onChangeText={setGestationalAge}
                          placeholder="e.g. 38"
                          placeholderTextColor={c.muted}
                          style={s.textInput}
                        />
                      </View>
                    </View>

                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>Birth & Neonatal History</Text>
                      <TextInput
                        value={birthHistory}
                        onChangeText={setBirthHistory}
                        placeholder="Crying at birth, NICU stay, APGAR..."
                        placeholderTextColor={c.muted}
                        style={s.textInput}
                      />
                    </View>

                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>Immunization Status</Text>
                      <TextInput
                        value={immunizationHistory}
                        onChangeText={setImmunizationHistory}
                        placeholder="Up-to-date as per national schedule..."
                        placeholderTextColor={c.muted}
                        style={s.textInput}
                      />
                    </View>
                  </View>
                )}
              </View>
            )}

            {/* 8. EXAMINATION ON ADMISSION */}
            {isSectionVisible("exam_appearance_show") && (
              <View style={s.card}>
                <Pressable
                  onPress={() => toggleSection("exam")}
                  style={s.cardHeaderRow}
                >
                  <View style={s.cardHeaderLeft}>
                    <View style={[s.sectionIconBox, { backgroundColor: "#06b6d420" }]}>
                      <Ionicons name="body-outline" size={18} color="#0891b2" />
                    </View>
                    <View>
                      <Text style={s.cardHeaderTitle}>
                        {getFieldLabel("examination_admission_heading_name", "EXAMINATION ON ADMISSION")}
                      </Text>
                      <Text style={s.cardHeaderSubtitle}>
                        General Physical & Systemic Assessments
                      </Text>
                    </View>
                  </View>
                  <Ionicons
                    name={collapsed.exam ? "chevron-down" : "chevron-up"}
                    size={20}
                    color={c.muted}
                  />
                </Pressable>

                {!collapsed.exam && (
                  <View style={s.cardBody}>
                    <Text style={s.subSectionTitle}>
                      {getFieldLabel("exam_appearance_show", "General Appearance Signs")}
                    </Text>
                    <View style={s.grid3Col}>
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Pallor</Text>
                        <TextInput
                          value={pallor}
                          onChangeText={setPallor}
                          placeholder="+ / -"
                          placeholderTextColor={c.muted}
                          style={s.textInput}
                        />
                      </View>
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Clubbing</Text>
                        <TextInput
                          value={clubbing}
                          onChangeText={setClubbing}
                          placeholder="+ / -"
                          placeholderTextColor={c.muted}
                          style={s.textInput}
                        />
                      </View>
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Cyanosis</Text>
                        <TextInput
                          value={cyanosis}
                          onChangeText={setCyanosis}
                          placeholder="+ / -"
                          placeholderTextColor={c.muted}
                          style={s.textInput}
                        />
                      </View>
                    </View>

                    <View style={s.grid2Col}>
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Icterus</Text>
                        <TextInput
                          value={icterus}
                          onChangeText={setIcterus}
                          placeholder="+ / -"
                          placeholderTextColor={c.muted}
                          style={s.textInput}
                        />
                      </View>
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Oedema</Text>
                        <TextInput
                          value={oedema}
                          onChangeText={setOedema}
                          placeholder="Pedal / Facial"
                          placeholderTextColor={c.muted}
                          style={s.textInput}
                        />
                      </View>
                    </View>

                    <Text style={s.subSectionTitle}>
                      {getFieldLabel("systematic_examin_show", "Systemic Examination")}
                    </Text>
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>Cardiovascular System (CVS)</Text>
                      <TextInput
                        value={cvsExam}
                        onChangeText={setCvsExam}
                        placeholder="S1 S2 heard, murmurs..."
                        placeholderTextColor={c.muted}
                        style={s.textInput}
                      />
                    </View>
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>Respiratory System (RS)</Text>
                      <TextInput
                        value={rsExam}
                        onChangeText={setRsExam}
                        placeholder="B/L air entry, wheeze, creps..."
                        placeholderTextColor={c.muted}
                        style={s.textInput}
                      />
                    </View>
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>Central Nervous System (CNS)</Text>
                      <TextInput
                        value={cnsExam}
                        onChangeText={setCnsExam}
                        placeholder="Conscious, oriented, GCS..."
                        placeholderTextColor={c.muted}
                        style={s.textInput}
                      />
                    </View>
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>Per Abdomen (PA)</Text>
                      <TextInput
                        value={paExam}
                        onChangeText={setPaExam}
                        placeholder="Soft, tender, distension, organomegaly..."
                        placeholderTextColor={c.muted}
                        style={s.textInput}
                      />
                    </View>
                  </View>
                )}
              </View>
            )}

            {/* 9. COURSE IN HOSPITAL & OPERATIVE DETAILS */}
            <View style={s.card}>
              <Pressable
                onPress={() => toggleSection("course")}
                style={s.cardHeaderRow}
              >
                <View style={s.cardHeaderLeft}>
                  <View style={[s.sectionIconBox, { backgroundColor: "#0284c720" }]}>
                    <Ionicons name="fitness-outline" size={18} color="#0284c7" />
                  </View>
                  <View>
                    <Text style={s.cardHeaderTitle}>
                      {getFieldLabel("course_hospital_heading_name", "COURSE IN HOSPITAL")}
                    </Text>
                    <Text style={s.cardHeaderSubtitle}>
                      Clinical Progress, Surgery Dates & Notes
                    </Text>
                  </View>
                </View>
                <Ionicons
                  name={collapsed.course ? "chevron-down" : "chevron-up"}
                  size={20}
                  color={c.muted}
                />
              </Pressable>

              {!collapsed.course && (
                <View style={s.cardBody}>
                  {isSectionVisible("course_in_hospital_editor_show") && (
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>
                        {getFieldLabel("course_hospital_editor_show", "Course in Hospital (Day-to-day progress)")}
                      </Text>
                      <TextInput
                        value={hospitalCourse}
                        onChangeText={setHospitalCourse}
                        placeholder="Patient showed gradual recovery, afebrile, vitals stable..."
                        placeholderTextColor={c.muted}
                        multiline
                        style={[s.textInput, s.textAreaMd]}
                      />
                    </View>
                  )}

                  {isSectionVisible("operat_notes_editor_show") && (
                    <>
                      <Text style={s.subSectionTitle}>
                        {getFieldLabel("operative_details_heading_name", "OPERATIVE DETAILS")}
                      </Text>
                      <View style={s.grid2Col}>
                        <View style={s.inputGroup}>
                          <Text style={s.inputLabel}>Surgery / Procedure Date</Text>
                          <TextInput
                            value={surgeryDate}
                            onChangeText={setSurgeryDate}
                            placeholder="DD/MM/YYYY"
                            placeholderTextColor={c.muted}
                            style={s.textInput}
                          />
                        </View>
                        <View style={s.inputGroup}>
                          <Text style={s.inputLabel}>Procedures Performed</Text>
                          <TextInput
                            value={proceduresPerformed}
                            onChangeText={setProceduresPerformed}
                            placeholder="Procedure name"
                            placeholderTextColor={c.muted}
                            style={s.textInput}
                          />
                        </View>
                      </View>

                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>
                          {getFieldLabel("operat_notes_editor_show", "Operative Findings & Procedure Notes")}
                        </Text>
                        <TextInput
                          value={operativeNotes}
                          onChangeText={setOperativeNotes}
                          placeholder="Incision, findings, anesthesia, closure..."
                          placeholderTextColor={c.muted}
                          multiline
                          style={[s.textInput, s.textAreaSm]}
                        />
                      </View>
                    </>
                  )}
                </View>
              )}
            </View>

            {/* 10. INVESTIGATIONS & INPATIENT TREATMENT GIVEN */}
            <View style={s.card}>
              <Pressable
                onPress={() => toggleSection("investigation")}
                style={s.cardHeaderRow}
              >
                <View style={s.cardHeaderLeft}>
                  <View style={[s.sectionIconBox, { backgroundColor: "#14b8a620" }]}>
                    <Ionicons name="flask-outline" size={18} color="#0d9488" />
                  </View>
                  <View>
                    <Text style={s.cardHeaderTitle}>
                      {getFieldLabel("investigation_heading_name", "INVESTIGATIONS")}
                    </Text>
                    <Text style={s.cardHeaderSubtitle}>
                      Diagnostic Results & Ward Medications
                    </Text>
                  </View>
                </View>
                <Ionicons
                  name={collapsed.investigation ? "chevron-down" : "chevron-up"}
                  size={20}
                  color={c.muted}
                />
              </Pressable>

              {!collapsed.investigation && (
                <View style={s.cardBody}>
                  {isSectionVisible("investigation_editor_show") && (
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>
                        {getFieldLabel("investigations_editor_show", "Inpatient Investigations (Labs / Imaging)")}
                      </Text>
                      <TextInput
                        value={investigations}
                        onChangeText={setInvestigations}
                        placeholder="CBC, LFT, KFT, X-Ray, USG findings..."
                        placeholderTextColor={c.muted}
                        multiline
                        style={[s.textInput, s.textAreaMd]}
                      />
                    </View>
                  )}

                  {isSectionVisible("treatment_given_editor_show") && (
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>
                        {getFieldLabel("treatment_given_heading_name", "TREATMENT GIVEN")}
                      </Text>
                      <TextInput
                        value={treatmentGiven}
                        onChangeText={setTreatmentGiven}
                        placeholder="IV fluids, antibiotics, analgesics administered..."
                        placeholderTextColor={c.muted}
                        multiline
                        style={[s.textInput, s.textAreaSm]}
                      />
                    </View>
                  )}
                </View>
              )}
            </View>

            {/* 11. CONDITION ON DISCHARGE & DISCHARGE VITALS */}
            <View style={s.card}>
              <Pressable
                onPress={() => toggleSection("vitals")}
                style={s.cardHeaderRow}
              >
                <View style={s.cardHeaderLeft}>
                  <View style={[s.sectionIconBox, { backgroundColor: "#e11d4820" }]}>
                    <Ionicons name="pulse-outline" size={18} color="#e11d48" />
                  </View>
                  <View>
                    <Text style={s.cardHeaderTitle}>
                      {getFieldLabel("conditionon_discharge_heading_name", "CONDITION ON DISCHARGE")}
                    </Text>
                    <Text style={s.cardHeaderSubtitle}>
                      Vital Signs, Drains & General Status
                    </Text>
                  </View>
                </View>
                <Ionicons
                  name={collapsed.vitals ? "chevron-down" : "chevron-up"}
                  size={20}
                  color={c.muted}
                />
              </Pressable>

              {!collapsed.vitals && (
                <View style={s.cardBody}>
                  {isSectionVisible("cond_on_discharge_editor_show") && (
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>
                        {getFieldLabel("cond_on_discharge_editor_show", "General Condition on Discharge")}
                      </Text>
                      <TextInput
                        value={generalCondition}
                        onChangeText={setGeneralCondition}
                        placeholder="Stable, conscious, ambulatory, afebrile..."
                        placeholderTextColor={c.muted}
                        style={s.textInput}
                      />
                    </View>
                  )}

                  {/* Vitals Grid */}
                  <Text style={s.subSectionTitle}>Vitals on Discharge</Text>
                  <View style={s.vitalsGrid}>
                    <View style={s.vitalBox}>
                      <Text style={s.vitalLabel}>Pulse (bpm)</Text>
                      <TextInput
                        value={vitalPulse}
                        onChangeText={setVitalPulse}
                        keyboardType="numeric"
                        placeholder="76"
                        placeholderTextColor={c.muted}
                        style={s.vitalInput}
                      />
                    </View>
                    <View style={s.vitalBox}>
                      <Text style={s.vitalLabel}>BP Sys (mmHg)</Text>
                      <TextInput
                        value={vitalSysBp}
                        onChangeText={setVitalSysBp}
                        keyboardType="numeric"
                        placeholder="120"
                        placeholderTextColor={c.muted}
                        style={s.vitalInput}
                      />
                    </View>
                    <View style={s.vitalBox}>
                      <Text style={s.vitalLabel}>BP Dia (mmHg)</Text>
                      <TextInput
                        value={vitalDiaBp}
                        onChangeText={setVitalDiaBp}
                        keyboardType="numeric"
                        placeholder="80"
                        placeholderTextColor={c.muted}
                        style={s.vitalInput}
                      />
                    </View>
                    <View style={s.vitalBox}>
                      <Text style={s.vitalLabel}>Temp (°F)</Text>
                      <TextInput
                        value={vitalTemp}
                        onChangeText={setVitalTemp}
                        keyboardType="numeric"
                        placeholder="98.4"
                        placeholderTextColor={c.muted}
                        style={s.vitalInput}
                      />
                    </View>
                    <View style={s.vitalBox}>
                      <Text style={s.vitalLabel}>SpO2 (%)</Text>
                      <TextInput
                        value={vitalSpo2}
                        onChangeText={setVitalSpo2}
                        keyboardType="numeric"
                        placeholder="99"
                        placeholderTextColor={c.muted}
                        style={s.vitalInput}
                      />
                    </View>
                    <View style={s.vitalBox}>
                      <Text style={s.vitalLabel}>Resp Rate</Text>
                      <TextInput
                        value={vitalRr}
                        onChangeText={setVitalRr}
                        keyboardType="numeric"
                        placeholder="18"
                        placeholderTextColor={c.muted}
                        style={s.vitalInput}
                      />
                    </View>
                  </View>

                  {isSectionVisible("lines_tubes_drains_show") && (
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>
                        {getFieldLabel("lines_tubes_drains_show", "Lines, Tubes, Drains & Wound Care")}
                      </Text>
                      <TextInput
                        value={tubesDrains}
                        onChangeText={setTubesDrains}
                        placeholder="Foley removed, IV cannula removed, drain in-situ..."
                        placeholderTextColor={c.muted}
                        style={s.textInput}
                      />
                    </View>
                  )}
                </View>
              )}
            </View>

            {/* 12. DRUG ON DISCHARGE (Prescriptions & Medicine Autocomplete) */}
            {isSectionVisible("drugs_on_discharge_show") && (
              <View style={s.card}>
                <Pressable
                  onPress={() => toggleSection("prescriptions")}
                  style={s.cardHeaderRow}
                >
                  <View style={s.cardHeaderLeft}>
                    <View style={[s.sectionIconBox, { backgroundColor: "#8b5cf620" }]}>
                      <Ionicons name="clipboard-outline" size={18} color="#7c3aed" />
                    </View>
                    <View>
                      <Text style={s.cardHeaderTitle}>
                        {getFieldLabel("drugon_discharge_heading_name", "DRUG ON DISCHARGE")}
                      </Text>
                      <Text style={s.cardHeaderSubtitle}>
                        Discharge Medications, Dosages & Timing
                      </Text>
                    </View>
                  </View>
                  <Ionicons
                    name={collapsed.prescriptions ? "chevron-down" : "chevron-up"}
                    size={20}
                    color={c.muted}
                  />
                </Pressable>

                {!collapsed.prescriptions && (
                  <View style={s.cardBody}>
                    {/* Add Medicine Mini-Form */}
                    <View style={s.addMedBox}>
                      <Text style={s.subSectionTitle}>
                        {getFieldLabel("drug_pres_table_show", "Add Discharge Medicine")}
                      </Text>

                      {/* Type Presets */}
                      <View style={s.chipsRow}>
                        {MED_TYPE_PRESETS.map((t) => (
                          <Pressable
                            key={t}
                            onPress={() => setNewMedType(t)}
                            style={[
                              s.tinyChip,
                              newMedType === t && s.tinyChipActive,
                            ]}
                          >
                            <Text
                              style={[
                                s.tinyChipText,
                                newMedType === t && s.tinyChipTextActive,
                              ]}
                            >
                              {t}
                            </Text>
                          </Pressable>
                        ))}
                      </View>

                      {/* Medicine Name search */}
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Medicine Name *</Text>
                        <TextInput
                          value={newMedName}
                          onChangeText={handleSearchMedicine}
                          placeholder="Type to search medicine (e.g. Paracetamol, Augmentin)..."
                          placeholderTextColor={c.muted}
                          style={s.textInput}
                        />
                        {searchingMed && (
                          <View style={s.inlineSearching}>
                            <ActivityIndicator size="small" color={c.primary} />
                            <Text style={s.inlineSearchingText}>Searching pharmacy stock...</Text>
                          </View>
                        )}
                      </View>

                      {/* Autocomplete Suggestions for Medicines */}
                      {medSuggestions.length > 0 && (
                        <View style={s.suggestionsBox}>
                          {medSuggestions.map((item, idx) => (
                            <Pressable
                              key={item.id || idx}
                              onPress={() => selectMedicineSuggestion(item)}
                              style={s.suggestionItem}
                            >
                              <Ionicons name="medical-outline" size={16} color={c.primary} />
                              <View style={{ flex: 1, marginLeft: 8 }}>
                                <Text style={s.suggestionText}>
                                  {item.medicineName || item.name}
                                </Text>
                                {item.strength && (
                                  <Text style={s.suggestionSub}>
                                    {item.medicineType || "Medicine"} • {item.strength}
                                  </Text>
                                )}
                              </View>
                            </Pressable>
                          ))}
                        </View>
                      )}

                      <View style={s.grid2Col}>
                        <View style={s.inputGroup}>
                          <Text style={s.inputLabel}>Dose / Strength</Text>
                          <TextInput
                            value={newMedDose}
                            onChangeText={setNewMedDose}
                            placeholder="e.g. 500mg or 1 Tab"
                            placeholderTextColor={c.muted}
                            style={s.textInput}
                          />
                        </View>
                        <View style={s.inputGroup}>
                          <Text style={s.inputLabel}>Duration (Days)</Text>
                          <TextInput
                            value={newMedDays}
                            onChangeText={setNewMedDays}
                            keyboardType="numeric"
                            placeholder="5"
                            placeholderTextColor={c.muted}
                            style={s.textInput}
                          />
                        </View>
                      </View>

                      {/* Frequency Selection */}
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Frequency</Text>
                        <View style={s.chipsRow}>
                          {FREQUENCY_PRESETS.map((freq) => (
                            <Pressable
                              key={freq}
                              onPress={() => setNewMedFreq(freq)}
                              style={[
                                s.tinyChip,
                                newMedFreq === freq && s.tinyChipActive,
                              ]}
                            >
                              <Text
                                style={[
                                  s.tinyChipText,
                                  newMedFreq === freq && s.tinyChipTextActive,
                                ]}
                              >
                                {freq}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      </View>

                      {/* Route Selection */}
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Route</Text>
                        <View style={s.chipsRow}>
                          {ROUTE_PRESETS.map((rt) => (
                            <Pressable
                              key={rt}
                              onPress={() => setNewMedRoute(rt)}
                              style={[
                                s.tinyChip,
                                newMedRoute === rt && s.tinyChipActive,
                              ]}
                            >
                              <Text
                                style={[
                                  s.tinyChipText,
                                  newMedRoute === rt && s.tinyChipTextActive,
                                ]}
                              >
                                {rt}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      </View>

                      {/* Instructions Selection */}
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Instructions</Text>
                        <View style={s.chipsRow}>
                          {INSTRUCTION_PRESETS.map((ins) => (
                            <Pressable
                              key={ins}
                              onPress={() => setNewMedInstructions(ins)}
                              style={[
                                s.tinyChip,
                                newMedInstructions === ins && s.tinyChipActive,
                              ]}
                            >
                              <Text
                                style={[
                                  s.tinyChipText,
                                  newMedInstructions === ins && s.tinyChipTextActive,
                                ]}
                              >
                                {ins}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      </View>

                      <Pressable
                        onPress={addMedicine}
                        style={[s.primaryBtn, { marginTop: 6 }]}
                      >
                        <Ionicons name="add" size={18} color="#fff" />
                        <Text style={s.primaryBtnText}>Add to Prescriptions</Text>
                      </Pressable>
                    </View>

                    {/* Prescriptions List */}
                    {medicines.length === 0 ? (
                      <Text style={s.emptyHint}>No medications added to discharge yet.</Text>
                    ) : (
                      <View style={{ marginTop: 12 }}>
                        {medicines.map((m, idx) => (
                          <View key={m.id || idx} style={s.medItemCard}>
                            <View style={{ flex: 1 }}>
                              <Text style={s.medItemTitle}>{m.fullMedicineName}</Text>
                              <View style={s.medItemMetaRow}>
                                <View style={s.medBadge}>
                                  <Text style={s.medBadgeText}>{m.frequency || "1-0-1"}</Text>
                                </View>
                                <View style={s.medBadge}>
                                  <Text style={s.medBadgeText}>{m.route || "Oral"}</Text>
                                </View>
                                <Text style={s.medItemDays}>{m.days || "5"} Days</Text>
                              </View>
                              {m.instructions ? (
                                <Text style={s.medItemInstructions}>
                                  Note: {m.instructions}
                                </Text>
                              ) : null}
                            </View>
                            <Pressable
                              onPress={() => removeMedicine(idx)}
                              style={s.medDeleteBtn}
                              hitSlop={8}
                            >
                              <Ionicons name="trash-outline" size={18} color={c.error} />
                            </Pressable>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                )}
              </View>
            )}

            {/* 13. DISCHARGE ADVICE & FOLLOW-UP */}
            <View style={s.card}>
              <Pressable
                onPress={() => toggleSection("advice")}
                style={s.cardHeaderRow}
              >
                <View style={s.cardHeaderLeft}>
                  <View style={[s.sectionIconBox, { backgroundColor: "#10b98120" }]}>
                    <Ionicons name="checkmark-circle-outline" size={18} color="#059669" />
                  </View>
                  <View>
                    <Text style={s.cardHeaderTitle}>
                      {getFieldLabel("followup_on_heading_name", "DISCHARGE ADVICE & FOLLOW-UP")}
                    </Text>
                    <Text style={s.cardHeaderSubtitle}>
                      Care Plan, Activity, Emergency Warnings & Appointment
                    </Text>
                  </View>
                </View>
                <Ionicons
                  name={collapsed.advice ? "chevron-down" : "chevron-up"}
                  size={20}
                  color={c.muted}
                />
              </Pressable>

              {!collapsed.advice && (
                <View style={s.cardBody}>
                  {isSectionVisible("care_on_discharge_editor_show") && (
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>
                        {getFieldLabel("care_on_dis_editor_show", "Care on Discharge & Wound Dressing")}
                      </Text>
                      <TextInput
                        value={dischargeAdvice}
                        onChangeText={setDischargeAdvice}
                        placeholder="Keep wound clean & dry, dressing instructions..."
                        placeholderTextColor={c.muted}
                        multiline
                        style={[s.textInput, s.textAreaSm]}
                      />
                    </View>
                  )}

                  {isSectionVisible("dietary_advice_editor_show") && (
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>
                        {getFieldLabel("diet_advice_editor_show", "Dietary Advice")}
                      </Text>
                      <TextInput
                        value={dietaryAdvice}
                        onChangeText={setDietaryAdvice}
                        placeholder="Low salt, diabetic diet, high protein..."
                        placeholderTextColor={c.muted}
                        style={s.textInput}
                      />
                    </View>
                  )}

                  <View style={s.inputGroup}>
                    <Text style={s.inputLabel}>
                      {getFieldLabel("physio_advice_editor_show", "Physiotherapy & Activity Advice")}
                    </Text>
                    <TextInput
                      value={physioAdvice}
                      onChangeText={setPhysioAdvice}
                      placeholder="Chest physiotherapy, limb elevation, gradual mobilization..."
                      placeholderTextColor={c.muted}
                      style={s.textInput}
                    />
                  </View>

                  {/* Urgent Warning Box */}
                  {isSectionVisible("when_to_get_help_editor_show") && (
                    <View style={s.alertWarningBox}>
                      <View style={s.alertWarningHeader}>
                        <Ionicons name="warning" size={18} color={c.error} />
                        <Text style={[s.inputLabel, { color: c.error, marginBottom: 0 }]}>
                          {getFieldLabel("when_emergency_heading_name", "When to Get Emergency Help (Warning Signs)")}
                        </Text>
                      </View>
                      <TextInput
                        value={emergencyWarning}
                        onChangeText={setEmergencyWarning}
                        placeholder="High fever, excessive bleeding, chest pain, shortness of breath..."
                        placeholderTextColor={c.muted}
                        multiline
                        style={[s.textInput, s.textAreaSm, { borderColor: c.error + "80", marginTop: 6 }]}
                      />
                    </View>
                  )}

                  {isSectionVisible("how_to_get_help_editor_show") && (
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>
                        {getFieldLabel("how_emergency_heading_name", "Emergency Helpline / Hospital Contact")}
                      </Text>
                      <TextInput
                        value={emergencyHelpline}
                        onChangeText={setEmergencyHelpline}
                        placeholder="Emergency Casualty: 07152-XXXXXX, 24x7 Ambulance"
                        placeholderTextColor={c.muted}
                        style={s.textInput}
                      />
                    </View>
                  )}

                  {/* Follow Up */}
                  {isSectionVisible("follow_up_editor_show") && (
                    <View style={s.grid2Col}>
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>
                          {getFieldLabel("callfor_appointment_heading_name", "Follow-up Date / Review")}
                        </Text>
                        <TextInput
                          value={followUpDate}
                          onChangeText={setFollowUpDate}
                          placeholder="After 7 days / DD-MM-YYYY"
                          placeholderTextColor={c.muted}
                          style={s.textInput}
                        />
                      </View>
                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Doctor to Visit</Text>
                        <TextInput
                          value={followUpDoctor}
                          onChangeText={setFollowUpDoctor}
                          placeholder="Primary Consultant"
                          placeholderTextColor={c.muted}
                          style={s.textInput}
                        />
                      </View>
                    </View>
                  )}

                  {isSectionVisible("consent_sign_editor_show") && (
                    <View style={s.inputGroup}>
                      <Text style={s.inputLabel}>
                        {getFieldLabel("consent_sign_heading_name", "Consent & Handover Confirmation")}
                      </Text>
                      <TextInput
                        value={consentSignNote}
                        onChangeText={setConsentSignNote}
                        placeholder="Discharge summary, medications & report explained and handed over..."
                        placeholderTextColor={c.muted}
                        style={s.textInput}
                      />
                    </View>
                  )}
                </View>
              )}
            </View>

            {/* 14. OPHTHALMOLOGY SURGERY MODULE (Web Module) */}
            <View style={s.card}>
              <Pressable
                onPress={() => toggleSection("eye")}
                style={s.cardHeaderRow}
              >
                <View style={s.cardHeaderLeft}>
                  <View style={[s.sectionIconBox, { backgroundColor: "#6366f120" }]}>
                    <Ionicons name="eye-outline" size={18} color="#4f46e5" />
                  </View>
                  <View>
                    <Text style={s.cardHeaderTitle}>
                      {getFieldLabel("ophthalmology_surgery_heading_name", "OPHTHALMOLOGY SURGERY DETAILS")}
                    </Text>
                    <Text style={s.cardHeaderSubtitle}>
                      Eye Surgery, IOL Lens, Cataract & Operative Details
                    </Text>
                  </View>
                </View>
                <Ionicons
                  name={collapsed.eye ? "chevron-down" : "chevron-up"}
                  size={20}
                  color={c.muted}
                />
              </Pressable>

              {!collapsed.eye && (
                <View style={s.cardBody}>
                  <View style={s.toggleRowCard}>
                    <View style={s.toggleRowLeft}>
                      <Switch
                        value={showEyeModule}
                        onValueChange={setShowEyeModule}
                        trackColor={{ false: c.line, true: c.primary }}
                      />
                      <Text style={s.toggleLabel}>Enable Eye Surgery Module</Text>
                    </View>
                  </View>

                  {showEyeModule && (
                    <>
                      <View style={s.grid2Col}>
                        <View style={s.inputGroup}>
                          <Text style={s.inputLabel}>Eye Primary Diagnosis</Text>
                          <TextInput
                            value={eyePrimaryDiagnosis}
                            onChangeText={setEyePrimaryDiagnosis}
                            placeholder="e.g. Immature Cataract"
                            placeholderTextColor={c.muted}
                            style={s.textInput}
                          />
                        </View>
                        <View style={s.inputGroup}>
                          <Text style={s.inputLabel}>Eye Final Diagnosis</Text>
                          <TextInput
                            value={eyeFinalDiagnosis}
                            onChangeText={setEyeFinalDiagnosis}
                            placeholder="e.g. Pseudophakia RE"
                            placeholderTextColor={c.muted}
                            style={s.textInput}
                          />
                        </View>
                      </View>

                      <View style={s.grid2Col}>
                        <View style={s.inputGroup}>
                          <Text style={s.inputLabel}>Operation Right Eye (RE)</Text>
                          <TextInput
                            value={eyeOperationRE}
                            onChangeText={setEyeOperationRE}
                            placeholder="Phaco + IOL / SICS"
                            placeholderTextColor={c.muted}
                            style={s.textInput}
                          />
                        </View>
                        <View style={s.inputGroup}>
                          <Text style={s.inputLabel}>Operation Left Eye (LE)</Text>
                          <TextInput
                            value={eyeOperationLE}
                            onChangeText={setEyeOperationLE}
                            placeholder="Procedure LE"
                            placeholderTextColor={c.muted}
                            style={s.textInput}
                          />
                        </View>
                      </View>

                      <View style={s.grid3Col}>
                        <View style={s.inputGroup}>
                          <Text style={s.inputLabel}>Lens CPN</Text>
                          <TextInput
                            value={eyeLensCPN}
                            onChangeText={setEyeLensCPN}
                            placeholder="Foldable / Hydrophobic"
                            placeholderTextColor={c.muted}
                            style={s.textInput}
                          />
                        </View>
                        <View style={s.inputGroup}>
                          <Text style={s.inputLabel}>Lens Power</Text>
                          <TextInput
                            value={eyeLensPower}
                            onChangeText={setEyeLensPower}
                            placeholder="+21.5 D"
                            placeholderTextColor={c.muted}
                            style={s.textInput}
                          />
                        </View>
                        <View style={s.inputGroup}>
                          <Text style={s.inputLabel}>Lens Qty</Text>
                          <TextInput
                            value={eyeLensQty}
                            onChangeText={setEyeLensQty}
                            keyboardType="numeric"
                            placeholder="1"
                            placeholderTextColor={c.muted}
                            style={s.textInput}
                          />
                        </View>
                      </View>

                      <View style={s.grid2Col}>
                        <View style={s.inputGroup}>
                          <Text style={s.inputLabel}>Anaesthesia</Text>
                          <TextInput
                            value={eyeAnaesthesia}
                            onChangeText={setEyeAnaesthesia}
                            placeholder="Topical / Peribulbar / GA"
                            placeholderTextColor={c.muted}
                            style={s.textInput}
                          />
                        </View>
                        <View style={s.inputGroup}>
                          <Text style={s.inputLabel}>Discharge Type</Text>
                          <TextInput
                            value={eyeDischargeType}
                            onChangeText={setEyeDischargeType}
                            placeholder="Daycare / Regular"
                            placeholderTextColor={c.muted}
                            style={s.textInput}
                          />
                        </View>
                      </View>

                      <View style={s.grid2Col}>
                        <View style={s.inputGroup}>
                          <Text style={s.inputLabel}>Surgery Status</Text>
                          <TextInput
                            value={eyeSurgeryStatus}
                            onChangeText={setEyeSurgeryStatus}
                            placeholder="Completed / In Progress"
                            placeholderTextColor={c.muted}
                            style={s.textInput}
                          />
                        </View>
                        <View style={s.inputGroup}>
                          <Text style={s.inputLabel}>Surgery Advise</Text>
                          <TextInput
                            value={eyeSurgeryAdvise}
                            onChangeText={setEyeSurgeryAdvise}
                            placeholder="Advise notes"
                            placeholderTextColor={c.muted}
                            style={s.textInput}
                          />
                        </View>
                      </View>

                      <View style={s.inputGroup}>
                        <Text style={s.inputLabel}>Ophthalmology Notes</Text>
                        <TextInput
                          value={eyeNotes}
                          onChangeText={setEyeNotes}
                          placeholder="Slit lamp findings, post-op vision..."
                          placeholderTextColor={c.muted}
                          multiline
                          style={[s.textInput, s.textAreaSm]}
                        />
                      </View>
                    </>
                  )}
                </View>
              )}
            </View>

            {/* Bottom Spacing to ensure floating dock doesn't overlap form content */}
            <View style={{ height: 100 }} />
          </ScrollView>
        )}

        {/* Floating Save & Print Bottom Dock on Mobile */}
        <View style={s.floatingDock}>
          <Pressable
            onPress={onClose}
            style={s.dockCancelBtn}
            hitSlop={8}
          >
            <Text style={s.dockCancelText}>Cancel</Text>
          </Pressable>
          <Pressable
            onPress={handlePrintCard}
            disabled={printing}
            style={s.dockPrintBtn}
            hitSlop={8}
          >
            {printing ? (
              <ActivityIndicator size="small" color={c.primary} />
            ) : (
              <>
                <Ionicons name="print-outline" size={17} color={c.primary} />
                <Text style={s.dockPrintText}>Print Slip</Text>
              </>
            )}
          </Pressable>
          <Pressable
            onPress={handleSaveForm}
            disabled={saving}
            style={s.dockSaveBtn}
            hitSlop={8}
          >
            {saving ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <>
                <Ionicons name="checkmark-circle" size={19} color="#fff" />
                <Text style={s.dockSaveText}>Save Form</Text>
              </>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function createFormStyles(
  c: typeof ThemeColors,
  isDark: boolean,
  _theme: AppThemeName,
) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: isDark ? "#0f172a" : "#f1f5f9",
    },
    topBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingTop: Platform.OS === "ios" ? 52 : 14,
      paddingBottom: 14,
      backgroundColor: isDark ? "#1e293b" : "#ffffff",
      borderBottomWidth: 1,
      borderBottomColor: c.line,
    },
    backBtn: {
      padding: 6,
      borderRadius: 8,
      marginRight: 6,
    },
    topBarTitleBlock: {
      flex: 1,
    },
    titleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    topBarTitle: {
      fontSize: 17,
      fontFamily: fonts.semibold,
      color: c.ink,
    },
    uhidBadge: {
      backgroundColor: isDark ? "#334155" : "#e2e8f0",
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
    },
    uhidBadgeText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: c.ink,
    },
    topBarSub: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: c.muted,
      marginTop: 2,
    },
    topBarActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    topActionBtn: {
      borderWidth: 1.2,
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 6,
      justifyContent: "center",
      alignItems: "center",
    },
    topSaveBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 7,
    },
    topSaveBtnText: {
      color: "#ffffff",
      fontSize: 13,
      fontFamily: fonts.bold,
    },
    navPillsWrapper: {
      backgroundColor: isDark ? "#1e293b" : "#ffffff",
      borderBottomWidth: 1,
      borderBottomColor: c.line,
      paddingVertical: 8,
    },
    navPillsContent: {
      paddingHorizontal: 14,
      gap: 8,
    },
    navPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: c.line,
      backgroundColor: isDark ? "#0f172a" : "#f8fafc",
    },
    navPillText: {
      fontSize: 12,
      fontFamily: fonts.medium,
      color: c.muted,
    },
    toggleAllRow: {
      flexDirection: "row",
      justifyContent: "flex-end",
      alignItems: "center",
      paddingHorizontal: 16,
      paddingTop: 6,
      gap: 8,
    },
    toggleAllText: {
      fontSize: 11,
      fontFamily: fonts.semibold,
      color: c.primary,
    },
    loadingContainer: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      gap: 12,
      padding: 24,
    },
    loadingText: {
      fontSize: 14,
      fontFamily: fonts.medium,
      color: c.muted,
      textAlign: "center",
    },
    scrollContent: {
      padding: 14,
      gap: 14,
    },
    card: {
      backgroundColor: isDark ? "#1e293b" : "#ffffff",
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.line,
      overflow: "hidden",
      ...Platform.select({
        ios: { shadowColor: "#000", shadowOpacity: 0.05, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
        android: { elevation: 2 },
      }),
    },
    cardHeaderRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      padding: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.line,
    },
    cardHeaderLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      flex: 1,
    },
    sectionIconBox: {
      width: 34,
      height: 34,
      borderRadius: 9,
      justifyContent: "center",
      alignItems: "center",
    },
    cardHeaderTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: c.ink,
    },
    cardHeaderSubtitle: {
      fontSize: 11,
      fontFamily: fonts.regular,
      color: c.muted,
      marginTop: 1,
    },
    cardBody: {
      padding: 14,
      gap: 12,
    },
    patientBlueBanner: {
      backgroundColor: "#2563eb",
      borderRadius: 12,
      padding: 14,
      flexDirection: "row",
      gap: 12,
    },
    patientBlueAvatar: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: "#ffffff",
      justifyContent: "center",
      alignItems: "center",
    },
    patientBlueName: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: "#ffffff",
    },
    patientBlueSub: {
      fontSize: 12,
      fontFamily: fonts.medium,
      color: "#bfdbfe",
      marginTop: 2,
    },
    patientBlueDivider: {
      height: 1,
      backgroundColor: "#3b82f6",
      marginVertical: 8,
    },
    patientBlueConsultantLabel: {
      fontSize: 11,
      fontFamily: fonts.regular,
      color: "#93c5fd",
    },
    patientBlueConsultantName: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: "#ffffff",
    },
    patientBlueConsultantQual: {
      fontSize: 11,
      fontFamily: fonts.regular,
      color: "#bfdbfe",
      marginTop: 1,
    },
    grid2Col: {
      flexDirection: "row",
      gap: 10,
    },
    grid3Col: {
      flexDirection: "row",
      gap: 8,
    },
    grid4Col: {
      flexDirection: "row",
      gap: 6,
    },
    readOnlyField: {
      flex: 1,
      backgroundColor: isDark ? "#0f172a" : "#f8fafc",
      padding: 10,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: c.line,
    },
    readOnlyLabel: {
      fontSize: 11,
      fontFamily: fonts.medium,
      color: c.muted,
    },
    readOnlyValue: {
      fontSize: 13,
      fontFamily: fonts.semibold,
      color: c.ink,
      marginTop: 2,
    },
    inputGroup: {
      flex: 1,
      gap: 5,
    },
    inputLabel: {
      fontSize: 12,
      fontFamily: fonts.semibold,
      color: c.ink,
    },
    textInput: {
      backgroundColor: isDark ? "#0f172a" : "#f8fafc",
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: 9,
      paddingHorizontal: 12,
      paddingVertical: 9,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: c.ink,
    },
    textAreaSm: {
      minHeight: 65,
      textAlignVertical: "top",
    },
    textAreaMd: {
      minHeight: 90,
      textAlignVertical: "top",
    },
    chipsRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
      marginTop: 4,
    },
    choiceChip: {
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: c.line,
      backgroundColor: isDark ? "#0f172a" : "#f8fafc",
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
    },
    choiceChipActive: {
      backgroundColor: c.primary,
      borderColor: c.primary,
    },
    choiceChipText: {
      fontSize: 12,
      fontFamily: fonts.medium,
      color: c.ink,
    },
    choiceChipTextActive: {
      color: "#ffffff",
      fontFamily: fonts.bold,
    },
    tinyChip: {
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: c.line,
      backgroundColor: isDark ? "#0f172a" : "#f8fafc",
    },
    tinyChipActive: {
      backgroundColor: c.primary,
      borderColor: c.primary,
    },
    tinyChipText: {
      fontSize: 11,
      fontFamily: fonts.medium,
      color: c.ink,
    },
    tinyChipTextActive: {
      color: "#ffffff",
      fontFamily: fonts.bold,
    },
    subSectionTitle: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: c.ink,
      marginTop: 6,
      marginBottom: 2,
    },
    searchBarRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    iconAddBtn: {
      backgroundColor: c.primary,
      width: 42,
      height: 42,
      borderRadius: 9,
      justifyContent: "center",
      alignItems: "center",
    },
    inlineSearching: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginTop: 4,
    },
    inlineSearchingText: {
      fontSize: 11,
      fontFamily: fonts.regular,
      color: c.muted,
    },
    suggestionsBox: {
      backgroundColor: isDark ? "#1e293b" : "#ffffff",
      borderWidth: 1,
      borderColor: c.primary,
      borderRadius: 9,
      marginTop: 4,
      overflow: "hidden",
      ...Platform.select({
        ios: { shadowColor: "#000", shadowOpacity: 0.1, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
        android: { elevation: 3 },
      }),
    },
    suggestionItem: {
      flexDirection: "row",
      alignItems: "center",
      padding: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.line,
    },
    suggestionText: {
      fontSize: 13,
      fontFamily: fonts.semibold,
      color: c.ink,
    },
    suggestionSub: {
      fontSize: 11,
      fontFamily: fonts.regular,
      color: c.muted,
      marginTop: 1,
    },
    diagnosesList: {
      gap: 8,
      marginTop: 6,
    },
    diagnosisCheckRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: isDark ? "#0f172a" : "#f8fafc",
      padding: 10,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: c.line,
    },
    checkboxToggle: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      flex: 1,
      marginRight: 8,
    },
    diagnosisCheckText: {
      fontSize: 13,
      fontFamily: fonts.medium,
      color: c.ink,
      flex: 1,
    },
    toggleRowCard: {
      backgroundColor: isDark ? "#0f172a" : "#f8fafc",
      padding: 10,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: c.line,
      gap: 8,
    },
    toggleRowLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    toggleLabel: {
      fontSize: 13,
      fontFamily: fonts.semibold,
      color: c.ink,
      flex: 1,
    },
    toggleTextInput: {
      marginTop: 4,
    },
    vitalsGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    vitalBox: {
      width: "31%",
      backgroundColor: isDark ? "#0f172a" : "#f8fafc",
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: 8,
      padding: 8,
      alignItems: "center",
    },
    vitalLabel: {
      fontSize: 10,
      fontFamily: fonts.medium,
      color: c.muted,
      marginBottom: 4,
    },
    vitalInput: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: c.ink,
      textAlign: "center",
      padding: 0,
      width: "100%",
    },
    addMedBox: {
      backgroundColor: isDark ? "#0f172a" : "#f8fafc",
      padding: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: c.line,
      gap: 10,
    },
    primaryBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      backgroundColor: c.primary,
      paddingVertical: 10,
      borderRadius: 8,
    },
    primaryBtnText: {
      color: "#ffffff",
      fontSize: 13,
      fontFamily: fonts.bold,
    },
    emptyHint: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: c.muted,
      fontStyle: "italic",
      textAlign: "center",
      paddingVertical: 12,
    },
    medItemCard: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: isDark ? "#0f172a" : "#f8fafc",
      padding: 12,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: c.line,
      marginBottom: 8,
      gap: 10,
    },
    medItemTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: c.ink,
    },
    medItemMetaRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginTop: 4,
    },
    medBadge: {
      backgroundColor: isDark ? "#334155" : "#e2e8f0",
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
    },
    medBadgeText: {
      fontSize: 11,
      fontFamily: fonts.medium,
      color: c.ink,
    },
    medItemDays: {
      fontSize: 12,
      fontFamily: fonts.semibold,
      color: c.primary,
    },
    medItemInstructions: {
      fontSize: 11,
      fontFamily: fonts.regular,
      color: c.muted,
      marginTop: 3,
    },
    medDeleteBtn: {
      padding: 6,
    },
    alertWarningBox: {
      backgroundColor: "#fef2f2",
      borderWidth: 1,
      borderColor: "#fca5a5",
      borderRadius: 9,
      padding: 10,
    },
    alertWarningHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    rowBetween: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    floatingDock: {
      position: "absolute",
      bottom: 0,
      left: 0,
      right: 0,
      backgroundColor: isDark ? "#1e293b" : "#ffffff",
      borderTopWidth: 1,
      borderTopColor: c.line,
      paddingHorizontal: 16,
      paddingTop: 10,
      paddingBottom: Platform.OS === "ios" ? 28 : 12,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      ...Platform.select({
        ios: { shadowColor: "#000", shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: -3 } },
        android: { elevation: 8 },
      }),
    },
    dockCancelBtn: {
      paddingVertical: 11,
      paddingHorizontal: 14,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: c.line,
      justifyContent: "center",
      alignItems: "center",
    },
    dockCancelText: {
      fontSize: 13,
      fontFamily: fonts.semibold,
      color: c.muted,
    },
    dockPrintBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 5,
      paddingVertical: 11,
      paddingHorizontal: 14,
      borderRadius: 9,
      borderWidth: 1.2,
      borderColor: c.primary,
      backgroundColor: isDark ? "#0f172a" : "#f8fafc",
    },
    dockPrintText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: c.primary,
    },
    dockSaveBtn: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingVertical: 11,
      paddingHorizontal: 16,
      borderRadius: 9,
      backgroundColor: c.primary,
    },
    dockSaveText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: "#ffffff",
    },
  });
}
