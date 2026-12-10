import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Stack, router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors as c, fonts } from "../../theme";
import { swal } from "../../components/swal";
import { formatDateDDMMYYYY } from "../../services/discharge-report";
import {
  exportIndentPDF,
  getIndentAccess,
  loadIndentDashboard,
  loadIndentLocations,
} from "../../services/indent";
import { IndentDetailsModal } from "../../features/inventory/indent-details-modal";
import { NewIndentModal } from "../../features/inventory/new-indent-modal";
import { DeliveryNoteModal } from "../../features/inventory/delivery-note-modal";
import type {
  IndentAccessInfo,
  IndentItem,
  IndentLocationOption,
  IndentStatus,
} from "../../features/inventory/types";

const formatDateToYMD = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

export default function IndentDashboardScreen() {
  const todayYMD = useMemo(() => formatDateToYMD(new Date()), []);

  // Filter State
  const [fromDate, setFromDate] = useState(todayYMD);
  const [toDate, setToDate] = useState(todayYMD);
  const [activeDatePreset, setActiveDatePreset] = useState<"today" | "yesterday" | "7days" | "month">("today");
  const [filterStatus, setFilterStatus] = useState<IndentStatus>("ALL");
  const [searchIndentNo, setSearchIndentNo] = useState("");

  // Data State
  const [indents, setIndents] = useState<IndentItem[]>([]);
  const [assignedLocations, setAssignedLocations] = useState<IndentLocationOption[]>([]);
  const [access, setAccess] = useState<IndentAccessInfo>({
    allow_indent_approve: false,
    sclyte_Indent_Module: true,
    userJobTitle: "",
    userId: "",
    numericUserId: "",
    isAdmin: false,
    canApprove: false,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  // Modals
  const [selectedIndent, setSelectedIndent] = useState<IndentItem | null>(null);
  const [detailsModalVisible, setDetailsModalVisible] = useState(false);
  const [newModalVisible, setNewModalVisible] = useState(false);
  const [deliveryModalVisible, setDeliveryModalVisible] = useState(false);
  const [printingId, setPrintingId] = useState<number | null>(null);

  // Initial access & location fetch
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const acc = await getIndentAccess();
        if (active) setAccess(acc);
      } catch {
        // Safe ignore
      }
      try {
        const locs = await loadIndentLocations();
        if (active) setAssignedLocations(locs);
      } catch {
        // Safe ignore
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Fetch Indent list
  const fetchIndents = useCallback(async () => {
    setError("");
    try {
      const data = await loadIndentDashboard({
        fromDate,
        toDate,
        assignedLocations,
      });
      setIndents(data);
    } catch (err: any) {
      setError(err?.message || "Failed to load indent dashboard.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [fromDate, toDate, assignedLocations]);

  useEffect(() => {
    let active = true;
    loadIndentDashboard({
      fromDate,
      toDate,
      assignedLocations,
    })
      .then((data) => {
        if (active) setIndents(data);
      })
      .catch((err: any) => {
        if (active) setError(err?.message || "Failed to load indent dashboard.");
      })
      .finally(() => {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      });
    return () => {
      active = false;
    };
  }, [fromDate, toDate, assignedLocations]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchIndents();
  }, [fetchIndents]);

  // Date Preset Handler
  const handleDatePreset = (preset: "today" | "yesterday" | "7days" | "month") => {
    setActiveDatePreset(preset);
    const now = new Date();
    if (preset === "today") {
      const d = formatDateToYMD(now);
      setFromDate(d);
      setToDate(d);
    } else if (preset === "yesterday") {
      const yest = new Date(now);
      yest.setDate(yest.getDate() - 1);
      const d = formatDateToYMD(yest);
      setFromDate(d);
      setToDate(d);
    } else if (preset === "7days") {
      const past = new Date(now);
      past.setDate(past.getDate() - 7);
      setFromDate(formatDateToYMD(past));
      setToDate(formatDateToYMD(now));
    } else if (preset === "month") {
      const past = new Date(now);
      past.setDate(past.getDate() - 30);
      setFromDate(formatDateToYMD(past));
      setToDate(formatDateToYMD(now));
    }
  };

  // Filtered List
  const filteredIndents = useMemo(() => {
    return indents.filter((item) => {
      if (!item) return false;

      // Status filter
      if (filterStatus !== "ALL") {
        const itemStatus = (item.currentStatus || "").trim().toUpperCase();
        if (filterStatus === "RECIEVED") {
          if (itemStatus !== "RECIEVED" && itemStatus !== "RECEIVED") return false;
        } else if (itemStatus !== filterStatus) {
          return false;
        }
      }

      // Indent No Search
      if (searchIndentNo.trim()) {
        const query = searchIndentNo.trim().toLowerCase();
        const idMatch = String(item.id).toLowerCase().includes(query);
        const userMatch = (item.createdBy || "").toLowerCase().includes(query);
        const toMatch = (item.requestedTo || "").toLowerCase().includes(query);
        const fromMatch = (item.requestedFrom || "").toLowerCase().includes(query);
        if (!idMatch && !userMatch && !toMatch && !fromMatch) return false;
      }

      return true;
    });
  }, [indents, filterStatus, searchIndentNo]);

  // Counts by status
  const counts = useMemo(() => {
    const total = indents.length;
    const requested = indents.filter((i) => (i?.currentStatus || "").toUpperCase() === "REQUESTED").length;
    const approved = indents.filter((i) => (i?.currentStatus || "").toUpperCase() === "APPROVED").length;
    const delivered = indents.filter((i) => (i?.currentStatus || "").toUpperCase() === "DELIVERED").length;
    const received = indents.filter((i) => {
      const s = (i?.currentStatus || "").toUpperCase();
      return s === "RECIEVED" || s === "RECEIVED";
    }).length;
    const pending = indents.filter((i) => (i?.currentStatus || "").toUpperCase() === "PENDING").length;
    return { total, requested, approved, delivered, received, pending };
  }, [indents]);

  // Status Styling
  const getStatusColor = (status: string) => {
    const s = (status || "").trim().toUpperCase();
    switch (s) {
      case "REQUESTED":
        return { text: "#FFFFFF", bg: "#087F8C", border: "#075A64" };
      case "APPROVED":
        return { text: "#FFFFFF", bg: "#155724", border: "#0C3615" };
      case "DELIVERED":
      case "READY TO TRANSFER":
        return { text: "#FFFFFF", bg: "#16A34A", border: "#15803D" };
      case "RECIEVED":
      case "RECEIVED":
        return { text: "#FFFFFF", bg: "#CA8A04", border: "#A16207" };
      case "PENDING":
        return { text: "#FFFFFF", bg: "#DC2626", border: "#B91C1C" };
      default:
        return { text: "#475569", bg: "#E2E8F0", border: "#CBD5E1" };
    }
  };

  // Action Click Handler matching Web showallfunctions
  const handleActionClick = (item: IndentItem) => {
    setSelectedIndent(item);
    const status = (item.currentStatus || "").trim().toUpperCase();

    if (status === "REQUESTED") {
      setDetailsModalVisible(true);
    } else if (status === "APPROVED") {
      // In web goes to IndentTransfer or opens details
      setDetailsModalVisible(true);
    } else if (status === "DELIVERED" || status === "READY TO TRANSFER" || status === "PENDING") {
      setDeliveryModalVisible(true);
    } else if (status === "RECIEVED" || status === "RECEIVED") {
      setDeliveryModalVisible(true);
    } else {
      setDetailsModalVisible(true);
    }
  };

  // Print Handler
  const handlePrint = async (item: IndentItem) => {
    setPrintingId(item.id);
    try {
      await exportIndentPDF(item);
    } catch (err: any) {
      swal.error("Print Failed", err?.message || "Failed to generate indent note.");
    } finally {
      setPrintingId(null);
    }
  };

  return (
    <View style={s.container}>
      <Stack.Screen
        options={{
          title: "Indent Dashboard",
          headerLeft: () => (
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))}
              hitSlop={10}
              style={{ marginRight: 12, padding: 4 }}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Ionicons name="arrow-back" size={22} color={c.ink} />
            </Pressable>
          ),
          headerRight: () => (
            <Pressable
              onPress={() => setNewModalVisible(true)}
              style={s.headerAddBtn}
              accessibilityLabel="New Indent Request"
            >
              <Ionicons name="add" size={20} color="#FFFFFF" />
              <Text style={s.headerAddText}>New</Text>
            </Pressable>
          ),
        }}
      />

      {/* Top Breadcrumb & Status Tabs */}
      <View style={s.topPanel}>
        {/* <View style={s.breadcrumbRow}>
          <Ionicons name="home-outline" size={13} color="#64748B" />
          <Text style={s.breadcrumbText}>
            Stock Status <Text style={{ color: "#94A3B8" }}>&gt;</Text>{" "}
            <Text style={{ fontFamily: fonts.bold, color: c.ink }}>Indent Dashboard</Text>
          </Text>
        </View> */}

        {/* Status Pills Ribbon (matching Web header) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.statusRibbon}
        >
          {[
            { key: "ALL", label: "All", count: counts.total, bg: "#334155" },
            { key: "REQUESTED", label: "Requested", count: counts.requested, bg: "#087F8C" },
            { key: "APPROVED", label: "Approved", count: counts.approved, bg: "#155724" },
            { key: "DELIVERED", label: "Delivered", count: counts.delivered, bg: "#16A34A" },
            { key: "RECIEVED", label: "Received", count: counts.received, bg: "#CA8A04" },
            { key: "PENDING", label: "Pending", count: counts.pending, bg: "#DC2626" },
          ].map((tab) => {
            const active = filterStatus === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setFilterStatus(tab.key as IndentStatus)}
                style={[
                  s.statusTabPill,
                  { backgroundColor: active ? tab.bg : "#FFFFFF", borderColor: tab.bg },
                ]}
              >
                <Text
                  style={[
                    s.statusTabLabel,
                    { color: active ? "#FFFFFF" : tab.bg },
                  ]}
                >
                  {tab.label}
                </Text>
                <View
                  style={[
                    s.statusTabCount,
                    { backgroundColor: active ? "rgba(255,255,255,0.25)" : "#F1F5F9" },
                  ]}
                >
                  <Text
                    style={[
                      s.statusTabCountText,
                      { color: active ? "#FFFFFF" : tab.bg },
                    ]}
                  >
                    {tab.count}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Date Presets and Search Bar */}
      <View style={s.filterCard}>
        {/* Date Presets */}
        <View style={s.datePresetRow}>
          {[
            { id: "today", label: "Today" },
            { id: "yesterday", label: "Yesterday" },
            { id: "7days", label: "Last 7 Days" },
            { id: "month", label: "30 Days" },
          ].map((p) => {
            const active = activeDatePreset === p.id;
            return (
              <Pressable
                key={p.id}
                onPress={() => handleDatePreset(p.id as any)}
                style={[s.datePresetBtn, active && s.datePresetBtnActive]}
              >
                <Text style={[s.datePresetText, active && s.datePresetTextActive]}>
                  {p.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Date Range Badge & View Button */}
        <View style={s.dateRangeRow}>
          <View style={s.dateRangeBadge}>
            <Ionicons name="calendar-outline" size={14} color={c.primary} />
            <Text style={s.dateRangeText}>
              {formatDateDDMMYYYY(fromDate)} to {formatDateDDMMYYYY(toDate)}
            </Text>
          </View>

          <Pressable onPress={fetchIndents} style={s.viewBtn}>
            <Ionicons name="refresh" size={14} color="#FFFFFF" />
            <Text style={s.viewBtnText}>View</Text>
          </Pressable>
        </View>

        {/* Indent No Search */}
        <View style={s.searchWrap}>
          <Ionicons name="search-outline" size={17} color="#94A3B8" />
          <TextInput
            style={s.searchInput}
            placeholder="Search Indent No., User, or Store..."
            placeholderTextColor="#94A3B8"
            value={searchIndentNo}
            onChangeText={setSearchIndentNo}
          />
          {searchIndentNo ? (
            <Pressable onPress={() => setSearchIndentNo("")} hitSlop={10}>
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Indent List Content */}
      {loading ? (
        <View style={s.center}>
          <ActivityIndicator size="large" color={c.primary} />
          <Text style={s.mutedText}>Loading Indent Dashboard...</Text>
        </View>
      ) : error ? (
        <View style={s.center}>
          <Ionicons name="alert-circle-outline" size={42} color={c.error} />
          <Text style={s.errorTitle}>{error}</Text>
          <Pressable onPress={fetchIndents} style={s.retryBtn}>
            <Text style={s.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : filteredIndents.length === 0 ? (
        <View style={s.center}>
          <Ionicons name="document-text-outline" size={46} color="#CBD5E1" />
          <Text style={s.emptyTitle}>No Indents Found</Text>
          <Text style={s.emptySubtitle}>
            No indent records match your chosen date range and status filter.
          </Text>
          <Pressable
            onPress={() => setNewModalVisible(true)}
            style={s.emptyCreateBtn}
          >
            <Ionicons name="add-circle" size={18} color="#FFFFFF" />
            <Text style={s.emptyCreateBtnText}>Create New Indent</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={filteredIndents}
          keyExtractor={(item, index) =>
            item?.id ? `indent-${item.id}` : `indent-idx-${index}`
          }
          refreshing={refreshing}
          onRefresh={onRefresh}
          contentContainerStyle={{ padding: 16, paddingBottom: 110 }}
          renderItem={({ item, index }) => {
            const statusConfig = getStatusColor(item.currentStatus);
            const isPrinting = printingId === item.id;

            return (
              <View style={s.indentCard}>
                {/* Top Row: Indent # & Status Action Pill */}
                <View style={s.cardTopRow}>
                  <View style={s.indentNumWrap}>
                    <Text style={s.indentNum}>#{item.id}</Text>
                    <Text style={s.cardIndexText}>({index + 1} of {filteredIndents.length})</Text>
                  </View>

                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    {/* Action Status Pill */}
                    <Pressable
                      onPress={() => handleActionClick(item)}
                      style={[
                        s.actionStatusPill,
                        { backgroundColor: statusConfig.bg },
                      ]}
                    >
                      <Text style={[s.actionStatusText, { color: statusConfig.text }]}>
                        {item.currentStatus}
                      </Text>
                      <Ionicons name="chevron-forward" size={12} color="#FFFFFF" />
                    </Pressable>

                    {/* Print Icon Button */}
                    <Pressable
                      onPress={() => handlePrint(item)}
                      disabled={isPrinting}
                      style={s.cardPrintBtn}
                      hitSlop={8}
                    >
                      {isPrinting ? (
                        <ActivityIndicator size="small" color="#059669" />
                      ) : (
                        <Ionicons name="print-outline" size={17} color="#059669" />
                      )}
                    </Pressable>
                  </View>
                </View>

                {/* Details Grid */}
                <View style={s.cardBodyGrid}>
                  <View style={s.cardFieldRow}>
                    <Text style={s.fieldLabel}>Request Date:</Text>
                    <Text style={s.fieldValue}>
                      {formatDateDDMMYYYY(item.createdDateTime, true)}
                    </Text>
                  </View>

                  <View style={s.cardFieldRow}>
                    <Text style={s.fieldLabel}>Requested By:</Text>
                    <Text style={s.fieldValue}>{item.createdBy || "—"}</Text>
                  </View>

                  <View style={s.cardFieldRow}>
                    <Text style={s.fieldLabel}>Request To:</Text>
                    <Text style={[s.fieldValue, { fontFamily: fonts.semibold, color: c.primary }]}>
                      {item.requestedTo || "—"}
                    </Text>
                  </View>

                  <View style={s.cardFieldRow}>
                    <Text style={s.fieldLabel}>Requested From:</Text>
                    <Text style={s.fieldValue}>{item.requestedFrom || "—"}</Text>
                  </View>

                  <View style={s.cardFieldRow}>
                    <Text style={s.fieldLabel}>Expected Date:</Text>
                    <Text style={s.fieldValue}>
                      {formatDateDDMMYYYY(item.expectedDate)}
                    </Text>
                  </View>

                  {item.approvedBy ? (
                    <View style={s.cardFieldRow}>
                      <Text style={s.fieldLabel}>HOD A/R Date:</Text>
                      <Text style={[s.fieldValue, { color: "#059669", fontFamily: fonts.semibold }]}>
                        {item.approvedBy}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {/* Items Summary Pill */}
                {item.requestedProductList?.length > 0 ? (
                  <Pressable
                    onPress={() => handleActionClick(item)}
                    style={s.itemsSummaryBar}
                  >
                    <Ionicons name="cube-outline" size={14} color="#64748B" />
                    <Text style={s.itemsSummaryText}>
                      {item.requestedProductList.length} product(s) in this request
                    </Text>
                    <Text style={s.viewDetailsLink}>View Details &gt;</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          }}
        />
      )}

      {/* Floating Action Button for New Indent */}
      <Pressable onPress={() => setNewModalVisible(true)} style={s.fab}>
        <Ionicons name="add" size={22} color="#FFFFFF" />
        <Text style={s.fabText}>New Indent</Text>
      </Pressable>

      {/* Modals */}
      <IndentDetailsModal
        visible={detailsModalVisible}
        indent={selectedIndent}
        access={access}
        onClose={() => setDetailsModalVisible(false)}
        onSuccess={fetchIndents}
      />

      <NewIndentModal
        visible={newModalVisible}
        assignedLocations={assignedLocations}
        onClose={() => setNewModalVisible(false)}
        onSuccess={fetchIndents}
      />

      <DeliveryNoteModal
        visible={deliveryModalVisible}
        indent={selectedIndent}
        access={access}
        onClose={() => setDeliveryModalVisible(false)}
        onSuccess={fetchIndents}
      />
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F4F6FB",
  },
  headerAddBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#059669",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 4,
    marginRight: 8,
  },
  headerAddText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: "#FFFFFF",
  },
  topPanel: {
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  breadcrumbRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  breadcrumbText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: "#64748B",
  },
  statusRibbon: {
    flexDirection: "row",
    gap: 8,
    paddingVertical: 4,
  },
  statusTabPill: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 20,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 5,
    gap: 6,
  },
  statusTabLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  statusTabCount: {
    borderRadius: 12,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  statusTabCountText: {
    fontFamily: fonts.bold,
    fontSize: 11,
  },
  filterCard: {
    backgroundColor: "#FFFFFF",
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 10,
  },
  datePresetRow: {
    flexDirection: "row",
    gap: 6,
  },
  datePresetBtn: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#F1F5F9",
  },
  datePresetBtnActive: {
    backgroundColor: c.primary,
  },
  datePresetText: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    color: "#64748B",
  },
  datePresetTextActive: {
    color: "#FFFFFF",
    fontFamily: fonts.bold,
  },
  dateRangeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  dateRangeBadge: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#EDF0FF",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 6,
  },
  dateRangeText: {
    fontFamily: fonts.semibold,
    fontSize: 11.5,
    color: c.primary,
  },
  viewBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#059669",
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  viewBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: "#FFFFFF",
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: "#F8FAFC",
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 12.5,
    color: c.ink,
    paddingVertical: 4,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 30,
  },
  mutedText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: "#64748B",
    marginTop: 10,
  },
  errorTitle: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: c.error,
    textAlign: "center",
    marginTop: 8,
  },
  retryBtn: {
    marginTop: 14,
    paddingHorizontal: 20,
    paddingVertical: 8,
    backgroundColor: c.primary,
    borderRadius: 10,
  },
  retryText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: "#FFFFFF",
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: c.ink,
    marginTop: 12,
  },
  emptySubtitle: {
    fontFamily: fonts.regular,
    fontSize: 12.5,
    color: "#64748B",
    textAlign: "center",
    marginTop: 4,
    maxWidth: 280,
  },
  emptyCreateBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#059669",
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 16,
  },
  emptyCreateBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: "#FFFFFF",
  },
  indentCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    ...Platform.select({
      ios: { shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 5 },
      android: { elevation: 2 },
    }),
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
    paddingBottom: 10,
    marginBottom: 10,
  },
  indentNumWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  indentNum: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: c.ink,
  },
  cardIndexText: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: "#94A3B8",
  },
  actionStatusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  actionStatusText: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    textTransform: "uppercase",
  },
  cardPrintBtn: {
    borderWidth: 1,
    borderColor: "#A7F3D0",
    backgroundColor: "#ECFDF5",
    borderRadius: 8,
    padding: 5,
  },
  cardBodyGrid: {
    gap: 6,
  },
  cardFieldRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  fieldLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: "#64748B",
  },
  fieldValue: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: c.ink,
  },
  itemsSummaryBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  itemsSummaryText: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    color: "#64748B",
    flex: 1,
  },
  viewDetailsLink: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    color: c.primary,
  },
  fab: {
    position: "absolute",
    right: 20,
    bottom: 24,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#059669",
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 28,
    ...Platform.select({
      ios: { shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.25, shadowRadius: 8 },
      android: { elevation: 6 },
    }),
  },
  fabText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: "#FFFFFF",
  },
});
