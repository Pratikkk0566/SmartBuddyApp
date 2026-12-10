import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  Platform,
  useWindowDimensions,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  Button,
  Empty,
  ErrorNotice,
  Field,
  Heading,
  Loading,
  swal,
} from "../../components/ui";
import { DateField, TaskSelect, TaskSheet } from "../../components/form-controls";
import { MotionPressable, MotionView } from "../../components/motion";
import { useResource } from "../../hooks/useResource";
import { loadIpdBoard, loadWardList } from "../../services/ipd";
import { loadIpdSettings } from "../../services/ipd-admission";
import { useIpdAction } from "../../features/ipd/panel-kit";
import { IpdNotificationSheet } from "../../features/ipd/notification-sheet";
import { request } from "../../core/client";
import { isModuleEnabled } from "../../config/modules";
import { ipdUrl } from "../../config/ipd-api";
import { text, type RecordData } from "../../core/contracts";
import { colors as c, elevation, fonts } from "../../theme";

type BoardFilter =
  | "all"
  | "active"
  | "inactive"
  | "available"
  | "cleaning"
  | "self"
  | "mlc"
  | "tp"
  | "tpCorporate"
  | "discharge"
  | "excess";

type Tone = { background: string; foreground: string };

const emptyBoard: RecordData[] = [];
const summaryColors = {
  excess: "#202A80",
  inhouse: "#A36B45",
  total: "#256DC0",
  available: "#1675A7",
  self: "#465862",
  mlc: "#E93D3D",
  tp: "#4CAE52",
  tpCorporate: "#A228B5",
  discharge: "#B4B92B",
} as const;

function numberValue(row: RecordData, ...keys: string[]) {
  const raw = text(row, ...keys);
  const value = Number(raw);
  return raw && Number.isFinite(value) ? value : 0;
}
function dayToDayNotes(row: RecordData) {
  const nested = row.rmoNotes;
  const nestedNotes = nested && typeof nested === "object" && !Array.isArray(nested)
    ? (nested as RecordData).day_to_day_note_list
    : undefined;
  const directNotes = row.day_to_day_note_list;
  if (Array.isArray(nestedNotes)) return nestedNotes;
  if (Array.isArray(directNotes)) return directNotes;
  return [];
}
function isActiveDayToDayNote(note: unknown) {
  if (!note || typeof note !== "object" || Array.isArray(note)) return false;
  const status = (note as RecordData).status;
  return status === true || status === 1 || status === "1" || status === "true";
}
function dayToDayAlertCount(row: RecordData) {
  // This is the same badge rule as SmartCare web: only active day-to-day
  // notes are counted, and a discharged, non-maintenance admission is hidden.
  if (
    numberValue(row, "active") === 1 &&
    text(row, "discharge_status", "dischargeStatus") === "1" &&
    numberValue(row, "isUnderMaintainance", "isUnderMaintenance") === 0
  ) {
    return 0;
  }
  return dayToDayNotes(row).filter(isActiveDayToDayNote).length;
}
function isActive(row: RecordData) {
  return numberValue(row, "active") === 1;
}
function isMaintenance(row: RecordData) {
  return numberValue(row, "isUnderMaintainance", "isUnderMaintenance") === 1;
}
function isAvailable(row: RecordData) {
  return numberValue(row, "active") === 0 && !isMaintenance(row);
}
function uniqueBoardRows(rows: RecordData[]) {
  const seen = new Set<string>();
  return rows.filter((row, index) => {
    if (!text(row, "wardname", "wardName")) return false;
    const bed = text(row, "bedid", "bedId");
    const key =
      bed ||
      [
        patientId(row),
        text(row, "admissionid", "admissionId"),
        text(row, "wardname", "wardName"),
      ]
        .filter(Boolean)
        .join(":") ||
      "row:" + index;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function isDischarge(row: RecordData) {
  return isActive(row) && text(row, "discharge_status", "dischargeStatus") === "1";
}
function isSelf(row: RecordData) {
  return (
    isActive(row) &&
    text(row, "ismlc") === "0" &&
    text(row, "isprivatetp") === "0" &&
    text(row, "discharge_status", "dischargeStatus") === "0" &&
    text(row, "whopay").toLowerCase() === "self" &&
    !isMaintenance(row)
  );
}
function isThirdParty(row: RecordData) {
  return (
    isActive(row) &&
    text(row, "ismlc") === "0" &&
    text(row, "isprivatetp") === "0" &&
    text(row, "discharge_status", "dischargeStatus") === "0" &&
    text(row, "whopay").toLowerCase() === "third party" &&
    !isMaintenance(row)
  );
}
function isCorporateThirdParty(row: RecordData) {
  return (
    isActive(row) &&
    text(row, "isprivatetp") === "1" &&
    text(row, "whopay").toLowerCase() === "third party" &&
    text(row, "discharge_status", "dischargeStatus") === "0" &&
    !isMaintenance(row)
  );
}
function admissionDateOnly(value: string) {
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (iso) return iso[1] + "-" + iso[2] + "-" + iso[3];
  const dmy = /(\d{2})[-/](\d{2})[-/](\d{4})/.exec(value);
  return dmy ? dmy[3] + "-" + dmy[2] + "-" + dmy[1] : "";
}
function patientName(row: RecordData) {
  return text(row, "patient_name", "patientname", "patientName", "name") || "Patient";
}
function patientId(row: RecordData) {
  return text(row, "clientid", "patientid", "patientId", "clientId");
}
function cleanDisplay(value: string) {
  return value.split(String.fromCharCode(0xfffd)).join("").split(String.fromCharCode(0xb7)).join(" / ").trim();
}
function openPatient(row: RecordData, section?: string) {
  const id = patientId(row);
  if (!id) return;
  router.push({
    pathname: "/patient/[id]",
    params: {
      id,
      admissionId: text(row, "admissionid", "admissionId"),
      admissionDate: text(row, "admissiondate", "admissionDate"),
      ...(section ? { section } : {}),
    },
  });
}
function bedTone(row: RecordData): Tone {
  if (isAvailable(row)) return { background: "#1675A7", foreground: "white" };
  if (isMaintenance(row)) return { background: "#B68A32", foreground: "white" };
  if (text(row, "ismlc") === "1") return { background: "#E93D3D", foreground: "white" };
  if (isCorporateThirdParty(row)) return { background: "#A228B5", foreground: "white" };
  if (isThirdParty(row)) return { background: "#4CAE52", foreground: "white" };
  if (isDischarge(row)) return { background: "#B4B92B", foreground: "white" };
  return { background: "#465862", foreground: "white" };
}
function statusLabel(row: RecordData) {
  if (isMaintenance(row)) return "Cleaning pending";
  if (isAvailable(row)) return "Available bed";
  if (isDischarge(row)) return "Discharge pending";
  if (text(row, "ismlc") === "1") return "MLC";
  if (isCorporateThirdParty(row)) return "TP corporate";
  if (isThirdParty(row)) return "Third party";
  return "Inhouse patient";
}
function matchesFilter(row: RecordData, filter: BoardFilter, excessLimit = 0) {
  switch (filter) {
    case "active":
      return isActive(row);
    case "inactive":
      return !isActive(row);
    case "available":
      return isAvailable(row);
    case "cleaning":
      return isMaintenance(row);
    case "self":
      return isSelf(row);
    case "mlc":
      return isActive(row) && text(row, "ismlc") === "1" && !isMaintenance(row);
    case "tp":
      return isThirdParty(row);
    case "tpCorporate":
      return isCorporateThirdParty(row);
    case "discharge":
      return isDischarge(row);
    case "excess":
      return numberValue(row, "patientBalance", "patient_balance") > excessLimit;
    default:
      return true;
  }
}
function SummaryTile({
  title,
  value,
  color,
  selected,
  onPress,
  width,
  icon,
}: {
  title: string;
  value: number;
  color: string;
  selected: boolean;
  onPress: () => void;
  width: number;
  icon: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title + ": " + value}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        s.summaryTile,
        { width, opacity: pressed ? 0.78 : 1 },
        selected && { borderColor: color, borderWidth: 2, backgroundColor: c.soft },
      ]}
    >
      <View style={[s.summaryIcon, { backgroundColor: color + "18" }]}>
        <Ionicons name={icon} size={17} color={color} />
      </View>
      <View style={s.summaryTextWrap}>
        <Text style={s.summaryTitle} numberOfLines={2}>{title}</Text>
        <Text style={[s.summaryValue, { color }]}>{value}</Text>
      </View>
    </Pressable>
  );
}function ActionIcon({
  icon,
  label,
  onPress,
  count,
  color = c.primary,
  backgroundColor = c.soft,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  count?: number;
  color?: string;
  backgroundColor?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={(event) => {
        event.stopPropagation();
        onPress();
      }}
      style={({ pressed }) => [
        s.actionIcon,
        { backgroundColor },
        pressed && { opacity: 0.65 },
      ]}
    >
      <Ionicons name={icon} size={17} color={color} />
      {count ? (
        <View style={s.alertCount}>
          <Text style={s.alertCountText}>{count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}
function DetailRow({
  icon,
  children,
}: React.PropsWithChildren<{ icon: keyof typeof Ionicons.glyphMap }>) {
  return (
    <View style={s.detailRow}>
      <Ionicons name={icon} size={15} color={c.muted} />
      <Text style={s.detailText} numberOfLines={1}>{children}</Text>
    </View>
  );
}export default function Ipd() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [ward, setWard] = useState("");
  const [filter, setFilter] = useState<BoardFilter>("all");
  const [admissionDate, setAdmissionDate] = useState("");
  const [category, setCategory] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [notificationPatient, setNotificationPatient] = useState<RecordData | null>(null);
  const listRef = useRef<FlatList<RecordData>>(null);
  const { width: viewportWidth } = useWindowDimensions();
  const layoutWidth = Math.min(viewportWidth, 940);
  const contentWidth = Math.max(0, layoutWidth - 32);
  const cardColumns = viewportWidth >= 1100 ? 3 : viewportWidth >= 680 ? 2 : 1;
  const cardWidth = (contentWidth - 12 * (cardColumns - 1)) / cardColumns;
  const summaryWidth = viewportWidth >= 1100 ? 172 : 144;
  useFocusEffect(
    useCallback(() => {
      const timer = setTimeout(() => {
        listRef.current?.scrollToOffset({ offset: 0, animated: false });
      }, 120);
      return () => clearTimeout(timer);
    }, []),
  );
  const wardResource = useResource(loadWardList);
  const settingsResource = useResource(loadIpdSettings);
  const selectedWard = wardResource.data?.find(
    (row) => text(row, "wardname", "name") === ward,
  );
  const wardId = selectedWard ? text(selectedWard, "id", "wardid") : "";
  const resource = useResource(
    useCallback(
      async () => ({
        search,
        ward,
        items: await loadIpdBoard(wardId, search),
      }),
      [search, ward, wardId],
    ),
  );
  const summaryResource = useResource(
    useCallback(
      async () => ({
        ward,
        items: await loadIpdBoard(wardId, ""),
      }),
      [ward, wardId],
    ),
  );
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 350);
    return () => clearTimeout(timer);
  }, [query]);

  const current =
    resource.data?.search === search &&
    resource.data?.ward === ward;
  const summaryCurrent = summaryResource.data?.ward === ward;
  const data = current
    ? uniqueBoardRows(resource.data?.items || emptyBoard)
    : emptyBoard;
  const summaryData = summaryCurrent
    ? uniqueBoardRows(summaryResource.data?.items || emptyBoard)
    : emptyBoard;
  const excessLimit = numberValue(
    settingsResource.data?.clinic || {},
    "excessLimit",
    "excess_limit",
  );
  const loading = !current || resource.loading || !summaryCurrent || summaryResource.loading;
  const error = resource.error || summaryResource.error || wardResource.error;
  const reload = async () => {
    await Promise.all([
      resource.reload(),
      summaryResource.reload(),
      wardResource.reload(),
    ]);
  };
  const action = useIpdAction();
  const wardOptions = useMemo(() => {
    const names = Array.from(
      new Set(
        (wardResource.data || [])
          .map((row) => text(row, "wardname", "name"))
          .filter(Boolean),
      ),
    );
    return [
      { value: "", label: "All Ward" },
      ...names.map((name) => ({ value: name, label: name })),
    ];
  }, [wardResource.data]);
  const statusOptions = [
    { value: "all", label: "All beds" },
    { value: "active", label: "Active" },
    { value: "inactive", label: "Inactive" },
    { value: "available", label: "Available" },
    { value: "cleaning", label: "Cleaning" },
    { value: "self", label: "Self" },
    { value: "mlc", label: "MLC" },
    { value: "tp", label: "TP" },
    { value: "tpCorporate", label: "TP Corporate" },
    { value: "discharge", label: "To be discharged" },
    { value: "excess", label: "Excess amount" },
  ];
  const categoryOptions = [
    { value: "", label: "Category" },
    { value: "0", label: "Format 1" },
    { value: "1", label: "Free Cases" },
  ];
  const stats = useMemo(() => {
    const rows = summaryData || [];
    const self = rows.filter((row) => matchesFilter(row, "self", excessLimit)).length;
    const mlc = rows.filter((row) => matchesFilter(row, "mlc", excessLimit)).length;
    const tp = rows.filter((row) => matchesFilter(row, "tp", excessLimit)).length;
    const tpCorporate = rows.filter((row) => matchesFilter(row, "tpCorporate", excessLimit)).length;
    const discharge = rows.filter((row) => matchesFilter(row, "discharge", excessLimit)).length;
    return {
      excess: rows.filter((row) => matchesFilter(row, "excess", excessLimit)).length,
      inhouse: self + mlc + tp + tpCorporate + discharge,
      total: rows.length,
      available: rows.filter((row) => matchesFilter(row, "available", excessLimit)).length,
      self,
      mlc,
      tp,
      tpCorporate,
      discharge,
    };
  }, [summaryData, excessLimit]);
  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return (data || []).filter((row) => {
      const searchable = [
        patientName(row),
        patientId(row),
        text(
          row,
          "uhid",
          "bedname",
          "wardname",
          "practitioner_name",
          "admissionid",
          "ipdseqno",
          "ipdabrivationid",
        ),
      ]
        .join(" ")
        .toLowerCase();
      const rowCategory = text(row, "dummy", "category", "format");
      return (
        (!normalizedQuery || searchable.includes(normalizedQuery)) &&
        (!ward || text(row, "wardname", "name") === ward) &&
        (!admissionDate ||
          admissionDateOnly(text(row, "admissiondate", "admissionDate")) === admissionDate) &&
        (!category || rowCategory === category) &&
        matchesFilter(row, filter, excessLimit)
      );
    });
  }, [data, query, ward, admissionDate, category, filter, excessLimit]);

  const clearFilters = () => {
    setQuery("");
    setSearch("");
    setWard("");
    setFilter("all");
    setAdmissionDate("");
    setCategory("");
  };

  return (
    <View style={s.screen}>
      <FlatList
        ref={listRef}
        data={filtered}
        keyExtractor={(item, index) =>
          [
            text(item, "bedid", "bedId"),
            text(item, "admissionid", "admissionId"),
            patientId(item),
          ]
            .filter(Boolean)
            .join("-") || String(index)
        }
        contentContainerStyle={s.content}
        refreshing={loading}
        onRefresh={reload}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentInsetAdjustmentBehavior="never"
        bounces={false}
        overScrollMode="never"
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <MotionView>
            <Heading
              title="Bed overview"
              // subtitle="Live inpatient beds, admissions and daily care"
              // eyebrow="PATIENT CARE"
            />
            <View style={s.topActionsBar}>
              {isModuleEnabled("discharge") ? (
                <View style={{ flex: 1 }}>
                  <Button
                    title="Discharges"
                    secondary
                    icon="log-out-outline"
                    onPress={() => router.push("/ipd/discharge")}
                  />
                </View>
              ) : null}
              <View style={{ flex: 1 }}>
                <Button
                  title="New admission"
                  icon="add-outline"
                  onPress={() => router.push("/ipd/admit")}
                />
              </View>
            </View>
            <View style={s.headerRow}>
              {/* <Text style={s.sectionTitle}>Current occupancy</Text> */}
            </View>
            <ScrollView
              style={s.overviewScroller}
              horizontal
              contentContainerStyle={s.summaryRow}
              showsHorizontalScrollIndicator={false}
            >
              {[
                ["Excess Amount", stats.excess, summaryColors.excess, "excess", "alert-circle-outline"],
                ["Inhouse Patients", stats.inhouse, summaryColors.inhouse, "active", "people-outline"],
                ["Total Bed", stats.total, summaryColors.total, "all", "grid-outline"],
                ["Available", stats.available, summaryColors.available, "available", "bed-outline"],
                ["Self", stats.self, summaryColors.self, "self", "person-outline"],
                ["MLC", stats.mlc, summaryColors.mlc, "mlc", "medical-outline"],
                ["TP", stats.tp, summaryColors.tp, "tp", "briefcase-outline"],
                ["TP Corporate", stats.tpCorporate, summaryColors.tpCorporate, "tpCorporate", "business-outline"],
                ["To be Discharged", stats.discharge, summaryColors.discharge, "discharge", "log-out-outline"],
              ].map(([title, value, color, nextFilter, icon]) => (
                <SummaryTile
                  key={String(title)}
                  title={String(title)}
                  value={value as number}
                  color={color as string}
                  width={summaryWidth}
                  icon={icon as keyof typeof Ionicons.glyphMap}
                  selected={filter === nextFilter}
                  onPress={() => setFilter(nextFilter as BoardFilter)}
                />
              ))}
            </ScrollView>
            {action.feedback}
            <View style={s.searchFilterRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Field
                  label="Search patient"
                  placeholder="Patient, UHID or Practitioner"
                  icon="search-outline"
                  value={query}
                  onChangeText={setQuery}
                />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open IPD filters"
                onPress={() => setFiltersOpen(true)}
                style={({ pressed }) => [
                  s.filterIconButton,
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Ionicons name="options-outline" size={20} color={c.primary} />
              </Pressable>
            </View>
            <TaskSheet
              title="IPD filters"
              visible={filtersOpen}
              onClose={() => setFiltersOpen(false)}
            >
              <View style={s.filterCard}>
                <Text style={s.filterTitle}>Narrow the IPD board</Text>
                <Text style={s.filterHint}>
                  Choose a date, ward, status or category, then apply filters.
                </Text>
                <DateField
                  label="Search by admission date"
                  value={admissionDate}
                  onChange={setAdmissionDate}
                />
                <TaskSelect
                  label="Ward"
                  value={ward}
                  options={wardOptions}
                  onChange={setWard}
                  disabled={wardResource.loading}
                />
                <TaskSelect
                  label="Status"
                  value={filter}
                  options={statusOptions}
                  onChange={(value) => setFilter((value || "all") as BoardFilter)}
                />
                <TaskSelect
                  label="Category"
                  value={category}
                  options={categoryOptions}
                  onChange={setCategory}
                />
                <Button
                  title="Apply filters"
                  onPress={() => setFiltersOpen(false)}
                />
                <Button
                  title="Clear filters"
                  secondary
                  icon="close-circle-outline"
                  onPress={() => {
                    clearFilters();
                    setFiltersOpen(false);
                  }}
                />
              </View>
            </TaskSheet>
            <View style={s.resultRow}>
              <Text style={s.resultTitle}>
                {filter === "all" || !filter
                  ? "All beds and patients"
                  : statusOptions.find((option) => option.value === filter)?.label}
              </Text>
              <Text style={s.resultCount}>
                {filtered.length} {filtered.length === 1 ? "record" : "records"}
              </Text>
            </View>
            <ErrorNotice message={error} />
            {error ? <Button title="Retry" onPress={reload} secondary /> : null}
          </MotionView>
        }
        ListEmptyComponent={
          loading ? (
            <Loading />
          ) : error ? undefined : (
            <Empty
              title={query.trim() || admissionDate ? "No matching records" : "No IPD beds found"}
              description={
                query.trim() || admissionDate
                  ? "Try another patient, date, ward or filter."
                  : "Refresh to load the current IPD dashboard."
              }
              icon="bed-outline"
            />
          )
        }
        renderItem={({ item }) => {
          const tone = bedTone(item);
          const active = isActive(item);
          const name = cleanDisplay(patientName(item));
          const age = cleanDisplay(text(item, "childAge", "age")) || "Age unavailable";
          const gender = cleanDisplay(text(item, "gender"));
          const admission = cleanDisplay(text(item, "admissiondate", "admissionDate"));
          const doctor = cleanDisplay(text(item, "practitioner_name", "practitionerName")) || "Consultant unavailable";
          const ipdNumber = cleanDisplay(text(item, "ipdabrivationid", "ipdseqno", "admissionid", "admissionId"));
          const status = statusLabel(item);
          if (!active) {
            return (
              <View style={[s.bedCard, { width: cardWidth, backgroundColor: tone.background, marginBottom: 14 }]}>
                <Text style={[s.bedHeader, { color: tone.foreground }]}>
                  {text(item, "wardname", "name") || "Ward"} | {text(item, "bedname", "bedName") || "Bed"}
                </Text>
                <Ionicons name="bed-outline" size={29} color="white" style={s.availableIcon} />
                <Text style={[s.availableText, { color: tone.foreground }]}>
                  {isMaintenance(item) ? "CLEANING PENDING" : "AVAILABLE BED"}
                </Text>
                {isMaintenance(item) ? (
                  <Button
                    title="Mark cleaning complete"
                    secondary
                    onPress={() => {
                      const bedName = cleanDisplay(text(item, "bedname", "bedName")) || "Bed";
                      const wardName = cleanDisplay(text(item, "wardname", "name")) || "Ward";
                      swal.confirm({
                        title: "Confirm Bed Cleaning?",
                        text: `Confirm that ${bedName} (${wardName}) is sanitized and ready for admission?`,
                        confirmButtonText: "Yes, Mark Clean",
                        cancelButtonText: "Cancel",
                        onConfirm: async () => {
                          try {
                            await request(
                              ipdUrl(
                                "UNDERCLEANINGSTATUSUPDATE",
                                text(item, "bedid"),
                              ),
                            );
                            swal.success("Bed Cleaned", `${bedName} is now marked clean and available.`);
                            await reload();
                          } catch (err) {
                            const msg = err instanceof Error ? err.message : "Could not update bed cleaning status.";
                            swal.error("Update Failed", msg);
                          }
                        },
                      });
                    }}
                  />
                ) : (
                  <Button
                    title="Admit patient"
                    secondary
                    onPress={() =>
                      router.push({
                        pathname: "/ipd/admit",
                        params: {
                          wardId: text(item, "wardid", "wardId"),
                          bedId: text(item, "bedid", "bedId"),
                        },
                      })
                    }
                  />
                )}
              </View>
            );
          }
          return (
            <MotionPressable
              containerStyle={{ width: cardWidth, marginBottom: 14 }}
              // React Native Web renders role="button" as a <button>. The
              // card contains action buttons, so keeping the outer card as a
              // non-button on web avoids invalid nested <button> markup while
              // preserving native accessibility semantics.
              accessibilityRole={Platform.OS === "web" ? undefined : "button"}
              accessibilityLabel={"View patient " + name}
              onPress={() => openPatient(item)}
              style={({ pressed }) => [
                s.bedCard,
                s.patientCard,
                { borderLeftColor: tone.background },
                pressed && { opacity: 0.9, transform: [{ scale: 0.99 }] },
              ]}
            >
              <View style={s.patientHeader}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.bedHeader} numberOfLines={1}>
                    {cleanDisplay(text(item, "wardname", "name")) || "Ward"} / {cleanDisplay(text(item, "bedname", "bedName")) || "Bed"}
                  </Text>
                  <Text style={s.cardSubline} numberOfLines={1}>
                    IPD {ipdNumber || "number unavailable"}
                  </Text>
                </View>
                <View style={[s.statusPill, { backgroundColor: tone.background }]}>
                  <Text style={s.statusPillText}>{status}</Text>
                </View>
              </View>
              <View style={s.detailList}>
                <DetailRow icon="person-outline">{name}</DetailRow>
                <DetailRow icon="accessibility-outline">
                  {age}{gender ? " / " + gender : ""} / {cleanDisplay(text(item, "whopay")) || "Self"}
                </DetailRow>
                <DetailRow icon="calendar-outline">
                  {admission || "Admission date unavailable"}
                </DetailRow>
                <DetailRow icon="medical-outline">{doctor}</DetailRow>
                {cleanDisplay(text(item, "uhid")) ? (
                  <DetailRow icon="card-outline">UHID {cleanDisplay(text(item, "uhid"))}</DetailRow>
                ) : null}
              </View>
              <View style={s.actionRow}>
                <ActionIcon
                  icon="notifications-outline"
                  label="Open patient notifications"
                  count={dayToDayAlertCount(item)}
                  onPress={() => setNotificationPatient(item)}
                />
                <ActionIcon
                  icon="heart-outline"
                  label="Open patient vitals"
                  onPress={() => openPatient(item, "vitals")}
                />
                <ActionIcon
                  icon="water-outline"
                  label="Open intake and output"
                  onPress={() => openPatient(item, "intake")}
                />
                <ActionIcon
                  icon="document-text-outline"
                  label="Open patient notes"
                  onPress={() => openPatient(item, "notes")}
                />
                {/* <ActionIcon
                  icon="log-out-outline"
                  label="Open patient discharge"
                  onPress={() => openPatient(item, "discharge")}
                /> */}
              </View>
            </MotionPressable>
          );
        }}
      />
      <IpdNotificationSheet
        patient={notificationPatient}
        visible={!!notificationPatient}
        onClose={() => setNotificationPatient(null)}
      />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.background },
  content: {
    flexGrow: 1,
    padding: 16,
    maxWidth: 940,
    width: "100%",
    alignSelf: "center",
  },
  topActionsBar: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 10,
  },
  sectionTitle: { color: c.ink, fontFamily: fonts.semibold, fontSize: 16 },
  summaryRow: { flexDirection: "row", gap: 10, paddingBottom: 16, paddingRight: 16 },
  overviewScroller: { marginBottom: 4 },
  columnWrapper: { gap: 12 },
  searchFilterRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
    marginBottom: 8,
  },
  filterIconButton: {
    width: 48,
    height: 48,
    marginBottom: 14,
    borderRadius: 14,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: c.line,
  },
  summaryTile: {
    width: 120,
    minHeight: 70,
    borderRadius: 16,
    paddingHorizontal: 11,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
    ...elevation,
  },
  summaryIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  summaryTextWrap: { flex: 1, minWidth: 0 },
  summarySelected: { borderWidth: 2, borderColor: "white" },
  summaryTitle: {
    color: c.muted,
    fontFamily: fonts.medium,
    fontSize: 10,
    lineHeight: 13,
  },
  summaryValue: {
    fontFamily: fonts.bold,
    fontSize: 19,
    marginTop: 2,
  },
  filterTitle: { color: c.ink, fontFamily: fonts.semibold, fontSize: 14 },
  filterHint: { color: c.muted, fontFamily: fonts.regular, fontSize: 10, marginTop: 2 },
  filterCard: {
    backgroundColor: c.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.line,
    padding: 14,
    marginBottom: 14,
    ...elevation,
  },
  resultRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 15,
    gap: 10,
  },
  resultTitle: { fontFamily: fonts.semibold, color: c.ink, fontSize: 14, flex: 1 },
  resultCount: { fontFamily: fonts.regular, color: c.muted, fontSize: 11 },
  bedCard: {
    padding: 16,
    borderRadius: 18,
    minHeight: 190,
    ...elevation,
  },
  patientCard: {
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
    borderLeftWidth: 5,
  },
  patientHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  bedHeader: {
    fontFamily: fonts.semibold,
    color: c.ink,
    fontSize: 13,
    textTransform: "uppercase",
    marginBottom: 3,
  },
  cardSubline: { color: c.muted, fontFamily: fonts.regular, fontSize: 10 },
  statusPill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 5, maxWidth: 110 },
  statusPillText: { color: "white", fontFamily: fonts.semibold, fontSize: 9, textTransform: "uppercase", textAlign: "center" },
  detailList: { gap: 7, paddingTop: 12 },
  detailRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  detailText: { color: c.ink, fontFamily: fonts.regular, fontSize: 11, flex: 1 },
  cardName: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    textTransform: "uppercase",
    marginTop: 4,
    marginBottom: 3,
  },
  cardLine: {
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 18,
    textTransform: "uppercase",
  },
  availableIcon: { alignSelf: "center", marginTop: 14 },
  availableText: {
    fontFamily: fonts.semibold,
    textAlign: "center",
    fontSize: 12,
    marginVertical: 13,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: c.line,
    marginTop: 14,
    paddingTop: 12,
  },
  actionIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  alertCount: {
    position: "absolute",
    right: -5,
    top: -7,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: "#E93D55",
    alignItems: "center",
    justifyContent: "center",
  },
  alertCountText: { color: "white", fontSize: 9, fontFamily: fonts.bold },
});
