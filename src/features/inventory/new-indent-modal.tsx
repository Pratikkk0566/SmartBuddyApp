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
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors as c, fonts } from "../../theme";
import { swal } from "../../components/swal";
import { formatDateDDMMYYYY } from "../../services/discharge-report";
import {
  createIndentRequest,
  loadRetailers,
  loadWarehouses,
  searchIndentProducts,
} from "../../services/indent";
import type {
  IndentLocationOption,
  IndentProductOption,
  MasterLocationOption,
} from "./types";

interface NewIndentModalProps {
  visible: boolean;
  assignedLocations: IndentLocationOption[];
  onClose: () => void;
  onSuccess: () => void;
}

interface SelectedItem {
  productMasterId: number;
  productName: string;
  quantity: number;
  availableQuantity?: number;
  currentStock?: number;
  remark: string;
  expectedDate: string;
}

export function NewIndentModal({
  visible,
  assignedLocations,
  onClose,
  onSuccess,
}: NewIndentModalProps) {
  const todayYMD = useMemo(() => new Date().toISOString().split("T")[0], []);

  const expectedDate = todayYMD;
  const [warehouses, setWarehouses] = useState<MasterLocationOption[]>([]);
  const [retailers, setRetailers] = useState<MasterLocationOption[]>([]);

  // Selection
  const [requestFromId, setRequestFromId] = useState<number>(0);
  const [requestedById, setRequestedById] = useState<number>(() => {
    return assignedLocations.length > 0
      ? assignedLocations[0].locationId || assignedLocations[0].id
      : 0;
  });

  // Product Search & Add
  const [productSearch, setProductSearch] = useState("");
  const [searchResults, setSearchResults] = useState<IndentProductOption[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<IndentProductOption | null>(null);
  const [quantity, setQuantity] = useState("1");
  const [productRemark, setProductRemark] = useState("");

  // Added Products List
  const [addedProducts, setAddedProducts] = useState<SelectedItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Dropdown visibility
  const [fromPickerOpen, setFromPickerOpen] = useState(false);
  const [toPickerOpen, setToPickerOpen] = useState(false);

  // Load locations on open
  useEffect(() => {
    if (!visible) return;
    loadWarehouses().then(setWarehouses).catch(() => {});
    loadRetailers().then(setRetailers).catch(() => {});
  }, [visible]);

  // Combined locations list
  const allLocations = useMemo(() => {
    const list: { id: number; name: string; type: string }[] = [];
    warehouses.forEach((w) => list.push({ id: w.id, name: `${w.name} (Warehouse)`, type: "warehouse" }));
    retailers.forEach((r) => list.push({ id: r.id, name: `${r.name} (Retailer/Dept)`, type: "retailer" }));
    return list;
  }, [warehouses, retailers]);

  // Live product search
  useEffect(() => {
    if (!productSearch.trim() || productSearch.length < 2) {
      return;
    }

    const timer = setTimeout(() => {
      setSearching(true);
      searchIndentProducts({
        searchText: productSearch,
        warehouseId: requestFromId || null,
        retailerId: requestFromId || null,
      })
        .then((res) => {
          setSearchResults(res);
        })
        .catch(() => {
          setSearchResults([]);
        })
        .finally(() => {
          setSearching(false);
        });
    }, 300);

    return () => clearTimeout(timer);
  }, [productSearch, requestFromId]);

  // Add Product to Staging List
  const handleAddProduct = () => {
    if (!selectedProduct) {
      swal.error("Select Product", "Please search and pick a product from the list.");
      return;
    }
    const qty = parseInt(quantity, 10);
    if (isNaN(qty) || qty <= 0) {
      swal.error("Invalid Quantity", "Please enter a valid quantity greater than zero.");
      return;
    }

    // Check if already added
    const existingIndex = addedProducts.findIndex(
      (p) => p.productMasterId === (selectedProduct.productMasterId || selectedProduct.id),
    );
    if (existingIndex >= 0) {
      const updated = [...addedProducts];
      updated[existingIndex].quantity += qty;
      setAddedProducts(updated);
    } else {
      setAddedProducts((prev) => [
        ...prev,
        {
          productMasterId: selectedProduct.productMasterId || selectedProduct.id,
          productName: selectedProduct.productName,
          quantity: qty,
          availableQuantity: selectedProduct.availableQuantity,
          currentStock: selectedProduct.currentStock,
          remark: productRemark,
          expectedDate,
        },
      ]);
    }

    // Reset picker inputs
    setSelectedProduct(null);
    setProductSearch("");
    setQuantity("1");
    setProductRemark("");
  };

  const handleRemoveProduct = (index: number) => {
    setAddedProducts((prev) => prev.filter((_, i) => i !== index));
  };

  // Submit Entire Indent
  const handleSubmit = () => {
    if (!requestFromId) {
      swal.error("Missing Field", "Please choose the destination location (Request To).");
      return;
    }
    if (!requestedById) {
      swal.error("Missing Field", "Please choose the originating location (Request From).");
      return;
    }
    if (addedProducts.length === 0) {
      swal.error("No Products", "Please add at least one product to the indent.");
      return;
    }

    swal.confirm({
      title: "Create Indent Request?",
      text: `Submit indent for ${addedProducts.length} product(s) to server?`,
      confirmButtonText: "Yes, Submit",
      cancelButtonText: "Cancel",
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await createIndentRequest({
            requestFromId,
            requestedById,
            requestType: "WTR",
            expectedDate,
            products: addedProducts.map((p) => ({
              productMasterId: p.productMasterId,
              productName: p.productName,
              quantity: p.quantity,
              remark: p.remark,
              expectedDate: p.expectedDate,
            })),
          });

          swal.success(
            "Indent Created",
            "Your indent request has been registered and is pending HOD approval.",
          );
          onSuccess();
          onClose();
        } catch (err: any) {
          swal.error("Submission Failed", err?.message || "Failed to create indent.");
        } finally {
          setSubmitting(false);
        }
      },
    });
  };

  const fromLocationObj = allLocations.find((l) => l.id === requestedById);
  const toLocationObj = allLocations.find((l) => l.id === requestFromId);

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
              <Text style={s.headerTitle}>NEW INDENT REQUEST</Text>
              <Text style={s.headerSub}>Create department requisition note</Text>
            </View>
            <Pressable onPress={onClose} style={s.closeBtn} hitSlop={10}>
              <Ionicons name="close" size={22} color={c.ink} />
            </Pressable>
          </View>

          <ScrollView style={s.body} contentContainerStyle={{ paddingBottom: 30 }}>
            {/* Source & Destination Locations */}
            <View style={s.sectionCard}>
              <Text style={s.cardHeading}>Location &amp; Delivery</Text>

              {/* Request From (Originating Dept) */}
              <View style={s.inputGroup}>
                <Text style={s.label}>Request From (Originating Department/Store) *</Text>
                <Pressable
                  onPress={() => setFromPickerOpen(!fromPickerOpen)}
                  style={s.dropdownBtn}
                >
                  <Text
                    style={[
                      s.dropdownText,
                      !fromLocationObj && { color: "#94A3B8" },
                    ]}
                    numberOfLines={1}
                  >
                    {fromLocationObj ? fromLocationObj.name : "Select originating store..."}
                  </Text>
                  <Ionicons name="chevron-down" size={16} color="#64748B" />
                </Pressable>
                {fromPickerOpen ? (
                  <View style={s.pickerDropdown}>
                    <ScrollView nestedScrollEnabled style={{ maxHeight: 180 }}>
                      {allLocations.map((loc) => (
                        <Pressable
                          key={`from-${loc.type}-${loc.id}`}
                          onPress={() => {
                            setRequestedById(loc.id);
                            setFromPickerOpen(false);
                          }}
                          style={[
                            s.pickerItem,
                            requestedById === loc.id && s.pickerItemActive,
                          ]}
                        >
                          <Text
                            style={[
                              s.pickerItemText,
                              requestedById === loc.id && { color: c.primary, fontFamily: fonts.bold },
                            ]}
                          >
                            {loc.name}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </View>
                ) : null}
              </View>

              {/* Request To (Target Store) */}
              <View style={s.inputGroup}>
                <Text style={s.label}>Request To (Fulfilling Pharmacy/Warehouse) *</Text>
                <Pressable
                  onPress={() => setToPickerOpen(!toPickerOpen)}
                  style={s.dropdownBtn}
                >
                  <Text
                    style={[
                      s.dropdownText,
                      !toLocationObj && { color: "#94A3B8" },
                    ]}
                    numberOfLines={1}
                  >
                    {toLocationObj ? toLocationObj.name : "Select target pharmacy/warehouse..."}
                  </Text>
                  <Ionicons name="chevron-down" size={16} color="#64748B" />
                </Pressable>
                {toPickerOpen ? (
                  <View style={s.pickerDropdown}>
                    <ScrollView nestedScrollEnabled style={{ maxHeight: 180 }}>
                      {allLocations.map((loc) => (
                        <Pressable
                          key={`to-${loc.type}-${loc.id}`}
                          onPress={() => {
                            setRequestFromId(loc.id);
                            setToPickerOpen(false);
                          }}
                          style={[
                            s.pickerItem,
                            requestFromId === loc.id && s.pickerItemActive,
                          ]}
                        >
                          <Text
                            style={[
                              s.pickerItemText,
                              requestFromId === loc.id && { color: c.primary, fontFamily: fonts.bold },
                            ]}
                          >
                            {loc.name}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </View>
                ) : null}
              </View>

              {/* Expected Date Display */}
              <View style={s.inputGroup}>
                <Text style={s.label}>Expected Date</Text>
                <View style={s.readonlyBox}>
                  <Ionicons name="calendar-outline" size={16} color={c.primary} />
                  <Text style={s.readonlyText}>{formatDateDDMMYYYY(expectedDate)} (Standard)</Text>
                </View>
              </View>
            </View>

            {/* Product Addition Section */}
            <View style={s.sectionCard}>
              <Text style={s.cardHeading}>Add Products</Text>

              {/* Product Live Search */}
              <View style={s.inputGroup}>
                <Text style={s.label}>Search Product Name or Salt *</Text>
                <View style={s.searchWrap}>
                  <Ionicons name="search-outline" size={18} color="#94A3B8" />
                  <TextInput
                    style={s.searchInput}
                    placeholder="Type at least 2 letters (e.g. Paracetamol)..."
                    placeholderTextColor="#94A3B8"
                    value={productSearch}
                    onChangeText={(val) => {
                      setProductSearch(val);
                      if (!val.trim() || val.length < 2) setSearchResults([]);
                    }}
                  />
                  {searching ? (
                    <ActivityIndicator size="small" color={c.primary} />
                  ) : null}
                </View>

                {/* Search Results Dropdown */}
                {searchResults.length > 0 ? (
                  <View style={s.searchResultsBox}>
                    <ScrollView nestedScrollEnabled style={{ maxHeight: 180 }}>
                      {searchResults.map((item, idx) => (
                        <Pressable
                          key={`res-${item.id}-${idx}`}
                          onPress={() => {
                            setSelectedProduct(item);
                            setProductSearch(item.productName);
                            setSearchResults([]);
                          }}
                          style={s.searchResultRow}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={s.resultName}>{item.productName}</Text>
                            {item.saltName ? (
                              <Text style={s.resultSub}>{item.saltName}</Text>
                            ) : null}
                          </View>
                          {item.currentStock != null ? (
                            <View style={s.stockBadge}>
                              <Text style={s.stockBadgeText}>Stock: {item.currentStock}</Text>
                            </View>
                          ) : null}
                        </Pressable>
                      ))}
                    </ScrollView>
                  </View>
                ) : null}
              </View>

              {/* Quantity & Remark */}
              {selectedProduct ? (
                <View style={s.selectedProductCard}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <Text style={s.selectedProdName}>{selectedProduct.productName}</Text>
                    <Pressable onPress={() => setSelectedProduct(null)} hitSlop={10}>
                      <Ionicons name="close-circle" size={18} color="#94A3B8" />
                    </Pressable>
                  </View>

                  <View style={{ flexDirection: "row", gap: 12, marginTop: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.label}>Quantity *</Text>
                      <TextInput
                        style={s.textInput}
                        keyboardType="numeric"
                        value={quantity}
                        onChangeText={setQuantity}
                        placeholder="1"
                      />
                    </View>
                    <View style={{ flex: 2 }}>
                      <Text style={s.label}>Remark / Reason</Text>
                      <TextInput
                        style={s.textInput}
                        value={productRemark}
                        onChangeText={setProductRemark}
                        placeholder="Optional purpose..."
                        placeholderTextColor="#94A3B8"
                      />
                    </View>
                  </View>

                  <Pressable onPress={handleAddProduct} style={s.addBtn}>
                    <Ionicons name="add-circle" size={18} color="#FFFFFF" />
                    <Text style={s.addBtnText}>Add to Indent List</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>

            {/* Added Products Table */}
            <View style={s.sectionCard}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <Text style={s.cardHeading}>Added Items ({addedProducts.length})</Text>
              </View>

              {addedProducts.length === 0 ? (
                <View style={s.emptyBox}>
                  <Ionicons name="cart-outline" size={32} color="#CBD5E1" />
                  <Text style={s.emptyBoxText}>No products added yet. Search above to include items.</Text>
                </View>
              ) : (
                addedProducts.map((p, idx) => (
                  <View key={`added-${p.productMasterId}-${idx}`} style={s.addedItemCard}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.addedItemName}>{p.productName}</Text>
                      <Text style={s.addedItemMeta}>
                        Qty: <Text style={{ fontFamily: fonts.bold, color: c.primary }}>{p.quantity}</Text>
                        {p.remark ? ` • ${p.remark}` : ""}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => handleRemoveProduct(idx)}
                      style={s.deleteBtn}
                      hitSlop={10}
                    >
                      <Ionicons name="trash-outline" size={18} color="#E11D48" />
                    </Pressable>
                  </View>
                ))
              )}
            </View>
          </ScrollView>

          {/* Footer Submit */}
          <View style={s.footer}>
            <Pressable onPress={onClose} style={s.cancelBtn}>
              <Text style={s.cancelBtnText}>Cancel</Text>
            </Pressable>

            <Pressable
              onPress={handleSubmit}
              disabled={submitting || addedProducts.length === 0}
              style={[
                s.submitBtn,
                (submitting || addedProducts.length === 0) && { opacity: 0.6 },
              ]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" />
                  <Text style={s.submitBtnText}>Submit Indent ({addedProducts.length})</Text>
                </>
              )}
            </Pressable>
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
    maxHeight: "94%",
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
  sectionCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    marginBottom: 14,
  },
  cardHeading: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: c.ink,
    marginBottom: 12,
  },
  inputGroup: {
    marginBottom: 12,
  },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 11.5,
    color: "#475569",
    marginBottom: 4,
  },
  dropdownBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "#FFFFFF",
  },
  dropdownText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: c.ink,
    flex: 1,
  },
  pickerDropdown: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    marginTop: 4,
    overflow: "hidden",
  },
  pickerItem: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  pickerItemActive: {
    backgroundColor: "#EDF0FF",
  },
  pickerItemText: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: c.ink,
  },
  readonlyBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "#F8FAFC",
  },
  readonlyText: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: "#64748B",
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: "#FFFFFF",
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 13,
    color: c.ink,
    paddingVertical: 6,
  },
  searchResultsBox: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    marginTop: 4,
    overflow: "hidden",
  },
  searchResultRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  resultName: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.ink,
  },
  resultSub: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: "#64748B",
    marginTop: 1,
  },
  stockBadge: {
    backgroundColor: "#E6F5F3",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  stockBadgeText: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    color: "#087F8C",
  },
  selectedProductCard: {
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    padding: 12,
    marginTop: 10,
  },
  selectedProdName: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: c.ink,
    flex: 1,
  },
  textInput: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: c.ink,
    backgroundColor: "#FFFFFF",
  },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: c.primary,
    borderRadius: 10,
    paddingVertical: 10,
    marginTop: 12,
  },
  addBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: "#FFFFFF",
  },
  emptyBox: {
    padding: 24,
    alignItems: "center",
  },
  emptyBoxText: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: "#94A3B8",
    textAlign: "center",
    marginTop: 6,
  },
  addedItemCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#F8FAFC",
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  addedItemName: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.ink,
  },
  addedItemMeta: {
    fontFamily: fonts.regular,
    fontSize: 11.5,
    color: "#64748B",
    marginTop: 2,
  },
  deleteBtn: {
    padding: 6,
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
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
    backgroundColor: "#F1F5F9",
  },
  cancelBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: "#64748B",
  },
  submitBtn: {
    flex: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: "#059669",
  },
  submitBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: "#FFFFFF",
  },
});
