import { NursingTemplates } from "./workflow-panels";
import { ReportButtons } from "./extended-panels";
import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  Modal,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors as c, fonts } from "../../theme";
import { DateField } from "../../components/form-controls";
import {
  Button,
  Card,
  ErrorNotice,
  Label,
  Muted,
  Loading,
} from "../../components/ui";
import { RecordCard } from "../../components/records";
import { useResource } from "../../hooks/useResource";
import {
  record,
  rows,
  text,
  localDate,
  type RecordData,
} from "../../core/contracts";
import * as api from "../../services/ipd";
import { IpdFormFields } from "./form";
import { choice, field, useIpdAction, RecordResults } from "./panel-kit";
const defaults = () => ({
  date: localDate(),
  time: new Date().toTimeString().slice(0, 5),
});
export function BedPanel({
  patient,
  onUpdated,
}: {
  patient: RecordData;
  onUpdated: () => Promise<void>;
}) {
  const [v, setV] = useState<Record<string, string>>({
      ...defaults(),
      wardId: "",
      bedId: "",
      sms: "false",
    }),
    action = useIpdAction(patient || undefined);
  const wards = useResource(api.loadWardList),
    bedLoader = useCallback(
      () => (v.wardId ? api.loadBedList(v.wardId) : Promise.resolve([])),
      [v.wardId],
    ),
    beds = useResource(bedLoader);
  const fields = [
    choice("wardId", "Ward", wards.data || [], "wardname"),
    choice("bedId", "Available bed", beds.data || [], "bedname"),
    field("time", "Transfer time", "time"),
    {
      key: "sms",
      label: "Send bed change SMS",
      format: "select" as const,
      options: [
        { value: "false", label: "No" },
        { value: "true", label: "Yes" },
      ],
    },
  ];
  const save = () =>
    api.shiftBed(patient, v, api.optionRow(wards.data || [], v.wardId, "ward"));
  const afterTransfer = async () => {
    await onUpdated();
  };
  return (
    <>
      <Card>
        <Label>Transfer bed / ward</Label>
        <Muted>
          Current: {text(patient, "wardname")} / {text(patient, "bedname")}
        </Muted>
        <ErrorNotice message={wards.error || beds.error} />
        <IpdFormFields
          id="bed"
          title="Bed transfer"
          fields={fields}
          values={v}
          onChange={(n) =>
            setV(n.wardId !== v.wardId ? { ...n, bedId: "" } : n)
          }
          onSubmit={() => action.run(save, afterTransfer)}
          disabled={action.busy || wards.loading || beds.loading}
        />
        <Button
          title="Review bed transfer"
          disabled={wards.loading || beds.loading}
          onPress={() =>
            action.prompt("Transfer patient bed", v, save, afterTransfer)
          }
        />
        {action.feedback}
      </Card>
    </>
  );
}
export function NursingPanel({ patient }: { patient: RecordData }) {
  const [v, setV] = useState<Record<string, string>>({
      categoryId: "",
      taskId: "",
      frequencyId: "",
      days: "",
      notes: "",
    }),
    [plan, setPlan] = useState<Record<string, string>>({}),
    action = useIpdAction(patient || undefined);
  const mastersLoader = useCallback(async () => {
      const [categories, master] = await Promise.all([
        api.ipdLookup("NURSINGPLANCATEGOARY"),
        api.ipdObject("PRESCRIPTIONMASTERLIST"),
      ]);
      return { categories, frequencies: rows(master.dosagelist) };
    }, []),
    masters = useResource(mastersLoader);
  const tasksLoader = useCallback(
      () =>
        v.categoryId
          ? api.ipdLookup("NURSINGPLANTASK", v.categoryId)
          : Promise.resolve([]),
      [v.categoryId],
    ),
    tasks = useResource(tasksLoader);
  const careLoader = useCallback(
      () => api.loadPatientIpdList("GETIPDPATIENTNURSINGDATA", patient),
      [patient],
    ),
    care = useResource(careLoader);
  const save = () =>
    api.saveNursingRequest(
      patient,
      v,
      api.optionRow(masters.data?.categories || [], v.categoryId, "category"),
      api.optionRow(tasks.data || [], v.taskId, "task"),
      api.optionRow(
        masters.data?.frequencies || [],
        v.frequencyId,
        "frequency",
      ),
    );
  const fields = [
    choice("categoryId", "Care category", masters.data?.categories || []),
    choice("taskId", "Care task", tasks.data || [], "taskname"),
    choice("frequencyId", "Frequency", masters.data?.frequencies || []),
    field("days", "Duration days", "number", ["duration"]),
    field("notes", "Nursing notes"),
  ];
  return (
    <>
      <Card>
        <Label>Request nursing care</Label>
        <ErrorNotice message={masters.error || tasks.error} />
        <IpdFormFields
          id="nursing"
          title="Nursing care request"
          fields={fields}
          values={v}
          onChange={(n) =>
            setV(n.categoryId !== v.categoryId ? { ...n, taskId: "" } : n)
          }
          onSubmit={() => action.run(save, care.reload)}
          disabled={action.busy || masters.loading || tasks.loading}
        />
        <Button
          title="Review nursing request"
          onPress={() =>
            action.prompt("Request nursing care", v, save, care.reload)
          }
        />
      </Card>
      <Card>
        <Label>Nursing care plan</Label>
        <NursingTemplates
          disabled={action.busy}
          onApply={(values) =>
            setPlan((current) => ({ ...current, ...values }))
          }
        />
        <IpdFormFields
          id="nursing-plan"
          title="Nursing assessment plan"
          fields={[
            field("subjective", "Subjective assessment"),
            field("objective", "Objective assessment"),
            field("diagnosis", "Nursing diagnosis"),
            field("planning", "Planning"),
            field("intervention", "Intervention"),
            field("evaluation", "Evaluation"),
          ]}
          values={plan}
          onChange={setPlan}
          disabled={action.busy}
          onSubmit={() => action.run(() => api.saveNursingPlan(patient, plan))}
        />
        <Button
          title="Review care plan"
          onPress={() =>
            action.prompt("Save nursing plan", plan, () =>
              api.saveNursingPlan(patient, plan),
            )
          }
        />
      </Card>
      <Schedule
        title="Nursing administration"
        data={care.data}
        loading={care.loading}
        error={care.error}
        nursing
        patient={patient}
        onRefresh={care.reload}
      />
      {action.feedback}
    </>
  );
}
export function Schedule({
  title,
  data,
  loading,
  error,
  nursing = false,
  patient,
  onRefresh,
}: {
  title: string;
  data: RecordData[] | null;
  loading: boolean;
  error: string;
  nursing?: boolean;
  patient: RecordData;
  onRefresh: () => Promise<void>;
}) {
  const action = useIpdAction(patient || undefined);
  return (
    <Card>
      <Label>{title}</Label>
      <Button
        title={"Refresh " + title.toLowerCase()}
        secondary
        onPress={() => void onRefresh()}
      />
      <ErrorNotice message={error} />
      {loading ? (
        <Loading />
      ) : (
        data?.map((r, i) => (
          <Card key={text(r, "id", "priscriptionId") || String(i)}>
            <RecordCard
              item={Object.fromEntries(
                Object.entries(r).filter(([, v]) => !Array.isArray(v)),
              )}
            />
            {Array.isArray(r.dosageList)
              ? r.dosageList.map((item, index) => {
                  const dose = record(item),
                    given = dose.flag === true || String(dose.flag) === "1",
                    disabled =
                      text(r, nursing ? "frequency" : "dosage").split("-")[
                        index
                      ] === "0";
                  return (
                    <View key={String(index)}>
                      <Muted>
                        {text(dose, "dateTime", "time")}{" "}
                        {given
                          ? "Completed"
                          : disabled
                            ? "Not scheduled"
                            : "Pending"}
                      </Muted>
                      <Button
                        title={
                          "Mark " +
                          (nursing ? "care" : "dose") +
                          " " +
                          text(dose, "doseNumber") +
                          " complete"
                        }
                        secondary
                        disabled={action.busy || given || disabled}
                        onPress={() =>
                          action.prompt(
                            "Confirm administration",
                            {
                              ...dose,
                              patient: text(patient, "patientid"),
                              admission: text(patient, "admissionid"),
                            },
                            () => api.markDose(patient, r, dose, nursing),
                            onRefresh,
                          )
                        }
                      />
                    </View>
                  );
                })
              : null}
            {!nursing ? (
              <Button
                title="Stop prescription"
                secondary
                disabled={action.busy}
                onPress={() =>
                  action.prompt(
                    "Stop prescription",
                    r,
                    () => api.stopPrescription(patient, r),
                    onRefresh,
                  )
                }
              />
            ) : null}
          </Card>
        ))
      )}
      {!loading && !data?.length && !error ? (
        <Muted>No scheduled entries.</Muted>
      ) : null}
      {action.feedback}
    </Card>
  );
}
export function ConsultantPanel({ patient }: { patient: RecordData }) {
  const [v, setV] = useState<Record<string, string>>({
      ...defaults(),
      consultantId: "",
    }),
    [dates, setDates] = useState<Record<string, string>>({
      from: localDate(),
      to: localDate(),
    }),
    [applied, setApplied] = useState(dates),
    action = useIpdAction(patient || undefined);
  const masters = useResource(
      useCallback(() => api.ipdLookup("VISITINGCONSULTANT"), []),
    ),
    history = useResource(
      useCallback(
        () => api.loadConsultants(patient, applied.from, applied.to),
        [patient, applied],
      ),
    );
  const consultant = (masters.data || []).find(
      (r) => text(r, "id") === v.consultantId,
    ),
    save = () =>
      api.saveConsultant(
        patient,
        v,
        api.optionRow(masters.data || [], v.consultantId, "consultant"),
      );
  return (
    <>
      <Card>
        <Label>
          {v.id
            ? "Edit visiting consultant request"
            : "Request visiting consultant"}
        </Label>
        <ErrorNotice message={masters.error} />
        <IpdFormFields
          id="consultants"
          title="Consultant request"
          fields={[
            choice(
              "consultantId",
              "Visiting consultant",
              masters.data || [],
              "practitionername",
              "consultantName",
            ),
            field("date", "Visit date", "date"),
            field("time", "Visit time", "time"),
          ]}
          values={v}
          onChange={setV}
          disabled={action.busy || masters.loading}
          onSubmit={() => action.run(save, history.reload)}
        />
        {consultant ? (
          <Muted>Configured fees: {text(consultant, "fees")}</Muted>
        ) : null}
        {v.id ? (
          <Button
            title="Cancel visit editing"
            secondary
            onPress={() => setV({ ...defaults(), consultantId: "" })}
          />
        ) : null}
        <Button
          title="Review consultant request"
          onPress={() =>
            action.prompt(
              "Request consultant",
              { ...v, fees: consultant?.fees || "" },
              save,
              history.reload,
            )
          }
        />
      </Card>
      <Card>
        <Label>Consultant visits</Label>
        <IpdFormFields
          id="consultant-history"
          title="Consultant history dates"
          fields={[
            field("from", "Visits from", "date"),
            field("to", "Visits to", "date"),
          ]}
          values={dates}
          onChange={setDates}
        />
        <Button
          title="Apply visit dates"
          secondary
          onPress={() => setApplied({ ...dates })}
        />
        <RecordResults
          data={history.data}
          error={history.error}
          loading={history.loading}
        />
        {history.data?.map((r, i) => (
          <View key={String(i)}>
            <Button
              title={"Edit visit " + text(r, "id")}
              secondary
              onPress={() => {
                const raw = text(r, "date"),
                  date = /^\d{4}-/.test(raw)
                    ? raw.slice(0, 10)
                    : raw.split("-").reverse().join("-");
                setV({
                  ...v,
                  id: text(r, "id"),
                  consultantId: text(r, "visitingCounsultantId"),
                  date,
                  time: text(r, "time"),
                });
              }}
            />
            <Button
              title={"Mark visit " + text(r, "id") + " visited"}
              secondary
              onPress={() =>
                action.prompt(
                  "Mark consultant visited",
                  r,
                  () =>
                    api.ipdWrite(
                      "UPDATECONSULTANTREQUEST",
                      patient,
                      undefined,
                      text(r, "id"),
                      "GET",
                    ),
                  history.reload,
                )
              }
            />
            <Button
              title={"Cancel visit " + text(r, "id")}
              secondary
              onPress={() =>
                action.prompt(
                  "Cancel consultant visit",
                  r,
                  () =>
                    api.ipdWrite(
                      "UPDATECONSULTANTCANCELSTATUS",
                      patient,
                      undefined,
                      text(r, "id"),
                      "GET",
                    ),
                  history.reload,
                )
              }
            />
          </View>
        ))}
      </Card>
      {action.feedback}
    </>
  );
}
const todayDateStr = () => {
  const now = new Date();
  const d = String(now.getDate()).padStart(2, "0");
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${d}/${m}/${now.getFullYear()}`;
};

const SEVERITY_OPTIONS = ["Severe", "Moderate", "Mild", "Very Mild"];
const ONSET_OPTIONS = [
  { value: "child", label: "Child" },
  { value: "adult", label: "Adult" },
];

function getSeverityBadgeStyle(severity: string) {
  const s = (severity || "").toLowerCase().trim();
  if (!s) {
    return {
      bg: "#F3F4F6",
      text: "#6B7280",
      border: "#E5E7EB",
      dot: "#9CA3AF",
    };
  }
  if (s.includes("severe")) {
    return {
      bg: "#FEE2E2",
      text: "#B91C1C",
      border: "#FCA5A5",
      dot: "#DC2626",
    };
  }
  if (s.includes("moderate")) {
    return {
      bg: "#FFEDD5",
      text: "#C2410C",
      border: "#FDBA74",
      dot: "#F97316",
    };
  }
  if (s.includes("very mild")) {
    return {
      bg: "#CCFBF1",
      text: "#0F766E",
      border: "#5EEAD4",
      dot: "#14B8A6",
    };
  }
  return {
    bg: "#D1FAE5",
    text: "#047857",
    border: "#6EE7B7",
    dot: "#10B981",
  };
}

export function AllergyPanel({
  patient,
  onBack,
}: {
  patient: RecordData;
  onBack?: () => void;
}) {
  const action = useIpdAction(patient || undefined);
  const patientId = text(patient, "patientid", "clientid");

  // Patient allergy history
  const history = useResource(
    useCallback(
      () =>
        patientId
          ? api.ipdLookup("PATIENTALLERGIESLIST", patientId)
          : Promise.resolve([]),
      [patientId],
    ),
  );

  // Master allergies list
  const masterAllergies = useResource(
    useCallback(() => api.ipdLookup("ALLERGIESLIST"), []),
  );

  // Form states
  const [editingId, setEditingId] = useState<string | null>(null);
  const [date, setDate] = useState(todayDateStr());
  const [allergyName, setAllergyName] = useState("");
  const [severity, setSeverity] = useState("");
  const [onSet, setOnSet] = useState("");
  const [reaction, setReaction] = useState("");

  // Modals & Search
  const [allergyModalOpen, setAllergyModalOpen] = useState(false);
  const [severityModalOpen, setSeverityModalOpen] = useState(false);
  const [onsetModalOpen, setOnsetModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [validationError, setValidationError] = useState("");

  const resetForm = () => {
    setEditingId(null);
    setDate(todayDateStr());
    setAllergyName("");
    setSeverity("");
    setOnSet("");
    setReaction("");
    setValidationError("");
  };

  const handleEdit = (item: RecordData) => {
    setEditingId(String(item.id || item.patient_allergy_id || ""));
    const rawDt = text(item, "datetime", "date");
    if (rawDt) {
      const parts = rawDt.split(" ");
      const dPart = parts[0];
      if (/^\d{4}-\d{2}-\d{2}$/.test(dPart)) {
        const [y, m, d] = dPart.split("-");
        setDate(`${d}/${m}/${y}`);
      } else {
        setDate(dPart);
      }
    } else {
      setDate(todayDateStr());
    }
    setAllergyName(text(item, "allergyName", "allergy_name"));
    setSeverity(text(item, "severity") || "");
    setOnSet(text(item, "onSet", "onset") || "");
    setReaction(text(item, "reaction", "reactions"));
    setValidationError("");
  };

  const handleSave = async () => {
    if (!allergyName.trim()) {
      setValidationError("Please select or enter an allergy name.");
      return;
    }
    setValidationError("");

    const values = {
      id: editingId || "",
      date: date.trim(),
      allergyName: allergyName.trim(),
      severity: severity.trim(),
      onSet: onSet.trim(),
      reaction: reaction.trim(),
    };

    const original = editingId
      ? history.data?.find((r) => String(r.id) === editingId)
      : undefined;

    await action.run(
      () => api.saveAllergy(patient, values, original),
      async () => {
        resetForm();
        await history.reload();
      },
    );
  };

  // Master allergies list filtered
  const masterList: string[] = Array.isArray(masterAllergies.data)
    ? masterAllergies.data
        .map((item) => text(item, "allergyName", "name", "label"))
        .filter(Boolean)
    : [];

  const filteredMaster = masterList.filter((name) =>
    name.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const existingList = Array.isArray(history.data) ? history.data : [];

  return (
    <View style={allergyStyles.container}>
      {/* Header */}
      {/* <View style={allergyStyles.headerRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={onBack}
          style={allergyStyles.backBtn}
          hitSlop={8}
        >
          <Ionicons name="arrow-back" size={22} color={c.ink} />
        </Pressable>
        <Text style={allergyStyles.headerTitle}>Allergies</Text>
      </View> */}

      {/* Add / Edit Form Card */}
      <View style={allergyStyles.formCard}>
        <View style={allergyStyles.formCardHeader}>
          <Text style={allergyStyles.formCardTitle}>
            {editingId ? "Edit Allergy" : "Add New Allergy"}
          </Text>
          {editingId ? (
            <View style={allergyStyles.editingBadge}>
              <Text style={allergyStyles.editingBadgeText}>Editing</Text>
            </View>
          ) : null}
        </View>

        {/* Date Field */}
        <DateField
          label="Date"
          value={date}
          outputFormat="dmy"
          disabled={action.busy}
          onChange={setDate}
        />

        {/* Allergy Dropdown */}
        <View style={allergyStyles.fieldGroup}>
          <Text style={allergyStyles.fieldLabel}>Allergy</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Select allergy"
            style={allergyStyles.dropdownTrigger}
            onPress={() => {
              setSearchQuery("");
              setAllergyModalOpen(true);
            }}
          >
            <Text
              style={[
                allergyStyles.dropdownTriggerText,
                !allergyName && { color: c.muted },
              ]}
              numberOfLines={1}
            >
              {allergyName || "Select allergy"}
            </Text>
            <Ionicons name="chevron-down" size={18} color={c.muted} />
          </Pressable>
        </View>

        {/* Severity Dropdown */}
        <View style={allergyStyles.fieldGroup}>
          <Text style={allergyStyles.fieldLabel}>Severity</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Select severity"
            style={allergyStyles.dropdownTrigger}
            onPress={() => setSeverityModalOpen(true)}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              {severity ? (
                <View
                  style={[
                    allergyStyles.miniSeverityDot,
                    { backgroundColor: getSeverityBadgeStyle(severity).dot },
                  ]}
                />
              ) : null}
              <Text
                style={[
                  allergyStyles.dropdownTriggerText,
                  !severity && { color: c.muted },
                ]}
              >
                {severity || "Select severity"}
              </Text>
            </View>
            <Ionicons name="chevron-down" size={18} color={c.muted} />
          </Pressable>
        </View>

        {/* Onset Dropdown */}
        <View style={allergyStyles.fieldGroup}>
          <Text style={allergyStyles.fieldLabel}>Onset</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Select onset"
            style={allergyStyles.dropdownTrigger}
            onPress={() => setOnsetModalOpen(true)}
          >
            <Text
              style={[
                allergyStyles.dropdownTriggerText,
                !onSet && { color: c.muted },
              ]}
            >
              {onSet
                ? ONSET_OPTIONS.find(
                    (o) => o.value.toLowerCase() === onSet.toLowerCase(),
                  )?.label || onSet.charAt(0).toUpperCase() + onSet.slice(1)
                : "Select onset"}
            </Text>
            <Ionicons name="chevron-down" size={18} color={c.muted} />
          </Pressable>
        </View>

        {/* Reactions Field */}
        <View style={allergyStyles.fieldGroup}>
          <Text style={allergyStyles.fieldLabel}>Reactions</Text>
          <TextInput
            style={[allergyStyles.textInput, allergyStyles.textAreaInput]}
            value={reaction}
            onChangeText={setReaction}
            placeholder="Enter reactions / symptoms (e.g. dust, rash)"
            placeholderTextColor={c.muted}
            multiline
            numberOfLines={2}
          />
        </View>

        {/* Validation Error */}
        {validationError ? (
          <View style={allergyStyles.errorNoticeBox}>
            <Ionicons name="alert-circle" size={16} color="#DC2626" />
            <Text style={allergyStyles.errorNoticeText}>{validationError}</Text>
          </View>
        ) : null}

        {/* Buttons: Reset & Save */}
        <View style={allergyStyles.formBtnRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reset form"
            style={allergyStyles.resetBtn}
            onPress={resetForm}
            disabled={action.busy}
          >
            <Text style={allergyStyles.resetBtnText}>Reset</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={editingId ? "Update allergy" : "Save allergy"}
            style={[allergyStyles.saveBtn, action.busy && { opacity: 0.7 }]}
            onPress={handleSave}
            disabled={action.busy}
          >
            {action.busy ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={allergyStyles.saveBtnText}>
                {editingId ? "Update" : "Save"}
              </Text>
            )}
          </Pressable>
        </View>
      </View>

      {/* Existing Allergies Section */}
      <View style={allergyStyles.listSection}>
        <View style={allergyStyles.sectionTitleRow}>
          <Text style={allergyStyles.sectionTitle}>Existing Allergies</Text>
          {history.loading && (
            <ActivityIndicator size="small" color={c.primary} />
          )}
        </View>

        {existingList.length === 0 ? (
          <View style={allergyStyles.emptyStateCard}>
            <Ionicons
              name="shield-checkmark-outline"
              size={36}
              color={c.muted}
            />
            <Text style={allergyStyles.emptyStateText}>
              No allergies recorded
            </Text>
          </View>
        ) : (
          existingList.map((item, idx) => {
            const name =
              text(item, "allergyName", "allergy_name") || "Allergy";
            const sev = text(item, "severity");
            const ons = text(item, "onSet", "onset");
            const react = text(item, "reaction", "reactions");
            const dt = text(item, "datetime", "date");
            const badge = sev ? getSeverityBadgeStyle(sev) : null;
            const dateStr = dt ? dt.split(" ")[0] : "";

            return (
              <View
                key={String(item.id || idx)}
                style={allergyStyles.allergyCard}
              >
                <View style={allergyStyles.allergyCardHeader}>
                  <Text style={allergyStyles.allergyNameText}>{name}</Text>
                  {sev && badge ? (
                    <View
                      style={[
                        allergyStyles.severityBadge,
                        {
                          backgroundColor: badge.bg,
                          borderColor: badge.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          allergyStyles.severityBadgeText,
                          { color: badge.text },
                        ]}
                      >
                        {sev}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {ons ? (
                  <Text style={allergyStyles.allergyMetaLine}>
                    <Text style={allergyStyles.allergyMetaLabel}>Onset: </Text>
                    {ons}
                  </Text>
                ) : null}

                {react ? (
                  <Text style={allergyStyles.allergyMetaLine}>
                    <Text style={allergyStyles.allergyMetaLabel}>
                      Reactions:{" "}
                    </Text>
                    {react}
                  </Text>
                ) : null}

                <View style={allergyStyles.allergyCardFooter}>
                  <Text style={allergyStyles.allergyDateText}>
                    {dateStr || date}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${name}`}
                    style={allergyStyles.editBtn}
                    onPress={() => handleEdit(item)}
                  >
                    <Ionicons name="pencil" size={14} color={c.primary} />
                    <Text style={allergyStyles.editBtnText}>Edit</Text>
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
      </View>

      {/* Allergy Selection Modal */}
      <Modal
        visible={allergyModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setAllergyModalOpen(false)}
      >
        <View style={allergyStyles.modalOverlay}>
          <View style={allergyStyles.modalContent}>
            <View style={allergyStyles.modalHeader}>
              <Text style={allergyStyles.modalTitle}>Select Allergy</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close"
                onPress={() => setAllergyModalOpen(false)}
                hitSlop={8}
              >
                <Ionicons name="close" size={24} color={c.ink} />
              </Pressable>
            </View>

            <View style={allergyStyles.searchRow}>
              <Ionicons name="search" size={18} color={c.muted} />
              <TextInput
                style={allergyStyles.modalSearchInput}
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search allergy or type new..."
                placeholderTextColor={c.muted}
                autoFocus
              />
              {searchQuery.length > 0 && (
                <Pressable onPress={() => setSearchQuery("")} hitSlop={6}>
                  <Ionicons name="close-circle" size={18} color={c.muted} />
                </Pressable>
              )}
            </View>

            <ScrollView
              style={allergyStyles.modalList}
              keyboardShouldPersistTaps="handled"
            >
              {!searchQuery.trim() && (
                <Pressable
                  style={allergyStyles.modalOption}
                  onPress={() => {
                    setAllergyName("");
                    setAllergyModalOpen(false);
                    setValidationError("");
                  }}
                >
                  <Text
                    style={[
                      allergyStyles.modalOptionText,
                      !allergyName
                        ? { color: c.primary, fontWeight: "600" }
                        : { color: c.muted },
                    ]}
                  >
                    Select allergy
                  </Text>
                  {!allergyName && (
                    <Ionicons
                      name="checkmark"
                      size={20}
                      color={c.primary}
                    />
                  )}
                </Pressable>
              )}

              {searchQuery.trim().length > 0 &&
                !masterList.some(
                  (m) => m.toLowerCase() === searchQuery.trim().toLowerCase(),
                ) && (
                  <Pressable
                    style={allergyStyles.customAddOption}
                    onPress={() => {
                      setAllergyName(searchQuery.trim());
                      setAllergyModalOpen(false);
                      setValidationError("");
                    }}
                  >
                    <Ionicons name="add-circle" size={20} color={c.primary} />
                    <Text style={allergyStyles.customAddOptionText}>
                      {`Use "${searchQuery.trim()}"`}
                    </Text>
                  </Pressable>
                )}

              {filteredMaster.map((item, idx) => (
                <Pressable
                  key={idx}
                  style={allergyStyles.modalOption}
                  onPress={() => {
                    setAllergyName(item);
                    setAllergyModalOpen(false);
                    setValidationError("");
                  }}
                >
                  <Text style={allergyStyles.modalOptionText}>{item}</Text>
                  {allergyName === item && (
                    <Ionicons
                      name="checkmark"
                      size={20}
                      color={c.primary}
                    />
                  )}
                </Pressable>
              ))}

              {filteredMaster.length === 0 && !searchQuery.trim() && (
                <Text style={allergyStyles.emptyModalText}>
                  No allergies in list. Type above to add.
                </Text>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Severity Selection Modal */}
      <Modal
        visible={severityModalOpen}
        animationType="fade"
        transparent
        onRequestClose={() => setSeverityModalOpen(false)}
      >
        <Pressable
          style={allergyStyles.modalOverlay}
          onPress={() => setSeverityModalOpen(false)}
        >
          <View style={allergyStyles.dropdownModalContent}>
            <Text style={allergyStyles.dropdownModalTitle}>Select Severity</Text>
            <Pressable
              style={allergyStyles.dropdownOption}
              onPress={() => {
                setSeverity("");
                setSeverityModalOpen(false);
              }}
            >
              <Text
                style={[
                  allergyStyles.dropdownOptionText,
                  !severity
                    ? { color: c.primary, fontWeight: "600" }
                    : { color: c.muted },
                ]}
              >
                Select severity
              </Text>
              {!severity && (
                <Ionicons name="checkmark" size={20} color={c.primary} />
              )}
            </Pressable>
            {SEVERITY_OPTIONS.map((opt) => {
              const b = getSeverityBadgeStyle(opt);
              return (
                <Pressable
                  key={opt}
                  style={allergyStyles.dropdownOption}
                  onPress={() => {
                    setSeverity(opt);
                    setSeverityModalOpen(false);
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <View
                      style={[
                        allergyStyles.miniSeverityDot,
                        { backgroundColor: b.dot },
                      ]}
                    />
                    <Text style={allergyStyles.dropdownOptionText}>{opt}</Text>
                  </View>
                  {severity === opt && (
                    <Ionicons name="checkmark" size={20} color={c.primary} />
                  )}
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>

      {/* Onset Selection Modal */}
      <Modal
        visible={onsetModalOpen}
        animationType="fade"
        transparent
        onRequestClose={() => setOnsetModalOpen(false)}
      >
        <Pressable
          style={allergyStyles.modalOverlay}
          onPress={() => setOnsetModalOpen(false)}
        >
          <View style={allergyStyles.dropdownModalContent}>
            <Text style={allergyStyles.dropdownModalTitle}>Select Onset</Text>
            <Pressable
              style={allergyStyles.dropdownOption}
              onPress={() => {
                setOnSet("");
                setOnsetModalOpen(false);
              }}
            >
              <Text
                style={[
                  allergyStyles.dropdownOptionText,
                  !onSet
                    ? { color: c.primary, fontWeight: "600" }
                    : { color: c.muted },
                ]}
              >
                Select onset
              </Text>
              {!onSet && (
                <Ionicons name="checkmark" size={20} color={c.primary} />
              )}
            </Pressable>
            {ONSET_OPTIONS.map((opt) => (
              <Pressable
                key={opt.value}
                style={allergyStyles.dropdownOption}
                onPress={() => {
                  setOnSet(opt.value);
                  setOnsetModalOpen(false);
                }}
              >
                <Text style={allergyStyles.dropdownOptionText}>{opt.label}</Text>
                {onSet.toLowerCase() === opt.value.toLowerCase() && (
                  <Ionicons name="checkmark" size={20} color={c.primary} />
                )}
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>

      {action.feedback}
    </View>
  );
}
export function AssessmentPanel({ patient }: { patient: RecordData }) {
  const [v, setV] = useState<Record<string, string>>({}),
    action = useIpdAction(patient || undefined),
    history = useResource(
      useCallback(
        () =>
          api.ipdObject(
            "IPDASSESSMENTSLOG",
            "/" + text(patient, "admissionid"),
          ),
        [patient],
      ),
    );

  const formValues = React.useMemo(() => {
    const now = new Date();
    const curDate = localDate();
    const curTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const admDate = text(patient, "admissionDate", "admissiondate", "date", "addmission_date");
    const admTime = text(patient, "admissionTime", "admissiontime", "time");
    let arrivalDate = curDate;
    if (admDate) {
      const match = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(admDate.trim());
      if (match) {
        arrivalDate = `${match[3]}-${match[2]}-${match[1]}`;
      } else if (/^\d{4}-\d{2}-\d{2}$/.test(admDate.trim())) {
        arrivalDate = admDate.trim();
      }
    }
    const arrivalTime =
      admTime && /^(?:[01]\d|2[0-3]):[0-5]\d/.test(admTime.trim())
        ? admTime.trim().slice(0, 5)
        : curTime;

    const base: Record<string, string> = {
      arrivalDate,
      arrivalTime,
      startDate: curDate,
      startTime: curTime,
      endDate: curDate,
      endTime: curTime,
    };

    if (history.data) {
      const row = history.data;
      const [arrD, arrT] = (text(row, "arrivalDateTime") || "").split(" ");
      const [stD, stT] = (text(row, "assesmentStartTime") || "").split(" ");
      const [enD, enT] = (text(row, "assesmentEndTime") || "").split(" ");
      if (arrD) base.arrivalDate = arrD;
      if (arrT) base.arrivalTime = arrT.slice(0, 5);
      if (stD) base.startDate = stD;
      if (stT) base.startTime = stT.slice(0, 5);
      if (enD) base.endDate = enD;
      if (enT) base.endTime = enT.slice(0, 5);
    }

    return { ...base, ...v };
  }, [patient, history.data, v]);

  const save = () => api.saveAssessment(patient, formValues);
  return (
    <Card>
      <Label>Arrival and assessment log</Label>
      <IpdFormFields
        id="assessment"
        title="Assessment log"
        fields={["arrival", "start", "end"].flatMap((key) => [
          field(
            key + "Date",
            key === "arrival" ? "Arrival date" : "Assessment " + key + " date",
            "date",
          ),
          field(
            key + "Time",
            key === "arrival" ? "Arrival time" : "Assessment " + key + " time",
            "time",
          ),
        ])}
        values={formValues}
        onChange={(next) => setV((prev) => ({ ...prev, ...next }))}
        disabled={action.busy}
        onSubmit={() => action.run(save, history.reload)}
      />
      <Button
        title="Review assessment log"
        onPress={() =>
          action.prompt("Save assessment log", formValues, save, history.reload)
        }
      />
      <ErrorNotice message={history.error} />
      {history.data ? <RecordCard item={history.data} /> : null}
      {action.feedback}
    </Card>
  );
}
const emptyTreatmentSections = [
  ["4", "Dietary Care"],
  ["6", "Blood Bank"],
  ["10", "Equipment Used"],
  ["11", "Catheter & Tube Care"],
  ["12", "Intake / Output"],
  ["13", "IV"],
  ["14", "Ventilator"],
] as const;

function formatTreatmentDate(value: unknown) {
  const raw = String(value ?? "").trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(raw);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]} ${iso[4]}:${iso[5]}${iso[6] ? `:${iso[6]}` : ""}`;
  const dmy = /^(\d{2})[-/]?(\d{2})[-/]?(\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(raw);
  if (dmy) return `${dmy[1]}/${dmy[2]}/${dmy[3]}${dmy[4] ? ` ${dmy[4]}:${dmy[5]}${dmy[6] ? `:${dmy[6]}` : ""}` : ""}`;
  return raw || "-";
}

function ObservationTableView({ value, label }: { value: unknown; label: string }) {
  const root = record(value);
  const headers = (Array.isArray(root.patientVitalsHeader) ? (root.patientVitalsHeader as unknown[]) : []).map(String);
  const rawRows = Array.isArray(root.patientVitalsDTOsBody) ? (root.patientVitalsDTOsBody as unknown[]) : [];
  const body: string[][] = rawRows.map((item: unknown) => {
    const rec = record(item);
    return (Array.isArray(rec.findings) ? (rec.findings as unknown[]) : []).map(String);
  });
  if (!headers.length || !body.length) {
    return (
      <Card>
        <Label>{label}</Label>
        <Muted>No records available.</Muted>
      </Card>
    );
  }
  return (
    <Card>
      <Label>{label}</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={true} style={{ marginTop: 8 }}>
        <View style={treatmentStyles.table}>
          <View style={treatmentStyles.tableHeaderRow}>
            <Text style={[treatmentStyles.th, { width: 110 }]}>Entry</Text>
            {headers.map((h, i) => (
              <Text key={i} style={[treatmentStyles.th, { width: 95 }]}>{h.split("/")[0].trim()}</Text>
            ))}
          </View>
          {body.map((r: string[], rIdx: number) => (
            <View key={rIdx} style={[treatmentStyles.tableRow, rIdx % 2 === 1 && treatmentStyles.tableRowAlt]}>
              {r.map((cVal: string, cIdx: number) => (
                <Text key={cIdx} style={[treatmentStyles.td, { width: cIdx === 0 ? 110 : 95, fontWeight: cIdx === 0 ? "600" : "400" }]}>
                  {cVal || "-"}
                </Text>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </Card>
  );
}
export function TreatmentPanel({ patient }: { patient: RecordData }) {
  const [v, setV] = useState<Record<string, string>>({
      from: localDate(),
      to: localDate(),
      type: "0",
    }),
    [applied, setApplied] = useState(v),
    resource = useResource(
      useCallback(
        () =>
          api.loadTreatment(patient, applied.from, applied.to, applied.type),
        [patient, applied],
      ),
    );
  return (
    <>
      <Card>
        <Label>Daily Treatment Record</Label>
        <Muted>Review inpatient care by record type and date range.</Muted>
        <IpdFormFields
          id="treatment"
          title="Treatment sheet filters"
          fields={[
            field("from", "Treatment from date", "date"),
            field("to", "Treatment to date", "date"),
            {
              key: "type",
              label: "Record type",
              format: "select",
              options: [
                { value: "0", label: "All records" },
                { value: "1", label: "Medicine" },
                { value: "2", label: "Investigation" },
                { value: "3", label: "Nursing Care" },
                { value: "4", label: "Dietary" },
                { value: "5", label: "Consultant Visited" },
                { value: "6", label: "Blood Bank" },
                { value: "7", label: "Transfer Advice" },
                { value: "8", label: "Vitals" },
                { value: "9", label: "Intake Assessment" },
                { value: "10", label: "Equipment Used" },
                { value: "11", label: "Catheter & Tube Care" },
                { value: "12", label: "Intake/Output" },
                { value: "13", label: "IV" },
                { value: "14", label: "Ventilator" },
                { value: "15", label: "Nursing Care Plan" },
                { value: "16", label: "Medication Chart" },
                { value: "17", label: "Day to Day Notes" },
              ],
            },
          ]}
          fieldRows={[
            [field("from", "From date", "date"), field("to", "To date", "date")],
            [
              {
                key: "type",
                label: "Record",
                format: "select",
                options: [
                  { value: "0", label: "All records" },
                  { value: "1", label: "Medicine" },
                  { value: "2", label: "Investigation" },
                  { value: "3", label: "Nursing Care" },
                  { value: "4", label: "Dietary" },
                  { value: "5", label: "Consultant Visited" },
                  { value: "6", label: "Blood Bank" },
                  { value: "7", label: "Transfer Advice" },
                  { value: "8", label: "Vitals" },
                  { value: "9", label: "Intake Assessment" },
                  { value: "10", label: "Equipment Used" },
                  { value: "11", label: "Catheter & Tube Care" },
                  { value: "12", label: "Intake/Output" },
                  { value: "13", label: "IV" },
                  { value: "14", label: "Ventilator" },
                  { value: "15", label: "Nursing Care Plan" },
                  { value: "16", label: "Medication Chart" },
                  { value: "17", label: "Day to Day Notes" },
                ],
              },
            ],
          ]}
          values={v}
          onChange={setV}
        />
        <Button
          title="View"
          secondary
          onPress={() => setApplied({ ...v })}
        />
        {resource.error ? <Muted>No records available for the selected range.</Muted> : null}
        {resource.data ? (
          <ReportButtons
            title="Treatment Record"
            patient={patient}
            treatment
            showShare={false}
            data={{
              ...resource.data,
              __from: applied.from,
              __to: applied.to,
              __type: applied.type,
              __recordLabel:
                [
                  ["0", "Select All"],
                  ["1", "Medicine"],
                  ["2", "Investigation"],
                  ["3", "Nursing Care"],
                  ["4", "Dietary"],
                  ["5", "Consultant Visited"],
                  ["6", "Blood Bank"],
                  ["7", "Transfer Advice"],
                  ["8", "Vitals"],
                  ["9", "Intake Assessment"],
                  ["10", "Equipment"],
                  ["11", "Catheter & Tube Care"],
                  ["12", "Intake/Output"],
                  ["13", "IV"],
                  ["14", "Ventilator"],
                  ["15", "Nursing Care Plan"],
                  ["16", "Medication Chart"],
                  ["17", "Day to Day Notes"],
                ].find(([value]) => value === applied.type)?.[1] || "Select All",
            }}
          />
        ) : null}
        {resource.loading ? <Loading /> : null}
      </Card>
      {resource.data ? (() => {
        const data = resource.data;
        const medicineList = Array.isArray(data.prescriptionTreatementGivenList)
          ? (data.prescriptionTreatementGivenList as RecordData[])
          : [];
        const investigationList = Array.isArray(data.investigationTreatementGivenList)
          ? (data.investigationTreatementGivenList as RecordData[])
          : [];
        const nursingList = Array.isArray(data.nursingTreatmentGivenList)
          ? (data.nursingTreatmentGivenList as RecordData[])
          : [];
        const consultantList = Array.isArray(data.consultantList)
          ? (data.consultantList as RecordData[])
          : [];
        const bedLogList = Array.isArray(data.ipdBedLog)
          ? (data.ipdBedLog as RecordData[])
          : [];
        const planList = Array.isArray(data.nursingPlanDTOs)
          ? (data.nursingPlanDTOs as RecordData[])
          : [];
        const notesList = Array.isArray(data.dayToDayNotesList)
          ? (data.dayToDayNotesList as RecordData[])
          : [];

        return (
          <>
            {/* Medicine Care / Medication Chart */}
            {(applied.type === "0" || applied.type === "1" || applied.type === "16") ? (
              <Card>
                <Label>{applied.type === "16" ? "Medication Chart" : "Medicine Care"}</Label>
                {medicineList.length ? (
                  medicineList.map((item, idx) => {
                    const row = record(item);
                    const name = text(row, "saleProdctName", "medicineName") || "-";
                    const qty = text(row, "saleQty", "requestedQuantity", "quantity");
                    const freq = text(row, "dosage", "frequency");
                    const inst = text(row, "frequency", "instruction");
                    const doses = Array.isArray(row.dosageList) ? row.dosageList : [];
                    return (
                      <View key={idx} style={treatmentStyles.itemCard}>
                        <View style={treatmentStyles.cardHeaderRow}>
                          <View style={{ flex: 1, marginRight: 8 }}>
                            <Text style={treatmentStyles.titleText}>{name}</Text>
                          </View>
                          {qty ? (
                            <View style={treatmentStyles.badge}>
                              <Text style={treatmentStyles.badgeText}>Qty: {qty}</Text>
                            </View>
                          ) : null}
                        </View>
                        <View style={treatmentStyles.rowWrap}>
                          {freq ? (
                            <View style={treatmentStyles.pill}>
                              <Text style={treatmentStyles.pillLabel}>Freq: </Text>
                              <Text style={treatmentStyles.pillVal}>{freq}</Text>
                            </View>
                          ) : null}
                          {inst ? (
                            <View style={treatmentStyles.pill}>
                              <Text style={treatmentStyles.pillLabel}>Inst: </Text>
                              <Text style={treatmentStyles.pillVal}>{inst}</Text>
                            </View>
                          ) : null}
                        </View>
                        {doses.length > 0 ? (
                          <View style={treatmentStyles.dosesWrap}>
                            <Text style={treatmentStyles.dosesHeader}>Given Doses ({doses.length}):</Text>
                            <View style={treatmentStyles.dosesList}>
                              {doses.map((dose, dIdx) => {
                                const dRow = record(dose);
                                const dTime = text(dRow, "doseGivenTime", "time") || "-";
                                const dUser = text(dRow, "userId", "userid", "userName");
                                return (
                                  <View key={dIdx} style={treatmentStyles.dosePill}>
                                    <Ionicons name="time-outline" size={13} color="#252b88" />
                                    <Text style={treatmentStyles.doseTime}>{dTime}</Text>
                                    {dUser ? <Text style={treatmentStyles.doseUser}>({dUser})</Text> : null}
                                  </View>
                                );
                              })}
                            </View>
                          </View>
                        ) : null}
                      </View>
                    );
                  })
                ) : (
                  <Muted>No records available.</Muted>
                )}
              </Card>
            ) : null}

            {/* Investigations */}
            {(applied.type === "0" || applied.type === "2") ? (
              <Card>
                <Label>Investigations</Label>
                {investigationList.length ? (
                  investigationList.map((item, idx) => {
                    const row = record(item);
                    const typeName = text(row, "investigationTypeName", "name") || "Investigation";
                    const dates = (Array.isArray(row.requestedDate) ? row.requestedDate : []).map(String);
                    const values = Array.isArray(row.observeValuesList) ? row.observeValuesList : [];
                    return (
                      <View key={idx} style={treatmentStyles.itemCard}>
                        <View style={treatmentStyles.cardHeaderRow}>
                          <Text style={treatmentStyles.titleText}>{typeName}</Text>
                        </View>
                        {values.length > 0 ? (
                          <ScrollView horizontal showsHorizontalScrollIndicator={true} style={{ marginTop: 8 }}>
                            <View style={treatmentStyles.table}>
                              <View style={treatmentStyles.tableHeaderRow}>
                                <Text style={[treatmentStyles.th, { width: 140 }]}>Names</Text>
                                {dates.map((d, dIdx) => (
                                  <Text key={dIdx} style={[treatmentStyles.th, { width: 100 }]}>{d}</Text>
                                ))}
                              </View>
                              {values.map((vItem, vIdx) => {
                                const vRow = record(vItem);
                                const vVals = (Array.isArray(vRow.observeValuesList) ? vRow.observeValuesList : []).map(String);
                                const paramName = vVals[0] || "-";
                                return (
                                  <View key={vIdx} style={[treatmentStyles.tableRow, vIdx % 2 === 1 && treatmentStyles.tableRowAlt]}>
                                    <Text style={[treatmentStyles.td, { width: 140, fontWeight: "600" }]}>{paramName}</Text>
                                    {dates.map((_, dIdx) => (
                                      <Text key={dIdx} style={[treatmentStyles.td, { width: 100 }]}>
                                        {vVals[dIdx + 1] || "-"}
                                      </Text>
                                    ))}
                                  </View>
                                );
                              })}
                            </View>
                          </ScrollView>
                        ) : (
                          <Muted>No findings recorded.</Muted>
                        )}
                      </View>
                    );
                  })
                ) : (
                  <Muted>No records available.</Muted>
                )}
              </Card>
            ) : null}

            {/* Nursing Care */}
            {(applied.type === "0" || applied.type === "3") ? (
              <Card>
                <Label>Nursing Care</Label>
                {nursingList.length ? (
                  nursingList.map((item, idx) => {
                    const row = record(item);
                    const taskName = text(row, "taskName", "taskname") || "-";
                    const notes = text(row, "notes");
                    const doses = Array.isArray(row.dosageList) ? row.dosageList : [];
                    return (
                      <View key={idx} style={treatmentStyles.itemCard}>
                        <View style={treatmentStyles.cardHeaderRow}>
                          <Text style={treatmentStyles.titleText}>{taskName}</Text>
                        </View>
                        {notes ? (
                          <View style={{ marginTop: 4 }}>
                            <Text style={treatmentStyles.fieldLabel}>Notes:</Text>
                            <Text style={treatmentStyles.fieldVal}>{notes}</Text>
                          </View>
                        ) : null}
                        {doses.length > 0 ? (
                          <View style={treatmentStyles.dosesWrap}>
                            <Text style={treatmentStyles.dosesHeader}>Care Schedule / Given ({doses.length}):</Text>
                            <View style={treatmentStyles.dosesList}>
                              {doses.map((dose, dIdx) => {
                                const dRow = record(dose);
                                const dTime = text(dRow, "doseGivenTime", "time") || "-";
                                const dUser = text(dRow, "userId", "userid", "userName");
                                return (
                                  <View key={dIdx} style={treatmentStyles.dosePill}>
                                    <Ionicons name="time-outline" size={13} color="#252b88" />
                                    <Text style={treatmentStyles.doseTime}>{dTime}</Text>
                                    {dUser ? <Text style={treatmentStyles.doseUser}>({dUser})</Text> : null}
                                  </View>
                                );
                              })}
                            </View>
                          </View>
                        ) : null}
                      </View>
                    );
                  })
                ) : (
                  <Muted>No records available.</Muted>
                )}
              </Card>
            ) : null}

            {/* Consultant Visited */}
            {(applied.type === "0" || applied.type === "5") ? (
              <Card>
                <Label>Consultant Visited</Label>
                {consultantList.length ? (
                  consultantList.map((item, idx) => {
                    const row = record(item);
                    const name = text(row, "consultantName", "name") || "-";
                    const time = text(row, "time") || "-";
                    const fees = text(row, "fees") || "-";
                    const status = text(row, "status") === "1" || text(row, "status").toLowerCase() === "true" ? "Visited" : "Not visited";
                    const payment = text(row, "payment") === "1" || text(row, "payment").toLowerCase() === "true" ? "Paid" : "Not paid";
                    return (
                      <View key={idx} style={treatmentStyles.itemCard}>
                        <View style={treatmentStyles.cardHeaderRow}>
                          <Text style={treatmentStyles.titleText}>{name}</Text>
                          <View style={[treatmentStyles.statusBadge, status === "Visited" ? treatmentStyles.badgeGreen : treatmentStyles.badgeGray]}>
                            <Text style={[treatmentStyles.statusText, status === "Visited" ? treatmentStyles.badgeTextGreen : treatmentStyles.badgeTextGray]}>{status}</Text>
                          </View>
                        </View>
                        <View style={treatmentStyles.metaGrid}>
                          <View style={treatmentStyles.metaCol}>
                            <Text style={treatmentStyles.metaLabel}>Time</Text>
                            <Text style={treatmentStyles.metaVal}>{time}</Text>
                          </View>
                          <View style={treatmentStyles.metaCol}>
                            <Text style={treatmentStyles.metaLabel}>Fees</Text>
                            <Text style={treatmentStyles.metaVal}>{fees}</Text>
                          </View>
                          <View style={treatmentStyles.metaCol}>
                            <Text style={treatmentStyles.metaLabel}>Payment</Text>
                            <Text style={[treatmentStyles.metaVal, payment === "Paid" ? { color: "#16a34a" } : { color: "#d97706" }]}>{payment}</Text>
                          </View>
                        </View>
                      </View>
                    );
                  })
                ) : (
                  <Muted>No records available.</Muted>
                )}
              </Card>
            ) : null}

            {/* Bed Transfer History */}
            {(applied.type === "0" || applied.type === "7") ? (
              <Card>
                <Label>Bed Transfer History</Label>
                {bedLogList.length ? (
                  bedLogList.map((item, idx) => {
                    const row = record(item);
                    const ward = text(row, "wardname", "wardName") || "-";
                    const bed = text(row, "bedname", "bedName") || "-";
                    const from = text(row, "fromDateTime") || "-";
                    const to = text(row, "toDateTime") || "-";
                    const duration = text(row, "duaration", "duration") || "-";
                    const userId = text(row, "userID", "userId") || "-";
                    return (
                      <View key={idx} style={treatmentStyles.itemCard}>
                        <View style={treatmentStyles.cardHeaderRow}>
                          <Text style={treatmentStyles.titleText}>{ward} / {bed}</Text>
                          {duration !== "-" ? (
                            <View style={treatmentStyles.badge}>
                              <Text style={treatmentStyles.badgeText}>{duration}</Text>
                            </View>
                          ) : null}
                        </View>
                        <View style={treatmentStyles.metaGrid}>
                          <View style={treatmentStyles.metaCol}>
                            <Text style={treatmentStyles.metaLabel}>From Date</Text>
                            <Text style={treatmentStyles.metaVal}>{from}</Text>
                          </View>
                          <View style={treatmentStyles.metaCol}>
                            <Text style={treatmentStyles.metaLabel}>To Date</Text>
                            <Text style={treatmentStyles.metaVal}>{to}</Text>
                          </View>
                          {userId !== "-" ? (
                            <View style={treatmentStyles.metaCol}>
                              <Text style={treatmentStyles.metaLabel}>User</Text>
                              <Text style={treatmentStyles.metaVal}>{userId}</Text>
                            </View>
                          ) : null}
                        </View>
                      </View>
                    );
                  })
                ) : (
                  <Muted>No records available.</Muted>
                )}
              </Card>
            ) : null}

            {/* Nursing Care Plan */}
            {(applied.type === "0" || applied.type === "15") ? (
              <Card>
                <Label>Nursing Care Plan</Label>
                {planList.length ? (
                  planList.map((item, idx) => {
                    const row = record(item);
                    const subjective = text(row, "subjective");
                    const objective = text(row, "objective");
                    const diagnosis = text(row, "diagnosis");
                    const planning = text(row, "planning");
                    const intervention = text(row, "intervention");
                    const evaluation = text(row, "evaluation");
                    return (
                      <View key={idx} style={treatmentStyles.itemCard}>
                        {[
                          ["Subjective Care", subjective],
                          ["Objective Care", objective],
                          ["Diagnosis Care", diagnosis],
                          ["Planning Care", planning],
                          ["Intervention Care", intervention],
                          ["Evaluation Care", evaluation],
                        ].filter(([, val]) => val).map(([fieldLabel, val], fIdx) => (
                          <View key={fIdx} style={{ marginBottom: 6 }}>
                            <Text style={treatmentStyles.fieldLabel}>{fieldLabel}:</Text>
                            <Text style={treatmentStyles.fieldVal}>{val}</Text>
                          </View>
                        ))}
                      </View>
                    );
                  })
                ) : (
                  <Muted>No records available.</Muted>
                )}
              </Card>
            ) : null}

            {/* Day to Day Notes */}
            {(applied.type === "0" || applied.type === "17") ? (
              <Card>
                <Label>Day to Day Notes</Label>
                {notesList.length ? (
                  notesList.map((item, idx) => {
                    const row = record(item);
                    const date = formatTreatmentDate(row.date);
                    const dayVal = row.day !== undefined && row.day !== null && String(row.day).trim() !== "" ? String(row.day) : "null";
                    const userNameVal = text(row, "userName", "username") || "null";
                    const deptVal = text(row, "userDepartmentName", "departmentName", "department") || "null";
                    const createdBy = text(row, "createdByUserId", "createdBy") || "null";
                    const notes = text(row, "notes") || "-";
                    return (
                      <View key={idx} style={treatmentStyles.itemCard}>
                        <View style={treatmentStyles.cardHeaderRow}>
                          <Text style={treatmentStyles.titleText}>{date}</Text>
                          <View style={{ flexDirection: "row", gap: 6 }}>
                            <View style={[treatmentStyles.badge, { backgroundColor: "#F0FDF4", borderColor: "#BBF7D0" }]}>
                              <Text style={[treatmentStyles.badgeText, { color: "#166534" }]}>Day: {dayVal}</Text>
                            </View>
                            <View style={treatmentStyles.badge}>
                              <Text style={treatmentStyles.badgeText}>By: {createdBy}</Text>
                            </View>
                          </View>
                        </View>
                        <View style={treatmentStyles.metaGrid}>
                          <View style={treatmentStyles.metaCol}>
                            <Text style={treatmentStyles.metaLabel}>User Name</Text>
                            <Text style={treatmentStyles.metaVal}>{userNameVal}</Text>
                          </View>
                          <View style={treatmentStyles.metaCol}>
                            <Text style={treatmentStyles.metaLabel}>Department</Text>
                            <Text style={treatmentStyles.metaVal}>{deptVal}</Text>
                          </View>
                        </View>
                        <View style={{ marginTop: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: "#E2E8F0" }}>
                          <Text style={treatmentStyles.fieldLabel}>Notes:</Text>
                          <Text style={[treatmentStyles.fieldVal, { marginTop: 2 }]}>{notes}</Text>
                        </View>
                      </View>
                    );
                  })
                ) : (
                  <Muted>No records available.</Muted>
                )}
              </Card>
            ) : null}

            {/* Vitals */}
            {(applied.type === "0" || applied.type === "8") && data.patientVitalsDTO ? (
              <ObservationTableView value={data.patientVitalsDTO} label="Vitals" />
            ) : null}

            {/* Intake Assessment */}
            {(applied.type === "0" || applied.type === "9") && data.patientIntakeOutput ? (
              <ObservationTableView value={data.patientIntakeOutput} label="Intake Assessment" />
            ) : null}

            {/* Other sections with empty records when selected */}
            {emptyTreatmentSections
              .filter(([type]) => applied.type === type)
              .map(([, label]) => (
                <Card key={label}>
                  <Label>{label}</Label>
                  <Muted>No records available for the selected range.</Muted>
                </Card>
              ))}
          </>
        );
      })() : null}
    </>
  );
}

const allergyStyles = StyleSheet.create({
  container: {
    paddingBottom: 24,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  backBtn: {
    marginRight: 12,
    padding: 6,
    borderRadius: 10,
    backgroundColor: "#F3F4F6",
  },
  headerTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: c.ink,
  },
  formCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    marginBottom: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  formCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  formCardTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: c.ink,
  },
  editingBadge: {
    backgroundColor: "#EFF6FF",
    borderWidth: 1,
    borderColor: "#BFDBFE",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  editingBadgeText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: "#2563EB",
  },
  fieldGroup: {
    marginBottom: 12,
  },
  fieldLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: c.ink,
    marginBottom: 6,
  },
  inputWithIcon: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F9FAFB",
    borderWidth: 1,
    borderColor: "#D1D5DB",
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
  },
  textInput: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 14,
    color: c.ink,
    padding: 0,
  },
  textAreaInput: {
    backgroundColor: "#F9FAFB",
    borderWidth: 1,
    borderColor: "#D1D5DB",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 60,
    textAlignVertical: "top",
  },
  dropdownTrigger: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#F9FAFB",
    borderWidth: 1,
    borderColor: "#D1D5DB",
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
  },
  dropdownTriggerText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: c.ink,
    flex: 1,
  },
  miniSeverityDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  errorNoticeBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FEE2E2",
    padding: 10,
    borderRadius: 10,
    marginBottom: 12,
  },
  errorNoticeText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: "#DC2626",
    flex: 1,
  },
  formBtnRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 8,
  },
  resetBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#D1D5DB",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  resetBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: c.ink,
  },
  saveBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    backgroundColor: "#059669",
    alignItems: "center",
    justifyContent: "center",
  },
  saveBtnText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: "#FFFFFF",
  },
  listSection: {
    marginBottom: 20,
  },
  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: c.ink,
  },
  emptyStateCard: {
    backgroundColor: "#F9FAFB",
    borderRadius: 16,
    padding: 28,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderStyle: "dashed",
    gap: 8,
  },
  emptyStateText: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: c.muted,
  },
  allergyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    marginBottom: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  allergyCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  allergyNameText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: c.ink,
    flex: 1,
    marginRight: 8,
  },
  severityBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  severityBadgeText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  allergyMetaLine: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: c.ink,
    marginBottom: 4,
  },
  allergyMetaLabel: {
    fontFamily: fonts.medium,
    color: c.muted,
  },
  allergyCardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#F3F4F6",
  },
  allergyDateText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: c.muted,
  },
  editBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: "#F0FDF4",
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  editBtnText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.primary,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },
  modalContent: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "80%",
    paddingBottom: 24,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
  },
  modalTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: c.ink,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F3F4F6",
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    height: 42,
    gap: 8,
  },
  modalSearchInput: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 14,
    color: c.ink,
    padding: 0,
  },
  modalList: {
    paddingHorizontal: 16,
    maxHeight: 320,
  },
  customAddOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 8,
    backgroundColor: "#F0FDF4",
    borderRadius: 10,
    marginBottom: 8,
  },
  customAddOptionText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: c.primary,
  },
  modalOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#F3F4F6",
  },
  modalOptionText: {
    fontFamily: fonts.regular,
    fontSize: 15,
    color: c.ink,
  },
  emptyModalText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: c.muted,
    textAlign: "center",
    paddingVertical: 20,
  },
  dropdownModalContent: {
    backgroundColor: "#FFFFFF",
    marginHorizontal: 20,
    marginBottom: "auto",
    marginTop: "auto",
    borderRadius: 16,
    padding: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 5,
  },
  dropdownModalTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: c.ink,
    marginBottom: 14,
  },
  dropdownOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#F3F4F6",
  },
  dropdownOptionText: {
    fontFamily: fonts.regular,
    fontSize: 15,
    color: c.ink,
  },
});

const treatmentStyles = StyleSheet.create({
  itemCard: {
    backgroundColor: "#F8FAFC",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    marginBottom: 10,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  titleText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#0F172A",
  },
  badge: {
    backgroundColor: "#EFF6FF",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: "#BFDBFE",
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#1D4ED8",
  },
  statusBadge: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
  },
  statusText: {
    fontSize: 11,
    fontWeight: "600",
  },
  badgeGreen: {
    backgroundColor: "#DCFCE7",
    borderColor: "#86EFAC",
  },
  badgeGray: {
    backgroundColor: "#F1F5F9",
    borderColor: "#CBD5E1",
  },
  badgeTextGreen: {
    fontSize: 11,
    fontWeight: "600",
    color: "#15803D",
  },
  badgeTextGray: {
    fontSize: 11,
    fontWeight: "600",
    color: "#64748B",
  },
  rowWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  pillLabel: {
    fontSize: 11,
    color: "#64748B",
  },
  pillVal: {
    fontSize: 11,
    fontWeight: "600",
    color: "#1E293B",
  },
  dosesWrap: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#E2E8F0",
  },
  dosesHeader: {
    fontSize: 11,
    fontWeight: "600",
    color: "#475569",
    marginBottom: 4,
  },
  dosesList: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  dosePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#EEF2FF",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: "#C7D2FE",
  },
  doseTime: {
    fontSize: 11,
    fontWeight: "600",
    color: "#3730A3",
  },
  doseUser: {
    fontSize: 10,
    color: "#6366F1",
  },
  metaGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginTop: 6,
  },
  metaCol: {
    minWidth: 90,
  },
  metaLabel: {
    fontSize: 10,
    color: "#64748B",
    textTransform: "uppercase",
    marginBottom: 2,
  },
  metaVal: {
    fontSize: 12,
    fontWeight: "500",
    color: "#1E293B",
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: "#475569",
    marginBottom: 2,
  },
  fieldVal: {
    fontSize: 12,
    color: "#1E293B",
  },
  table: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 6,
    overflow: "hidden",
  },
  tableHeaderRow: {
    flexDirection: "row",
    backgroundColor: "#F1F5F9",
    borderBottomWidth: 1,
    borderBottomColor: "#CBD5E1",
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
  },
  tableRowAlt: {
    backgroundColor: "#F8FAFC",
  },
  th: {
    fontSize: 11,
    fontWeight: "600",
    color: "#334155",
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRightWidth: 1,
    borderRightColor: "#CBD5E1",
  },
  td: {
    fontSize: 11,
    color: "#1E293B",
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRightWidth: 1,
    borderRightColor: "#E2E8F0",
  },
});
