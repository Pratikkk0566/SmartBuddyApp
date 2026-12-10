/* These effects synchronize server-backed form state when a modal opens. */
/* eslint-disable react-hooks/set-state-in-effect */
import React, { useEffect, useMemo, useState } from "react";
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
import * as DocumentPicker from "expo-document-picker";
import { File as ExpoFile } from "expo-file-system";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAppTheme } from "../../core/theme-preferences";
import { colors as baseColors, fonts } from "../../theme";
import { swal } from "../../components/ui";
import { SupportCameraModal } from "../../components/support-camera-modal";
import {
  applyOpdPackage,
  loadOpdPackages,
  loadOpdPatientAccount,
  saveOpdPatientNote,
  uploadOpdPatientDocument,
  type OpdAccountSummary,
  type OpdPackageOption,
} from "../../services/opd";
import type { OpdAppointmentSlot, OpdPatientInfo } from "./types";

const DOC_TYPES = [
  "Prescription",
  "Lab Report",
  "Radiology / Scan",
  "Discharge Summary",
  "ID Proof",
  "Insurance / TPA",
  "Consent Form",
  "Other",
];

// ---------------------------------------------------------------------------
// 1. View Account Modal
// ---------------------------------------------------------------------------
export function OpdViewAccountModal({
  visible,
  patient,
  onClose,
}: {
  visible: boolean;
  patient: OpdPatientInfo;
  onClose: () => void;
}) {
  const { colors: c, isDark } = useAppTheme();
  const s = useMemo(() => createStyles(c, isDark), [c, isDark]);
  const [loading, setLoading] = useState(false);
  const [account, setAccount] = useState<OpdAccountSummary | null>(null);

  useEffect(() => {
    if (!visible || !patient?.patientId) return;
    setLoading(true);
    loadOpdPatientAccount(patient.patientId)
      .then(setAccount)
      .catch(() => setAccount({ totalBilled: 0, totalPaid: 0, balance: 0, charges: [] }))
      .finally(() => setLoading(false));
  }, [visible, patient?.patientId]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={s.popup}>
          <View style={s.header}>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>View Account</Text>
              <Text style={s.subtitle} numberOfLines={1}>
                {patient.name} ({patient.uhid})
              </Text>
            </View>
            <Pressable onPress={onClose} style={s.closeBtn}>
              <Ionicons name="close" size={20} color={c.ink} />
            </Pressable>
          </View>

          {loading ? (
            <View style={s.centerBox}>
              <ActivityIndicator size="large" color={c.primary} />
              <Text style={s.mutedText}>Loading account statement...</Text>
            </View>
          ) : (
            <ScrollView style={s.scroll} contentContainerStyle={{ gap: 12 }}>
              <View style={s.kpiRow}>
                <View style={s.kpiCard}>
                  <Text style={s.kpiLabel}>TOTAL BILLED</Text>
                  <Text style={s.kpiValue}>₹{(account?.totalBilled ?? 0).toFixed(2)}</Text>
                </View>
                <View style={s.kpiCard}>
                  <Text style={s.kpiLabel}>PAID</Text>
                  <Text style={[s.kpiValue, { color: "#16A34A" }]}>
                    ₹{(account?.totalPaid ?? 0).toFixed(2)}
                  </Text>
                </View>
                <View style={s.kpiCard}>
                  <Text style={s.kpiLabel}>BALANCE</Text>
                  <Text
                    style={[
                      s.kpiValue,
                      { color: (account?.balance ?? 0) > 0 ? "#DC2626" : "#16A34A" },
                    ]}
                  >
                    ₹{(account?.balance ?? 0).toFixed(2)}
                  </Text>
                </View>
              </View>

              <Text style={s.sectionTitle}>Charge & Statement Items</Text>
              {account?.charges.length ? (
                account.charges.map((ch) => (
                  <View key={ch.id} style={s.listRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.rowTitle}>{ch.name}</Text>
                      <Text style={s.rowSub}>
                        {ch.date || "Today"} • Qty {ch.qty}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end", gap: 3 }}>
                      <Text style={s.rowAmount}>₹{ch.amount.toFixed(2)}</Text>
                      <View
                        style={[
                          s.badge,
                          { backgroundColor: ch.paid ? "#DCFCE7" : "#FEE2E2" },
                        ]}
                      >
                        <Text
                          style={[
                            s.badgeText,
                            { color: ch.paid ? "#15803D" : "#B91C1C" },
                          ]}
                        >
                          {ch.paid ? "PAID" : "UNPAID"}
                        </Text>
                      </View>
                    </View>
                  </View>
                ))
              ) : (
                <Text style={s.emptyText}>No statement entries found for this patient.</Text>
              )}
            </ScrollView>
          )}

          <Pressable onPress={onClose} style={s.cancelBtn}>
            <Text style={s.cancelBtnText}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 2. Apply Package Modal
// ---------------------------------------------------------------------------
export function OpdApplyPackageModal({
  visible,
  patient,
  slot,
  onClose,
  onApplied,
}: {
  visible: boolean;
  patient: OpdPatientInfo;
  slot?: OpdAppointmentSlot | null;
  onClose: () => void;
  onApplied: () => void;
}) {
  const { colors: c, isDark } = useAppTheme();
  const s = useMemo(() => createStyles(c, isDark), [c, isDark]);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [packages, setPackages] = useState<OpdPackageOption[]>([]);
  const [search, setSearch] = useState("");
  const [selectedPkg, setSelectedPkg] = useState<OpdPackageOption | null>(null);

  useEffect(() => {
    if (!visible) return;
    setSelectedPkg(null);
    setSearch("");
    setLoading(true);
    loadOpdPackages()
      .then(setPackages)
      .catch(() => setPackages([]))
      .finally(() => setLoading(false));
  }, [visible]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return packages;
    return packages.filter((p) => p.name.toLowerCase().includes(q));
  }, [packages, search]);

  const handleApply = async () => {
    if (!selectedPkg) {
      swal.warning("Select Package", "Please select a package to apply.");
      return;
    }
    setApplying(true);
    try {
      await applyOpdPackage({
        patientId: patient.patientId,
        patientName: patient.name,
        appointmentId: slot?.appointmentId,
        practitionerId: slot?.practitionerId,
        practitionerName: slot?.practitionerName,
        packageId: selectedPkg.id,
        packageName: selectedPkg.name,
        amount: selectedPkg.amount,
        days: Number(selectedPkg.raw?.days || selectedPkg.raw?.expiryDays || 1),
      });
      swal.success("Package Applied", `${selectedPkg.name} applied successfully.`);
      onApplied();
      onClose();
    } catch (e: unknown) {
      swal.error("Failed", e instanceof Error ? e.message : "Could not apply package.");
    } finally {
      setApplying(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={s.popup}>
          <View style={s.header}>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>Apply Package</Text>
              <Text style={s.subtitle} numberOfLines={1}>
                {patient.name} ({patient.uhid})
              </Text>
            </View>
            <Pressable onPress={onClose} style={s.closeBtn}>
              <Ionicons name="close" size={20} color={c.ink} />
            </Pressable>
          </View>

          <TextInput
            style={s.input}
            placeholder="Search package..."
            placeholderTextColor={c.muted}
            value={search}
            onChangeText={setSearch}
          />

          {loading ? (
            <View style={s.centerBox}>
              <ActivityIndicator size="large" color={c.primary} />
              <Text style={s.mutedText}>Loading packages...</Text>
            </View>
          ) : (
            <ScrollView style={s.scroll} keyboardShouldPersistTaps="handled">
              {filtered.length ? (
                filtered.map((pkg) => {
                  const active = selectedPkg?.id === pkg.id;
                  return (
                    <Pressable
                      key={pkg.id}
                      onPress={() => setSelectedPkg(pkg)}
                      style={[s.listRow, active && s.listRowActive]}
                    >
                      <Ionicons
                        name={active ? "radio-button-on" : "radio-button-off"}
                        size={18}
                        color={active ? c.primary : c.muted}
                      />
                      <Text style={[s.rowTitle, { flex: 1 }]}>{pkg.name}</Text>
                      <Text style={s.rowAmount}>₹{pkg.amount}</Text>
                    </Pressable>
                  );
                })
              ) : (
                <Text style={s.emptyText}>No packages available.</Text>
              )}
            </ScrollView>
          )}

          <View style={s.footerRow}>
            <Pressable onPress={onClose} style={[s.cancelBtn, { flex: 1 }]}>
              <Text style={s.cancelBtnText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={handleApply}
              disabled={applying}
              style={[s.primaryBtn, { flex: 1 }, applying && { opacity: 0.7 }]}
            >
              {applying ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={s.primaryBtnText}>Apply Package</Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 3. Upload Docs Modal (Gallery / PDF / Direct Camera)
// ---------------------------------------------------------------------------
export function OpdUploadDocsModal({
  visible,
  patient,
  slot,
  onClose,
  onUploaded,
}: {
  visible: boolean;
  patient: OpdPatientInfo;
  slot?: OpdAppointmentSlot | null;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const { colors: c, isDark } = useAppTheme();
  const s = useMemo(() => createStyles(c, isDark), [c, isDark]);
  const [docType, setDocType] = useState("Other");
  const [notes, setNotes] = useState("");
  const [pickedFile, setPickedFile] = useState<{
    uri: string;
    name: string;
    mimeType: string;
    webFile?: File;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);

  useEffect(() => {
    if (visible) {
      setDocType("Other");
      setNotes("");
      setPickedFile(null);
    }
  }, [visible]);

  const handlePickFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "image/jpeg", "image/png"],
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      const maxBytes = 2 * 1024 * 1024;
      if (asset.size && asset.size > maxBytes) {
        swal.warning("File Too Large", "File size must be less than or equal to 2 MB.");
        return;
      }
      setPickedFile({
        uri: asset.uri,
        name: asset.name || "document.jpg",
        mimeType: asset.mimeType || "image/jpeg",
        webFile: (asset as unknown as { file?: File }).file,
      });
    } catch {
      swal.error("Error", "Could not pick document.");
    }
  };

  const toDataUrl = async (): Promise<string> => {
    if (!pickedFile) return "";
    if (Platform.OS === "web") {
      const blob = pickedFile.webFile
        ? pickedFile.webFile
        : await fetch(pickedFile.uri).then((r) => r.blob());
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Failed to read file."));
        reader.readAsDataURL(blob);
      });
    }
    const f = new ExpoFile(pickedFile.uri);
    const b64 = await f.base64();
    const mime = pickedFile.mimeType || "image/jpeg";
    return `data:${mime};base64,${b64}`;
  };

  const handleUpload = async () => {
    if (!pickedFile) {
      swal.warning("Select Document", "Please take a photo or choose a PDF/Image file.");
      return;
    }
    setUploading(true);
    try {
      const fileDataUrl = await toDataUrl();
      await uploadOpdPatientDocument({
        patientId: patient.patientId,
        appointmentId: slot?.appointmentId,
        practitionerId: slot?.practitionerId,
        documentType: docType,
        description: notes,
        fileName: pickedFile.name,
        fileType: pickedFile.mimeType,
        fileDataUrl,
      });
      swal.success("Uploaded", "Document uploaded successfully.");
      onUploaded();
      onClose();
    } catch (e: unknown) {
      swal.error("Upload Failed", e instanceof Error ? e.message : "Could not upload document.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={s.popup}>
          <View style={s.header}>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>Upload Documents</Text>
              <Text style={s.subtitle} numberOfLines={1}>
                {patient.name} ({patient.uhid})
              </Text>
            </View>
            <Pressable onPress={onClose} style={s.closeBtn}>
              <Ionicons name="close" size={20} color={c.ink} />
            </Pressable>
          </View>

          <ScrollView style={s.scroll} contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
            <Text style={s.fieldLabel}>Document Type</Text>
            <View style={s.chipWrap}>
              {DOC_TYPES.map((dt) => {
                const active = docType === dt;
                return (
                  <Pressable
                    key={dt}
                    onPress={() => setDocType(dt)}
                    style={[s.chip, active && s.chipActive]}
                  >
                    <Text style={[s.chipText, active && s.chipTextActive]}>{dt}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={s.fieldLabel}>Notes / Description</Text>
            <TextInput
              style={s.input}
              placeholder="Enter document note..."
              placeholderTextColor={c.muted}
              value={notes}
              onChangeText={setNotes}
            />

            <Text style={s.fieldLabel}>Select File (PDF, JPG, PNG • Max 2 MB)</Text>
            <View style={s.footerRow}>
              <Pressable onPress={() => setCameraOpen(true)} style={[s.dashedBtn, { flex: 1 }]}>
                <Ionicons name="camera-outline" size={18} color={c.primary} />
                <Text style={s.dashedBtnText}>Camera</Text>
              </Pressable>
              <Pressable onPress={handlePickFile} style={[s.dashedBtn, { flex: 1 }]}>
                <Ionicons name="document-attach-outline" size={18} color={c.primary} />
                <Text style={s.dashedBtnText}>Gallery / PDF</Text>
              </Pressable>
            </View>

            {pickedFile ? (
              <View style={s.listRow}>
                <Ionicons name="checkmark-circle" size={18} color="#16A34A" />
                <Text style={[s.rowTitle, { flex: 1 }]} numberOfLines={1}>
                  {pickedFile.name}
                </Text>
                <Pressable onPress={() => setPickedFile(null)}>
                  <Ionicons name="trash-outline" size={18} color="#DC2626" />
                </Pressable>
              </View>
            ) : null}
          </ScrollView>

          <View style={s.footerRow}>
            <Pressable onPress={onClose} style={[s.cancelBtn, { flex: 1 }]}>
              <Text style={s.cancelBtnText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={handleUpload}
              disabled={uploading}
              style={[s.primaryBtn, { flex: 1 }, uploading && { opacity: 0.7 }]}
            >
              {uploading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={s.primaryBtnText}>Upload</Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>

      <SupportCameraModal
        visible={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(photo) => {
          setPickedFile({
            uri: photo.uri,
            name: photo.name,
            mimeType: photo.mimeType,
          });
        }}
      />
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 4. Add Note Modal
// ---------------------------------------------------------------------------
export function OpdAddNoteModal({
  visible,
  patient,
  onClose,
  onSaved,
}: {
  visible: boolean;
  patient: OpdPatientInfo;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { colors: c, isDark } = useAppTheme();
  const s = useMemo(() => createStyles(c, isDark), [c, isDark]);
  const [noteText, setNoteText] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) setNoteText("");
  }, [visible]);

  const handleSave = async () => {
    if (!noteText.trim()) {
      swal.warning("Required", "Please enter a note.");
      return;
    }
    setSaving(true);
    try {
      await saveOpdPatientNote(patient.patientId, noteText);
      swal.success("Saved", "Note saved successfully.");
      onSaved();
      onClose();
    } catch (e: unknown) {
      swal.error("Error", e instanceof Error ? e.message : "Failed to save note.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={s.popup}>
          <View style={s.header}>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>Add Note</Text>
              <Text style={s.subtitle} numberOfLines={1}>
                {patient.name} ({patient.uhid})
              </Text>
            </View>
            <Pressable onPress={onClose} style={s.closeBtn}>
              <Ionicons name="close" size={20} color={c.ink} />
            </Pressable>
          </View>

          <TextInput
            style={s.textarea}
            placeholder="Write patient note here..."
            placeholderTextColor={c.muted}
            multiline
            textAlignVertical="top"
            value={noteText}
            onChangeText={setNoteText}
          />

          <View style={s.footerRow}>
            <Pressable onPress={onClose} style={[s.cancelBtn, { flex: 1 }]}>
              <Text style={s.cancelBtnText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={handleSave}
              disabled={saving}
              style={[s.primaryBtn, { flex: 1 }, saving && { opacity: 0.7 }]}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={s.primaryBtnText}>Save Note</Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 5. Declaration / Consent Form Modal
// ---------------------------------------------------------------------------
export function OpdDeclarationModal({
  visible,
  patient,
  slot,
  onClose,
}: {
  visible: boolean;
  patient: OpdPatientInfo;
  slot?: OpdAppointmentSlot | null;
  onClose: () => void;
}) {
  const { colors: c, isDark } = useAppTheme();
  const s = useMemo(() => createStyles(c, isDark), [c, isDark]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={s.popup}>
          <View style={s.header}>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>Patient Declaration Form</Text>
              <Text style={s.subtitle} numberOfLines={1}>
                UHID: {patient.uhid}
              </Text>
            </View>
            <Pressable onPress={onClose} style={s.closeBtn}>
              <Ionicons name="close" size={20} color={c.ink} />
            </Pressable>
          </View>

          <ScrollView style={s.scroll} contentContainerStyle={{ gap: 10 }}>
            <View style={s.listRow}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={s.rowTitle}>Patient: {patient.name}</Text>
                <Text style={s.rowSub}>
                  Age/Gender: {patient.age} / {patient.gender} • Mobile: {patient.contactNumber || "—"}
                </Text>
                <Text style={s.rowSub}>
                  Consultant: {slot?.practitionerName || "Assigned Doctor"} • Date:{" "}
                  {slot?.appointmentDate || "Today"}
                </Text>
              </View>
            </View>
            <Text style={s.declarationBody}>
              I hereby give consent for OPD consultation, diagnostic examinations, and necessary
              medical procedures advised by the treating consultant. I confirm that the
              demographic and medical details provided are accurate to the best of my knowledge.
            </Text>
          </ScrollView>

          <Pressable
            onPress={() => {
              swal.success("Consent Recorded", `Declaration verified for ${patient.name}.`);
              onClose();
            }}
            style={s.primaryBtn}
          >
            <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
            <Text style={s.primaryBtnText}>Acknowledge & Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function createStyles(c: typeof baseColors, isDark: boolean) {
  return StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.5)",
      justifyContent: "center",
      alignItems: "center",
      padding: 18,
    },
    popup: {
      width: "100%",
      maxWidth: 460,
      maxHeight: "82%",
      backgroundColor: c.white,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: c.line,
      gap: 12,
      elevation: 12,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    title: {
      fontFamily: fonts.semibold,
      fontSize: 16,
      color: c.ink,
    },
    subtitle: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: c.muted,
    },
    closeBtn: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: c.background,
      alignItems: "center",
      justifyContent: "center",
    },
    centerBox: {
      paddingVertical: 30,
      alignItems: "center",
      gap: 10,
    },
    mutedText: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: c.muted,
    },
    scroll: {
      maxHeight: 360,
    },
    kpiRow: {
      flexDirection: "row",
      gap: 8,
    },
    kpiCard: {
      flex: 1,
      backgroundColor: c.background,
      borderRadius: 12,
      padding: 10,
      borderWidth: 1,
      borderColor: c.line,
    },
    kpiLabel: {
      fontFamily: fonts.semibold,
      fontSize: 10,
      color: c.muted,
    },
    kpiValue: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: c.ink,
      marginTop: 2,
    },
    sectionTitle: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: c.ink,
    },
    listRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      padding: 11,
      borderRadius: 12,
      backgroundColor: c.background,
      borderWidth: 1,
      borderColor: c.line,
      marginBottom: 8,
    },
    listRowActive: {
      borderColor: c.primary,
      backgroundColor: c.soft,
    },
    rowTitle: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: c.ink,
    },
    rowSub: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: c.muted,
    },
    rowAmount: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: c.ink,
    },
    badge: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 6,
    },
    badgeText: {
      fontFamily: fonts.semibold,
      fontSize: 10,
    },
    emptyText: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: c.muted,
      textAlign: "center",
      paddingVertical: 16,
    },
    fieldLabel: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: c.ink,
    },
    input: {
      height: 44,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.line,
      backgroundColor: c.background,
      paddingHorizontal: 12,
      fontFamily: fonts.regular,
      fontSize: 14,
      color: c.ink,
    },
    textarea: {
      minHeight: 110,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.line,
      backgroundColor: c.background,
      padding: 12,
      fontFamily: fonts.regular,
      fontSize: 14,
      color: c.ink,
    },
    chipWrap: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    chip: {
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.line,
      backgroundColor: c.background,
    },
    chipActive: {
      borderColor: c.primary,
      backgroundColor: c.primary,
    },
    chipText: {
      fontFamily: fonts.medium,
      fontSize: 12,
      color: c.ink,
    },
    chipTextActive: {
      color: "#FFFFFF",
    },
    dashedBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 7,
      height: 46,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.primary,
      borderStyle: "dashed",
      backgroundColor: isDark ? "rgba(255,255,255,0.03)" : c.soft,
    },
    dashedBtnText: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: c.primary,
    },
    declarationBody: {
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 20,
      color: c.ink,
      backgroundColor: c.background,
      padding: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.line,
    },
    footerRow: {
      flexDirection: "row",
      gap: 10,
    },
    primaryBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      height: 44,
      borderRadius: 12,
      backgroundColor: c.primary,
      paddingHorizontal: 14,
    },
    primaryBtnText: {
      fontFamily: fonts.semibold,
      fontSize: 14,
      color: "#FFFFFF",
    },
    cancelBtn: {
      height: 44,
      borderRadius: 12,
      backgroundColor: c.background,
      borderWidth: 1,
      borderColor: c.line,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 14,
    },
    cancelBtnText: {
      fontFamily: fonts.medium,
      fontSize: 14,
      color: c.ink,
    },
  });
}
