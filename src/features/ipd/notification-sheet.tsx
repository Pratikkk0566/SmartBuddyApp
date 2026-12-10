import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Empty, ErrorNotice, Field, Muted, swal } from "../../components/ui";
import { TaskSheet } from "../../components/form-controls";
import { loadPatientRecords } from "../../services/data";
import {
  ipdSession,
  loadDepartmentList,
  loadPatientIpdList,
  markDose,
  stopPrescription,
} from "../../services/ipd";
import { loadInvestigationLetterhead, loadInvestigationPrintData } from "../../services/ipd-orders";
import { investigationReportHtml, commonPrintHeaderHtml } from "./report-model";
import { printIpdReport } from "./reports";
import { record, text, type RecordData } from "../../core/contracts";
import { colors as c, fonts } from "../../theme";

type NotificationTab = "prescription" | "nursing" | "investigation" | "notes";

const tabs: { key: NotificationTab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: "prescription", label: "Prescription", icon: "medkit-outline" },
  { key: "nursing", label: "Nursing Care", icon: "heart-outline" },
  { key: "investigation", label: "Investigation", icon: "flask-outline" },
  { key: "notes", label: "Doctors Notes", icon: "create-outline" },
];

function activeNote(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const status = (value as RecordData).status;
  return status === true || status === 1 || status === "1" || status === "true";
}

function doseGiven(value: RecordData) {
  const flag = value.flag;
  return flag === true || flag === 1 || flag === "1" || flag === "true" || activeNote(value);
}

function formatDate(value: unknown) {
  const raw = String(value ?? "").trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(raw);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]} ${iso[4]}:${iso[5]}`;
  const dmy = /^(\d{2})[-/]?(\d{2})[-/]?(\d{4})/.exec(raw);
  if (dmy) return `${dmy[1]}/${dmy[2]}/${dmy[3]}`;
  return raw || "Date unavailable";
}

function investigationStatus(item: RecordData) {
  return text(item, "cancle_investigation_status", "cancel_investigation_status") === "1"
    ? { label: "Deleted", color: "#B42318", background: "#FEE4E2" }
    : { label: "Active", color: "#047857", background: "#D1FAE5" };
}

function displayName(item: RecordData, tab: NotificationTab) {
  if (tab === "investigation") return text(item, "test_name", "testName", "investigationName") || "Investigation";
  if (tab === "prescription") return text(item, "priscriptiontimeName", "prescriptionTimeName", "medicineName", "medicine_name", "medicine", "name") || "Prescription";
  if (tab === "nursing") return text(item, "taskname", "taskName", "name", "category") || "Nursing care";
  return text(item, "notes", "note") || "Day-to-day note";
}

function itemDate(item: RecordData) {
  return formatDate(
    item.request_date || item.requestDate || item.date || item.createdDate || item.created_date || item.lastmodified,
  );
}

function matchesDepartment(item: RecordData, targetDept: string) {
  if (!targetDept || !targetDept.trim()) return true;
  const dept = text(
    item,
    "userDepartmentName",
    "departmentName",
    "department_name",
    "department",
  ).trim().toLowerCase();
  return dept === targetDept.trim().toLowerCase();
}

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

export function IpdNotificationSheet({
  patient,
  visible,
  onClose,
}: {
  patient: RecordData | null;
  visible: boolean;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const topPad = Math.max(
    insets.top,
    Platform.OS === "ios" ? 54 : (StatusBar.currentHeight || 24),
  );
  const [tab, setTab] = useState<NotificationTab>("prescription");
  const [lists, setLists] = useState<Record<NotificationTab, RecordData[]>>({
    prescription: [],
    nursing: [],
    investigation: [],
    notes: [],
  });
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [printing, setPrinting] = useState("");
  const [remarkByPrescription, setRemarkByPrescription] = useState<Record<string, string>>({});
  const [actionKey, setActionKey] = useState("");
  // Department filter for Doctor's Notes tab
  const [notesDeptFilter, setNotesDeptFilter] = useState("");
  const [departmentList, setDepartmentList] = useState<RecordData[]>([]);
  const [deptSheetOpen, setDeptSheetOpen] = useState(false);
  const [deptSearch, setDeptSearch] = useState("");

  // Load departments dynamically from /smartcaremain/otbooking/departmentList
  useEffect(() => {
    if (!visible) return;
    let active = true;
    loadDepartmentList()
      .then((data) => {
        if (active && Array.isArray(data)) {
          setDepartmentList(data);
        }
      })
      .catch(() => {
        // Silently fallback to departments from notes
      });
    return () => {
      active = false;
    };
  }, [visible]);

  const load = useCallback(async (target: NotificationTab, refresh = false, deptFilter = "") => {
    if (!patient) return;
    setError("");
    if (refresh) setRefreshing(true);
    else setLoading(true);
    try {
      const data = target === "notes"
        ? await loadPatientRecords("notes", patient, { userDepartmentName: deptFilter })
        : await loadPatientIpdList(
            target === "prescription"
              ? "GETIPDPATIENTNOTIFICATONDATA"
              : target === "nursing"
                ? "GETIPDPATIENTNURSINGDATA"
                : "GETIPDPATIENTINVESTIGATIONDATA",
            patient,
          );
      setLists((current) => ({ ...current, [target]: data }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load notifications.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [patient]);

  useEffect(() => {
    if (!visible || !patient) return;
    const timer = setTimeout(() => {
      void load(tab, false, tab === "notes" ? notesDeptFilter : "");
      // The web modal shows the Day-to-Day badge even while another tab is
      // active, so preload its list when the notification sheet opens.
      if (tab !== "notes") void load("notes", false, notesDeptFilter);
    }, 0);
    return () => clearTimeout(timer);
  }, [visible, patient, tab, load, notesDeptFilter]);

  // Re-fetch notes when department filter changes
  useEffect(() => {
    if (!visible || !patient || tab !== "notes") return;
    const timer = setTimeout(() => {
      void load("notes", false, notesDeptFilter);
    }, 0);
    return () => clearTimeout(timer);
  }, [notesDeptFilter, visible, patient, tab, load]);

  const filteredNotes = useMemo(() => {
    if (!notesDeptFilter) return lists.notes;
    return lists.notes.filter((item) =>
      matchesDepartment(record(item), notesDeptFilter),
    );
  }, [lists.notes, notesDeptFilter]);

  const current = tab === "notes" ? filteredNotes : lists[tab];
  const notesCount = useMemo(
    () => filteredNotes.filter(activeNote).length,
    [filteredNotes],
  );

  // Dynamic department options from /smartcaremain/otbooking/departmentList API + any from notes
  const notesDeptOptions = useMemo(() => {
    const map = new Map<string, string>();
    departmentList.forEach((item) => {
      const row = record(item);
      const name =
        text(row, "departmentName", "department_name", "name", "deptName") ||
        (typeof item === "string" ? item : "");
      if (name && name.trim()) {
        map.set(name.trim().toLowerCase(), name.trim());
      }
    });

    lists.notes.forEach((item) => {
      const name = text(record(item), "userDepartmentName");
      if (name && name.trim()) {
        const key = name.trim().toLowerCase();
        if (!map.has(key)) {
          map.set(key, name.trim());
        }
      }
    });

    return Array.from(map.values()).map((d) => ({ value: d, label: d }));
  }, [departmentList, lists.notes]);

  const filteredDeptOptions = useMemo(() => {
    const q = deptSearch.trim().toLowerCase();
    return notesDeptOptions.filter(
      (opt) => !q || opt.label.toLowerCase().includes(q)
    );
  }, [notesDeptOptions, deptSearch]);

  const printInvestigation = async (item: RecordData) => {
    const id = text(item, "id", "investigation_id", "request_id") || displayName(item, "investigation");
    setPrinting(id);
    try {
      const [report, letterhead] = await Promise.all([
        loadInvestigationPrintData(patient || {}, item),
        loadInvestigationLetterhead(),
      ]);
      await printIpdReport(
        investigationReportHtml(patient || {}, report, letterhead, ipdSession().userId),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to print investigation report.");
    } finally {
      setPrinting("");
    }
  };

  const printNotes = async () => {
    const notesToPrint = filteredNotes;
    if (!notesToPrint.length) {
      setError(
        notesDeptFilter
          ? "No notes to print for " + notesDeptFilter + "."
          : "No notes to print.",
      );
      return;
    }
    setPrinting("notes");
    try {
      // Fetch the same dynamic hospital letterhead used across all IPD prints
      const letterhead = await loadInvestigationLetterhead();
      const patientName = text(patient || {}, "patient_name", "patientname", "name") || "Patient";
      const patientUhid = text(patient || {}, "uhid", "UHID") || "";
      const admDate = text(patient || {}, "admissiondate", "admissionDate") || "";
      const doctor = text(patient || {}, "practitioner_name", "practitionerName") || "";
      const ward = text(patient || {}, "wardname", "wardName") || "";
      const bed = text(patient || {}, "bedname", "bedName") || "";

      const tableRows = notesToPrint.map((rawItem) => {
        const item = record(rawItem);
        const noteText = text(item, "notes", "note") || "";
        const date = formatDate(item.date || item.request_date || item.createdDate);
        const userName = text(item, "userName") || text(item, "createdByUserId", "createdBy") || "Staff";
        const dept = text(item, "userDepartmentName") || "";
        const day = item.day != null ? `Day ${item.day}` : "";
        const statusVal = activeNote(item) ? "Active" : "Read";
        return `
          <tr>
            <td>${escapeHtml(day)}</td>
            <td class="note-text">${escapeHtml(noteText)}</td>
            <td>${escapeHtml(date)}</td>
            <td>${escapeHtml(userName)}${dept ? `<br/><span class="dept">${escapeHtml(dept)}</span>` : ""}</td>
            <td><span class="badge badge-${statusVal.toLowerCase()}">${escapeHtml(statusVal)}</span></td>
          </tr>`;
      }).join("");

      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Doctor's Notes – ${escapeHtml(patientName)}</title>` +
        `<style>` +
        // Same base styles as commonPrintHeaderHtml / ipdReportHtml
        `@page{size:A4;margin:18mm}` +
        `body{font-family:Arial,sans-serif;font-size:11px;color:#172343}` +
        `.header{border-bottom:2px solid #252b88;padding-bottom:8px;margin-bottom:14px}` +
        `.hospital{font-size:19px;font-weight:700}` +
        `.subtitle{font-size:13px;font-weight:600;color:#34436a;margin-top:3px}` +
        `.contact{font-size:10px;color:#586684;margin-top:3px}` +
        // Patient info block
        `.patient-block{background:#f6f8fc;border:1px solid #dde3ec;border-radius:6px;padding:10px 14px;margin-bottom:16px;display:flex;flex-wrap:wrap;gap:6px 24px}` +
        `.patient-block .pf{font-size:10px;color:#586684}` +
        `.patient-block .pv{font-size:11px;font-weight:600;color:#172343}` +
        // Report title
        `h1{color:#252b88;font-size:15px;margin:14px 0 4px}` +
        `.report-meta{font-size:10px;color:#586684;margin-bottom:10px}` +
        // Table
        `table{width:100%;border-collapse:collapse;margin-top:4px}` +
        `th{background:#f3f6fa;text-align:left;padding:7px 10px;font-size:10px;font-weight:700;border-bottom:2px solid #dde3ec;color:#34436a}` +
        `td{padding:7px 10px;border-bottom:1px solid #eef1f6;vertical-align:top;font-size:11px}` +
        `tr:last-child td{border-bottom:none}` +
        `.note-text{white-space:pre-wrap;word-break:break-word}` +
        `.dept{color:#5a7a9e;font-size:10px}` +
        `.badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:10px;font-weight:600}` +
        `.badge-active{background:#d1fae5;color:#047857}` +
        `.badge-read{background:#f1f5f9;color:#64748b}` +
        `</style></head><body>` +
        // Dynamic hospital letterhead — same function used by every other IPD report
        commonPrintHeaderHtml(letterhead, patient || {}) +
        // Patient info summary
        `<div class="patient-block">` +
        `<div><div class="pf">Patient</div><div class="pv">${escapeHtml(patientName)}</div></div>` +
        (patientUhid ? `<div><div class="pf">UHID</div><div class="pv">${escapeHtml(patientUhid)}</div></div>` : "") +
        (admDate ? `<div><div class="pf">Admission Date</div><div class="pv">${escapeHtml(admDate)}</div></div>` : "") +
        (doctor ? `<div><div class="pf">Consultant</div><div class="pv">${escapeHtml(doctor)}</div></div>` : "") +
        (ward || bed ? `<div><div class="pf">Ward / Bed</div><div class="pv">${escapeHtml([ward, bed].filter(Boolean).join(" / "))}</div></div>` : "") +
        `</div>` +
        `<h1>Doctor's Notes</h1>` +
        `<div class="report-meta">${notesDeptFilter ? `Department: ${escapeHtml(notesDeptFilter)} &nbsp;·&nbsp; ` : ""}${notesToPrint.length} note(s)</div>` +
        `<table><thead><tr><th>Day</th><th>Notes</th><th>Date &amp; Time</th><th>By</th><th>Status</th></tr></thead>` +
        `<tbody>${tableRows}</tbody></table>` +
        `</body></html>`;

      await printIpdReport(html);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to print notes.");
    } finally {
      setPrinting("");
    }
  };

  const confirmDose = async (prescription: RecordData, dose: RecordData) => {
    const medName = displayName(prescription, "prescription") || "Medication";
    const doseNum = text(dose, "doseNumber") || text(dose, "id") || "1";
    swal.confirm({
      title: "Administer Dose?",
      text: `Confirm administration of ${medName} (Dose #${doseNum}) to this patient?`,
      confirmButtonText: "Yes, Administer",
      cancelButtonText: "Cancel",
      onConfirm: async () => {
        const id = text(prescription, "nanoId", "priscriptionId", "id") + ":" + text(dose, "id", "doseNumber");
        setActionKey(id);
        setError("");
        try {
          await markDose(patient || {}, prescription, dose, false, remarkByPrescription[text(prescription, "nanoId", "priscriptionId", "id")] || "");
          swal.success("Dose Administered", "The medicine dose has been recorded.");
          await load("prescription", true);
        } catch (cause) {
          const msg = cause instanceof Error ? cause.message : "Unable to confirm this dose.";
          setError(msg);
          swal.error("Dose Failed", msg);
        } finally {
          setActionKey("");
        }
      },
    });
  };

  const stopMedication = async (prescription: RecordData) => {
    const medName = displayName(prescription, "prescription") || "Medication";
    swal.confirm({
      title: "Stop Medication?",
      text: `Are you sure you want to stop/discontinue ${medName}? This action cannot be undone.`,
      confirmButtonText: "Yes, Stop",
      cancelButtonText: "Cancel",
      onConfirm: async () => {
        const id = text(prescription, "nanoId", "priscriptionId", "id");
        setActionKey("stop:" + id);
        setError("");
        try {
          await stopPrescription(patient || {}, prescription);
          swal.success("Prescription Stopped", "The prescription has been discontinued.");
          await load("prescription", true);
        } catch (cause) {
          const msg = cause instanceof Error ? cause.message : "Unable to stop this prescription.";
          setError(msg);
          swal.error("Unable to Stop", msg);
        } finally {
          setActionKey("");
        }
      },
    });
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      presentationStyle="fullScreen"
      statusBarTranslucent
    >
      <View style={s.page}>
        <View style={[s.header, { paddingTop: topPad }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={onClose}
            style={s.backBtn}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="arrow-back" size={22} color={c.ink} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Notification</Text>
            <Text style={s.subtitle} numberOfLines={1}>{text(patient || {}, "patient_name", "patientname", "name")}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close notifications"
            onPress={onClose}
            style={s.close}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="close" size={20} color={c.ink} />
          </Pressable>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={s.tabScroller}
          contentContainerStyle={s.tabs}
          keyboardShouldPersistTaps="handled"
        >
          {tabs.map((item) => {
            const selected = tab === item.key;
            const badge = item.key === "notes" ? notesCount : 0;
            return (
              <Pressable
                key={item.key}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => setTab(item.key)}
                style={[s.tab, selected && s.tabSelected]}
              >
                <Ionicons name={item.icon} size={15} color={selected ? "white" : c.muted} />
                <Text style={[s.tabText, selected && s.tabTextSelected]}>{item.label}</Text>
                {badge > 0 ? <View style={s.tabBadge}><Text style={s.tabBadgeText}>{badge}</Text></View> : null}
              </Pressable>
            );
          })}
        </ScrollView>
        {/* Department filter + Print row — shown only on Notes tab */}
        {tab === "notes" ? (
          <View style={s.notesToolbar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={"Department: " + (notesDeptFilter || "All Departments")}
              onPress={() => {
                setDeptSearch("");
                setDeptSheetOpen(true);
              }}
              style={({ pressed }) => [
                s.deptFilterBtn,
                Boolean(notesDeptFilter) && s.deptFilterBtnActive,
                pressed && { opacity: 0.8 },
              ]}
            >
              <Ionicons
                name="business-outline"
                size={16}
                color={notesDeptFilter ? c.primary : c.muted}
              />
              <Text
                style={[
                  s.deptFilterText,
                  Boolean(notesDeptFilter) && s.deptFilterTextActive,
                ]}
                numberOfLines={1}
              >
                {notesDeptFilter || "All Departments"}
              </Text>
              {notesDeptFilter ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear department filter"
                  hitSlop={8}
                  onPress={(e) => {
                    e.stopPropagation();
                    setNotesDeptFilter("");
                  }}
                  style={s.clearDeptBtn}
                >
                  <Ionicons name="close-circle" size={16} color={c.primary} />
                </Pressable>
              ) : (
                <Ionicons name="chevron-down" size={16} color={c.muted} />
              )}
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Print doctor's notes"
              disabled={printing !== ""}
              onPress={() => void printNotes()}
              style={({ pressed }) => [s.printBtn, pressed && { opacity: 0.7 }]}
            >
              {printing === "notes" ? (
                <ActivityIndicator color={c.primary} size="small" />
              ) : (
                <Ionicons name="print-outline" size={17} color={c.primary} />
              )}
              <Text style={s.printBtnText}>Print</Text>
            </Pressable>

            <TaskSheet
              title="Department"
              visible={deptSheetOpen}
              onClose={() => setDeptSheetOpen(false)}
            >
              <Field
                label="Search department"
                placeholder="Search department..."
                value={deptSearch}
                onChangeText={setDeptSearch}
                trailing={
                  deptSearch ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Clear search"
                      hitSlop={8}
                      onPress={() => setDeptSearch("")}
                    >
                      <Ionicons name="close-circle" size={18} color={c.muted} />
                    </Pressable>
                  ) : null
                }
              />
              <ScrollView
                style={s.deptOptionsList}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="All Departments"
                  accessibilityState={{ selected: !notesDeptFilter }}
                  onPress={() => {
                    setNotesDeptFilter("");
                    setDeptSheetOpen(false);
                  }}
                  style={[
                    s.deptOptionItem,
                    !notesDeptFilter && s.deptOptionItemSelected,
                  ]}
                >
                  <Text
                    style={[
                      s.deptOptionText,
                      !notesDeptFilter && s.deptOptionTextSelected,
                    ]}
                  >
                    All Departments
                  </Text>
                  {!notesDeptFilter ? (
                    <Ionicons name="checkmark-circle" size={18} color={c.primary} />
                  ) : null}
                </Pressable>

                {filteredDeptOptions.map((opt) => {
                  const isSelected = notesDeptFilter === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      accessibilityRole="button"
                      accessibilityLabel={opt.label}
                      accessibilityState={{ selected: isSelected }}
                      onPress={() => {
                        setNotesDeptFilter(opt.value);
                        setDeptSheetOpen(false);
                      }}
                      style={[
                        s.deptOptionItem,
                        isSelected && s.deptOptionItemSelected,
                      ]}
                    >
                      <Text
                        style={[
                          s.deptOptionText,
                          isSelected && s.deptOptionTextSelected,
                        ]}
                        numberOfLines={1}
                      >
                        {opt.label}
                      </Text>
                      {isSelected ? (
                        <Ionicons name="checkmark-circle" size={18} color={c.primary} />
                      ) : null}
                    </Pressable>
                  );
                })}

                {filteredDeptOptions.length === 0 && deptSearch ? (
                  <View style={{ padding: 24, alignItems: "center" }}>
                    <Muted>{`No departments matching "${deptSearch}"`}</Muted>
                  </View>
                ) : null}
              </ScrollView>
            </TaskSheet>
          </View>
        ) : null}
        <ScrollView
          style={s.body}
          contentContainerStyle={s.bodyContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(tab, true, tab === "notes" ? notesDeptFilter : "")} tintColor={c.primary} />}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <ErrorNotice message={error} />
          {loading ? <View style={s.loading}><ActivityIndicator color={c.primary} /><Muted>Loading notifications...</Muted></View> : null}
          {!loading && !current.length && !error ? (
            <Empty
              title={
                tab === "investigation"
                  ? "No investigations found"
                  : tab === "notes" && notesDeptFilter
                    ? `No notes for ${notesDeptFilter}`
                    : "No notifications found"
              }
              description={
                tab === "notes" && notesDeptFilter
                  ? "Try selecting another department or reset to All Departments."
                  : "There are no records for this patient admission."
              }
              icon={tabs.find((item) => item.key === tab)?.icon || "notifications-outline"}
            />
          ) : null}
          {!loading && tab === "prescription" ? current.map((rawItem, index) => {
            const item = record(rawItem);
            if (!Object.keys(item).length) return null;
            const prescriptionId = text(item, "nanoId", "priscriptionId", "id") || String(index);
            const doses = Array.isArray(item.dosageList)
              ? item.dosageList.reduce<{ row: RecordData; id: string; label: string; given: boolean; disabled: boolean }[]>((result, value, doseIndex) => {
                  const row = record(value);
                  if (!Object.keys(row).length) return result;
                  const id = text(row, "id", "doseNumber") || String(doseIndex + 1);
                  const given = doseGiven(row);
                  result.push({
                    row,
                    id,
                    label: text(row, "doseNumber") || String(doseIndex + 1),
                    given,
                    disabled: given || row.isDisabled === true || row.isDisabled === 1 || row.isDisabled === "1",
                  });
                  return result;
                }, [])
              : [];
            const remark = remarkByPrescription[prescriptionId] || "";
            return (
              <View key={`prescription-${prescriptionId}`} style={s.card}>
                <View style={s.cardTop}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.cardTitle}>{displayName(item, tab)}</Text>
                    {text(item, "globalProductId") ? <Text style={s.cardDate}>Batch {text(item, "batchNumber") || "-"} · Expiry {text(item, "expiryDate") || "-"}</Text> : null}
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Stop ${displayName(item, tab)}`} disabled={actionKey !== ""} onPress={() => void stopMedication(item)} style={s.stop}>
                    {actionKey === "stop:" + prescriptionId ? <ActivityIndicator color="white" size="small" /> : <Ionicons name="ban-outline" size={16} color="white" />}
                  </Pressable>
                </View>
                <View style={s.prescriptionMeta}>
                  <Text style={s.metaLabel}>Dosage</Text>
                  <Text style={s.metaValue}>{text(item, "dosage") || "-"}</Text>
                  <Text style={s.metaLabel}>Note</Text>
                  <Text style={s.metaValue}>{text(item, "doseNotes", "dose_notes") || "-"}</Text>
                </View>
                <Field label="Remark" placeholder="Enter remark" value={remark} onChangeText={(value) => setRemarkByPrescription((currentRemarks) => ({ ...currentRemarks, [prescriptionId]: value }))} />
                <View style={s.doseList}>
                  {doses.length ? doses.map((dose, doseIndex) => {
                    const doseId = String(dose.id || doseIndex + 1);
                    const label = String(dose.label || doseIndex + 1);
                    const given = dose.given === true;
                    const disabled = dose.disabled === true;
                    const saving = actionKey === `${prescriptionId}:${doseId}`;
                    return (
                      <View key={`${String(prescriptionId)}-${doseId}-${doseIndex}`} style={s.doseRow}>
                        <Text style={[s.doseMark, given && s.doseMarkDone]}>{given ? "✓" : "○"}</Text>
                        <Text style={s.doseLabel}>Dose {label}</Text>
                        <Text style={[s.doseState, given && s.doseStateDone]}>{given ? "Confirmed" : disabled ? "Disabled" : "Pending"}</Text>
                        {!disabled ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={saving ? "Saving dose" : `Confirm dose ${label}`}
                            disabled={actionKey !== ""}
                            onPress={() => void confirmDose(item, dose.row)}
                            style={[s.doseConfirm, actionKey !== "" && s.doseConfirmDisabled]}
                          >
                            <Text style={s.doseConfirmText}>{saving ? "Saving..." : "Confirm"}</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    );
                  }) : <Muted>No dose schedule available.</Muted>}
                </View>
              </View>
            );
          }) : null}
          {!loading && tab !== "prescription" && current.map((rawItem, index) => {
            const item = record(rawItem);
            if (!Object.keys(item).length) return null;
            const name = displayName(item, tab);
            const status = tab === "investigation"
              ? investigationStatus(item)
              : tab === "notes"
                ? activeNote(item)
                  ? { label: "Active", color: "#047857", background: "#D1FAE5" }
                  : { label: "Read", color: c.muted, background: c.soft }
                : { label: "Active", color: "#047857", background: "#D1FAE5" };
            // For notes tab: userName and userDepartmentName
            const userName = tab === "notes"
              ? text(item, "userName") || text(item, "createdByUserId", "createdBy", "userid") || "Staff"
              : null;
            const userDept = tab === "notes" ? text(item, "userDepartmentName") : null;
            return (
              <View key={text(item, "id", "request_id") || `${tab}-${index}`} style={s.card}>
                <View style={s.cardTop}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.cardTitle}>{name}</Text>
                    <Text style={s.cardDate}>{itemDate(item)}</Text>
                  </View>
                  <View style={[s.status, { backgroundColor: status.background }]}><Text style={[s.statusText, { color: status.color }]}>{status.label}</Text></View>
                </View>
                {tab === "investigation" ? (
                  <View style={s.cardFooter}>
                    <Text style={s.detail}>{text(item, "department_name", "departmentName", "test_type", "testType") || "Investigation request"}</Text>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Print ${name}`} disabled={printing !== ""} onPress={() => void printInvestigation(item)} style={s.print}>
                      {printing === (text(item, "id", "investigation_id", "request_id") || name) ? <ActivityIndicator color={c.primary} size="small" /> : <Ionicons name="print-outline" size={17} color={c.primary} />}
                      <Text style={s.printText}>Print</Text>
                    </Pressable>
                  </View>
                ) : tab === "notes" ? (
                  <View style={s.noteByRow}>
                    <Ionicons name="person-circle-outline" size={15} color={c.muted} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.noteByName} numberOfLines={1}>{userName}</Text>
                      {userDept ? <Text style={s.noteByDept} numberOfLines={1}>{userDept}</Text> : null}
                    </View>
                  </View>
                ) : (
                  <Text style={s.detail}>{text(item, "dosage", "frequency", "taskname", "notes") || "Details available in patient record"}</Text>
                )}
              </View>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: c.background },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: c.white,
    borderBottomWidth: 1,
    borderColor: c.line,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#CBD5E1",
  },
  title: { color: c.ink, fontFamily: fonts.bold, fontSize: 19 },
  subtitle: { color: c.muted, fontFamily: fonts.regular, fontSize: 11, marginTop: 2 },
  close: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#CBD5E1",
  },
  tabScroller: { flexGrow: 0, flexShrink: 0, backgroundColor: c.white, borderBottomWidth: 1, borderColor: c.line },
  tabs: { minHeight: 58, paddingHorizontal: 14, paddingVertical: 10, gap: 8, alignItems: "center" },
  tab: { minHeight: 38, paddingHorizontal: 12, borderRadius: 12, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#F1F4F8" },
  tabSelected: { backgroundColor: c.primary },
  tabText: { color: c.muted, fontFamily: fonts.medium, fontSize: 11 },
  tabTextSelected: { color: c.white, fontFamily: fonts.semibold },
  tabBadge: { minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: "#E53955", alignItems: "center", justifyContent: "center" },
  tabBadgeText: { color: "white", fontFamily: fonts.bold, fontSize: 10, textAlign: "center" },
  body: { flex: 1 },
  bodyContent: { padding: 14, paddingBottom: 36, maxWidth: 980, width: "100%", alignSelf: "center" },
  loading: { alignItems: "center", gap: 8, padding: 28 },
  card: { backgroundColor: c.white, borderRadius: 16, borderWidth: 1, borderColor: c.line, padding: 14, marginBottom: 10 },
  cardTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  cardTitle: { color: c.ink, fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20 },
  cardDate: { color: c.muted, fontFamily: fonts.regular, fontSize: 11, marginTop: 4 },
  prescriptionMeta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderColor: c.line },
  metaLabel: { color: c.muted, fontFamily: fonts.medium, fontSize: 11 },
  metaValue: { color: c.ink, fontFamily: fonts.semibold, fontSize: 12, marginRight: 10 },
  doseList: { marginTop: 2, gap: 4 },
  doseRow: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, borderColor: "#F1F5F9" },
  doseMark: { width: 20, color: c.muted, fontSize: 20, lineHeight: 22, textAlign: "center" },
  doseMarkDone: { color: c.primary, fontFamily: fonts.semibold },
  doseLabel: { color: c.ink, fontFamily: fonts.medium, fontSize: 12, flex: 1 },
  doseState: { color: c.muted, fontFamily: fonts.regular, fontSize: 10 },
  doseStateDone: { color: "#047857", fontFamily: fonts.semibold },
  doseConfirm: { minHeight: 30, borderRadius: 8, paddingHorizontal: 9, alignItems: "center", justifyContent: "center", backgroundColor: c.soft },
  doseConfirmDisabled: { opacity: 0.5 },
  doseConfirmText: { color: c.primary, fontFamily: fonts.semibold, fontSize: 10 },
  stop: { width: 34, height: 34, borderRadius: 10, backgroundColor: "#E53955", alignItems: "center", justifyContent: "center" },
  status: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5 },
  statusText: { fontFamily: fonts.semibold, fontSize: 10 },
  cardFooter: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14, paddingTop: 10, borderTopWidth: 1, borderColor: c.line },
  detail: { color: c.muted, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, flex: 1 },
  print: { minHeight: 34, borderRadius: 10, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: c.soft },
  printText: { color: c.primary, fontFamily: fonts.semibold, fontSize: 11 },
  // Notes toolbar (department filter + print)
  notesToolbar: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: c.white, borderBottomWidth: 1, borderColor: c.line },
  deptFilterBtn: { flex: 1, minHeight: 42, height: 42, borderRadius: 10, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: c.line },
  deptFilterBtnActive: { backgroundColor: "#EEF4FF", borderColor: c.primary },
  deptFilterText: { flex: 1, color: c.ink, fontFamily: fonts.medium, fontSize: 13 },
  deptFilterTextActive: { color: c.primary, fontFamily: fonts.semibold },
  clearDeptBtn: { padding: 4 },
  printBtn: { minHeight: 42, height: 42, borderRadius: 10, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: c.soft, borderWidth: 1, borderColor: "rgba(37, 109, 192, 0.15)" },
  printBtnText: { color: c.primary, fontFamily: fonts.semibold, fontSize: 12 },
  deptOptionsList: { maxHeight: 420, marginTop: 10 },
  deptOptionItem: { paddingVertical: 13, paddingHorizontal: 16, marginBottom: 8, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.white, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  deptOptionItemSelected: { backgroundColor: c.soft, borderColor: c.primary },
  deptOptionText: { fontSize: 13, fontFamily: fonts.medium, color: c.ink, flex: 1 },
  deptOptionTextSelected: { fontFamily: fonts.semibold, color: c.primary },
  // Notes "By" row — userName + department
  noteByRow: { flexDirection: "row", alignItems: "flex-start", gap: 6, marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderColor: c.line },
  noteByName: { color: c.ink, fontFamily: fonts.semibold, fontSize: 12, lineHeight: 17 },
  noteByDept: { color: "#5a7a9e", fontFamily: fonts.regular, fontSize: 11, marginTop: 1 },
});
