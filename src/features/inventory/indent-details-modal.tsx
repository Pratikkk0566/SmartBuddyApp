import React, { useState } from "react";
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
import { exportIndentPDF, modifyIndentStatus } from "../../services/indent";
import type { IndentAccessInfo, IndentItem, IndentProductItem } from "./types";

interface IndentDetailsModalProps {
  visible: boolean;
  indent: IndentItem | null;
  access: IndentAccessInfo;
  onClose: () => void;
  onSuccess: () => void;
}

export function IndentDetailsModal({
  visible,
  indent,
  access,
  onClose,
  onSuccess,
}: IndentDetailsModalProps) {
  const [remark, setRemark] = useState("");
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [saving, setSaving] = useState(false);
  const [printing, setPrinting] = useState(false);

  if (!indent) return null;

  // Sync initial product quantities
  const getRequestedQty = (product: IndentProductItem) => {
    if (quantities[product.id] !== undefined) {
      return quantities[product.id];
    }
    return product.requestedQuantity;
  };

  const handleQtyChange = (product: IndentProductItem, valStr: string) => {
    const val = parseInt(valStr, 10);
    const parsed = isNaN(val) ? 0 : Math.max(0, val);
    if (
      product.availableQuantity !== undefined &&
      parsed > product.availableQuantity
    ) {
      swal.error(
        "Quantity Exceeded",
        `Requested quantity (${parsed}) cannot exceed available stock (${product.availableQuantity}).`,
      );
      return;
    }
    setQuantities((prev) => ({ ...prev, [product.id]: parsed }));
  };

  const handleAction = (status: "APPROVED" | "REJECTED") => {
    const statusLabel = status === "APPROVED" ? "Approve" : "Reject";
    swal.confirm({
      title: `${statusLabel} Indent #${indent.id}?`,
      text: `Are you sure you want to ${statusLabel.toLowerCase()} this department request note?`,
      confirmButtonText: `Yes, ${statusLabel}`,
      cancelButtonText: "Cancel",
      onConfirm: async () => {
        setSaving(true);
        try {
          const productList = (indent.requestedProductList || []).map((p) => ({
            id: p.id,
            approvedQuantity: getRequestedQty(p),
            remark: p.Businessreason || p.remark || "",
          }));

          await modifyIndentStatus({
            id: indent.id,
            status,
            remark,
            requestedProductList: productList,
          });

          swal.success(
            `Indent ${statusLabel}d`,
            `Indent #${indent.id} has been ${statusLabel.toLowerCase()}d successfully.`,
          );
          onSuccess();
          onClose();
        } catch (err: any) {
          swal.error("Action Failed", err?.message || `Failed to ${statusLabel.toLowerCase()} indent.`);
        } finally {
          setSaving(false);
        }
      },
    });
  };

  const handlePrint = async () => {
    setPrinting(true);
    try {
      await exportIndentPDF(indent);
    } catch (err: any) {
      swal.error("Print Failed", err?.message || "Could not generate indent PDF.");
    } finally {
      setPrinting(false);
    }
  };

  const canApproveOrReject =
    access.canApprove && indent.currentStatus === "REQUESTED";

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
              <Text style={s.headerTitle}>DEPARTMENT REQUEST NOTE</Text>
              <Text style={s.headerSub}>Indent #{indent.id} • Status: {indent.currentStatus}</Text>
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
                  <Text style={s.metaLabel}>ISSUE NUMBER</Text>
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
                  <Text style={s.metaLabel}>REQUESTED TO</Text>
                  <Text style={s.metaVal}>{indent.requestedTo || "—"}</Text>
                </View>
                <View style={s.metaCol}>
                  <Text style={s.metaLabel}>REQUESTED FROM</Text>
                  <Text style={s.metaVal}>{indent.requestedFrom || "—"}</Text>
                </View>
              </View>

              <View style={s.metaRow}>
                <View style={s.metaCol}>
                  <Text style={s.metaLabel}>REQUEST USER</Text>
                  <Text style={s.metaVal}>{indent.createdBy || "—"}</Text>
                </View>
                <View style={s.metaCol}>
                  <Text style={s.metaLabel}>EXPECTED DATE</Text>
                  <Text style={s.metaVal}>{formatDateDDMMYYYY(indent.expectedDate)}</Text>
                </View>
              </View>

              {indent.approvedBy ? (
                <View style={s.metaRow}>
                  <View style={[s.metaCol, { flex: 2 }]}>
                    <Text style={s.metaLabel}>HOD A/R DATE &amp; USER</Text>
                    <Text style={[s.metaVal, { color: c.success }]}>{indent.approvedBy}</Text>
                  </View>
                </View>
              ) : null}
            </View>

            {/* Products Table Header */}
            <View style={s.sectionHeader}>
              <Text style={s.sectionTitle}>Requested Products ({indent.requestedProductList?.length || 0})</Text>
            </View>

            {/* Product Items */}
            {indent.requestedProductList?.length === 0 ? (
              <View style={s.emptyProducts}>
                <Ionicons name="cube-outline" size={28} color="#94A3B8" />
                <Text style={s.emptyProductsText}>No items found in this indent.</Text>
              </View>
            ) : (
              indent.requestedProductList.map((product, idx) => {
                const requestedQty = getRequestedQty(product);
                return (
                  <View key={`item-${product.id}-${idx}`} style={s.productCard}>
                    <View style={s.productTopRow}>
                      <View style={s.badgeIdx}>
                        <Text style={s.badgeIdxText}>#{idx + 1}</Text>
                      </View>
                      <View style={{ flex: 1, marginLeft: 8 }}>
                        <Text style={s.productName}>{product.productName}</Text>
                        {product.batchNumber ? (
                          <Text style={s.productSub}>Batch: {product.batchNumber}</Text>
                        ) : null}
                      </View>
                    </View>

                    <View style={s.productMetaRow}>
                      <View style={s.stockCol}>
                        <Text style={s.stockLabel}>Store Avail</Text>
                        <Text style={s.stockVal}>
                          {product.availableQuantity != null ? product.availableQuantity : "—"}
                        </Text>
                      </View>
                      <View style={s.stockCol}>
                        <Text style={s.stockLabel}>Current Qty</Text>
                        <Text style={s.stockVal}>
                          {product.currentStock != null ? product.currentStock : "—"}
                        </Text>
                      </View>
                      <View style={s.qtyInputCol}>
                        <Text style={s.stockLabel}>Req / Appr Qty</Text>
                        {canApproveOrReject ? (
                          <TextInput
                            style={s.qtyInput}
                            keyboardType="numeric"
                            value={String(requestedQty)}
                            onChangeText={(val) => handleQtyChange(product, val)}
                          />
                        ) : (
                          <Text style={s.stockValBold}>
                            {product.approvedQuantity != null
                              ? product.approvedQuantity
                              : product.requestedQuantity}
                          </Text>
                        )}
                      </View>
                    </View>

                    {product.remark ? (
                      <Text style={s.productRemark}>Note: {product.remark}</Text>
                    ) : null}
                  </View>
                );
              })
            )}

            {/* Note / Remark Input */}
            <View style={s.noteSection}>
              <Text style={s.noteLabel}>HOD Approval / Rejection Remark</Text>
              <TextInput
                style={s.noteInput}
                placeholder="Write remark or reason for approval/rejection..."
                placeholderTextColor="#94A3B8"
                multiline
                numberOfLines={3}
                value={remark}
                onChangeText={setRemark}
                editable={canApproveOrReject}
              />
            </View>
          </ScrollView>

          {/* Footer Actions */}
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
                  <Text style={s.printBtnText}>Print Note</Text>
                </>
              )}
            </Pressable>

            {canApproveOrReject ? (
              <View style={s.actionBtnsRow}>
                <Pressable
                  onPress={() => handleAction("REJECTED")}
                  disabled={saving}
                  style={[s.rejectBtn, saving && { opacity: 0.6 }]}
                >
                  <Ionicons name="close-circle-outline" size={16} color="#FFFFFF" />
                  <Text style={s.actionBtnText}>Reject</Text>
                </Pressable>

                <Pressable
                  onPress={() => handleAction("APPROVED")}
                  disabled={saving}
                  style={[s.approveBtn, saving && { opacity: 0.6 }]}
                >
                  {saving ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />
                      <Text style={s.actionBtnText}>Approve</Text>
                    </>
                  )}
                </Pressable>
              </View>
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
    maxHeight: "92%",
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
    letterSpacing: 0.3,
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
    letterSpacing: 0.4,
  },
  metaVal: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
    color: c.ink,
    marginTop: 2,
  },
  sectionHeader: {
    marginBottom: 10,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: c.ink,
  },
  productCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  productTopRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  badgeIdx: {
    backgroundColor: "#EDF0FF",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  badgeIdxText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: c.primary,
  },
  productName: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.ink,
  },
  productSub: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: "#64748B",
    marginTop: 1,
  },
  productMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
    gap: 12,
  },
  stockCol: {
    flex: 1,
  },
  stockLabel: {
    fontFamily: fonts.medium,
    fontSize: 10,
    color: "#64748B",
  },
  stockVal: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: c.ink,
    marginTop: 2,
  },
  stockValBold: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: c.primary,
    marginTop: 2,
  },
  qtyInputCol: {
    flex: 1.2,
  },
  qtyInput: {
    height: 32,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 8,
    paddingHorizontal: 8,
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.ink,
    backgroundColor: "#F8FAFC",
    textAlign: "center",
    marginTop: 2,
  },
  productRemark: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: "#94A3B8",
    fontStyle: "italic",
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
  noteSection: {
    marginTop: 8,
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
    minHeight: 70,
    textAlignVertical: "top",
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
  },
  printBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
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
  actionBtnsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  rejectBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#E11D48",
  },
  approveBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#059669",
  },
  actionBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: "#FFFFFF",
  },
});

