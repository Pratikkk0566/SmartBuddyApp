import React, { useEffect, useState } from "react";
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
import { colors as c, fonts } from "../../theme";
import { swal } from "../../components/swal";
import { formatDateDDMMYYYY } from "../../services/discharge-report";
import {
  exportIndentPDF,
  loadDeliveredProducts,
  receiveIndentProducts,
} from "../../services/indent";
import type { IndentAccessInfo, IndentItem, IndentProductItem } from "./types";

interface DeliveryNoteModalProps {
  visible: boolean;
  indent: IndentItem | null;
  access: IndentAccessInfo;
  onClose: () => void;
  onSuccess: () => void;
}

export function DeliveryNoteModal({
  visible,
  indent,
  access,
  onClose,
  onSuccess,
}: DeliveryNoteModalProps) {
  const [products, setProducts] = useState<IndentProductItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [remark, setRemark] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (!visible || !indent) return;
    let active = true;
    loadDeliveredProducts(indent.id)
      .then((res) => {
        if (!active) return;
        const list = res.length > 0 ? res : indent.requestedProductList || [];
        setProducts(list);
        setSelectedIds(list.map((p) => p.id));
      })
      .catch(() => {
        if (!active) return;
        setProducts(indent.requestedProductList || []);
        setSelectedIds((indent.requestedProductList || []).map((p) => p.id));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [visible, indent]);

  if (!indent) return null;

  const toggleSelect = (id: number) => {
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((x) => x !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === products.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(products.map((p) => p.id));
    }
  };

  const handleConfirmReceived = () => {
    if (selectedIds.length === 0) {
      swal.error("No Products Selected", "Please select at least one delivered product to receive.");
      return;
    }

    swal.confirm({
      title: "Receive Indent Products?",
      text: `Confirm receipt of ${selectedIds.length} item(s) for Indent #${indent.id}?`,
      confirmButtonText: "Yes, Mark Received",
      cancelButtonText: "Cancel",
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await receiveIndentProducts({
            id: indent.id,
            remark,
            recivedProductIds: selectedIds,
          });

          swal.success(
            "Products Received",
            `Indent #${indent.id} products marked as received successfully.`,
          );
          onSuccess();
          onClose();
        } catch (err: any) {
          swal.error("Receipt Failed", err?.message || "Failed to record product receipt.");
        } finally {
          setSubmitting(false);
        }
      },
    });
  };

  const handlePrint = async () => {
    setPrinting(true);
    try {
      await exportIndentPDF(indent);
    } catch (err: any) {
      swal.error("Print Failed", err?.message || "Could not generate delivery PDF.");
    } finally {
      setPrinting(false);
    }
  };

  const isAlreadyReceived = indent.currentStatus === "RECIEVED";

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={s.overlay}>
        <View style={s.modalBox}>
          {/* Header */}
          <View style={s.header}>
            <View style={{ flex: 1 }}>
              <Text style={s.headerTitle}>DELIVERY &amp; RECEIVING NOTE</Text>
              <Text style={s.headerSub}>Indent #{indent.id} • {indent.currentStatus}</Text>
            </View>
            <Pressable onPress={onClose} style={s.closeBtn} hitSlop={10}>
              <Ionicons name="close" size={22} color={c.ink} />
            </Pressable>
          </View>

          <ScrollView style={s.body} contentContainerStyle={{ paddingBottom: 24 }}>
            {/* Meta Information Grid */}
            <View style={s.metaCard}>
              <View style={s.metaRow}>
                <View style={s.metaCol}>
                  <Text style={s.metaLabel}>INDENT NUMBER</Text>
                  <Text style={s.metaVal}>#{indent.id}</Text>
                </View>
                <View style={s.metaCol}>
                  <Text style={s.metaLabel}>REQUEST DATE</Text>
                  <Text style={s.metaVal}>
                    {formatDateDDMMYYYY(indent.createdDateTime, true)}
                  </Text>
                </View>
              </View>

              <View style={s.metaRow}>
                <View style={s.metaCol}>
                  <Text style={s.metaLabel}>FROM (STORE)</Text>
                  <Text style={s.metaVal}>{indent.requestedTo || "—"}</Text>
                </View>
                <View style={s.metaCol}>
                  <Text style={s.metaLabel}>TO (DESTINATION)</Text>
                  <Text style={s.metaVal}>{indent.requestedFrom || "—"}</Text>
                </View>
              </View>

              <View style={s.metaRow}>
                <View style={s.metaCol}>
                  <Text style={s.metaLabel}>CURRENT STATUS</Text>
                  <Text style={[s.metaVal, { color: c.primary, fontFamily: fonts.bold }]}>
                    {indent.currentStatus}
                  </Text>
                </View>
                <View style={s.metaCol}>
                  <Text style={s.metaLabel}>REQUESTED BY</Text>
                  <Text style={s.metaVal}>{indent.createdBy || "—"}</Text>
                </View>
              </View>
            </View>

            {/* Delivered Items List */}
            <View style={s.sectionHeader}>
              <Text style={s.sectionTitle}>Delivered Items ({products.length})</Text>
              {!isAlreadyReceived && products.length > 0 ? (
                <Pressable onPress={toggleSelectAll} style={s.selectAllBtn}>
                  <Text style={s.selectAllText}>
                    {selectedIds.length === products.length ? "Deselect All" : "Select All"}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {loading ? (
              <View style={s.loadingBox}>
                <ActivityIndicator size="small" color={c.primary} />
                <Text style={s.loadingText}>Fetching delivery records...</Text>
              </View>
            ) : products.length === 0 ? (
              <View style={s.emptyProducts}>
                <Ionicons name="cube-outline" size={28} color="#94A3B8" />
                <Text style={s.emptyProductsText}>No items found in this note.</Text>
              </View>
            ) : (
              products.map((p, idx) => {
                const isSelected = selectedIds.includes(p.id);
                return (
                  <Pressable
                    key={`del-prod-${p.id}-${idx}`}
                    onPress={() => !isAlreadyReceived && toggleSelect(p.id)}
                    style={[
                      s.productCard,
                      isSelected && s.productCardSelected,
                    ]}
                  >
                    <View style={s.productRow}>
                      {!isAlreadyReceived ? (
                        <Ionicons
                          name={isSelected ? "checkbox" : "square-outline"}
                          size={20}
                          color={isSelected ? c.primary : "#94A3B8"}
                          style={{ marginRight: 10 }}
                        />
                      ) : null}
                      <View style={{ flex: 1 }}>
                        <Text style={s.productName}>{p.productName}</Text>
                        <Text style={s.productSub}>
                          Approved Qty: <Text style={{ fontFamily: fonts.bold, color: c.ink }}>{p.approvedQuantity ?? p.requestedQuantity}</Text>
                          {p.batchNumber ? ` • Batch: ${p.batchNumber}` : ""}
                        </Text>
                      </View>
                      {p.status ? (
                        <View style={s.statusPill}>
                          <Text style={s.statusPillText}>{p.status}</Text>
                        </View>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })
            )}

            {/* Note/Remark */}
            {!isAlreadyReceived ? (
              <View style={s.noteSection}>
                <Text style={s.noteLabel}>Receiving Remarks</Text>
                <TextInput
                  style={s.noteInput}
                  placeholder="Optional verification note or physical condition..."
                  placeholderTextColor="#94A3B8"
                  value={remark}
                  onChangeText={setRemark}
                />
              </View>
            ) : null}
          </ScrollView>

          {/* Footer */}
          <View style={s.footer}>
            <Pressable
              onPress={handlePrint}
              disabled={printing}
              style={s.printBtn}
            >
              {printing ? (
                <ActivityIndicator size="small" color="#087F8C" />
              ) : (
                <>
                  <Ionicons name="print-outline" size={18} color="#087F8C" />
                  <Text style={s.printBtnText}>Print</Text>
                </>
              )}
            </Pressable>

            {!isAlreadyReceived ? (
              <Pressable
                onPress={handleConfirmReceived}
                disabled={submitting || selectedIds.length === 0}
                style={[
                  s.receiveBtn,
                  (submitting || selectedIds.length === 0) && { opacity: 0.6 },
                ]}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="checkmark-done" size={18} color="#FFFFFF" />
                    <Text style={s.receiveBtnText}>Mark Received ({selectedIds.length})</Text>
                  </>
                )}
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.65)",
    justifyContent: "flex-end",
  },
  modalBox: {
    backgroundColor: "#F8FAFC",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "90%",
    ...Platform.select({
      ios: { shadowColor: "#000", shadowOffset: { width: 0, height: -3 }, shadowOpacity: 0.15, shadowRadius: 10 },
      android: { elevation: 12 },
    }),
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  headerTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: c.ink,
  },
  headerSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: "#64748B",
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
    backgroundColor: "#F1F5F9",
    borderRadius: 20,
  },
  body: {
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  metaCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    marginBottom: 16,
    gap: 10,
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  metaCol: {
    flex: 1,
  },
  metaLabel: {
    fontFamily: fonts.bold,
    fontSize: 10,
    color: "#64748B",
    textTransform: "uppercase",
  },
  metaVal: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
    color: c.ink,
    marginTop: 2,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: c.ink,
  },
  selectAllBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: "#EDF0FF",
    borderRadius: 8,
  },
  selectAllText: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    color: c.primary,
  },
  loadingBox: {
    padding: 30,
    alignItems: "center",
  },
  loadingText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: "#64748B",
    marginTop: 6,
  },
  emptyProducts: {
    padding: 24,
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
  },
  emptyProductsText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: "#94A3B8",
    marginTop: 6,
  },
  productCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  productCardSelected: {
    borderColor: c.primary,
    backgroundColor: "#F8FAFF",
  },
  productRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  productName: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.ink,
  },
  productSub: {
    fontFamily: fonts.regular,
    fontSize: 11.5,
    color: "#64748B",
    marginTop: 2,
  },
  statusPill: {
    backgroundColor: "#EDF0FF",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  statusPillText: {
    fontFamily: fonts.semibold,
    fontSize: 10.5,
    color: c.primary,
  },
  noteSection: {
    marginTop: 12,
  },
  noteLabel: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: c.ink,
    marginBottom: 6,
  },
  noteInput: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    padding: 12,
    fontFamily: fonts.regular,
    fontSize: 13,
    color: c.ink,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
    gap: 12,
  },
  printBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#087F8C",
    backgroundColor: "#E6F5F3",
  },
  printBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
    color: "#087F8C",
  },
  receiveBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: "#059669",
  },
  receiveBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: "#FFFFFF",
  },
});
