import { PatientRegistration } from "./patient-registration";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import {
  Button,
  Card,
  ErrorNotice,
  Label,
  Muted,
} from "../../components/ui";
import { useResource } from "../../hooks/useResource";
import { text, localDate, type RecordData } from "../../core/contracts";
import { IpdFormFields } from "./form";
import { choice, field, useIpdAction } from "./panel-kit";
import { colors as c, fonts, radius } from "../../theme";
import {
  loadWardList,
  loadThirdPartyMasters,
  loadBedList,
  optionRow,
} from "../../services/ipd";
import {
  searchAdmissionPatients,
  loadPractitioners,
  admitPatient,
  admissionClinicalFields,
  loadFormMaster,
} from "../../services/ipd-admission";
export function AdmissionForm({
  initialWard = "",
  initialBed = "",
  initialSearch = "",
}: {
  initialWard?: string;
  initialBed?: string;
  initialSearch?: string;
}) {
  const [query, setQuery] = useState(initialSearch),
    [search, setSearch] = useState(initialSearch),
    [page, setPage] = useState(0),
    [patient, setPatient] = useState<RecordData | null>(null),
    [mode, setMode] = useState<"search" | "create">("search"),
    [v, setV] = useState<Record<string, string>>({
      wardId: initialWard,
      bedId: initialBed,
      payee: "Client",
      sms: "false",
      mlc: "0",
      date: localDate(),
      time: new Date().toTimeString().slice(0, 5),
    }),
    action = useIpdAction(patient || undefined);
  const patients = useResource(
      useCallback(
        async () => ({
          term: search,
          page,
          items: await searchAdmissionPatients(search, page),
        }),
        [search, page],
      ),
    ),
    wards = useResource(loadWardList),
    practitioners = useResource(loadPractitioners),
    thirdParties = useResource(
      useCallback(async () => (await loadThirdPartyMasters()).parties, []),
    ),
    master = useResource(loadFormMaster);
  const beds = useResource(
    useCallback(
      () => (v.wardId ? loadBedList(v.wardId) : Promise.resolve([])),
      [v.wardId],
    ),
  );
  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(0);
      setSearch(query.trim());
    }, 400);
    return () => clearTimeout(timer);
  }, [query]);
  const showResults =
    !patient &&
    !!query.trim() &&
    search === query.trim() &&
    patients.data?.term === search &&
    !patients.loading;
  const patientItems = showResults ? patients.data?.items || [] : [];
  const fields = [
    choice("wardId", "Admission ward", wards.data || [], "wardname"),
    choice("bedId", "Admission bed", beds.data || [], "bedname"),
    choice(
      "practitionerId",
      "Primary consultant",
      practitioners.data || [],
      "practitionername",
    ),
    field("date", "Admission date", "date"),
    field("time", "Admission time", "time"),
    field("contact", "Patient contact"),
    {
      key: "payee",
      label: "Payee",
      format: "select" as const,
      options: [
        { value: "Client", label: "Self" },
        { value: "Third Party", label: "Third Party" },
      ],
    },
    choice(
      "thirdPartyId",
      "Third party",
      thirdParties.data || [],
      "name",
      "thirdpartyname",
      "company_name",
    ),
    field("relativeName", "Relative name"),
    field("relativeContact", "Relative contact"),
    field("relativeRelation", "Relative relation"),
    {
      key: "mlc",
      label: "MLC case",
      format: "select" as const,
      options: [
        { value: "0", label: "No" },
        { value: "1", label: "Yes" },
      ],
    },
    field("mlcNo", "MLC number"),
    field("mlcRemark", "MLC remarks"),
    field("claimId", "Claim number"),
    {
      key: "sms",
      label: "Send admission SMS",
      format: "select" as const,
      options: [
        { value: "false", label: "No" },
        { value: "true", label: "Yes" },
      ],
    },
    ...admissionClinicalFields.map(([key, label]) => field(key, label)),
  ];
  const save = () => {
    if (!patient) throw new Error("Select a registered patient.");
    return admitPatient(
      patient,
      // Required backend admission metadata follows the selected ward master.
      { ...v, rateCategory: v.wardId },
      optionRow(wards.data || [], v.wardId, "ward"),
      optionRow(practitioners.data || [], v.practitionerId, "consultant"),
      v.payee === "Third Party"
        ? optionRow(thirdParties.data || [], v.thirdPartyId, "third party")
        : undefined,
    );
  };
  const after = () => {
    router.replace("/(tabs)/ipd");
  };
  const selectPatient = (p: RecordData) => {
    setPatient(p);
    setMode("search");
    setQuery("");
    setSearch("");
    const tpId = text(p, "third_party_name_id", "third_party_id", "tpid");
    const isThirdParty = Boolean(tpId && tpId !== "0" && tpId !== "undefined");
    const payeeVal =
      isThirdParty || text(p, "whopay") === "Third Party"
        ? "Third Party"
        : "Client";

    setV((current) => ({
      ...current,
      ...Object.fromEntries(admissionClinicalFields.map(([key]) => [key, ""])),
      contact:
        text(p, "mobile_number", "contact_number", "phone", "mobile") ||
        current.contact ||
        "",
      relativeName:
        text(
          p,
          "fathername",
          "emergencycontactname",
          "relative_name",
          "relativename",
        ) ||
        current.relativeName ||
        "",
      relativeContact:
        text(
          p,
          "emergencycontactnumber",
          "relative_contact_number",
          "relativecontact",
        ) ||
        current.relativeContact ||
        "",
      relativeRelation:
        text(p, "relation", "relativerelation", "emergencycontactname") ||
        current.relativeRelation ||
        "",
      payee: payeeVal,
      thirdPartyId: isThirdParty ? tpId : current.thirdPartyId || "",
      practitionerId:
        text(p, "practitioner_id", "doctorid", "doctor_id") ||
        current.practitionerId ||
        "",
      claimId: text(p, "claim_id", "claimid") || "",
      mlc: text(p, "mlc") === "1" ? "1" : "0",
      mlcNo: text(p, "mlc_no", "mlcno") || "",
      mlcRemark: text(p, "mlc_remark", "mlcremark") || "",
    }));
    if (wards.error || !wards.data?.length) void wards.reload();
    if (practitioners.error || !practitioners.data?.length) void practitioners.reload();
    if (thirdParties.error || !thirdParties.data?.length) void thirdParties.reload();
    if (master.error || !master.data) void master.reload();
  };
  if (mode === "create")
    return (
      <PatientRegistration
        onSelected={(p) => {
          setQuery("");
          setSearch("");
          selectPatient(p);
        }}
        onCancel={() => setMode("search")}
        onLookup={(mobile) => {
          setMode("search");
          setQuery(mobile);
          setSearch(mobile);
          setPage(0);
        }}
      />
    );
  return (
    <>
      <Card>
        <View style={s.cardHeaderRow}>
          <Text style={s.cardHeaderTitle}>
            {patient ? "Selected Patient" : "Select registered patient"}
          </Text>
          {!patient ? (
            <Pressable
              style={({ pressed }) => [
                s.addNewPatientBtn,
                pressed && { opacity: 0.8 },
              ]}
              onPress={() => setMode("create")}
              accessibilityRole="button"
              accessibilityLabel="Add new patient"
            >
              <Ionicons name="person-add-outline" size={15} color={c.primary} />
              <Text style={s.addNewPatientBtnText}>Add new patient</Text>
            </Pressable>
          ) : null}
        </View>

        {patient ? (
          <View style={s.selectedPatientCard}>
            <View style={s.selectedAvatar}>
              <Ionicons name="person" size={24} color={c.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.selectedName}>
                {text(patient, "patientname", "patient_name")}
              </Text>
              <Text style={s.selectedMeta}>
                UHID: {text(patient, "uhid")}
                {text(patient, "mobile_number", "contact_number")
                  ? ` • Mob: ${text(patient, "mobile_number", "contact_number")}`
                  : ""}
              </Text>
              <Text style={s.selectedSub}>
                {[
                  text(patient, "gender"),
                  text(patient, "age") ? `${text(patient, "age")} Y` : "",
                  text(patient, "address"),
                ]
                  .filter(Boolean)
                  .join(" • ")}
              </Text>
            </View>
            <Pressable
              style={({ pressed }) => [
                s.changeBtn,
                pressed && { opacity: 0.8 },
              ]}
              onPress={() => {
                setPatient(null);
                setQuery("");
                setSearch("");
              }}
              accessibilityRole="button"
              accessibilityLabel="Change selected patient"
            >
              <Ionicons name="swap-horizontal" size={16} color={c.primary} />
              <Text style={s.changeBtnText}>Change</Text>
            </Pressable>
          </View>
        ) : (
          <View>
            <View style={s.searchInputWrap}>
              <Ionicons name="search-outline" size={20} color={c.muted} />
              <TextInput
                placeholder="Search name, UHID or mobile number..."
                placeholderTextColor="#8A95AC"
                value={query}
                onChangeText={(value) => {
                  setQuery(value);
                  setPage(0);
                  if (!value.trim()) setSearch("");
                }}
                style={s.searchInput}
                autoCorrect={false}
                autoCapitalize="none"
              />
              {query.trim() ? (
                <Pressable
                  onPress={() => {
                    setQuery("");
                    setSearch("");
                  }}
                  hitSlop={8}
                >
                  <Ionicons name="close-circle" size={18} color={c.muted} />
                </Pressable>
              ) : null}
            </View>

            {query.trim() && !showResults && !patients.error ? (
              <View style={s.searchingNotice}>
                <ActivityIndicator size="small" color={c.primary} />
                <Muted>Searching registered patients...</Muted>
              </View>
            ) : null}

            {query.trim() && search === query.trim() && patients.error ? (
              <ErrorNotice message={patients.error} />
            ) : null}

            {showResults && !patientItems.length && !patients.error ? (
              <Text style={s.emptyNotice}>
                No matching patients found. Tap &quot;Add new patient&quot; to register.
              </Text>
            ) : null}

            {patientItems.length > 0 ? (
              <ScrollView
                style={s.resultsContainer}
                contentContainerStyle={s.resultsContent}
                nestedScrollEnabled={true}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={true}
              >
                {patientItems.map((p) => {
                  const pid = text(p, "patientid", "id");
                  const name = text(p, "patientname", "patient_name");
                  const uhid = text(p, "uhid");
                  const mob = text(p, "mobile_number", "contact_number");
                  const gender = text(p, "gender");
                  return (
                    <Pressable
                      key={pid || name + uhid}
                      style={({ pressed }) => [
                        s.resultItem,
                        pressed && { backgroundColor: c.soft },
                      ]}
                      onPress={() => selectPatient(p)}
                      accessibilityRole="button"
                      accessibilityLabel={`Select patient ${name}`}
                    >
                      <View style={s.resultAvatar}>
                        <Ionicons name="person" size={18} color={c.primary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.resultName}>{name}</Text>
                        <Text style={s.resultSub}>
                          UHID: {uhid}
                          {mob ? ` • Mob: ${mob}` : ""}
                          {gender ? ` • ${gender}` : ""}
                        </Text>
                      </View>
                      <Ionicons
                        name="chevron-forward"
                        size={18}
                        color={c.muted}
                      />
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}
          </View>
        )}
      </Card>
      <Card>
        <Label>New IPD admission</Label>
        {!patient ? (
          <Muted>Choose a registered patient first.</Muted>
        ) : null}
        {wards.error || beds.error || practitioners.error || thirdParties.error || master.error ? (
          <View style={{ gap: 8, marginBottom: 12 }}>
            <ErrorNotice
              message={
                wards.error ||
                beds.error ||
                practitioners.error ||
                thirdParties.error ||
                master.error
              }
            />
            <Button
              title="Retry Loading Admission Data"
              secondary
              onPress={() => {
                void wards.reload();
                void beds.reload();
                void practitioners.reload();
                void thirdParties.reload();
                void master.reload();
              }}
            />
          </View>
        ) : null}
        <IpdFormFields
          id="admission"
          title="New admission"
          fields={fields}
          values={v}
          onChange={(n) =>
            setV(n.wardId !== v.wardId ? { ...n, bedId: "" } : n)
          }
          onSubmit={() => action.run(save, after)}
          disabled={
            action.busy ||
            !patient ||
            wards.loading ||
            beds.loading ||
            practitioners.loading ||
            master.loading
          }
        />
        <Button
          title="Review new admission"
          disabled={action.busy || !patient || !!master.error}
          onPress={() =>
            action.prompt(
              "Admit selected patient",
              { patient: text(patient || {}, "patientname"), ...v },
              save,
              after,
            )
          }
        />
        {action.feedback}
      </Card>
    </>
  );
}

const s = StyleSheet.create({
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
    gap: 8,
  },
  cardHeaderTitle: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: c.ink,
    flexShrink: 1,
  },
  addNewPatientBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: c.soft,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: c.line,
  },
  addNewPatientBtnText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.primary,
  },
  searchInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FAFBFE",
    borderWidth: 1.5,
    borderColor: c.line,
    borderRadius: radius.control,
    paddingHorizontal: 14,
    height: 52,
    gap: 10,
    marginTop: 4,
    marginBottom: 6,
  },
  searchInput: {
    flex: 1,
    height: "100%",
    fontFamily: fonts.regular,
    fontSize: 14,
    color: c.ink,
  },
  resultsContainer: {
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: radius.control,
    marginTop: 6,
    maxHeight: 280,
  },
  resultsContent: {
    paddingBottom: 4,
  },
  resultItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  resultAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  resultName: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: c.ink,
  },
  resultSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: c.muted,
    marginTop: 2,
  },
  searchingNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  emptyNotice: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: c.muted,
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  selectedPatientCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.soft,
    borderWidth: 1.5,
    borderColor: c.primary,
    borderRadius: radius.card,
    padding: 14,
    gap: 12,
    marginTop: 4,
  },
  selectedAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.white,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: c.line,
  },
  selectedName: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: c.ink,
  },
  selectedMeta: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.primary,
    marginTop: 2,
  },
  selectedSub: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: c.muted,
    marginTop: 2,
  },
  changeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: c.white,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: c.line,
  },
  changeBtnText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.primary,
  },
});
