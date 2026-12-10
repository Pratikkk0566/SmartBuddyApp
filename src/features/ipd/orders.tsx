import React, { useCallback, useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  Button,
  Card,
  ErrorNotice,
  Field,
  Label,
  Muted,
  swal,
} from "../../components/ui";
import { useResource } from "../../hooks/useResource";
import { text, type RecordData } from "../../core/contracts";
import { useIpdAction } from "./panel-kit";
import * as api from "../../services/ipd";
import * as orders from "../../services/ipd-orders";
import { printIpdReport } from "./reports";
import { colors as c, fonts } from "../../theme";
import { DateField } from "../../components/form-controls";
function prescriptionMasterRows(master: RecordData | null, key: string) {
  const value = master?.[key];
  return Array.isArray(value)
    ? value.filter(
        (item): item is RecordData =>
          item !== null && typeof item === "object" && !Array.isArray(item),
      )
    : [];
}

function namedPrescriptionOptions(list: RecordData[]) {
  const seen = new Set<string>();
  return list
    .map((row) => {
      const value = text(row, "name", "value", "label", "frequency", "dose");
      return {
        value,
        label: value,
        detail: text(row, "regional_name", "regionalName"),
      };
    })
    .filter((option) => {
      if (!option.value || seen.has(option.value)) return false;
      seen.add(option.value);
      return true;
    });
}

function repeatPrescriptionTimestamp(row: RecordData) {
  const raw = text(row, "lastmodified", "lastModified", "datetime", "date");
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})/.exec(raw);
  if (!match) return raw;
  const [, isoDate, time] = match;
  const [year, month, day] = isoDate.split("-");
  return day + "/" + month + "/" + year + " " + time;
}

function inferredQuantity(frequency: string | undefined, days: string | undefined) {
  const duration = Number(days);
  if (!frequency || !Number.isFinite(duration) || duration <= 0) return "";
  if (/^sos$/i.test(frequency.trim())) return "1";
  const doses = frequency.split("-").map((part) => {
    if (part.trim() === "1/2") return 0.5;
    const value = Number(part.trim());
    return Number.isFinite(value) ? value : 0;
  });
  if (!doses.length || doses.some((value) => value < 0)) return "";
  const total = doses.reduce((sum, value) => sum + value, 0) * duration;
  return total > 0 ? String(total % 1 ? total.toFixed(1) : total) : "";
}

function PrescriptionBottomSheet({
  title,
  visible,
  onClose,
  children,
  footer,
}: {
  title: string;
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable
          accessibilityLabel="Close sheet"
          onPress={onClose}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(20,30,55,0.42)" }}
        />
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ maxHeight: "92%", backgroundColor: c.background, borderTopLeftRadius: 26, borderTopRightRadius: 26, overflow: "hidden" }}
        >
          <View style={{ alignItems: "center", paddingTop: 9 }}>
            <View style={{ width: 42, height: 4, borderRadius: 3, backgroundColor: c.line }} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", padding: 16, paddingBottom: 8 }}>
            <Text style={{ flex: 1, color: c.ink, fontFamily: fonts.semibold, fontSize: 19 }}>{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={10}>
              <Ionicons name="close-circle-outline" size={27} color={c.muted} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: 20 }}>
            {children}
          </ScrollView>
          {footer ? <View style={{ padding: 12, borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.white }}>{footer}</View> : null}
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

function PrescriptionAccordion({
  title,
  subtitle,
  open,
  onPress,
  children,
}: {
  title: string;
  subtitle?: string;
  open: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <View style={{ borderWidth: 1, borderColor: c.line, borderRadius: 16, backgroundColor: c.white, marginBottom: 12, overflow: "hidden" }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onPress} style={{ flexDirection: "row", alignItems: "center", padding: 14, gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.ink, fontFamily: fonts.semibold, fontSize: 14 }}>{title}</Text>
          {subtitle ? <Text style={{ color: c.muted, fontFamily: fonts.regular, fontSize: 11, marginTop: 3 }}>{subtitle}</Text> : null}
        </View>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={19} color={c.primary} />
      </Pressable>
      {open ? <View style={{ paddingHorizontal: 14, paddingBottom: 14 }}>{children}</View> : null}
    </View>
  );
}

function PrescriptionPicker({
  label,
  value,
  options,
  onChange,
  onQueryChange,
  disabled = false,
  required = false,
  placeholder,
  inline = false,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; detail?: string }[];
  onChange: (value: string) => void;
  onQueryChange?: (query: string) => void;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  /** Avoid nested native Modals when this picker is rendered inside a sheet. */
  inline?: boolean;
}) {
  const [open, setOpen] = useState(false), [query, setQuery] = useState("");
  const selected = options.find((option) => option.value === value);
  const filtered = options.filter((option) =>
    (option.label + " " + (option.detail || "")).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const pickerContent = (
    <>
      <Field label={"Search " + label.toLowerCase()} placeholder={"Search " + label.toLowerCase() + "..."} value={query} onChangeText={(next) => { setQuery(next); onQueryChange?.(next); }} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={"Clear " + label}
        onPress={() => { onChange(""); setOpen(false); }}
        style={{ padding: 14, borderRadius: 12, borderWidth: 1, borderColor: c.line, marginBottom: 8, backgroundColor: !value ? c.soft : c.white }}
      >
        <Text style={{ color: c.primary, fontFamily: fonts.medium, fontSize: 13 }}>Clear selection</Text>
      </Pressable>
      {filtered.map((option) => (
        <Pressable key={option.value} accessibilityRole="button" onPress={() => { onChange(option.value); setOpen(false); }} style={{ padding: 14, borderRadius: 12, borderWidth: 1, borderColor: c.line, marginBottom: 8, backgroundColor: option.value === value ? c.soft : c.white }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Text style={{ flex: 1, color: c.ink, fontFamily: fonts.medium, fontSize: 14 }}>{option.label}</Text>
            {option.value === value ? <Ionicons name="checkmark-circle" size={20} color={c.primary} /> : null}
          </View>
          {option.detail ? <Muted>{option.detail}</Muted> : null}
        </Pressable>
      ))}
      {!filtered.length ? <Muted>No matching options found.</Muted> : null}
    </>
  );
  return (
    <View style={{ marginBottom: 13 }}>
      <Label>{label}{required ? <Text style={{ color: c.error }}> *</Text> : null}</Label>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={disabled}
        onPress={() => { setQuery(""); setOpen((prev) => !prev); }}
        style={{ minHeight: 50, borderRadius: 13, borderWidth: 1, borderColor: c.line, backgroundColor: disabled ? "#F5F7FA" : "#FAFBFE", paddingHorizontal: 13, flexDirection: "row", alignItems: "center", gap: 8, opacity: disabled ? 0.6 : 1 }}
      >
        <Text numberOfLines={2} style={{ flex: 1, color: selected ? c.ink : c.muted, fontFamily: fonts.regular, fontSize: 13 }}>{selected?.label || placeholder || "Select " + label.toLowerCase()}</Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={17} color={c.muted} />
      </Pressable>
      {inline ? (open ? <View style={{ marginTop: 8, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.white }}>{pickerContent}</View> : null) : <PrescriptionBottomSheet title={label} visible={open} onClose={() => setOpen(false)}>{pickerContent}</PrescriptionBottomSheet>}
    </View>
  );
}

function medicineOptions(list: RecordData[], access?: Partial<orders.MedicineAccessFlags>) {
  const flags = { ...orders.medicineAccessFlags(access || {}), ...access };
  return list.map((row) => ({
    value: text(row, "id", "medicine_id"),
    label: text(row, "fullMedicineName") || `${flags.hideMedicineSubCategory ? "" : (text(row, "type") ? text(row, "type") + " " : "")}${text(row, "medicine_name", "medicineName", "name")}${text(row, "genericname", "genericName") ? ` (${text(row, "genericname", "genericName")})` : ""}`.trim(),
    detail: text(row, "code"),
  })).filter((option) => option.value && option.label);
}

function recordOptions(list: RecordData[], ...keys: string[]) {
  return list.map((row) => ({
    value: text(row, "id", "value", "code"),
    label: text(row, ...keys, "name", "value", "label"),
    detail: text(row, "regional_name", "regionalName"),
  })).filter((option) => option.value && option.label);
}

function MedicineEditor({
  values,
  medicines,
  units,
  routes,
  frequencies,
  instructions,
  disabled,
  onMedicineQueryChange,
  onMedicineSelect,
  onChange,
}: {
  values: Record<string, string>;
  medicines: { value: string; label: string; detail?: string }[];
  units: { value: string; label: string; detail?: string }[];
  routes: { value: string; label: string; detail?: string }[];
  frequencies: { value: string; label: string; detail?: string }[];
  instructions: { value: string; label: string; detail?: string }[];
  disabled: boolean;
  onMedicineQueryChange: (query: string) => void;
  onMedicineSelect?: (value: string) => void;
  onChange: (next: Record<string, string>) => void;
}) {
  const update = (key: string, value: string) => onChange({ ...values, [key]: value });
  const oldAutoQty = inferredQuantity(values.frequency || values.dosage, values.days);
  const setSchedule = (key: string, value: string) => {
    const next = { ...values, [key]: value };
    if ((key === "frequency" || key === "days") && (!values.qty || values.qty === oldAutoQty)) {
      next.qty = inferredQuantity(next.frequency || next.dosage, next.days);
    }
    onChange(next);
  };
  return (
    <>
      <PrescriptionPicker label="Medicine" value={values.medicineId || ""} options={medicines} disabled={disabled} required onQueryChange={onMedicineQueryChange} onChange={(value) => { onChange({ medicineId: value, route: "ORAL" }); onMedicineSelect?.(value); }} />
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Dosage" placeholder="e.g. 1 or 1-0-1" value={values.dosage || ""} editable={!disabled} onChangeText={(value) => update("dosage", value)} /></View>
        <View style={{ flex: 1 }}><PrescriptionPicker label="Unit" value={values.unit || ""} options={units} disabled={disabled} onChange={(value) => update("unit", value)} /></View>
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}><PrescriptionPicker label="Route" value={values.route || ""} options={routes} disabled={disabled} required onChange={(value) => update("route", value)} /></View>
        <View style={{ flex: 1 }}><Field label="Strength" placeholder="Enter strength" value={values.strength || ""} editable={!disabled} onChangeText={(value) => update("strength", value)} /></View>
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}><PrescriptionPicker label="Frequency" value={values.frequency || ""} options={frequencies} disabled={disabled} required onChange={(value) => setSchedule("frequency", value)} /></View>
        <View style={{ flex: 1 }}><Field label="Days" placeholder="Enter days" keyboardType="number-pad" value={values.days || ""} editable={!disabled} onChangeText={(value) => setSchedule("days", value)} /></View>
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="mg/kg/Dose" placeholder="Enter dose" keyboardType="decimal-pad" value={values.mgPerDose || ""} editable={!disabled} onChangeText={(value) => update("mgPerDose", value)} /></View>
        <View style={{ flex: 1 }}><Field label="Quantity" placeholder="Auto / enter qty" keyboardType="decimal-pad" value={values.qty || ""} editable={!disabled} onChangeText={(value) => update("qty", value)} /></View>
      </View>
      <PrescriptionPicker label="Instruction" value={values.instructions || ""} options={instructions} disabled={disabled} onChange={(value) => update("instructions", value)} />
      <Field label="Remark" placeholder="Enter remark" value={values.remark || ""} editable={!disabled} onChangeText={(value) => update("remark", value)} />
    </>
  );
}

export function PrescriptionPanel({ patient }: { patient: RecordData }) {
  const [search, setSearch] = useState(""),
    [v, setV] = useState<Record<string, string>>({ route: "ORAL" }),
    [header, setHeader] = useState<Record<string, string>>({ context: "ward", language: "English", userInitiated: "false" }),
    [items, setItems] = useState<orders.MedicineDraft[]>([]),
    [importBusy, setImportBusy] = useState(false),
    [newTemplateName, setNewTemplateName] = useState(""),
    [draftError, setDraftError] = useState(""),
    [showAddMedicine, setShowAddMedicine] = useState(false),
    [openMedicine, setOpenMedicine] = useState<number | null>(null),
    [templateOpen, setTemplateOpen] = useState(true),
    [footerOpen, setFooterOpen] = useState(true),
    action = useIpdAction(patient || undefined);
  const medicineAccess = useResource(useCallback(() => orders.loadMedicineAccessFlags(), [])),
    medicines = useResource(useCallback(() => medicineAccess.loading ? Promise.resolve([]) : orders.searchMedicines(search, medicineAccess.data || {}), [search, medicineAccess.loading, medicineAccess.data])),
    locations = useResource(useCallback(() => orders.loadPrescriptionLocations(), [])),
    strengths = useResource(useCallback(() => api.ipdLookup("STRENGTHTYPELIST"), [])),
    masters = useResource(useCallback(() => api.ipdObject("PRESCRIPTIONMASTERLIST"), [])),
    imports = useResource(useCallback(() => orders.loadPrescriptionImports(patient), [patient]));
  const dosageOptions = namedPrescriptionOptions(prescriptionMasterRows(masters.data, "dosagelist")),
    instructionOptions = namedPrescriptionOptions(prescriptionMasterRows(masters.data, "dosagetimelist")),
    routeOptions = namedPrescriptionOptions(prescriptionMasterRows(masters.data, "routelist")),
    unitOptions = namedPrescriptionOptions(strengths.data || []),
    medicineList = medicineOptions(medicines.data || [], medicineAccess.data || {}),
    locationOptions = (locations.data || []).map((row) => ({
      value: text(row, "id"),
      label: text(row, "retailerName", "name"),
      detail: text(row, "locationName", "location_name"),
    })).filter((option) => option.value && option.label),
    repeatOptions = (imports.data?.repeats || []).map((r) => {
      const id = text(r, "id", "value", "prescriptionId", "prescriptionid", "prescription_id", "priscriptionid");
      const timestamp = repeatPrescriptionTimestamp(r);
      return { value: id, label: timestamp || (id ? "Prescription #" + id : "Prescription"), detail: id ? "Prescription #" + id : "" };
    }).filter((option) => option.value);
  const templateOptions = recordOptions(imports.data?.templates || [], "templateName");
  const [importChoice, setImportChoice] = useState<Record<string, string>>({});
  async function loadImport(id: string, template = false) {
    if (!id) { setItems([]); return; }
    setImportBusy(true);
    try { setItems(await orders.importPrescriptionItems(id, template)); setDraftError(""); }
    catch (e) { setDraftError((e as Error).message); }
    finally { setImportBusy(false); }
  }
  async function loadDetails(medicineId = v.medicineId) {
    try {
      const master = api.optionRow(medicines.data || [], medicineId, "medicine");
      const details = await orders.loadMedicineDetails(master, header.weight || "0", medicineAccess.data || {});
      const flags = { ...orders.medicineAccessFlags(medicineAccess.data || {}), ...(medicineAccess.data || {}) };
      setV((current) => current.medicineId === medicineId ? ({ ...current, resolvedMedicineId: flags.flag || flags.fromNewInventory ? text(details, "id") : medicineId, dosage: text(details, "dosage", "dose"), frequency: text(details, "dosefreq", "frequency"), days: text(details, "days", "duration"), qty: text(details, "qty", "quantity"), strength: text(details, "strength"), unit: text(details, "medicineUnit", "unit"), route: text(details, "route") || current.route, instructions: text(details, "dose", "instructions"), mgPerDose: text(details, "caldose") }) : current);
      setDraftError("");
    } catch (e) { setDraftError((e as Error).message); }
  }
  function add() {
    try {
      const master = api.optionRow(medicines.data || [], v.medicineId, "medicine");
      const values: Record<string, string> = { ...v, frequency: v.frequency || v.dosage, qty: v.qty || inferredQuantity(v.frequency || v.dosage, v.days) };
      if (!values.dosage || !/^\d+(?:-\d+){0,5}$/.test(values.dosage.trim())) {
        throw new Error("Enter an explicit dosage using whole numbers, for example 1 or 1-0-1.");
      }
      if (!values.days || !/^\d+$/.test(values.days) || Number(values.days) <= 0) {
        throw new Error("Enter valid medicine days.");
      }
      if (!values.frequency?.trim() || !values.route?.trim()) {
        throw new Error("Select frequency and route.");
      }
      if (!values.instructions?.trim()) {
        throw new Error("Select instruction.");
      }
      if (!values.qty || Number(values.qty) <= 0) {
        throw new Error("Enter a valid medicine quantity.");
      }
      const duplicate = items.some((item) => text(item.master, "id", "medicine_id") === v.medicineId);
      if (duplicate) throw new Error("This medicine is already added.");
      setItems((current) => [...current, { master, medicineId: v.resolvedMedicineId || text(master, "id", "medicine_id"), values }]);
      setV({ route: "ORAL" }); setShowAddMedicine(false); setDraftError("");
    } catch (e) {
      const msg = (e as Error).message;
      setDraftError(msg);
      swal.warning("Medicine Incomplete", msg);
    }
  }
  const save = () => orders.savePrescription(patient, items, header);
  const after = async () => { setItems([]); await imports.reload(); };
  const saveTemplate = () => action.run(() => orders.savePrescriptionTemplate(patient, newTemplateName, items, header.language), async () => { setNewTemplateName(""); await imports.reload(); });
  const printDraft = async () => {
    const letterhead = await orders.loadInvestigationLetterhead().catch(() => ({}));
    await printIpdReport(orders.prescriptionPrintHtml(patient, items, header, letterhead));
  };
  const saveAndPrint = async () => { await save(); await printDraft(); };
  const formDisabled = action.busy || medicineAccess.loading || !!medicineAccess.error || medicines.loading || masters.loading || strengths.loading;
  const updateItem = (index: number, values: Record<string, string>) => setItems((list) => list.map((draft, itemIndex) => {
    if (itemIndex !== index) return draft;
    const selectedMaster = (medicines.data || []).find((row) => text(row, "id", "medicine_id") === values.medicineId);
    return {
      ...draft,
      master: selectedMaster || draft.master,
      values: { ...values, frequency: values.frequency || values.dosage },
    };
  }));
  const reviewDetails = { ...header, medicineCount: items.length, medicines: items.map((i) => ({ name: text(i.master, "fullMedicineName", "medicine_name", "medicineName", "name"), ...i.values })) };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Card>
        <Label>Request prescription</Label>
        <Muted>Select a repeat prescription or add medicines one by one.</Muted>
        <ErrorNotice message={medicineAccess.error || masters.error || medicines.error || locations.error || strengths.error || imports.error || draftError} />
        <Field label="Weight (kg)" placeholder="Enter patient weight" keyboardType="decimal-pad" value={header.weight || ""} editable={!formDisabled} onChangeText={(weight) => setHeader((current) => ({ ...current, weight }))} />
        <PrescriptionAccordion title="Repeat prescription" subtitle={importBusy ? "Loading prescription..." : (importChoice.repeat ? (repeatOptions.find((o) => o.value === importChoice.repeat)?.label || "Selected") : "Select an existing prescription")} open={templateOpen} onPress={() => setTemplateOpen((open) => !open)}>
          <PrescriptionPicker label="Repeat prescription" value={importChoice.repeat || ""} options={repeatOptions} disabled={action.busy || imports.loading || importBusy} placeholder="Select prescription" onChange={(value) => { const next = { repeat: value, template: "" }; setImportChoice(next); if (value) void loadImport(value, false); else setItems([]); }} />
          <PrescriptionPicker label="Template" value={importChoice.template || ""} options={templateOptions} disabled={action.busy || imports.loading || importBusy} placeholder="Select template" onChange={(value) => { const next = { repeat: "", template: value }; setImportChoice(next); if (value) void loadImport(value, true); else setItems([]); }} />
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
            <View style={{ flex: 1 }}><Field label="Add template name" placeholder="Enter template name" value={newTemplateName} editable={!action.busy} onChangeText={setNewTemplateName} /></View>
            <Button
              title="Save template"
              secondary
              disabled={!newTemplateName.trim() || !items.length || action.busy}
              onPress={() => {
                swal.confirm({
                  title: "Save Prescription Template?",
                  text: `Save current ${items.length} medicines as template "${newTemplateName.trim()}"?`,
                  confirmButtonText: "Yes, Save",
                  cancelButtonText: "Cancel",
                  onConfirm: () => void saveTemplate().catch(() => {}),
                });
              }}
            />
          </View>
        </PrescriptionAccordion>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <View><Text style={{ color: c.ink, fontFamily: fonts.semibold, fontSize: 16 }}>Medicines</Text><Muted>{items.length ? items.length + " medicine" + (items.length > 1 ? "s" : "") : "No medicines added"}</Muted></View>
          <Button title="Add medicine" icon="add" onPress={() => { setDraftError(""); setShowAddMedicine(true); }} disabled={formDisabled} />
        </View>
        {items.map((item, index) => {
          const name = text(item.master, "fullMedicineName", "medicine_name", "medicineName", "name") || "Medicine";
          const summary = [item.values.dosage, item.values.frequency, item.values.route, item.values.days ? item.values.days + " days" : "", item.values.qty ? "Qty " + item.values.qty : ""].filter(Boolean).join("  •  ");
          const itemMedicineId = text(item.master, "id", "medicine_id");
          const itemMedicines = medicineList.some((option) => option.value === itemMedicineId) || !itemMedicineId ? medicineList : [{ value: itemMedicineId, label: name }, ...medicineList];
          return <PrescriptionAccordion key={index} title={(index + 1) + ". " + name} subtitle={summary || "Tap to edit medicine"} open={openMedicine === index} onPress={() => setOpenMedicine((open) => open === index ? null : index)}>
            <MedicineEditor values={{ ...item.values, medicineId: itemMedicineId }} medicines={itemMedicines} units={unitOptions} routes={routeOptions} frequencies={dosageOptions} instructions={instructionOptions} disabled={action.busy} onMedicineQueryChange={() => {}} onChange={(values) => updateItem(index, values)} />
            <Button
              title="Remove medicine"
              secondary
              disabled={action.busy}
              onPress={() => {
                swal.confirm({
                  title: "Remove Medicine?",
                  text: `Remove ${name} from this prescription?`,
                  confirmButtonText: "Yes, Remove",
                  cancelButtonText: "Cancel",
                  onConfirm: () => setItems((list) => list.filter((_, n) => n !== index)),
                });
              }}
            />
          </PrescriptionAccordion>;
        })}
        <PrescriptionAccordion title="Remark, language & pharmacy" subtitle="Optional prescription footer details" open={footerOpen} onPress={() => setFooterOpen((open) => !open)}>
          <Field label="Remark" placeholder="Enter remark" value={header.remark || ""} editable={!action.busy} onChangeText={(remark) => setHeader((current) => ({ ...current, remark }))} />
          <View style={{ flexDirection: "row", gap: 10 }}><View style={{ flex: 1 }}><Field label="Follow-up after" placeholder="Days / SOS" value={header.followUp || ""} editable={!action.busy} onChangeText={(followUp) => setHeader((current) => ({ ...current, followUp }))} /></View><View style={{ flex: 1 }}><PrescriptionPicker label="Language" value={header.language || "English"} options={[{ value: "English", label: "English" }, { value: "Marathi", label: "Marathi" }, { value: "Hindi", label: "Hindi" }]} disabled={action.busy} onChange={(language) => setHeader((current) => ({ ...current, language: language || "English" }))} /></View></View>
          <PrescriptionPicker label="Pharmacy location" value={header.locationId || ""} options={locationOptions} disabled={action.busy || locations.loading} onChange={(locationId) => setHeader((current) => ({ ...current, locationId }))} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><Switch value={header.userInitiated === "true"} disabled={action.busy} onValueChange={(value) => setHeader((current) => ({ ...current, userInitiated: value ? "true" : "false" }))} /><Label>User Initiated Linking</Label></View>
        </PrescriptionAccordion>
        <View style={{ flexDirection: "row", gap: 10, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 10, marginTop: 2 }}>
          <View style={{ flex: 1 }}><Button title="Print" secondary disabled={!items.length || action.busy || locations.loading} onPress={() => action.prompt("Print prescription", reviewDetails, saveAndPrint, after)} /></View>
          <View style={{ flex: 1 }}><Button title="Save" disabled={!items.length || action.busy || locations.loading} onPress={() => action.prompt("Save prescription", reviewDetails, save, after)} /></View>
        </View>
      </Card>
      <PrescriptionBottomSheet title="Add medicine" visible={showAddMedicine} onClose={() => setShowAddMedicine(false)} footer={<View style={{ flexDirection: "row", gap: 10 }}><View style={{ flex: 1 }}><Button title="Cancel" secondary onPress={() => setShowAddMedicine(false)} /></View><View style={{ flex: 1 }}><Button title="Add medicine" disabled={formDisabled || !v.medicineId || !v.dosage || !v.days || !v.frequency || !v.route || !v.instructions || !dosageOptions.length || !routeOptions.length} onPress={add} /></View></View>}>
        <ErrorNotice message={draftError} />
        <MedicineEditor values={v} medicines={medicineList} units={unitOptions} routes={routeOptions} frequencies={dosageOptions} instructions={instructionOptions} disabled={formDisabled} onMedicineQueryChange={setSearch} onMedicineSelect={(value) => { if (value) void loadDetails(value); }} onChange={(next) => setV(next)} />
      </PrescriptionBottomSheet>
      {action.feedback}
    </KeyboardAvoidingView>
  );
}
export function InvestigationPanel({ patient }: { patient: RecordData }) {
  const [v, setV] = useState<Record<string, string>>({
      urgent: "false",
      language: "English",
      categoryId: "5",
      categoryName: "Pathlab",
    }),
    [selected, setSelected] = useState<string[]>([]),
    [items, setItems] = useState<orders.InvestigationDraft[]>([]),
    [draftError, setDraftError] = useState(""),
    [filtersOpen, setFiltersOpen] = useState(true),
    [addSheetOpen, setAddSheetOpen] = useState(false),
    [searchCodeQuery, setSearchCodeQuery] = useState(""),
    [filter, setFilter] = useState({ location: "", category: "5", template: "", date: new Date().toLocaleDateString("en-GB") }),
    action = useIpdAction(patient || undefined);
  const types = useResource(
      // SmartCare web defaults to Pathlab (job title id 5) before loading
      // investigation types. Search Code uses the web's separate
      // testtypelistnew/{jobTitle}/0/{code} endpoint on blur/submit.
      useCallback(() => {
        const catId = v.categoryId || filter.category || "5";
        const code = searchCodeQuery.trim();
        return code && code !== "0"
          ? api.ipdLookup("NEWINVESTIGATIONTYPELIST", `${catId}/0/${encodeURIComponent(code)}`)
          : api.ipdLookup("INVESTIGATIONTYPELIST", `${catId}/0`);
      }, [v.categoryId, filter.category, searchCodeQuery]),
    ),
    allTypes = useResource(
      // The web uses this complete catalog to resolve package investigationTypeId values.
      useCallback(() => api.ipdLookup("INVESTIGATIONTYPELIST", "0/0"), []),
    ),
    lookups = useResource(
      useCallback(() => orders.loadInvestigationLookups(), []),
    ),
    packageOptions = (lookups.data?.packages || []).map((r) => ({
      // Web keeps the package row id for selection and sends parentId in the
      // request. Keeping both prevents duplicate package rows from collapsing.
      value: text(r, "id", "parentId", "packageId", "package_id"),
      label: text(r, "packageName", "name", "package_name") || "Package",
    })).filter((option, index, list) => option.value && list.findIndex((candidate) => candidate.value === option.value) === index),
    locationOptions = (lookups.data?.locations || []).map((r) => ({
      value: text(r, "id", "locationId", "location_id"),
      label: text(r, "displayName", "fullname", "name", "locationName") || "Location",
    })).filter((option) => option.value),
    categoryOptions = (lookups.data?.categories || []).map((r) => ({
      value: text(r, "id", "jobtitleId", "jobtitle_id"),
      label: text(r, "jobtitle", "jobTitle", "name") || "Category",
    })).filter((option) => option.value),
    templateOptions = [
      { value: "", label: "No template" },
      ...(lookups.data?.templates || []).map((r) => ({
        value: text(r, "id", "templateId", "template_id"),
        label: text(r, "name", "templateName", "template_name") || "Template",
      })).filter((option) => option.value),
    ],
    practitionerOptions = (lookups.data?.practitioners || []).map((r) => ({
      value: text(r, "id", "practitionerId", "practitionerid"),
      label: text(r, "practitionername", "name", "practitionerName", "fullName", "fullname") || "Doctor",
      detail: text(r, "specializationName", "specialization", "jobtitle"),
    })).filter((option) => option.value);

  // Complete catalog of tests from current category and 0/0 fallback
  const typeCatalog = useMemo(
    () =>
      [...(types.data || []), ...(allTypes.data || [])].filter(
        (row, index, list) => list.findIndex((candidate) => text(candidate, "id") === text(row, "id")) === index,
      ),
    [types.data, allTypes.data],
  );

  const test = useMemo(
    () => typeCatalog.find((r) => text(r, "id") === v.testId) ?? null,
    [v.testId, typeCatalog],
  );

  const packageTypes = useMemo(
    () =>
      (v.packageTestIds || "")
        .split(",")
        .map((id) => typeCatalog.find((row) => text(row, "id") === id))
        .filter((row): row is RecordData => !!row),
    [v.packageTestIds, typeCatalog],
  );

  // Directly mirror Web's investigationTypeArray: show all tests for current category.
  // If package is selected, show package tests.
  const addTypeOptions = useMemo(() => {
    const sourceList = packageTypes.length > 0
      ? packageTypes
      : (types.data && types.data.length ? types.data : (allTypes.data || []));

    const uniqueList = sourceList.filter(
      (row, index, list) => list.findIndex((candidate) => text(candidate, "id") === text(row, "id")) === index,
    );

    if (test && !uniqueList.some((row) => text(row, "id") === v.testId)) {
      uniqueList.unshift(test);
    }

    return uniqueList
      .map((r) => ({
        value: text(r, "id"),
        label: text(r, "name", "testTypeName", "test_name") || "Investigation",
        detail: [text(r, "testTypeName", "jobtitle"), text(r, "code", "testCode")].filter(Boolean).join(" · "),
      }))
      .filter((option) => option.value && option.label);
  }, [packageTypes, types.data, allTypes.data, test, v.testId]);
  // Stable loader: sirf testId aur patient change hone par re-fetch hoga.
  // test object ki jagah testId string use karo taaki reference change na ho.
  const testId = v.testId || "";
  const parameters = useResource(
    useCallback(
      () =>
        test && testId
          ? orders.loadInvestigationParameters(patient, test)
          : Promise.resolve(null),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [patient, testId],
    ),
  );
  const charge = useResource(
    useCallback(
      () =>
        test && testId
          ? orders.loadInvestigationCharge(patient, test)
          : Promise.resolve(null),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [patient, testId],
    ),
  );
  // Parameters load hote hi definitionData ready — charge loading ho toh bhi
  // parameters turant dikhne lagte hain (charge alag show hoga).
  const definitionData = parameters.data && !parameters.loading
    ? { parameters: parameters.data, charge: charge.data ?? null }
    : null;
  // Web (SaveRequestInvestigationMain) ki tarah: parameters aate hi SABHI select
  // karo (selectAllInvestigation).
  const [prevParamsData, setPrevParamsData] = useState<RecordData[] | null>(null);
  if (parameters.data && parameters.data !== prevParamsData) {
    setPrevParamsData(parameters.data);
    const ids = parameters.data
      .map((parameter) => text(parameter, "parameterId", "parameterid"))
      .filter(Boolean);
    setSelected(ids);
  }
  const history = useResource(
    useCallback(
      () => api.loadPatientIpdList("GETIPDPATIENTINVESTIGATIONDATA", patient),
      [patient],
    ),
  );
  function add() {
    try {
      if (!test || !definitionData)
        throw new Error("Load a test before adding it.");
      const selectedParameters = definitionData.parameters.filter((p) =>
        selected.includes(text(p, "parameterId", "parameterid")),
      );
      const draft = {
        test,
        parameters: selectedParameters,
        charge: definitionData.charge ?? 0,
        values: { ...v, requestedDate: filter.date },
      };
      orders.investigationPayload(patient, [draft]);
      setItems((list) => [...list, draft]);
      // Web jaisa: add karne ke baad form reset — testId, package sab clear
      setV((current) => ({
        urgent: current.urgent,
        language: current.language,
        categoryId: current.categoryId,
        categoryName: current.categoryName,
        practitionerId: current.practitionerId,
        practitionerName: current.practitionerName,
        practitionerSpecializationId: current.practitionerSpecializationId,
        advice: current.advice,
        remark: current.remark,
        indications: "",
      }));
      setSelected([]);
      setAddSheetOpen(false);
      setDraftError("");
    } catch (e) {
      const msg = (e as Error).message;
      setDraftError(msg);
      swal.warning("Investigation Incomplete", msg);
    }
  }
  async function chooseTemplate(templateId: string) {
    setFilter((current) => ({ ...current, template: templateId }));
    if (!templateId) return;
    try {
      const templateRows = await orders.loadInvestigationTemplate(templateId);
      const drafts: orders.InvestigationDraft[] = [];
      for (const row of templateRows) {
        const id = text(row, "investigationId", "investigation_id", "testTypeId", "testTypeID");
        const templateTest = (types.data || []).find((candidate) => text(candidate, "id") === id);
        if (!templateTest) continue;
        const definitionData = await orders.loadInvestigationDefinition(patient, templateTest);
        drafts.push({
          test: templateTest,
          parameters: definitionData.parameters,
          charge: definitionData.charge ?? 0,
          values: { ...v, templateId, requestedDate: filter.date },
        });
      }
      if (!drafts.length) throw new Error("This template has no investigations available for the selected patient.");
      setItems((current) => [...current, ...drafts]);
      setDraftError("");
    } catch (e) {
      setDraftError(e instanceof Error ? e.message : "Unable to load investigation template.");
    }
  }
  const save = () => orders.saveInvestigations(
      patient,
      items.map((item) => ({ ...item, values: { ...item.values, ...v } })),
    ),
    after = async () => {
      setItems([]);
      await history.reload();
    };
  const patientName = text(patient, "patient_name", "patientname", "name") || "Patient";
  const patientDoctor = text(patient, "practitioner_name", "practitionername", "doctorName") || "Doctor not available";
  const patientWard = [text(patient, "wardname", "wardName"), text(patient, "bedname", "bedName")].filter(Boolean).join(" / ") || "Ward not available";
  const reviewDetails = {
    doctor: patientDoctor,
    ward: patientWard,
    date: filter.date || "Today",
    advice: v.advice || "",
    language: v.language || "English",
    investigations: items.map((item) => ({
      name: text(item.test, "name", "testTypeName"),
      indications: item.values.indications || "",
      urgent: item.values.urgent === "true",
      parameters: item.parameters.map((parameter) => text(parameter, "parameterName", "name")),
    })),
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"}>
    
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View><Label>Request investigation</Label><Muted>Select tests and send them to the lab.</Muted></View>
          <Ionicons name="flask-outline" size={24} color={c.primary} />
        </View>
        <ErrorNotice message={types.error || lookups.error || parameters.error || draftError} />
      </Card>
      <PrescriptionAccordion title="Filters" subtitle={filtersOpen ? "Refine location, date, category or template" : "Optional filters"} open={filtersOpen} onPress={() => setFiltersOpen((open) => !open)}>
        <Label>Patient Name</Label>
        <View style={{ padding: 12, borderRadius: 13, backgroundColor: c.soft, marginBottom: 12 }}><Text style={{ color: c.ink, fontFamily: fonts.medium }}>{patientName}</Text></View>
        <PrescriptionPicker label="Location" value={filter.location} options={locationOptions} onChange={(location) => setFilter((current) => ({ ...current, location }))} placeholder="All locations" disabled={types.loading || lookups.loading} />
        <DateField
          label="Date / time"
          value={filter.date}
          outputFormat="dmy"
          disabled={action.busy}
          onChange={(date) => setFilter((current) => ({ ...current, date }))}
        />
        <PrescriptionPicker label="Investigation category" value={filter.category} options={categoryOptions} onChange={(category) => { const selectedCategory = (lookups.data?.categories || []).find((r) => text(r, "id", "jobtitleId", "jobtitle_id") === category); setFilter((current) => ({ ...current, category })); setV((current) => ({ ...current, categoryId: category, categoryName: text(selectedCategory || {}, "jobtitle", "jobTitle", "name") })); }} placeholder="All categories" disabled={types.loading || lookups.loading} />
        <PrescriptionPicker label="Investigation template" value={filter.template} options={templateOptions} onChange={chooseTemplate} placeholder="Select template" disabled={lookups.loading || types.loading || action.busy} />
        <Button title="Clear filters" secondary onPress={() => setFilter({ location: "", category: "", template: "", date: "" })} />
      </PrescriptionAccordion>
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <View><Label>Selected investigations</Label><Muted>{items.length ? `${items.length} test${items.length === 1 ? "" : "s"} selected` : "No investigations added"}</Muted></View>
          {/* <Button title="Add investigation" icon="add" disabled={action.busy || types.loading} onPress={() => { setDraftError(""); setAddSheetOpen(true); }} /> */}
        </View>
        {items.map((item, index) => {
          const name = text(item.test, "name", "testTypeName") || "Investigation";
          return (
            <Card key={`${text(item.test, "id")}-${index}`}>
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Label>{index + 1}. {name}</Label>
                  <Muted>Indications: {item.values.indications || "Not provided"}</Muted>
                  <Muted>Parameters: {item.parameters.map((p) => text(p, "parameterName", "name")).join(", ")}</Muted>
                  <Muted>Charge: {item.charge}</Muted>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${name}`} onPress={() => setItems((list) => list.filter((_, n) => n !== index))} hitSlop={8}>
                  <Ionicons name="trash-outline" size={20} color={c.error} />
                </Pressable>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><Switch value={item.values.urgent === "true"} onValueChange={(urgent) => setItems((list) => list.map((current, n) => n === index ? { ...current, values: { ...current.values, urgent: urgent ? "true" : "false" } } : current))} /><Text style={{ color: c.ink, fontFamily: fonts.medium, fontSize: 13 }}>Urgent</Text></View>
                <Text style={{ color: item.values.urgent === "true" ? c.error : c.muted, fontFamily: fonts.semibold, fontSize: 12 }}>{item.values.urgent === "true" ? "Priority request" : "Routine"}</Text>
              </View>
            </Card>
          );
        })}
        {!items.length ? <Muted>Add an investigation to see it here as a card.</Muted> : null}
        <Button title="+ Add investigation" secondary disabled={action.busy || types.loading} onPress={() => { setDraftError(""); setAddSheetOpen(true); }} />
      </Card>
      <PrescriptionAccordion title="Doctor, advice & template" subtitle={`${patientDoctor} · ${v.language || "English"}`} open onPress={() => {}}>
        <PrescriptionPicker label="Doctor" value={v.practitionerId || text(patient, "practitionerid", "practitionerId")} options={practitionerOptions} onChange={(practitionerId) => {
          const doctor = (lookups.data?.practitioners || []).find((r) => text(r, "id", "practitionerId", "practitionerid") === practitionerId);
          setV((current) => ({ ...current, practitionerId, practitionerName: text(doctor || {}, "practitionername", "name", "practitionerName", "fullName", "fullname"), practitionerSpecializationId: text(doctor || {}, "specializationid", "specializationId") }));
        }} placeholder={patientDoctor} disabled={lookups.loading || action.busy} />
        <Field label="Advice" placeholder="Enter advice for the laboratory" value={v.advice || ""} onChangeText={(advice) => setV((current) => ({ ...current, advice }))} editable={!action.busy} multiline />
        <Field label="Remark" placeholder="Optional remark" value={v.remark || ""} onChangeText={(remark) => setV((current) => ({ ...current, remark }))} editable={!action.busy} multiline />
        <Label>Advice language</Label>
        <View style={{ flexDirection: "row", gap: 8, marginBottom: 8 }}>
          {["English", "Hindi", "Marathi"].map((language) => <Pressable key={language} accessibilityRole="button" onPress={() => setV((current) => ({ ...current, language }))} style={{ paddingVertical: 9, paddingHorizontal: 13, borderRadius: 18, backgroundColor: v.language === language ? c.primary : c.soft }}><Text style={{ color: v.language === language ? c.white : c.primary, fontFamily: fonts.medium, fontSize: 12 }}>{language}</Text></Pressable>)}
        </View>
        <PrescriptionPicker label="Template" value={filter.template} options={templateOptions} onChange={chooseTemplate} placeholder="Select template" disabled={lookups.loading || types.loading || action.busy} />
      </PrescriptionAccordion>
      <View style={{ padding: 4, paddingTop: 2, paddingBottom: 12 }}>
        <Button title="Save investigation request" disabled={!items.length || action.busy} onPress={() => action.prompt("Save investigation request", reviewDetails, save, after)} />
      </View>
      <PrescriptionBottomSheet title="Add investigation" visible={addSheetOpen} onClose={() => {
          setAddSheetOpen(false);
          setDraftError("");
          // Web jaisi behaviour: sheet close hone par testId reset karo taaki
          // dobara open karne par pehle wala test pre-loaded na ho.
          setV((current) => ({ ...current, testId: "", packageRowId: "", packageId: "", packageTestIds: "", packageName: "" }));
          setSelected([]);
        }} footer={<View style={{ flexDirection: "row", gap: 10 }}><View style={{ flex: 1 }}><Button title="Cancel" secondary onPress={() => {
          setAddSheetOpen(false);
          setDraftError("");
          setV((current) => ({ ...current, testId: "", packageRowId: "", packageId: "", packageTestIds: "", packageName: "" }));
          setSelected([]);
        }} /></View><View style={{ flex: 1 }}><Button title={parameters.loading && testId ? "Loading…" : "Add"} disabled={action.busy || parameters.loading || !definitionData || !selected.length} onPress={add} /></View></View>}>
        <ErrorNotice message={parameters.error || charge.error || draftError} />
        <PrescriptionPicker label="Package" value={v.packageRowId || v.packageId || ""} options={packageOptions} onChange={(packageRowId) => { const selectedPackage = (lookups.data?.packages || []).find((r) => text(r, "id", "parentId", "packageId", "package_id") === packageRowId || text(r, "parentId", "packageId", "package_id") === packageRowId); const packageId = text(selectedPackage || {}, "parentId", "id", "packageId", "package_id"); const packageTestIds = text(selectedPackage || {}, "investigationTypeId", "investigationTypeID").split(",").map((id) => id.trim()).filter((id) => id && id !== "0"); const firstTestId = packageTestIds[0] || packageId; setSelected([]); setV((current) => ({ ...current, packageRowId, packageId, packageTestIds: packageTestIds.join(","), packageName: text(selectedPackage || {}, "packageName", "name", "package_name"), remark: text(selectedPackage || {}, "defaultRemark", "default_remark") || current.remark || "", testId: firstTestId })); }} disabled={types.loading || lookups.loading || action.busy} placeholder="Select package" inline />
        <PrescriptionPicker label="Investigation type" value={v.testId || ""} options={addTypeOptions} onChange={(testId) => { setSelected([]); setV((current) => ({ ...current, packageRowId: "", packageId: "", packageTestIds: "", packageName: "", testId })); }} onQueryChange={() => {}} disabled={types.loading || action.busy} placeholder={types.loading ? "Loading investigations..." : "Select investigation"} inline />
        <Field label="Search code" placeholder="0" value={v.searchCode || (test ? text(test, "code", "testCode") || "0" : "0")} onChangeText={(searchCode) => setV((current) => ({ ...current, searchCode }))} onBlur={() => setSearchCodeQuery((v.searchCode || "").trim())} onSubmitEditing={() => setSearchCodeQuery((v.searchCode || "").trim())} editable={!action.busy} />
        <Field label="Indications" placeholder="Why is this investigation required?" value={v.indications || ""} onChangeText={(indications) => setV((current) => ({ ...current, indications }))} editable={!action.busy} multiline />
        {/* Parameters section — skeleton while loading, list when ready */}
        {testId ? (
          parameters.loading ? (
            <View style={{ marginTop: 4 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                <Label>Parameters</Label>
                <View style={{ width: 80, height: 30, borderRadius: 10, backgroundColor: c.soft }} />
              </View>
              {[1, 2, 3].map((n) => (
                <View key={n} style={{ height: 44, borderRadius: 12, backgroundColor: c.soft, marginBottom: 8, opacity: 1 - n * 0.2 }} />
              ))}
              <Muted>Loading parameters…</Muted>
            </View>
          ) : definitionData ? (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}><Label>Parameters</Label><Button title="Select all" secondary onPress={() => setSelected(definitionData.parameters.map((p) => text(p, "parameterId", "parameterid")))} /></View>
              {definitionData.parameters.map((parameter, index) => {
                const id = text(parameter, "parameterId", "parameterid");
                const active = selected.includes(id);
                return <Pressable key={`${id}-${index}`} accessibilityRole="checkbox" accessibilityState={{ checked: active }} onPress={() => setSelected((list) => active ? list.filter((value) => value !== id) : [...list, id])} style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: active ? c.primary : c.line, backgroundColor: active ? c.soft : c.white, marginBottom: 8 }}><Ionicons name={active ? "checkbox" : "square-outline"} size={20} color={active ? c.primary : c.muted} /><Text style={{ flex: 1, color: c.ink, fontFamily: fonts.medium }}>{text(parameter, "parameterName", "name")}</Text></Pressable>;
              })}
              <Muted>{charge.loading ? "Loading configured charge…" : `Configured charge: ${definitionData.charge ?? "…"}`}</Muted>
            </>
          ) : null
        ) : <Muted>Select an investigation to load its parameters.</Muted>}
      </PrescriptionBottomSheet>
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <View>
            <Label>Requested investigations</Label>
            <Muted>{history.data?.length ? `${history.data.length} test${history.data.length === 1 ? "" : "s"} requested` : "No investigations yet"}</Muted>
          </View>
          <Button title="Refresh" secondary onPress={history.reload} disabled={history.loading} />
        </View>
        <ErrorNotice message={history.error} />
        {history.loading ? (
          <Muted>Loading requested investigations…</Muted>
        ) : history.data && history.data.length > 0 ? (
          history.data.map((row, index) => {
            const testName = text(row, "test_name", "testTypeName", "investigation_name", "name") || "Investigation";
            const reqDate = text(row, "request_date", "formatedDate", "datetime", "date");
            const doctorName = text(row, "practitionnername", "practitioner_name", "doctorName");
            const reqId = text(row, "investigation_request_id", "investigationRequestId", "id");
            const isCancelled = text(row, "cancle_investigation_status", "cancel_status") === "1";
            return (
              <View
                key={`${reqId || index}-${index}`}
                style={{
                  padding: 14,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: c.line,
                  backgroundColor: c.white,
                  marginBottom: 10,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.ink, fontFamily: fonts.semibold, fontSize: 15, marginBottom: 4 }}>
                      {index + 1}. {testName}
                    </Text>
                    {doctorName ? (
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 }}>
                        <Ionicons name="person-outline" size={14} color={c.muted} />
                        <Text style={{ color: c.muted, fontFamily: fonts.regular, fontSize: 12 }}>{doctorName}</Text>
                      </View>
                    ) : null}
                    {reqDate ? (
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 3 }}>
                        <Ionicons name="calendar-outline" size={14} color={c.muted} />
                        <Text style={{ color: c.muted, fontFamily: fonts.regular, fontSize: 12 }}>{reqDate}</Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={{ alignItems: "flex-end", gap: 4 }}>
                    <View
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                        borderRadius: 8,
                        backgroundColor: isCancelled ? "#FDE8E8" : c.soft,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 11,
                          fontFamily: fonts.medium,
                          color: isCancelled ? c.error : c.primary,
                        }}
                      >
                        {isCancelled ? "Cancelled" : "Requested"}
                      </Text>
                    </View>
                    {reqId ? (
                      <Text style={{ fontSize: 11, color: c.muted, fontFamily: fonts.regular }}>
                        #{reqId}
                      </Text>
                    ) : null}
                  </View>
                </View>
              </View>
            );
          })
        ) : (
          <Muted>No requested investigations found for this patient.</Muted>
        )}
      </Card>
      {action.feedback}
    </KeyboardAvoidingView>
  );
}
