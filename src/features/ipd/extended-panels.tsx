import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Button, Card, ErrorNotice, Field, Label, Loading, Muted } from "../../components/ui";
import { TaskSelect } from "../../components/form-controls";
import { RecordCard } from "../../components/records";
import { useResource } from "../../hooks/useResource";
import {
  getSessionGeneration,
  assertSessionGeneration,
} from "../../core/client";
import { text, localDate, type RecordData } from "../../core/contracts";
import { loadWardList, optionRow, ipdLookup } from "../../services/ipd";
import { loadInvestigationLetterhead } from "../../services/ipd-orders";
import { loadPractitioners } from "../../services/ipd-admission";
import * as api from "../../services/ipd-extended";
import { IpdFormFields } from "./form";
import { choice, field, useIpdAction } from "./panel-kit";
import { BarcodeScannerModal } from "../../components/barcode-scanner-modal";
import { ipdReportHtml, treatmentReportHtml } from "./report-model";
import { printIpdReport, shareIpdPdf } from "./reports";
import { colors as c, elevation, fonts, radius } from "../../theme";
export function ReportButtons({
  title,
  patient,
  data,
  treatment = false,
  showShare = true,
}: {
  title: string;
  patient: RecordData;
  data: unknown;
  treatment?: boolean;
  showShare?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const run = async (share = false) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const letterhead = await loadInvestigationLetterhead().catch(() => ({}));
      const html = treatment
        ? treatmentReportHtml(patient, data, letterhead)
        : ipdReportHtml(title, patient, [{ title, data }], letterhead);
      await (share
        ? shareIpdPdf(html, "portrait")
        : printIpdReport(html, "portrait"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button
        title={treatment ? "Print" : "Print " + title.toLowerCase()}
        secondary
        busy={busy}
        onPress={() => void run()}
      />
      {showShare ? (
        <Button
          title="Export / share PDF"
          secondary
          disabled={busy}
          onPress={() => void run(true)}
        />
      ) : null}
      {error ? <ErrorNotice message={error} /> : null}
    </>
  );
}
export function DocumentsPanel({ patient }: { patient: RecordData }) {
  const [v, setV] = useState<Record<string, string>>({
      documentType: "Medical Record",
    }),
    [files, setFiles] = useState<api.IpdDocument[]>([]),
    [error, setError] = useState(""),
    [picking, setPicking] = useState(false),
    action = useIpdAction(patient || undefined),
    existing = useResource(
      useCallback(() => api.loadDocuments(patient), [patient]),
    );
  async function pick() {
    if (picking) return;
    setPicking(true);
    setError("");
    const generation = getSessionGeneration();
    try {
      const Picker = await import("expo-document-picker");
      const result = await Picker.getDocumentAsync({
        type: ["application/pdf", "image/png", "image/jpeg"],
        copyToCacheDirectory: true,
        multiple: false,
        base64: true,
      });
      assertSessionGeneration(generation);
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset.size || asset.size > 2 * 1024 * 1024)
        throw new Error("Choose a PDF, PNG or JPEG file up to 2 MB.");
      let dataUrl = "";
      if (Platform.OS === "web") {
        if (asset.uri.startsWith("data:")) dataUrl = asset.uri;
        else if (asset.file)
          dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () =>
              reject(new Error("Could not read the file."));
            reader.readAsDataURL(asset.file!);
          });
      } else {
        const { File, Paths } = await import("expo-file-system"),
          copy = new File(asset.uri);
        try {
          dataUrl =
            "data:" +
            (asset.mimeType || "application/octet-stream") +
            ";base64," +
            (await copy.base64());
        } finally {
          if (asset.uri.startsWith(Paths.cache.uri)) copy.delete();
        }
      }
      assertSessionGeneration(generation);
      const item = {
        name: asset.name,
        mimeType: asset.mimeType || "",
        size: asset.size,
        dataUrl,
      };
      api.documentPayload(patient, [...files, item], v);
      setFiles((current) => [...current, item]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPicking(false);
    }
  }
  const save = () => api.uploadDocuments(patient, files, v);
  const afterUpload = async () => {
    setFiles([]);
    await existing.reload();
  };
  return (
    <Card>
      <Label>Patient documents</Label>
      <Muted>
        PDF, PNG or JPEG files up to 2 MB each, attached to this admission.
      </Muted>
      <IpdFormFields
        id="documents"
        title="Document upload"
        fields={[
          {
            key: "documentType",
            label: "Document type",
            format: "select",
            options: api.documentTypes.map((value) => ({
              value,
              label: value,
            })),
          },
          field("description", "Document description"),
        ]}
        values={v}
        onChange={setV}
        disabled={action.busy || picking}
      />
      <Button
        title="Choose document"
        secondary
        busy={picking}
        disabled={action.busy}
        onPress={() => void pick()}
      />
      <ErrorNotice message={error || existing.error} />
      <Card>
        <Label>Existing patient documents</Label>
        <Button
          title="Refresh documents"
          secondary
          disabled={existing.loading}
          onPress={() => void existing.reload()}
        />
        {existing.loading ? <Loading /> : null}
        {!existing.loading && !existing.error && !existing.data?.length ? (
          <Muted>No documents found for this patient.</Muted>
        ) : null}
        {existing.data?.map((item, index) => (
          <Card key={text(item, "id", "documentId", "fileId") || `${text(item, "fileName", "filename", "name")}-${index}`}>
            <Label>{text(item, "fileName", "filename", "documentName", "name") || "Patient document"}</Label>
            <Muted>
              {text(item, "documentType", "type") || "Document"} · {text(item, "formattedDate", "lastmodified", "createdDate") || "Date unavailable"}
            </Muted>
            <Muted>Uploaded by {text(item, "updatedBy", "uploadby", "uploadedBy") || "Staff"}</Muted>
          </Card>
        ))}
      </Card>
      {files.map((f, i) => (
        <Card key={f.name}>
          <Label>{f.name}</Label>
          <Muted>
            {Math.ceil(f.size / 1024)} KB / {f.mimeType}
          </Muted>
          <Button
            title={"Remove document " + (i + 1)}
            secondary
            disabled={action.busy}
            onPress={() => setFiles((list) => list.filter((_, n) => n !== i))}
          />
        </Card>
      ))}
      <Button
        title="Review document upload"
        disabled={!files.length || action.busy}
        onPress={() =>
          action.prompt(
            "Upload patient documents",
            { ...v, files: files.map((f) => ({ name: f.name, size: f.size })) },
            save,
            afterUpload,
          )
        }
      />
      {action.feedback}
    </Card>
  );
}
const normalize = (list: RecordData[], idKey: string) =>
  list.map((r) => ({ ...r, id: text(r, idKey, "id") }));
export function OtPanel({ patient }: { patient: RecordData }) {
  const [v, setV] = useState<Record<string, string>>({
      kind: "0",
      date: localDate(),
      duration: "30",
      category: "planned",
    }),
    action = useIpdAction(patient || undefined),
    masters = useResource(
      useCallback(() => api.loadOtMasters(v.kind), [v.kind]),
    );
  const slots = useResource(
    useCallback(
      () =>
        v.roomId ? api.loadOtSlots(v.date, v.roomId) : Promise.resolve([]),
      [v.date, v.roomId],
    ),
  );
  const procedureResource = useResource(
    useCallback(
      () =>
        v.departmentId
          ? ipdLookup("PROCEDURENAMELIST", v.departmentId + "/" + v.kind)
          : Promise.resolve(masters.data?.procedures || []),
      [v.departmentId, v.kind, masters.data?.procedures],
    ),
  );
  const m = masters.data,
    surgeons = normalize(m?.surgeons || [], "surgeonId"),
    procedures = normalize(procedureResource.data || [], "procedureId"),
    assistants = normalize(m?.assistants || [], "assistingSurgeonId");
  const fields = [
    {
      key: "kind",
      label: "Booking type",
      format: "select" as const,
      options: [
        { value: "0", label: "OT" },
        { value: "1", label: "Panchakarma" },
      ],
    },
    choice(
      "departmentId",
      "OT department",
      normalize(m?.departments || [], "departmentId"),
      "departmentName",
      "name",
    ),
    choice("procedureId", "Procedure", procedures, "procedureName"),
    choice("roomId", "OT room", m?.rooms || [], "otRoomName"),
    field("date", "OT date", "date"),
    {
      key: "start",
      label: "OT start time",
      format: "select" as const,
      options: (slots.data || []).map((value) => ({ value, label: value })),
    },
    field("duration", "Duration minutes", "number"),
    choice("surgeonId", "Surgeon", surgeons, "surgeonName"),
    choice(
      "assistantId",
      "Assisting surgeon",
      assistants,
      "assistingSurgeonName",
    ),
    choice(
      "anesthesiaId",
      "Anesthetist",
      m?.anesthetists || [],
      "practitionerName",
    ),
    field("category", "OT category"),
    field("token", "OT token"),
    field("notes", "OT notes"),
  ];
  const save = () =>
    api.bookOt(
      patient,
      v,
      optionRow(procedures, v.procedureId, "procedure"),
      optionRow(surgeons, v.surgeonId, "surgeon"),
      v.assistantId
        ? optionRow(assistants, v.assistantId, "assistant")
        : undefined,
      v.anesthesiaId
        ? optionRow(m?.anesthetists || [], v.anesthesiaId, "anesthetist")
        : undefined,
    );
  return (
    <Card>
      <Label>OT / Panchakarma booking</Label>
      <ErrorNotice
        message={masters.error || slots.error || procedureResource.error}
      />
      <IpdFormFields
        id="ot"
        title="OT booking"
        fields={fields}
        values={v}
        onChange={(n) => {
          if (n.kind !== v.kind)
            n = {
              kind: n.kind,
              date: n.date,
              duration: n.duration,
              category: n.category,
            };
          else if (n.departmentId !== v.departmentId)
            n = { ...n, procedureId: "" };
          else if (n.roomId !== v.roomId || n.date !== v.date)
            n = { ...n, start: "" };
          setV(n);
        }}
        disabled={action.busy || masters.loading}
        onSubmit={() => action.run(save, slots.reload)}
      />
      <Button
        title="Review OT booking"
        disabled={action.busy || masters.loading || slots.loading}
        onPress={() => action.prompt("Book procedure", v, save, slots.reload)}
      />
      {action.feedback}
    </Card>
  );
}
export function MrdPanel({ patient }: { patient: RecordData }) {
  const data = useResource(useCallback(() => api.loadMrd(patient), [patient])),
    [v, setV] = useState<Record<string, string>>({}),
    action = useIpdAction(patient || undefined);
  const save = () => api.createMrd(patient, data.data || {}, v);
  return (
    <Card>
      <Label>Medical record department</Label>
      <ErrorNotice message={data.error} />
      {data.loading ? <Loading /> : null}
      {data.data && Object.keys(data.data).length ? (
        <RecordCard item={data.data} />
      ) : !data.loading && !data.error ? (
        <Muted>No MRD record has been created for this admission.</Muted>
      ) : null}
      <Button
        title="Refresh MRD record"
        secondary
        disabled={data.loading || action.busy}
        onPress={() => void data.reload()}
      />
      <IpdFormFields
        id="mrd"
        title="MRD filing"
        fields={[
          field("shelf", "Shelf number"),
          field("place", "MRD place"),
          field("remark", "MRD remark"),
        ]}
        values={v}
        onChange={setV}
        disabled={action.busy || data.loading}
        onSubmit={() => action.run(save, data.reload)}
      />
      <Button
        title="Review MRD record"
        disabled={action.busy || data.loading}
        onPress={() => action.prompt("Create MRD record", v, save, data.reload)}
      />
      {action.feedback}
    </Card>
  );
}
export function MedicineReturnPanel({
  patient,
  onBack,
}: {
  patient: RecordData;
  onBack?: () => void;
}) {
  const action = useIpdAction(patient || undefined);

  // Form & List State
  const [barcode, setBarcode] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [selectedMedicine, setSelectedMedicine] = useState<RecordData | null>(null);
  const [qty, setQty] = useState(1);
  const [medicinesToReturn, setMedicinesToReturn] = useState<
    { medicine: RecordData; refundQty: number }[]
  >([]);
  const [remark, setRemark] = useState("");
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [validationError, setValidationError] = useState("");

  const [items, setItems] = useState<RecordData[]>([]);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState("");
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadData = useCallback(
    async (code = "", autoSelect = false) => {
      setFetching(true);
      setFetchError("");
      try {
        const res = await api.loadMedicineReturns(patient, code.trim());
        const list = (res.items || []).map((r, i) => ({
          ...r,
          selectionId: String(i),
        }));
        setItems(list);

        if (code.trim()) {
          const clean = code.trim().toLowerCase();
          const matched =
            list.find((item) => {
              const b = text(
                item,
                "barcodeNumber",
                "barcode",
                "batchNo",
                "batch",
                "code",
              ).toLowerCase();
              return b === clean;
            }) || list[0];

          if (matched) {
            setSelectedMedicine(matched);
            setQty(1);
            setValidationError("");
          } else {
            setSelectedMedicine(null);
            setValidationError(
              `No returnable medicine found with barcode "${code.trim()}".`,
            );
          }
        }
      } catch (err) {
        setFetchError(
          err instanceof Error ? err.message : "Failed to load medicines.",
        );
      } finally {
        setFetching(false);
      }
    },
    [patient],
  );

  useEffect(() => {
    let cancelled = false;
    const fetchInitial = async () => {
      try {
        setFetching(true);
        const res = await api.loadMedicineReturns(patient, "");
        if (!cancelled) {
          const list = (res.items || []).map((r, i) => ({
            ...r,
            selectionId: String(i),
          }));
          setItems(list);
          setFetchError("");
        }
      } catch (err) {
        if (!cancelled) {
          setFetchError(
            err instanceof Error ? err.message : "Failed to load medicines.",
          );
        }
      } finally {
        if (!cancelled) setFetching(false);
      }
    };
    void fetchInitial();
    return () => {
      cancelled = true;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [patient]);

  // Case 1: When user scans with camera scanner (Immediate API hit)
  const handleBarcodeScanned = (scannedCode: string) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const clean = scannedCode.trim();
    setBarcode(clean);
    setValidationError("");
    void loadData(clean, true);
  };

  // Case 2: When user enters barcode manually (Debounced, does NOT hit on every single keystroke)
  const handleBarcodeChange = (code: string) => {
    setBarcode(code);
    setValidationError("");

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      void loadData(code, Boolean(code.trim()));
    }, 600);
  };

  // Submit on Enter / Done key
  const handleBarcodeSubmit = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    void loadData(barcode, Boolean(barcode.trim()));
  };

  // Clear barcode button (✕)
  const handleClearBarcode = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setBarcode("");
    setValidationError("");
    setSelectedMedicine(null);
    void loadData("", false);
  };

  const availableItems: RecordData[] = items;

  const handleSelectProduct = (item: RecordData) => {
    setSelectedMedicine(item);
    setQty(1);
    setProductModalOpen(false);
    setValidationError("");
  };

  const maxAvailable = selectedMedicine
    ? Number(
        selectedMedicine.returnQuantity ??
          selectedMedicine.availableQuantity ??
          selectedMedicine.quantity,
      ) || 1
    : 1;

  const handleAddMedicine = () => {
    if (!selectedMedicine) {
      setValidationError("Please select a product first.");
      return;
    }
    const saleId = text(selectedMedicine, "saleDetailId", "saleDetailsId");
    const prodId = text(selectedMedicine, "productId", "id");

    const alreadyAdded = medicinesToReturn.some((m) => {
      const s = text(m.medicine, "saleDetailId", "saleDetailsId");
      const p = text(m.medicine, "productId", "id");
      return (saleId && s === saleId) || (prodId && p === prodId);
    });

    if (alreadyAdded) {
      setValidationError("Product already added to return list.");
      return;
    }

    if (qty <= 0) {
      setValidationError("Enter a valid return quantity.");
      return;
    }

    if (qty > maxAvailable) {
      setValidationError(`Quantity cannot exceed available (${maxAvailable}).`);
      return;
    }

    setMedicinesToReturn((prev) => [
      ...prev,
      { medicine: selectedMedicine, refundQty: qty },
    ]);
    setSelectedMedicine(null);
    setQty(1);
    setBarcode("");
    setValidationError("");
  };

  const handleDeleteItem = (index: number) => {
    setMedicinesToReturn((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpdateRefundQty = (index: number, newQty: number) => {
    setMedicinesToReturn((prev) =>
      prev.map((item, i) => {
        if (i !== index) return item;
        const avail =
          Number(
            item.medicine.returnQuantity ??
              item.medicine.availableQuantity ??
              item.medicine.quantity,
          ) || 1;
        const valid = Math.max(1, Math.min(avail, newQty));
        return { ...item, refundQty: valid };
      }),
    );
  };

  const handleReturnSubmit = () => {
    if (!medicinesToReturn.length) return;
    action.run(
      () =>
        api.returnMedicines(
          patient,
          medicinesToReturn.map((m) => ({
            selection: m.medicine,
            quantity: m.refundQty,
          })),
          remark.trim(),
        ),
      async () => {
        setMedicinesToReturn([]);
        setRemark("");
        setSelectedMedicine(null);
        await loadData(barcode, false);
      },
    );
  };

  return (
    <View style={returnStyles.container}>
      {/* 1. Header with back button */}
      {/* <View style={returnStyles.headerRow}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={onBack}
            style={returnStyles.headerBackButton}
          >
            <Ionicons name="arrow-back" size={22} color={c.primary} />
          </Pressable>
        ) : null}
        <Text style={returnStyles.headerTitle}>Medicine Return</Text>
      </View> */}

      {/* 2. Compact Red Warning Banner */}
      <View style={returnStyles.warningBanner}>
        <Ionicons name="alert-circle" size={20} color="#DC2626" style={{ marginRight: 8 }} />
        <Text style={returnStyles.warningText}>
          Medicines included as charges will not be available for nurse return.
        </Text>
      </View>

      {/* 3. Patient Info Card */}
      {/* <View style={returnStyles.patientCard}>
        <View style={returnStyles.avatarCircle}>
          <Ionicons name="person" size={28} color="#2563EB" />
        </View>
        <View style={returnStyles.patientDetails}>
          <View style={returnStyles.patientDetailRow}>
            <Ionicons name="person-outline" size={14} color="#64748B" style={returnStyles.detailIcon} />
            <Text style={returnStyles.patientDetailText}>
              <Text style={returnStyles.detailLabel}>Patient Name: </Text>
              {patientName}
            </Text>
          </View>
          {mobile ? (
            <View style={returnStyles.patientDetailRow}>
              <Ionicons name="call-outline" size={14} color="#64748B" style={returnStyles.detailIcon} />
              <Text style={returnStyles.patientDetailText}>
                <Text style={returnStyles.detailLabel}>Mobile: </Text>
                {mobile}
              </Text>
            </View>
          ) : null}
          {doctor ? (
            <View style={returnStyles.patientDetailRow}>
              <Ionicons name="medical-outline" size={14} color="#64748B" style={returnStyles.detailIcon} />
              <Text style={returnStyles.patientDetailText}>
                <Text style={returnStyles.detailLabel}>Doctor: </Text>
                {doctor}
              </Text>
            </View>
          ) : null}
          {address ? (
            <View style={returnStyles.patientDetailRow}>
              <Ionicons name="location-outline" size={14} color="#64748B" style={returnStyles.detailIcon} />
              <Text style={returnStyles.patientDetailText}>
                <Text style={returnStyles.detailLabel}>Address: </Text>
                {address}
              </Text>
            </View>
          ) : null}
        </View>
      </View> */}

      <ErrorNotice message={fetchError} />

      {/* 4. Add Medicine Section Card */}
      <Card>
        <Text style={returnStyles.sectionTitle}>Add Medicine</Text>

        {/* Barcode input with mobile camera scanner trigger */}
        <View style={returnStyles.barcodeRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Scan barcode with camera"
            onPress={() => setScannerOpen(true)}
            hitSlop={6}
            style={returnStyles.barcodeIconBtn}
          >
            <Ionicons
              name="barcode-outline"
              size={22}
              color={c.primary}
            />
          </Pressable>
          <TextInput
            placeholder="Scan or Enter Barcode"
            placeholderTextColor="#94A3B8"
            value={barcode}
            onChangeText={handleBarcodeChange}
            onSubmitEditing={handleBarcodeSubmit}
            returnKeyType="search"
            style={returnStyles.barcodeInput}
          />
          {fetching ? (
            <ActivityIndicator size="small" color={c.primary} style={{ marginRight: 6 }} />
          ) : null}
          {barcode ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear barcode"
              onPress={handleClearBarcode}
              hitSlop={8}
              style={{ marginRight: 6 }}
            >
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Scan barcode with camera"
            onPress={() => setScannerOpen(true)}
            style={({ pressed }) => [
              returnStyles.scanButton,
              pressed && { opacity: 0.75 },
            ]}
          >
            <Ionicons name="camera-outline" size={16} color={c.primary} />
            <Text style={returnStyles.scanButtonText}>Scan</Text>
          </Pressable>
        </View>

        {/* Product selector dropdown */}
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setSearchQuery("");
            setProductModalOpen(true);
          }}
          style={returnStyles.dropdownButton}
        >
          <Text
            numberOfLines={1}
            style={[
              returnStyles.dropdownButtonText,
              !selectedMedicine && { color: "#94A3B8" },
            ]}
          >
            {selectedMedicine
              ? text(selectedMedicine, "productName")
              : "Select Product Name"}
          </Text>
          <Ionicons name="chevron-down" size={18} color="#64748B" />
        </Pressable>

        {/* Location display */}
        <View style={returnStyles.locationBox}>
          <Text style={returnStyles.locationText}>
            {text(
              selectedMedicine || {},
              "locationName",
              "retailerName",
              "warehouseName",
            ) || "OPD PHARMACY"}
          </Text>
          <Ionicons name="chevron-down" size={18} color="#64748B" />
        </View>

        {/* Qty row and + Add button */}
        <View style={returnStyles.qtyActionRow}>
          <View style={returnStyles.qtyContainer}>
            <Text style={returnStyles.qtyLabel}>Qty</Text>
            <TextInput
              keyboardType="number-pad"
              value={String(qty)}
              onChangeText={(txt) => {
                const n = parseInt(txt) || 0;
                setQty(n);
              }}
              style={returnStyles.qtyInput}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => setQty((prev) => Math.min(maxAvailable, prev + 1))}
              style={returnStyles.qtyPlusButton}
            >
              <Ionicons name="add" size={18} color="#FFFFFF" />
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={handleAddMedicine}
            style={returnStyles.addButton}
          >
            <Text style={returnStyles.addButtonText}>Add</Text>
          </Pressable>
        </View>

        {validationError ? (
          <Text style={returnStyles.errorText}>{validationError}</Text>
        ) : null}
      </Card>

      {/* 5. Medicines to Return Section */}
      <View style={{ marginTop: 14 }}>
        <Text style={returnStyles.sectionTitle}>Medicines to Return</Text>

        {medicinesToReturn.length === 0 ? (
          <View style={returnStyles.emptyReturnBox}>
            <Ionicons name="medkit-outline" size={32} color="#94A3B8" />
            <Text style={returnStyles.emptyReturnText}>
              No medicines added to return list yet. Select a product above and click Add.
            </Text>
          </View>
        ) : (
          medicinesToReturn.map((item, index) => {
            const prodName = text(item.medicine, "productName") || "Medicine";
            const batch = text(item.medicine, "batchNo", "batch", "batchNumber") || "-";
            const expiry = text(item.medicine, "expiryDate", "expiry", "expDate") || "-";
            const avail =
              Number(
                item.medicine.returnQuantity ??
                  item.medicine.availableQuantity ??
                  item.medicine.quantity,
              ) || 1;

            return (
              <View key={index} style={returnStyles.returnItemCard}>
                <View style={{ flex: 1 }}>
                  <Text style={returnStyles.returnItemTitle}>
                    {index + 1}. {prodName}
                  </Text>
                  <Text style={returnStyles.returnItemSub}>
                    Batch: {batch}  |  Expiry: {expiry}
                  </Text>
                  <Text style={returnStyles.returnItemAvail}>
                    Available Qty: {avail}
                  </Text>
                  <View style={returnStyles.refundQtyRow}>
                    <Text style={returnStyles.refundQtyLabel}>Refund Qty: </Text>
                    <TextInput
                      keyboardType="number-pad"
                      value={String(item.refundQty)}
                      onChangeText={(val) => {
                        const n = parseInt(val) || 1;
                        handleUpdateRefundQty(index, n);
                      }}
                      style={returnStyles.refundQtyInput}
                    />
                  </View>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Delete medicine"
                  onPress={() => handleDeleteItem(index)}
                  style={returnStyles.deleteButton}
                >
                  <Ionicons name="trash" size={22} color="#DC2626" />
                </Pressable>
              </View>
            );
          })
        )}
      </View>

      {/* 6. Remark Section */}
      <View style={{ marginTop: 14 }}>
        <Text style={returnStyles.sectionTitle}>Remark</Text>
        <TextInput
          placeholder="Enter Remark"
          placeholderTextColor="#94A3B8"
          value={remark}
          onChangeText={setRemark}
          style={returnStyles.remarkInput}
        />
      </View>

      {/* 7. Sticky / Bottom Return button */}
      <View style={returnStyles.bottomBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Return medicine"
          disabled={medicinesToReturn.length === 0 || action.busy}
          onPress={handleReturnSubmit}
          style={[
            returnStyles.returnSubmitButton,
            (medicinesToReturn.length === 0 || action.busy) && { opacity: 0.5 },
          ]}
        >
          <Text style={returnStyles.returnSubmitText}>
            {action.busy ? "Returning..." : "Return"}
          </Text>
        </Pressable>
      </View>

      {action.feedback}

      {/* Product Selection Modal */}
      <Modal visible={productModalOpen} transparent animationType="slide">
        <View style={returnStyles.modalBackdrop}>
          <View style={returnStyles.modalSheet}>
            <View style={returnStyles.modalHeader}>
              <Text style={returnStyles.modalTitle}>Select Product</Text>
              <Pressable onPress={() => setProductModalOpen(false)}>
                <Ionicons name="close-circle-outline" size={26} color="#64748B" />
              </Pressable>
            </View>
            <View style={returnStyles.modalSearchRow}>
              <Ionicons name="search-outline" size={18} color="#64748B" />
              <TextInput
                placeholder="Search product name..."
                placeholderTextColor="#94A3B8"
                value={searchQuery}
                onChangeText={setSearchQuery}
                style={returnStyles.modalSearchInput}
              />
            </View>
            <ScrollView style={{ maxHeight: 350 }}>
              {availableItems
                .filter((item) =>
                  text(item, "productName")
                    .toLowerCase()
                    .includes(searchQuery.trim().toLowerCase()),
                )
                .map((item, idx) => (
                  <Pressable
                    key={idx}
                    onPress={() => handleSelectProduct(item)}
                    style={returnStyles.productOptionRow}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={returnStyles.productOptionName}>
                        {text(item, "productName")}
                      </Text>
                      <Text style={returnStyles.productOptionSub}>
                        Bill: {text(item, "pharmacySequenceNumber", "billNo") || "-"}  •  Available:{" "}
                        {text(item, "returnQuantity", "availableQuantity", "quantity") || 1}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
                  </Pressable>
                ))}
              {availableItems.length === 0 ? (
                <Text style={returnStyles.emptyOptionText}>
                  No returnable medicines found for this patient.
                </Text>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Camera Barcode Scanner Modal */}
      <BarcodeScannerModal
        visible={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleBarcodeScanned}
      />
    </View>
  );
}
export function AdmissionDetailsPanel({
  patient,
  onSaved,
}: {
  patient: RecordData;
  onSaved?: () => void;
}) {
  const data = useResource(
    useCallback(() => api.loadAdmissionFormData(patient), [patient]),
  );

  return (
    <AdmissionDetailsForm
      key={
        text(patient, "admissionid") + "_" + (data.data ? "loaded" : "pending")
      }
      patient={patient}
      initialData={data.data || {}}
      loading={data.loading}
      error={data.error}
      onReload={data.reload}
      onSaved={onSaved}
    />
  );
}

function AdmissionDetailsForm({
  patient,
  initialData,
  loading,
  error,
  onReload,
  onSaved,
}: {
  patient: RecordData;
  initialData: RecordData;
  loading: boolean;
  error?: string;
  onReload: () => Promise<void>;
  onSaved?: () => void;
}) {
  const wards = useResource(loadWardList);
  const practitioners = useResource(loadPractitioners);
  const specializations = useResource(api.loadSpecializations);
  const relations = useResource(api.loadRelations);
  const referrals = useResource(api.loadReferrals);
  const otPlans = useResource(api.loadOtPlans);
  const action = useIpdAction(patient || undefined);

  const d = initialData;
  // Form states initialized from data or patient
  const [relativeName, setRelativeName] = useState<string>(
    () =>
      text(d, "relative_name") ||
      text(patient, "fathername", "emergencycontactname") ||
      "",
  );
  const [relativeRelation, setRelativeRelation] = useState<string>(
    () => text(d, "relative_relation") || text(d, "relationName") || "",
  );
  const [relativeContact, setRelativeContact] = useState<string>(
    () =>
      text(d, "relative_contact") ||
      text(patient, "emergencycontactnumber") ||
      "",
  );
  const [patientContact, setPatientContact] = useState<string>(
    () =>
      text(d, "patientContact", "contact_number") ||
      text(patient, "contact_number", "mobile_number") ||
      "",
  );
  const [mlc, setMlc] = useState<string>(
    () => text(d, "ismlc", "mlccase") || "0",
  );
  const [mlcNo, setMlcNo] = useState<string>(
    () => text(d, "mlcno", "mlcNo") || "",
  );
  const [mlcRefDoctorId, setMlcRefDoctorId] = useState<string>(
    () => text(d, "mlc_ref_doctor_id", "mlcRefDoctorId") || "",
  );
  const [mlcRemark, setMlcRemark] = useState<string>(
    () => text(d, "mlc_remark", "mlcRemarks", "mlcRemark") || "",
  );
  const [claimId, setClaimId] = useState<string>(
    () => text(d, "claimId", "claimid") || "",
  );
  const [specializationId, setSpecializationId] = useState<string>(
    () =>
      text(d, "specialization_id", "speciality") ||
      text(patient, "speciality", "specialization_id") ||
      "",
  );
  const [practitionerId, setPractitionerId] = useState<string>(
    () =>
      text(d, "practitionerid") ||
      text(patient, "practitionerid", "practitioner_id") ||
      "",
  );
  const [seenDrId, setSeenDrId] = useState<string>(
    () => text(d, "seenDrId", "seenByDrPractitionerId") || "",
  );
  const [referralId, setReferralId] = useState<string>(
    () =>
      text(d, "refferd_by_doctorid", "referenceid") ||
      text(patient, "referralid", "referralId") ||
      "",
  );
  const [associateConsultants, setAssociateConsultants] = useState<string[]>(
    () => {
      const sec = text(d, "secondary_consultant", "secondary_consultantids");
      return sec
        ? sec
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    },
  );
  const [otPlanId, setOtPlanId] = useState<string>(
    () => text(d, "otPlanId") || "",
  );
  const [weightAdmission, setWeightAdmission] = useState<string>(
    () => text(d, "weightAdmission", "weight") || "",
  );
  const [rateCategory, setRateCategory] = useState<string>(
    () => text(d, "rateCategory") || text(patient, "wardid", "wardId") || "",
  );

  // Options mapping
  const relationOptions = React.useMemo(() => {
    const list = (relations.data || []).map((r) => {
      const rel = String(r.relation || r.name || "").trim();
      return { value: rel, label: rel };
    });
    return [
      { value: "", label: "-- Select Relation --" },
      ...list,
    ];
  }, [relations.data]);

  const practitionerOptions = React.useMemo(() => {
    const list = (practitioners.data || [])
      .filter(
        (p) =>
          p.practitionername && p.practitionername !== "Select Practitioner",
      )
      .map((p) => ({
        value: String(p.id),
        label: String(p.practitionername),
        detail: text(p, "specialization_name", "owner_qualification"),
      }));
    return [
      { value: "", label: "-- Select Primary Consultant --" },
      ...list,
    ];
  }, [practitioners.data]);

  const specializationOptions = React.useMemo(() => {
    const list = (specializations.data || []).map((s) => ({
      value: String(s.id),
      label: String(s.name || s.specialization_name || ""),
    }));
    return [
      { value: "", label: "-- Select Speciality --" },
      ...list,
    ];
  }, [specializations.data]);

  const referralOptions = React.useMemo(() => {
    const list = (referrals.data || []).map((r) => ({
      value: String(r.id),
      label: String(r.name || r.doctorname || ""),
      detail: text(r, "mobile", "contact"),
    }));
    return [
      { value: "", label: "-- Select Referral Doctor --" },
      ...list,
    ];
  }, [referrals.data]);

  const otPlanOptions = React.useMemo(() => {
    const map = new Map<string, string>();

    // 1. Existing OT plan from patient admission/discharge record if any
    const curId = text(initialData, "otPlanId", "otplanId");
    const curName = text(initialData, "otPlanName", "otplanName");
    if (curId && curId !== "0" && curName) {
      map.set(String(curId), curName);
    }

    // 2. From server master list
    (otPlans.data || []).forEach((o) => {
      const val =
        text(o, "otPlanId", "otplanId", "planId", "id") ||
        String(o.otPlanId ?? o.otplanId ?? o.id ?? "");
      const lbl =
        text(o, "otPlanName", "otplanName", "planName", "name", "plan") ||
        String(o.otPlanName ?? o.otplanName ?? o.name ?? "");
      if (val && val !== "0" && lbl && lbl.toLowerCase() !== "select ot plan") {
        map.set(String(val), lbl);
      }
    });

    // 3. Clinical Standard OT Plans if master table has no items
    if (map.size === 0) {
      const standardPlans = [
        { id: "1", name: "Emergency OT" },
        { id: "2", name: "Elective OT" },
        { id: "3", name: "Minor OT" },
        { id: "4", name: "Major OT" },
        { id: "5", name: "Day Care OT" },
        { id: "6", name: "General Surgery OT" },
        { id: "7", name: "Orthopedic OT" },
        { id: "8", name: "Cardiac OT" },
        { id: "9", name: "Ophthalmic OT" },
        { id: "10", name: "ENT OT" },
        { id: "11", name: "Neuro Surgery OT" },
      ];
      standardPlans.forEach((p) => map.set(p.id, p.name));
    }

    return [
      { value: "", label: "-- Select OT Plan --" },
      ...Array.from(map.entries()).map(([value, label]) => ({
        value,
        label,
      })),
    ];
  }, [otPlans.data, initialData]);

  const wardOptions = React.useMemo(() => {
    const list = (wards.data || []).map((w) => ({
      value: String(w.id || w.wardid),
      label: String(w.wardname || w.name),
    }));
    return [
      { value: "", label: "-- Select Rate Category --" },
      ...list,
    ];
  }, [wards.data]);

  const seenDoctorOptions = React.useMemo(() => {
    return [
      { value: "", label: "-- Select Seen By Dr. --" },
      ...practitionerOptions.filter((p) => p.value !== ""),
    ];
  }, [practitionerOptions]);

  const associateConsultantOptions = React.useMemo(() => {
    return [
      { value: "", label: "-- Select Associate Consultant --" },
      ...practitionerOptions.filter(
        (p) => p.value !== "" && !associateConsultants.includes(p.value),
      ),
    ];
  }, [practitionerOptions, associateConsultants]);

  const mlcOptions = [
    { value: "0", label: "No" },
    { value: "1", label: "Yes" },
  ];

  const addAssociateConsultant = (id: string) => {
    if (!id) return;
    if (!associateConsultants.includes(id)) {
      setAssociateConsultants([...associateConsultants, id]);
    }
  };

  const removeAssociateConsultant = (id: string) => {
    setAssociateConsultants(
      associateConsultants.filter((item) => item !== id),
    );
  };

  const [formError, setFormError] = useState("");

  const save = () => {
    const consultant = (practitioners.data || []).find(
      (p) => String(p.id) === String(practitionerId),
    );
    const spec = (specializations.data || []).find(
      (s) => String(s.id) === String(specializationId),
    );
    const ref = (referrals.data || []).find(
      (r) => String(r.id) === String(referralId),
    );

    return api.updateAdmissionDetails(patient, initialData, {
      date: text(patient, "admissiondate", "admissionDate", "date"),
      time:
        text(patient, "admissiontime", "admissionTime", "currTime", "time") ||
        text(patient, "admissiondate")?.split(" ")[1] ||
        "",
      relativeName,
      relativeRelation,
      relativeContact,
      contact: patientContact,
      patientContact,
      mlc,
      mlcNo,
      mlcRefDoctorId,
      mlcRemark,
      claimId,
      specializationId,
      specializationName: text(spec || {}, "name", "specialization_name"),
      practitionerId,
      practitionerName: text(consultant || {}, "practitionername"),
      seenDrId: mlc === "1" ? "" : seenDrId,
      referralId,
      referralName: text(ref || {}, "name", "doctorname"),
      secondaryConsultant: associateConsultants.join(","),
      otPlanId,
      weightAdmission,
      rateCategory,
    });
  };

  const handleSave = () => {
    setFormError("");
    if (!patientContact.trim()) {
      setFormError("Please Enter Contact Details....!");
      return;
    }
    if (!practitionerId) {
      setFormError("Please Select Primary Consultant...!");
      return;
    }
    if (mlc === "1" && !mlcNo.trim()) {
      setFormError("Please Enter MLC Number...!");
      return;
    }

    action.run(save, async () => {
      await onReload();
      onSaved?.();
    });
  };

  // Patient Read-Only Summary Values
  const patientName =
    text(patient, "patient_name", "patientname", "name") || "—";
  const patientAddress =
    text(patient, "address", "patient_address", "addressLine1") || "—";
  const dob = text(patient, "dob", "dateofbirth", "patientDob") || "—";
  const age = text(patient, "age", "patient_age") || "—";
  const gender = text(patient, "gender", "sex", "patientGender") || "—";
  const uhid = text(patient, "uhid", "UHID") || "—";
  const admitDate =
    text(patient, "admissiondate", "admissionDate", "date") || "—";
  const admitTime =
    text(patient, "admissiontime", "admissionTime", "currTime", "time") ||
    text(patient, "admissiondate")?.split(" ")[1] ||
    "—";
  const ipdId = text(patient, "ipdseqno", "ipdno", "ipdNo") || "—";
  const wardName = text(patient, "wardname", "ward") || "—";
  const bedName = text(patient, "bedname", "bed") || "—";
  const payee = text(patient, "whopay", "payee") || "Patient";

  return (
    <View style={admStyles.container}>
      {/* Theme Header Banner */}
      <View style={admStyles.headerBanner}>
        <View style={admStyles.headerBannerIcon}>
          <Ionicons name="document-text" size={17} color="#FFFFFF" />
        </View>
        <Text style={admStyles.headerBannerText}>
          PERSONAL AND ADMINISTRATION DETAILS
        </Text>
      </View>
      <Text style={admStyles.requiredNotice}>
        * IMPORTANT: Please Complete all required field *
      </Text>

      {error ? <ErrorNotice message={error} /> : null}

      {/* 1. Patient Information (Read-Only Summary) */}
      <View style={admStyles.sectionCard}>
        <Text style={admStyles.sectionTitle}>Patient Information</Text>

        <Field
          label="Patient Name"
          value={patientName}
          editable={false}
          required
        />
        <Field label="Address" value={patientAddress} editable={false} />

        <View style={admStyles.summaryGrid}>
          <View style={admStyles.summaryBadge}>
            <Text style={admStyles.summaryBadgeLabel}>DOB</Text>
            <Text style={admStyles.summaryBadgeValue}>{dob}</Text>
          </View>
          <View style={admStyles.summaryBadge}>
            <Text style={admStyles.summaryBadgeLabel}>Age / Sex</Text>
            <Text style={admStyles.summaryBadgeValue}>
              {age} - {gender}
            </Text>
          </View>
          <View style={admStyles.summaryBadge}>
            <Text style={admStyles.summaryBadgeLabel}>UHID</Text>
            <Text style={admStyles.summaryBadgeValue}>{uhid}</Text>
          </View>
          <View style={admStyles.summaryBadge}>
            <Text style={admStyles.summaryBadgeLabel}>Date of Admission</Text>
            <Text style={admStyles.summaryBadgeValue}>{admitDate}</Text>
          </View>
          <View style={admStyles.summaryBadge}>
            <Text style={admStyles.summaryBadgeLabel}>HH:MM</Text>
            <Text style={admStyles.summaryBadgeValue}>{admitTime}</Text>
          </View>
          <View style={admStyles.summaryBadge}>
            <Text style={admStyles.summaryBadgeLabel}>IPD ID</Text>
            <Text style={admStyles.summaryBadgeValue}>{ipdId}</Text>
          </View>
          <View style={admStyles.summaryBadge}>
            <Text style={admStyles.summaryBadgeLabel}>Ward</Text>
            <Text style={admStyles.summaryBadgeValue}>{wardName}</Text>
          </View>
          <View style={admStyles.summaryBadge}>
            <Text style={admStyles.summaryBadgeLabel}>Bed No</Text>
            <Text style={admStyles.summaryBadgeValue}>{bedName}</Text>
          </View>
          <View style={admStyles.summaryBadge}>
            <Text style={admStyles.summaryBadgeLabel}>Payee</Text>
            <Text style={admStyles.summaryBadgeValue}>{payee}</Text>
          </View>
        </View>
      </View>

      {/* 2. Father / Guardian & Personal Details */}
      <View style={admStyles.sectionCard}>
        <Text style={admStyles.sectionTitle}>
          Father / Guardian & Personal Details
        </Text>

        <Field
          label="Father / Guardian Details"
          placeholder="Relative name"
          value={relativeName}
          onChangeText={setRelativeName}
        />

        <TaskSelect
          label="Select Relation"
          value={relativeRelation}
          options={relationOptions}
          onChange={setRelativeRelation}
        />

        <Field
          label="Relative Contact Number"
          placeholder="Relative Contact Number"
          value={relativeContact}
          onChangeText={setRelativeContact}
          keyboardType="phone-pad"
        />

        <Field
          label="Contact No"
          placeholder="Contact No."
          value={patientContact}
          onChangeText={setPatientContact}
          keyboardType="phone-pad"
        />
      </View>

      {/* 3. Administration & Consultant Details */}
      <View style={admStyles.sectionCard}>
        <Text style={admStyles.sectionTitle}>
          Administration & Consultant Details
        </Text>

        <TaskSelect
          label="MLC Case"
          value={mlc}
          options={mlcOptions}
          onChange={setMlc}
        />

        {mlc === "1" ? (
          <>
            <Field
              label="MLC Number"
              placeholder="Enter MLC Number"
              value={mlcNo}
              onChangeText={setMlcNo}
            />
            <TaskSelect
              label="MLC Ref Doctor"
              value={mlcRefDoctorId}
              options={referralOptions}
              onChange={setMlcRefDoctorId}
            />
            <Field
              label="MLC Remarks"
              placeholder="Enter MLC Remarks"
              value={mlcRemark}
              onChangeText={setMlcRemark}
              multiline
            />
          </>
        ) : null}

        {payee.toLowerCase().includes("third") ? (
          <Field
            label="Claim ID"
            placeholder="Enter Claim ID"
            value={claimId}
            onChangeText={setClaimId}
          />
        ) : null}

        <TaskSelect
          label="Speciality"
          value={specializationId}
          options={specializationOptions}
          onChange={setSpecializationId}
        />

        <TaskSelect
          label="Primary Consultant"
          value={practitionerId}
          options={practitionerOptions}
          onChange={setPractitionerId}
          required
        />

        {mlc !== "1" ? (
          <TaskSelect
            label="Seen By Dr."
            value={seenDrId}
            options={seenDoctorOptions}
            onChange={setSeenDrId}
          />
        ) : null}

        <TaskSelect
          label="Referred From"
          value={referralId}
          options={referralOptions}
          onChange={setReferralId}
        />

        {/* Associate Consultants Multi-select */}
        <View style={{ marginBottom: 14 }}>
          <Label>Associate Consultants</Label>
          {associateConsultants.length > 0 ? (
            <View style={admStyles.chipsContainer}>
              {associateConsultants.map((id) => {
                const doc = (practitioners.data || []).find(
                  (p) => String(p.id) === String(id),
                );
                return (
                  <View key={id} style={admStyles.consultantChip}>
                    <Ionicons
                      name="person-outline"
                      size={14}
                      color="#1D4ED8"
                    />
                    <Text style={admStyles.consultantChipText}>
                      {doc ? text(doc, "practitionername") : "Consultant"}
                    </Text>
                    <Pressable
                      onPress={() => removeAssociateConsultant(id)}
                      hitSlop={8}
                    >
                      <Ionicons
                        name="close-circle"
                        size={16}
                        color="#EF4444"
                      />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          ) : null}

          <TaskSelect
            label="Add Associate Consultant"
            value=""
            options={associateConsultantOptions}
            onChange={addAssociateConsultant}
          />
        </View>

        <TaskSelect
          label="OT Plans"
          value={otPlanId}
          options={otPlanOptions}
          onChange={setOtPlanId}
        />

        <Field
          label="Weight"
          placeholder="Enter Weight (kg)"
          value={weightAdmission}
          onChangeText={setWeightAdmission}
          keyboardType="decimal-pad"
        />

        <TaskSelect
          label="Rate Category"
          value={rateCategory}
          options={wardOptions}
          onChange={setRateCategory}
        />
      </View>

      {/* Action Button & Validations */}
      {formError ? <ErrorNotice message={formError} /> : null}

      <Button
        title="Update Admission Details"
        disabled={action.busy || loading || !!error}
        onPress={handleSave}
      />

      {action.feedback}
    </View>
  );
}

const returnStyles = StyleSheet.create({
  container: {
    paddingBottom: 20,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  headerBackButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.white,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
    borderWidth: 1,
    borderColor: c.line,
  },
  headerTitle: {
    color: c.ink,
    fontFamily: fonts.semibold,
    fontSize: 18,
  },
  warningBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECDD3",
    borderRadius: 12,
    padding: 10,
    marginBottom: 14,
  },
  warningText: {
    flex: 1,
    color: "#DC2626",
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
  },
  patientCard: {
    backgroundColor: c.white,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: c.line,
    padding: 14,
    marginBottom: 14,
    flexDirection: "row",
    alignItems: "flex-start",
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#DBEAFE",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  patientDetails: {
    flex: 1,
  },
  patientDetailRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 4,
  },
  detailIcon: {
    marginRight: 6,
  },
  patientDetailText: {
    color: c.ink,
    fontFamily: fonts.medium,
    fontSize: 12,
    flexShrink: 1,
  },
  detailLabel: {
    color: "#64748B",
    fontFamily: fonts.regular,
  },
  sectionTitle: {
    color: c.ink,
    fontFamily: fonts.semibold,
    fontSize: 15,
    marginBottom: 10,
  },
  barcodeRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 44,
    backgroundColor: "#FAFBFE",
    marginBottom: 10,
  },
  barcodeIconBtn: {
    padding: 4,
    marginRight: 4,
  },
  barcodeIcon: {
    marginRight: 8,
  },
  barcodeInput: {
    flex: 1,
    color: c.ink,
    fontFamily: fonts.regular,
    fontSize: 13,
    padding: 0,
  },
  scanButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: c.soft,
    paddingHorizontal: 10,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(37, 109, 192, 0.15)",
  },
  scanButtonText: {
    color: c.primary,
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  dropdownButton: {
    height: 44,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: "#FAFBFE",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  dropdownButtonText: {
    color: c.ink,
    fontFamily: fonts.medium,
    fontSize: 13,
    flex: 1,
    marginRight: 6,
  },
  locationBox: {
    height: 44,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: "#FAFBFE",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  locationText: {
    color: c.ink,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  qtyActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  qtyContainer: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 42,
    backgroundColor: "#FFFFFF",
    gap: 6,
  },
  qtyLabel: {
    color: "#64748B",
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  qtyInput: {
    width: 44,
    textAlign: "center",
    color: c.ink,
    fontFamily: fonts.semibold,
    fontSize: 14,
    padding: 0,
  },
  qtyPlusButton: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#16A34A",
    alignItems: "center",
    justifyContent: "center",
  },
  addButton: {
    flex: 1,
    height: 42,
    backgroundColor: "#16A34A",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  addButtonText: {
    color: "#FFFFFF",
    fontFamily: fonts.semibold,
    fontSize: 14,
  },
  errorText: {
    color: "#DC2626",
    fontFamily: fonts.regular,
    fontSize: 12,
    marginTop: 8,
  },
  emptyReturnBox: {
    padding: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.white,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyReturnText: {
    color: "#94A3B8",
    fontFamily: fonts.regular,
    fontSize: 13,
    textAlign: "center",
    marginTop: 8,
  },
  returnItemCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.line,
    padding: 12,
    marginBottom: 8,
  },
  returnItemTitle: {
    color: c.ink,
    fontFamily: fonts.semibold,
    fontSize: 14,
    marginBottom: 2,
  },
  returnItemSub: {
    color: "#64748B",
    fontFamily: fonts.regular,
    fontSize: 11,
    marginBottom: 2,
  },
  returnItemAvail: {
    color: "#0369A1",
    fontFamily: fonts.medium,
    fontSize: 11,
    marginBottom: 4,
  },
  refundQtyRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  refundQtyLabel: {
    color: c.ink,
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  refundQtyInput: {
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 6,
    width: 50,
    height: 30,
    textAlign: "center",
    color: c.ink,
    fontFamily: fonts.semibold,
    fontSize: 13,
    padding: 0,
    backgroundColor: "#FAFBFE",
  },
  deleteButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 8,
  },
  remarkInput: {
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 10,
    backgroundColor: c.white,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: c.ink,
    fontFamily: fonts.regular,
  },
  bottomBar: {
    marginTop: 16,
    marginBottom: 10,
  },
  returnSubmitButton: {
    backgroundColor: "#16A34A",
    borderRadius: 12,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  returnSubmitText: {
    color: "#FFFFFF",
    fontFamily: fonts.semibold,
    fontSize: 15,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(15,23,42,0.45)",
  },
  modalSheet: {
    backgroundColor: c.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    maxHeight: "80%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  modalTitle: {
    color: c.ink,
    fontFamily: fonts.semibold,
    fontSize: 16,
  },
  modalSearchRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 40,
    backgroundColor: "#F8FAFC",
    marginBottom: 12,
    gap: 6,
  },
  modalSearchInput: {
    flex: 1,
    padding: 0,
    color: c.ink,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  productOptionRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  productOptionName: {
    color: c.ink,
    fontFamily: fonts.medium,
    fontSize: 13,
    marginBottom: 2,
  },
  productOptionSub: {
    color: "#64748B",
    fontFamily: fonts.regular,
    fontSize: 11,
  },
  emptyOptionText: {
    color: "#94A3B8",
    fontFamily: fonts.regular,
    fontSize: 13,
    textAlign: "center",
    paddingVertical: 20,
  },
});

const admStyles = StyleSheet.create({
  container: {
    paddingBottom: 28,
  },
  headerBanner: {
    backgroundColor: c.primary,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: radius.card,
    marginBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    ...elevation,
  },
  headerBannerIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerBannerText: {
    color: c.white,
    fontFamily: fonts.bold,
    fontSize: 14,
    letterSpacing: 0.5,
    flex: 1,
  },
  requiredNotice: {
    color: c.error,
    fontFamily: fonts.medium,
    fontSize: 12,
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  sectionCard: {
    backgroundColor: c.white,
    borderRadius: radius.card,
    padding: 16,
    borderWidth: 1.5,
    borderColor: c.line,
    marginBottom: 16,
    ...elevation,
  },
  sectionTitle: {
    fontSize: 15,
    fontFamily: fonts.bold,
    color: c.ink,
    marginBottom: 14,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  summaryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 8,
  },
  summaryBadge: {
    backgroundColor: c.background,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: radius.control,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: "47%",
    flex: 1,
  },
  summaryBadgeLabel: {
    fontSize: 11,
    fontFamily: fonts.medium,
    color: c.muted,
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  summaryBadgeValue: {
    fontSize: 13,
    fontFamily: fonts.semibold,
    color: c.ink,
    marginTop: 3,
  },
  chipsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  consultantChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.soft,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 20,
    paddingVertical: 6,
    paddingHorizontal: 12,
    gap: 6,
  },
  consultantChipText: {
    fontSize: 12,
    fontFamily: fonts.medium,
    color: c.primary,
  },
});
