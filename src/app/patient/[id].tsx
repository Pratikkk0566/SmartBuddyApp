import { AutoCarePanel } from "../../features/ipd/autocare";
import React, { useCallback, useState } from "react";
import { router, Stack, useLocalSearchParams } from "expo-router";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  Button,
  Card,
  ErrorNotice,
  Label,
  Loading,
  Screen,
} from "../../components/ui";
import { useResource } from "../../hooks/useResource";
import { loadPatient } from "../../services/data";
import { loadAdmissionContext } from "../../services/ipd";
import { text } from "../../core/contracts";
import { ObservationForm } from "../../features/clinical/observation-form";
import { ipdSections } from "../../features/ipd/assistant-model";
import {
  DocumentsPanel,
  OtPanel,
  MrdPanel,
  MedicineReturnPanel,
  AdmissionDetailsPanel,
} from "../../features/ipd/extended-panels";
import { NotesPanel } from "../../features/ipd/notes";
import {
  BedPanel,
  NursingPanel,
  ConsultantPanel,
  AllergyPanel,
  AssessmentPanel,
  TreatmentPanel,
} from "../../features/ipd/panels";
import {
  PrescriptionPanel,
  InvestigationPanel,
} from "../../features/ipd/orders";
import { AdmissionCancellation } from "../../features/ipd/cancellation";
import { DischargePanel } from "../../features/ipd/discharge-panel";
import { colors as c, elevation, fonts, radius } from "../../theme";

const sectionIcons: Record<string, keyof typeof Ionicons.glyphMap> = {
  overview: "reader-outline",
  discharge: "log-out-outline",
  vitals: "pulse-outline",
  intake: "water-outline",
  notes: "create-outline",
  nursing: "people-outline",
  "auto-care": "sparkles-outline",
  prescriptions: "medkit-outline",
  investigations: "flask-outline",
  consultants: "person-add-outline",
  allergies: "alert-circle-outline",
  bed: "bed-outline",
  assessment: "clipboard-outline",
  treatment: "bandage-outline",
  "admission-details": "document-text-outline",
  ot: "fitness-outline",
  documents: "folder-open-outline",
  returns: "return-down-back-outline",
  mrd: "archive-outline",
};

type PanelBoundaryProps = {
  children: React.ReactNode;
  section: string;
  onRetry: () => void | Promise<void>;
};
type PanelBoundaryState = { error: Error | null };

class PatientPanelBoundary extends React.Component<
  PanelBoundaryProps,
  PanelBoundaryState
> {
  state: PanelBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): PanelBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("IPD section render failed", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <Card>
        <Label>{this.props.section} could not be displayed</Label>
        <ErrorNotice
          message={
            this.state.error.message ||
            "This section could not be loaded safely."
          }
        />
        <Button
          title="Retry section"
          onPress={() => {
            this.setState({ error: null });
            void this.props.onRetry();
          }}
        />
      </Card>
    );
  }
}

function SectionIcon({ section, selected = false }: { section: string; selected?: boolean }) {
  return (
    <View style={[styles.sectionIcon, selected && styles.sectionIconSelected]}>
      <Ionicons
        name={sectionIcons[section] || "ellipse-outline"}
        size={19}
        color={selected ? c.primary : c.accent}
      />
    </View>
  );
}

function PatientHeader({
  name,
  patient,
  onSettings,
}: {
  name: string;
  patient: Record<string, unknown>;
  onSettings: () => void;
}) {
  const uhid = text(patient, "uhid", "UHID") || "UHID not available";
  const title = text(patient, "patient_title", "title", "salutation");
  const gender = text(patient, "gender", "sex");
  const age = text(patient, "age", "patient_age");
  const demographics = [age && `${age} yrs`, gender].filter(Boolean).join(" • ");
  return (
    <>
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={10}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/ipd"))}
          style={styles.backButton}
        >
          <Ionicons name="arrow-back" size={22} color={c.primary} />
        </Pressable>
        <View style={styles.topBarTitle}>
          <Text style={styles.topBarName} numberOfLines={1}>{name}</Text>
          <Text style={styles.topBarSubtitle} numberOfLines={1}>{uhid}</Text>
        </View>
        {/* <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open patient sections"
          onPress={onSettings}
          style={({ pressed }) => [styles.settingsButton, pressed && { opacity: 0.75 }]}
        >
          <Ionicons name="settings-outline" size={21} color={c.primary} />
        </Pressable> */}
      </View>
      <View style={styles.patientCard}>
        <View style={styles.patientIdentityRow}>
          <View style={styles.avatar}>
            <Ionicons name="person" size={31} color={c.accent} />
            <View style={styles.avatarBadge}>
              <Ionicons name="add" size={13} color={c.white} />
            </View>
          </View>
          <View style={styles.patientIdentityText}>
            <Text style={styles.patientName} numberOfLines={1}>{name}</Text>
            <Text style={styles.patientUhid}>{uhid}</Text>
            {demographics ? <Text style={styles.patientMeta}>{title ? `${title} • ` : ""}{demographics}</Text> : null}
          </View>
          <Ionicons name="medical-outline" size={38} color={c.tealSoft} />
        </View>
        <View style={styles.admissionBox}>
          <View style={styles.admissionHeading}>
            <Ionicons name="bed-outline" size={17} color={c.accent} />
            <Text style={styles.admissionHeadingText}>Selected admission</Text>
          </View>
          {/* <View style={styles.admissionLine}>
            <Text style={styles.admissionLabel}>Patient</Text>
            <Text style={styles.admissionValue}>{text(patient, "patientid", "patientId") || "—"}</Text>
            <Text style={styles.admissionDivider}>|</Text>
            <Text style={styles.admissionLabel}>Admission</Text>
            <Text style={styles.admissionValue}>{text(patient, "admissionid", "admissionId") || "—"}</Text>
          </View> */}
          <View style={styles.admissionLine}>
            <Ionicons name="medical-outline" size={15} color={c.accent} />
            <Text style={styles.admissionValue} numberOfLines={1}>
              {[text(patient, "wardname", "wardName"), text(patient, "bedname", "bedName"), text(patient, "practitioner_name", "practitionerName")]
                .filter(Boolean)
                .join(" / ") || "Admission details unavailable"}
            </Text>
          </View>
        </View>
      </View>
    </>
  );
}

function OverviewItem({
  icon,
  label,
  value,
  isLast = false,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  isLast?: boolean;
}) {
  return (
    <View style={[styles.overviewItemRow, isLast && styles.overviewItemRowLast]}>
      <View style={styles.overviewItemLabelContainer}>
        {icon ? (
          <Ionicons
            name={icon}
            size={15}
            color={c.accent}
            style={{ marginRight: 8 }}
          />
        ) : null}
        <Text style={styles.overviewItemLabel}>{label}</Text>
      </View>
      <Text selectable style={styles.overviewItemValue}>
        {value}
      </Text>
    </View>
  );
}

function PatientOverviewCard({ patient }: { patient: Record<string, unknown> }) {
  const contactNumber = text(
    patient,
    "contact_number",
    "contactNumber",
    "patient_phone_mobile",
    "mobile",
    "phone",
  );
  const dob = text(patient, "dateofbirth", "dob", "patientDob");
  const age = text(patient, "age", "patient_age", "patientAge");
  const gender = text(patient, "gender", "sex", "patientGender");
  const bloodGroup = text(patient, "blood_group", "bloodgroup", "bloodGroup");
  const rawEmail = text(patient, "email", "emailid", "emailId");
  const email =
    rawEmail && !/^(null|undefined|empty|none)$/i.test(rawEmail) ? rawEmail : "";

  const address = [
    text(patient, "patient_address", "address", "addressLine1"),
    text(patient, "city", "cityName"),
    text(patient, "state", "stateName"),
    text(patient, "pincode", "zipcode"),
  ]
    .filter(Boolean)
    .join(", ");

  const relativeName = text(
    patient,
    "relative_name",
    "relativeName",
    "guardian_name",
  );
  const relativeRelation = text(
    patient,
    "relative_relation",
    "relativeRelation",
    "relationship",
  );
  const relativeContact = text(
    patient,
    "relative_contact",
    "relativeContact",
    "emergency_contact_number",
    "guardian_number",
  );
  const emergencyInfo = [
    relativeName,
    relativeRelation ? `(${relativeRelation})` : "",
    relativeContact,
  ]
    .filter(Boolean)
    .join(" ");

  const ipdNo = text(
    patient,
    "ipdseqno",
    "ipdno",
    "ipdNo",
    "ipdabrivationid",
  );
  const admissionDate = text(patient, "admissiondate", "admissionDate");
  const doctor = text(
    patient,
    "practitioner_name",
    "practitionerName",
    "doctorName",
    "consultantName",
  );
  const wardBed = [
    text(patient, "wardname", "wardName", "name"),
    text(patient, "bedname", "bedName"),
  ]
    .filter(Boolean)
    .join(" / ");
  const payee =
    text(
      patient,
      "thirdparty_companyname",
      "thirdparty_company_name",
      "thirdPartyCompanyName",
      "thirdpartyname",
      "rate_category",
      "rateCategory",
      "whopay",
      "whoPay",
    ) || "Self";
  const isMlc =
    text(patient, "ismlc") === "1" ||
    text(patient, "ismlc").toLowerCase() === "true" ||
    text(patient, "ismlc").toLowerCase() === "yes";

  return (
    <Card>
      <View style={styles.overviewSectionHeader}>
        <Ionicons name="person-circle-outline" size={18} color={c.primary} />
        <Text style={styles.overviewSectionTitle}>Personal & Contact Details</Text>
      </View>
      <View style={styles.overviewList}>
        {contactNumber ? (
          <OverviewItem
            icon="call-outline"
            label="Contact number"
            value={contactNumber}
          />
        ) : null}
        {dob ? (
          <OverviewItem
            icon="calendar-outline"
            label="Date of birth"
            value={age ? `${dob} (${age} yrs)` : dob}
          />
        ) : null}
        {gender ? (
          <OverviewItem
            icon="male-female-outline"
            label="Gender"
            value={gender}
          />
        ) : null}
        {bloodGroup ? (
          <OverviewItem
            icon="water-outline"
            label="Blood group"
            value={bloodGroup}
          />
        ) : null}
        {emergencyInfo ? (
          <OverviewItem
            icon="shield-checkmark-outline"
            label="Emergency contact"
            value={emergencyInfo}
          />
        ) : null}
        {address ? (
          <OverviewItem
            icon="location-outline"
            label="Address"
            value={address}
          />
        ) : null}
        {email ? (
          <OverviewItem
            icon="mail-outline"
            label="Email"
            value={email}
          />
        ) : null}
      </View>

      <View style={[styles.overviewSectionHeader, { marginTop: 18 }]}>
        <Ionicons name="bed-outline" size={18} color={c.primary} />
        <Text style={styles.overviewSectionTitle}>Admission Details</Text>
      </View>
      <View style={styles.overviewList}>
        {ipdNo ? (
          <OverviewItem
            icon="document-text-outline"
            label="IPD / Admission No"
            value={ipdNo}
          />
        ) : null}
        {admissionDate ? (
          <OverviewItem
            icon="time-outline"
            label="Admission date"
            value={admissionDate}
          />
        ) : null}
        {wardBed ? (
          <OverviewItem
            icon="business-outline"
            label="Ward / Bed"
            value={wardBed}
          />
        ) : null}
        {doctor ? (
          <OverviewItem
            icon="medical-outline"
            label="Admitting consultant"
            value={doctor}
          />
        ) : null}
        {payee ? (
          <OverviewItem
            icon="card-outline"
            label="Payment category"
            value={payee}
          />
        ) : null}
        {isMlc ? (
          <OverviewItem
            icon="alert-circle-outline"
            label="MLC Case"
            value="Yes"
            isLast
          />
        ) : null}
      </View>
    </Card>
  );
}

function SectionMenu({
  visible,
  selected,
  onClose,
  onSelect,
}: {
  visible: boolean;
  selected: string;
  onClose: () => void;
  onSelect: (key: string) => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={styles.modalBackdrop} onPress={onClose} />
        <View style={styles.sectionSheet}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <View>
              <Text style={styles.sheetEyebrow}>PATIENT WORKSPACE</Text>
              <Text style={styles.sheetTitle}>Open a section</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close sections" onPress={onClose} style={styles.closeButton}>
              <Ionicons name="close" size={21} color={c.ink} />
            </Pressable>
          </View>
          <Text style={styles.sheetHint}>Choose what you want to review or update for this admission.</Text>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sectionList}>
            {ipdSections.map((item) => {
              const isSelected = selected === item.key;
              return (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  onPress={() => onSelect(item.key)}
                  style={({ pressed }) => [styles.sectionRow, isSelected && styles.sectionRowSelected, pressed && { opacity: 0.78 }]}
                >
                  <SectionIcon section={item.key} selected={isSelected} />
                  <View style={styles.sectionRowText}>
                    <Text style={[styles.sectionRowLabel, isSelected && styles.sectionRowLabelSelected]}>{item.label}</Text>
                    {isSelected ? <Text style={styles.sectionRowCurrent}>Currently open</Text> : null}
                  </View>
                  <Ionicons name={isSelected ? "checkmark-circle" : "chevron-forward"} size={20} color={isSelected ? c.primary : c.muted} />
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export default function PatientDetail() {
  const { id, admissionId, admissionDate, section } = useLocalSearchParams<{
    id: string;
    admissionId?: string;
    admissionDate?: string;
    section?: string;
  }>();
  const loader = useCallback(async () => {
    const [profile, admission] = await Promise.all([
      loadPatient(String(id)),
      loadAdmissionContext(String(id), admissionId),
    ]);
    return {
      ...profile,
      ...admission,
      patientid: String(id),
      admissionid: text(admission, "admissionid", "admissionId"),
      patient_name:
        text(admission, "patient_name", "patientname") ||
        text(profile, "patient_name", "patientName", "name") ||
        [text(profile, "firstName"), text(profile, "lastName")]
          .filter(Boolean)
          .join(" "),
      admissiondate:
        text(admission, "admissiondate", "admissionDate") ||
        admissionDate ||
        text(profile, "admissiondate", "admissionDate"),
    };
  }, [id, admissionId, admissionDate]);
  const { data, loading, error, reload } = useResource(loader),
    [tab, setTab] = useState(() =>
      typeof section === "string" && ipdSections.some((item) => item.key === section)
        ? section
        : "overview",
    );
  const [menuVisible, setMenuVisible] = useState(false);
  let panel: React.ReactNode = null;
  if (data) {
    switch (tab) {
      case "auto-care":
        panel = <AutoCarePanel patient={data} />;
        break;
      case "admission-details":
        panel = (
          <AdmissionDetailsPanel
            patient={data}
            onSaved={() => {
              void reload();
              setTab("overview");
            }}
          />
        );
        break;
      case "ot":
        panel = <OtPanel patient={data} />;
        break;
      case "documents":
        panel = <DocumentsPanel patient={data} />;
        break;
      case "returns":
        panel = (
          <MedicineReturnPanel
            patient={data}
            onBack={() => setTab("overview")}
          />
        );
        break;
      case "mrd":
        panel = <MrdPanel patient={data} />;
        break;
      case "overview":
        panel = (
          <>
            <PatientOverviewCard patient={data} />
            <AdmissionCancellation patient={data} onUpdated={reload} />
          </>
        );
        break;
      case "vitals":
      case "intake":
        panel = <ObservationForm key={tab} patient={data} kind={tab} />;
        break;
      case "notes":
        panel = <NotesPanel patient={data} />;
        break;
      case "nursing":
        panel = <NursingPanel patient={data} />;
        break;
      case "prescriptions":
        panel = <PrescriptionPanel patient={data} />;
        break;
      case "investigations":
        panel = <InvestigationPanel patient={data} />;
        break;
      case "consultants":
        panel = <ConsultantPanel patient={data} />;
        break;
      case "allergies":
        panel = (
          <AllergyPanel
            patient={data}
            onBack={() => setTab("overview")}
          />
        );
        break;
      case "bed":
        panel = <BedPanel patient={data} onUpdated={reload} />;
        break;
      case "assessment":
        panel = <AssessmentPanel patient={data} />;
        break;
      case "treatment":
        panel = <TreatmentPanel patient={data} />;
        break;
      case "discharge":
        panel = (
          <DischargePanel
            patient={data}
            onBack={() => setTab("overview")}
            onUpdated={reload}
          />
        );
        break;
    }
  }
  const name = data ? text(data, "patient_name") : "Patient records";
  return (
    <Screen topInset contentStyle={{ paddingBottom: 110 }}>
        <Stack.Screen options={{ headerShown: false, title: name }} />
        <ErrorNotice message={error} />
        {loading && !data ? (
          <Loading />
        ) : error ? (
          <Button title="Retry" onPress={reload} />
        ) : data ? (
          <>
            <PatientHeader name={name} patient={data} onSettings={() => setMenuVisible(true)} />
            <View style={styles.currentSectionBar}>
              <View style={styles.currentSectionTitle}>
                <SectionIcon section={tab} selected />
                <View>
                  <Text style={styles.currentSectionEyebrow}>CURRENT SECTION</Text>
                  <Text style={styles.currentSectionLabel}>{ipdSections.find((item) => item.key === tab)?.label || "Overview"}</Text>
                </View>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Clinicals" onPress={() => setMenuVisible(true)} style={styles.changeSectionButton}>
                <Ionicons name="grid-outline" size={17} color={c.primary} />
                <Text style={styles.changeSectionText}>Clinicals</Text>
              </Pressable>
            </View>
            <PatientPanelBoundary
              key={tab}
              section={ipdSections.find((item) => item.key === tab)?.label || "IPD section"}
              onRetry={reload}
            >
              {panel}
            </PatientPanelBoundary>
          </>
        ) : null}
        <SectionMenu
          visible={menuVisible}
          selected={tab}
          onClose={() => setMenuVisible(false)}
          onSelect={(next) => {
            setTab(next);
            setMenuVisible(false);
          }}
        />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
  },
  topBarTitle: { flex: 1, marginHorizontal: 12 },
  topBarName: { color: c.ink, fontFamily: fonts.semibold, fontSize: 17 },
  topBarSubtitle: { color: c.muted, fontFamily: fonts.regular, fontSize: 11, marginTop: 2 },
  settingsButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.soft,
    borderWidth: 1,
    borderColor: c.line,
  },
  patientCard: {
    backgroundColor: c.white,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: c.line,
    padding: 16,
    marginBottom: 14,
    ...elevation,
  },
  patientIdentityRow: { flexDirection: "row", alignItems: "center", minHeight: 68 },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: c.tealSoft,
    borderWidth: 1,
    borderColor: "#BFE8E3",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  avatarBadge: {
    position: "absolute",
    right: -2,
    bottom: -1,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: c.accent,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: c.white,
  },
  patientIdentityText: { flex: 1, marginHorizontal: 13 },
  patientName: { color: c.ink, fontFamily: fonts.semibold, fontSize: 17 },
  patientUhid: { color: c.muted, fontFamily: fonts.regular, fontSize: 12, marginTop: 3 },
  patientMeta: { color: c.muted, fontFamily: fonts.regular, fontSize: 11, marginTop: 3 },
  admissionBox: {
    backgroundColor: c.tealSoft,
    borderRadius: 14,
    padding: 12,
    marginTop: 14,
    borderWidth: 1,
    borderColor: "#D7F0EC",
  },
  admissionHeading: { flexDirection: "row", alignItems: "center", gap: 7, marginBottom: 9 },
  admissionHeadingText: { color: c.accent, fontFamily: fonts.semibold, fontSize: 12 },
  admissionLine: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 5 },
  admissionLabel: { color: c.muted, fontFamily: fonts.regular, fontSize: 11 },
  admissionValue: { color: c.ink, fontFamily: fonts.medium, fontSize: 12, flexShrink: 1 },
  admissionDivider: { color: c.line, fontSize: 13 },
  currentSectionBar: {
    backgroundColor: c.white,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: c.line,
    padding: 10,
    marginBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  currentSectionTitle: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  currentSectionEyebrow: { color: c.accent, fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 1 },
  currentSectionLabel: { color: c.ink, fontFamily: fonts.semibold, fontSize: 15, marginTop: 2 },
  changeSectionButton: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: c.soft },
  changeSectionText: { color: c.primary, fontFamily: fonts.medium, fontSize: 11 },
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  modalBackdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(25,35,66,0.38)" },
  sectionSheet: {
    maxHeight: "88%",
    backgroundColor: c.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 18,
  },
  sheetHandle: { alignSelf: "center", width: 42, height: 4, borderRadius: 2, backgroundColor: "#CAD2E1", marginBottom: 15 },
  sheetHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sheetEyebrow: { color: c.accent, fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 1.1 },
  sheetTitle: { color: c.ink, fontFamily: fonts.semibold, fontSize: 21, marginTop: 3 },
  closeButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: c.white, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.line },
  sheetHint: { color: c.muted, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, marginTop: 7, marginBottom: 12 },
  sectionList: { paddingBottom: 12, gap: 8 },
  sectionRow: { minHeight: 58, borderRadius: 15, backgroundColor: c.white, borderWidth: 1, borderColor: c.line, flexDirection: "row", alignItems: "center", paddingHorizontal: 11 },
  sectionRowSelected: { backgroundColor: c.soft, borderColor: c.primary },
  sectionIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: c.tealSoft, alignItems: "center", justifyContent: "center" },
  sectionIconSelected: { backgroundColor: c.white },
  sectionRowText: { flex: 1, marginHorizontal: 11 },
  sectionRowLabel: { color: c.ink, fontFamily: fonts.medium, fontSize: 13 },
  sectionRowLabelSelected: { color: c.primary, fontFamily: fonts.semibold },
  sectionRowCurrent: { color: c.primary, fontFamily: fonts.regular, fontSize: 10, marginTop: 2 },
  overviewSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingBottom: 10,
    marginBottom: 2,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF2F6",
  },
  overviewSectionTitle: {
    color: c.ink,
    fontFamily: fonts.semibold,
    fontSize: 15,
  },
  overviewList: {
    marginBottom: 4,
  },
  overviewItemRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  overviewItemRowLast: {
    borderBottomWidth: 0,
  },
  overviewItemLabelContainer: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    marginRight: 12,
  },
  overviewItemLabel: {
    color: "#64748B",
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  overviewItemValue: {
    color: c.ink,
    fontFamily: fonts.medium,
    fontSize: 13,
    textAlign: "right",
    flexShrink: 1,
    maxWidth: "60%",
  },
});
