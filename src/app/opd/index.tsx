/* eslint-disable react-hooks/set-state-in-effect */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { Stack, router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAppTheme } from "../../core/theme-preferences";
import { fonts, type AppThemeName, colors as baseColors } from "../../theme";
import { swal } from "../../components/swal";
import { ConfiguredBottomNav } from "../../components/bottom-nav";
import {
  loadOpdAppointments,
  loadOpdLocations,
  loadOpdPractitioners,
  loadOpdSpecializations,
  lookupOpdPatient,
  updateOpdAppointmentActivity,
} from "../../services/opd";
import { OpdPatientSheet } from "../../features/opd/opd-patient-sheet";
import { OpdVitalsModal } from "../../features/opd/opd-vitals-modal";
import { OpdStatusModal } from "../../features/opd/opd-status-modal";
import { OpdBookingModal } from "../../features/opd/opd-booking-modal";
import { OpdPatientLookupModal } from "../../features/opd/opd-patient-lookup-modal";
import { OpdDiaryModal } from "../../features/opd/opd-diary-modal";
import { OpdPatientRegistrationModal } from "../../features/opd/opd-patient-registration-modal";
import type {
  OpdAppointmentSlot,
  OpdDoctorOption,
  OpdLocationOption,
  OpdPatientInfo,
  OpdSpecializationOption,
} from "../../features/opd/types";

type ThemeColors = typeof baseColors;
type ViewMode = "grid" | "list";

export function OpdQueueScreen() {
  const { isDark, theme, colors } = useAppTheme();
  const s = useMemo(() => createOpdStyles(colors, isDark, theme), [colors, isDark, theme]);

  // Filters & State
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [hidePastFreeSlots, setHidePastFreeSlots] = useState<boolean>(true);
  const [locations, setLocations] = useState<OpdLocationOption[]>([]);
  const [selectedLocationId, setSelectedLocationId] = useState<string>("1");
  const [specializations, setSpecializations] = useState<OpdSpecializationOption[]>([]);
  const [selectedSpecializationId, setSelectedSpecializationId] = useState<string>("0");
  const [doctors, setDoctors] = useState<OpdDoctorOption[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>("0");
  const [withDiaryOnly, setWithDiaryOnly] = useState<boolean>(false);

  const [slots, setSlots] = useState<OpdAppointmentSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [chargeFilter, setChargeFilter] = useState("");

  // Modals & Sheets
  const [selectedSlot, setSelectedSlot] = useState<OpdAppointmentSlot | null>(null);
  const [selectedPatient, setSelectedPatient] = useState<OpdPatientInfo | null>(null);
  const [sheetVisible, setSheetVisible] = useState(false);
  const [vitalsModalVisible, setVitalsModalVisible] = useState(false);
  const [statusModalVisible, setStatusModalVisible] = useState(false);
  const [bookingModalVisible, setBookingModalVisible] = useState(false);
  const [bookingPreselectedSlot, setBookingPreselectedSlot] = useState<OpdAppointmentSlot | null>(null);
  const [bookingPreselectedSlotTime, setBookingPreselectedSlotTime] = useState("");
  const [bookingPreselectedDoctorId, setBookingPreselectedDoctorId] = useState("");
  const [lookupModalVisible, setLookupModalVisible] = useState(false);
  const [diaryModalVisible, setDiaryModalVisible] = useState(false);
  const [registrationModalVisible, setRegistrationModalVisible] = useState(false);

  // Picker Modals
  const [doctorPickerVisible, setDoctorPickerVisible] = useState(false);
  const [doctorSearchQuery, setDoctorSearchQuery] = useState("");
  const [locationPickerVisible, setLocationPickerVisible] = useState(false);
  const [specPickerVisible, setSpecPickerVisible] = useState(false);

  // Progress indicator for quick updates
  const [updatingSlotId, setUpdatingSlotId] = useState<string | null>(null);

  // Fetch initial master data
  useEffect(() => {
    loadOpdLocations().then(setLocations).catch(() => {});
    loadOpdSpecializations().then(setSpecializations).catch(() => {});
  }, []);

  const loadDoctorsList = useCallback(() => {
    return loadOpdPractitioners({
      withDiaryOnly,
      specializationId: selectedSpecializationId !== "0" ? selectedSpecializationId : undefined,
      date,
    })
      .then((docs) => {
        if (docs.length > 0) setDoctors(docs);
      })
      .catch(() => {});
  }, [withDiaryOnly, selectedSpecializationId, date]);

  useEffect(() => {
    loadDoctorsList();
  }, [loadDoctorsList]);

  const fetchSlots = useCallback(() => {
    setError("");
    return loadOpdAppointments({
      date,
      doctorId: selectedDoctorId !== "0" ? selectedDoctorId : undefined,
      locationId: selectedLocationId,
    })
      .then((data) => {
        setSlots(data);
      })
      .catch((e: any) => {
        setError(e?.message || "Failed to load OPD queue.");
      })
      .finally(() => {
        setLoading(false);
        setRefreshing(false);
      });
  }, [date, selectedDoctorId, selectedLocationId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    loadOpdAppointments({
      date,
      doctorId: selectedDoctorId !== "0" ? selectedDoctorId : undefined,
      locationId: selectedLocationId,
    })
      .then((data) => {
        if (active) setSlots(data);
      })
      .catch((e: any) => {
        if (active) setError(e?.message || "Failed to load OPD queue.");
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
  }, [date, selectedDoctorId, selectedLocationId]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadDoctorsList();
    fetchSlots();
  }, [fetchSlots, loadDoctorsList]);

  // Date step helper
  function changeDate(days: number) {
    const current = new Date(date);
    current.setDate(current.getDate() + days);
    setDate(current.toISOString().split("T")[0]);
  }

  const isToday = date === new Date().toISOString().split("T")[0];

  function isSlotTimePassed(slotDate: string, startTime: string): boolean {
    if (!startTime) return false;
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    if (slotDate < todayStr) return true;
    if (slotDate > todayStr) return false;

    const parts = startTime.split(":");
    const hours = parseInt(parts[0], 10);
    const minutes = parseInt(parts[1] || "0", 10);
    if (isNaN(hours)) return false;

    const slotTimeInMinutes = hours * 60 + minutes;
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    return currentMinutes >= slotTimeInMinutes;
  }

  // Filter slots
  const filteredSlots = useMemo(() => {
    return slots.filter((slot) => {
      if (!slot) return false;
      const status = (slot.status || "").toUpperCase();

      // On today's date, hide past/expired free slots unless user is explicitly filtering for FREE or toggled off
      if (
        slot.status === "Free" &&
        isToday &&
        hidePastFreeSlots &&
        filterStatus !== "FREE"
      ) {
        if (isSlotTimePassed(date, slot.startTime)) {
          return false;
        }
      }

      if (filterStatus === "FREE") {
        if (slot.status !== "Free") return false;
      } else if (filterStatus === "BOOKED") {
        if (slot.status !== "Booked") return false;
      } else if (filterStatus === "ARRIVED") {
        if (slot.status !== "Arrived") return false;
      } else if (filterStatus === "BEING SEEN") {
        if (slot.status !== "Being Seen") return false;
      } else if (filterStatus === "COMPLETED") {
        if (slot.status !== "Completed") return false;
      } else if (filterStatus === "UNPAID") {
        if (slot.status !== "Completed" || slot.paymentStatus !== 0) return false;
      } else if (filterStatus === "PAID") {
        if (slot.status !== "Completed" || slot.paymentStatus !== 1) return false;
      } else if (filterStatus !== "ALL" && status !== filterStatus) {
        return false;
      }

      // Charge Filter
      if (chargeFilter.trim()) {
        const cf = chargeFilter.toLowerCase().trim();
        const scName = (slot.chargeName || "").toLowerCase();
        if (!scName.includes(cf)) return false;
      }

      // Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = (slot.patientName || "").toLowerCase().includes(q);
        const matchUhid = (slot.uhid || "").toLowerCase().includes(q);
        const matchToken = (slot.sequenceNumber || "").toLowerCase().includes(q);
        const matchDoc = (slot.practitionerName || "").toLowerCase().includes(q);
        const matchPhone = (slot.contactNumber || "").toLowerCase().includes(q);
        return matchName || matchUhid || matchToken || matchDoc || matchPhone;
      }

      return true;
    });
  }, [slots, filterStatus, searchQuery, chargeFilter, isToday, hidePastFreeSlots, date]);

  // Display Slots - Prioritize booked/consultation patients first, sorted by Token, then upcoming available slots!
  const displaySlots = useMemo(() => {
    return [...filteredSlots].sort((a, b) => {
      // 1. Patient appointments (non-Free) always come first before Free slots
      const aIsPatient = a.status !== "Free";
      const bIsPatient = b.status !== "Free";
      if (aIsPatient && !bIsPatient) return -1;
      if (!aIsPatient && bIsPatient) return 1;

      // 2. If both are patient appointments, sort by token sequence number (1, 2, 3...) or start time
      if (aIsPatient && bIsPatient) {
        const aToken = parseInt(a.sequenceNumber, 10);
        const bToken = parseInt(b.sequenceNumber, 10);
        if (!isNaN(aToken) && !isNaN(bToken)) {
          return aToken - bToken;
        }
        return (a.startTime || "").localeCompare(b.startTime || "");
      }

      // 3. If both are Free slots, sort by start time
      return (a.startTime || "").localeCompare(b.startTime || "");
    });
  }, [filteredSlots]);

  // Counts by status (matching web OpdDashboard.js)
  const counts = useMemo(() => {
    const total = slots.length;
    const free = slots.filter((s) => s?.status === "Free").length;
    const booked = slots.filter((s) => s?.status === "Booked").length;
    const arrived = slots.filter((s) => s?.status === "Arrived").length;
    const beingSeen = slots.filter((s) => s?.status === "Being Seen").length;
    const completed = slots.filter((s) => s?.status === "Completed").length;
    const completedUnpaid = slots.filter(
      (s) => s?.status === "Completed" && s?.paymentStatus === 0,
    ).length;
    const completedPaid = slots.filter(
      (s) => s?.status === "Completed" && s?.paymentStatus === 1,
    ).length;

    return {
      total,
      free,
      booked,
      arrived,
      beingSeen,
      completed,
      completedUnpaid,
      completedPaid,
    };
  }, [slots]);

  async function handleOpenSlot(slot: OpdAppointmentSlot) {
    if (slot.status === "Free") {
      handleBookFreeSlot(slot);
      return;
    }
    setSelectedSlot(slot);
    setSheetVisible(true);
    try {
      const patient = await lookupOpdPatient(slot.patientId || slot.uhid);
      setSelectedPatient(patient);
    } catch {
      setSelectedPatient({
        patientId: slot.patientId,
        uhid: slot.uhid,
        name: slot.patientName,
        age: slot.age,
        gender: slot.gender,
        contactNumber: slot.contactNumber,
        address: slot.address,
        whoPay: slot.whoPay,
        thirdPartyCompanyName: slot.thirdPartyCompanyName,
        raw: slot.raw,
      });
    }
  }

  function handleBookFreeSlot(slot: OpdAppointmentSlot) {
    setBookingPreselectedSlot(slot);
    setBookingPreselectedSlotTime(slot.startTime || "");
    setBookingPreselectedDoctorId(slot.practitionerId || selectedDoctorId);
    setBookingModalVisible(true);
  }

  async function handleOpenVitals(slot: OpdAppointmentSlot) {
    setSelectedSlot(slot);
    try {
      const patient = await lookupOpdPatient(slot.patientId || slot.uhid);
      setSelectedPatient(patient);
    } catch {
      setSelectedPatient({
        patientId: slot.patientId,
        uhid: slot.uhid,
        name: slot.patientName,
        age: slot.age,
        gender: slot.gender,
        contactNumber: slot.contactNumber,
        address: slot.address,
        whoPay: slot.whoPay,
        thirdPartyCompanyName: slot.thirdPartyCompanyName,
        raw: slot.raw,
      });
    }
    setVitalsModalVisible(true);
  }

  function handleOpenStatus(slot: OpdAppointmentSlot) {
    setSelectedSlot(slot);
    setStatusModalVisible(true);
  }

  function handleQuickAdvance(slot: OpdAppointmentSlot) {
    let nextStatus: "Arrived" | "Being Seen" | "Completed" | null = null;
    if (slot.status === "Booked") nextStatus = "Arrived";
    else if (slot.status === "Arrived") nextStatus = "Being Seen";
    else if (slot.status === "Being Seen") nextStatus = "Completed";

    if (!nextStatus) return;

    swal.confirm({
      title: `Advance to "${nextStatus}"?`,
      text: `Update status for Token #${slot.sequenceNumber} (${slot.patientName}) to "${nextStatus}"?`,
      confirmButtonText: `Yes, ${nextStatus}`,
      cancelButtonText: "Cancel",
      onConfirm: async () => {
        setUpdatingSlotId(slot.appointmentId);
        try {
          await updateOpdAppointmentActivity({
            appointmentId: slot.appointmentId,
            patientId: slot.patientId,
            status: nextStatus,
            doctorId: slot.practitionerId,
            doctorName: slot.practitionerName,
            chargeName: slot.chargeName,
          });
          swal.success("Status Updated", `Token #${slot.sequenceNumber} marked as ${nextStatus}.`);
          fetchSlots();
        } catch (e: any) {
          const msg = e?.message || "Failed to update status.";
          swal.error("Update Failed", msg);
        } finally {
          setUpdatingSlotId(null);
        }
      },
    });
  }

  function handleSelectFromLookup(patient: OpdPatientInfo) {
    setSelectedPatient(patient);
    setSelectedSlot(null);
    setSheetVisible(true);
  }

  function getStatusStyle(slot: OpdAppointmentSlot) {
    if (slot.status === "Free") {
      return {
        bg: isDark ? "#4C051918" : "#FFF1F2",
        border: isDark ? "#9F1239" : "#FECDD3",
        topBar: "#F43F5E",
        text: "#E11D48",
        badgeBg: isDark ? "#881337" : "#FFE4E6",
        tokenBg: "#E11D48",
      };
    }
    if (slot.status === "Arrived") {
      return {
        bg: isDark ? "#08334422" : "#F0FDFA",
        border: isDark ? "#115E59" : "#99F6E4",
        topBar: "#0D9488",
        text: "#0D9488",
        badgeBg: isDark ? "#134E4A" : "#CCFBF1",
        tokenBg: "#0D9488",
      };
    }
    if (slot.status === "Being Seen") {
      return {
        bg: isDark ? "#2E106522" : "#FAF5FF",
        border: isDark ? "#581C87" : "#E9D5FF",
        topBar: "#7C3AED",
        text: "#7C3AED",
        badgeBg: isDark ? "#3B0764" : "#F3E8FF",
        tokenBg: "#7C3AED",
      };
    }
    if (slot.status === "Completed") {
      if (slot.paymentStatus === 0) {
        // Completed Unpaid
        return {
          bg: isDark ? "#4C051918" : "#FFF1F2",
          border: isDark ? "#9F1239" : "#FECDD3",
          topBar: "#E11D48",
          text: "#E11D48",
          badgeBg: isDark ? "#881337" : "#FFE4E6",
          tokenBg: "#E11D48",
        };
      }
      // Completed Paid
      return {
        bg: isDark ? "#064E3B18" : "#F0FDF4",
        border: isDark ? "#065F46" : "#BBF7D0",
        topBar: "#16A34A",
        text: "#15803D",
        badgeBg: isDark ? "#064E3B" : "#DCFCE7",
        tokenBg: "#15803D",
      };
    }
    if (slot.status === "Cancelled") {
      return {
        bg: isDark ? "#450A0A22" : "#FEF2F2",
        border: isDark ? "#7F1D1D" : "#FECACA",
        topBar: "#DC2626",
        text: "#DC2626",
        badgeBg: isDark ? "#7F1D1D" : "#FEE2E2",
        tokenBg: "#DC2626",
      };
    }
    if (slot.status === "DNA") {
      return {
        bg: isDark ? "#3B076422" : "#FAF5FF",
        border: isDark ? "#581C87" : "#E9D5FF",
        topBar: "#9333EA",
        text: "#9333EA",
        badgeBg: isDark ? "#581C87" : "#F3E8FF",
        tokenBg: "#9333EA",
      };
    }
    // Default Booked / New
    return {
      bg: isDark ? "#451A0318" : "#FFFBEB",
      border: isDark ? "#78350F" : "#FDE68A",
      topBar: "#F59E0B",
      text: "#D97706",
      badgeBg: isDark ? "#78350F" : "#FEF3C7",
      tokenBg: "#D97706",
    };
  }

  const selectedDoctorObj = doctors.find((d) => d.id === selectedDoctorId);
  const selectedLocationObj = locations.find((l) => l.id === selectedLocationId);
  const selectedSpecObj = specializations.find((s) => s.id === selectedSpecializationId);

  const filteredDoctorsForPicker = useMemo(() => {
    if (!doctorSearchQuery.trim()) return doctors;
    const q = doctorSearchQuery.toLowerCase().trim();
    return doctors.filter(
      (d) =>
        (d.name || "").toLowerCase().includes(q) ||
        (d.specialization && d.specialization.toLowerCase().includes(q)) ||
        (d.qualification && d.qualification.toLowerCase().includes(q)),
    );
  }, [doctors, doctorSearchQuery]);

  const { width } = useWindowDimensions();
  const compactHeader = width < 380;
  const headerBtnSize = compactHeader ? 32 : 35;
  const headerIconSize = compactHeader ? 16 : 18;

  return (
    <View style={s.container}>
      <Stack.Screen
        options={{
          title: "OPD Queue",
          headerTitleAlign: "left",
          headerShadowVisible: false,
          headerStyle: { backgroundColor: colors.white },
          headerTintColor: colors.ink,
          headerTitleStyle: {
            fontFamily: fonts.semibold,
            fontSize: compactHeader ? 16 : 17,
            color: colors.ink,
          },
          headerLeft: () => (
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))}
              hitSlop={10}
              style={{ marginRight: compactHeader ? 8 : 12, padding: 4 }}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Ionicons name="arrow-back" size={22} color={colors.ink} />
            </Pressable>
          ),
          headerRight: () => (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: compactHeader ? 5 : 7,
              }}
            >
              <Pressable
                onPress={() => setRegistrationModalVisible(true)}
                hitSlop={4}
                style={({ pressed }) => [
                  s.headerActionBtn,
                  { width: headerBtnSize, height: headerBtnSize },
                  pressed && { opacity: 0.72 },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Register new patient"
              >
                <Ionicons name="person-add-outline" size={headerIconSize} color={colors.primary} />
              </Pressable>
              <Pressable
                onPress={() => setDiaryModalVisible(true)}
                hitSlop={4}
                style={({ pressed }) => [
                  s.headerActionBtn,
                  { width: headerBtnSize, height: headerBtnSize },
                  pressed && { opacity: 0.72 },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Set doctor diary"
              >
                <Ionicons name="calendar-outline" size={headerIconSize} color={colors.primary} />
              </Pressable>
              <Pressable
                onPress={() => setLookupModalVisible(true)}
                hitSlop={4}
                style={({ pressed }) => [
                  s.headerActionBtn,
                  { width: headerBtnSize, height: headerBtnSize },
                  pressed && { opacity: 0.72 },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Find Patient"
              >
                <Ionicons name="search" size={headerIconSize} color={colors.primary} />
              </Pressable>
              <Pressable
                onPress={() => {
                  setBookingPreselectedSlot(null);
                  setBookingPreselectedSlotTime("");
                  setBookingPreselectedDoctorId("");
                  setBookingModalVisible(true);
                }}
                hitSlop={4}
                style={({ pressed }) => [
                  s.headerActionBtn,
                  {
                    width: headerBtnSize,
                    height: headerBtnSize,
                    backgroundColor: colors.primary,
                    borderColor: colors.primary,
                  },
                  pressed && { opacity: 0.8 },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Book Consultation"
              >
                <Ionicons name="add" size={headerIconSize + 2} color="#FFFFFF" />
              </Pressable>
            </View>
          ),
        }}
      />

      {/* Top Filter & Control Panel */}
      <View style={s.topPanel}>
        {/* Date Row */}
        <View style={s.dateRow}>
          <Pressable onPress={() => changeDate(-1)} style={s.dateNavBtn}>
            <Ionicons name="chevron-back" size={18} color={colors.ink} />
          </Pressable>

          <View style={s.datePill}>
            <Ionicons name="calendar-outline" size={16} color={colors.primary} />
            <Text style={s.dateText}>
              {new Date(date).toLocaleDateString("en-IN", {
                weekday: "short",
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </Text>
          </View>

          <Pressable onPress={() => changeDate(1)} style={s.dateNavBtn}>
            <Ionicons name="chevron-forward" size={18} color={colors.ink} />
          </Pressable>

          {!isToday ? (
            <Pressable
              onPress={() => setDate(new Date().toISOString().split("T")[0])}
              style={s.todayBtn}
            >
              <Text style={s.todayBtnText}>Today</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Dropdown Filters Row */}
        <View style={s.dropdownsRow}>
          {/* Location Picker */}
          <Pressable
            onPress={() => setLocationPickerVisible(true)}
            style={s.filterDropdownBtn}
          >
            <Ionicons name="business-outline" size={15} color={colors.primary} />
            <Text style={s.filterDropdownText} numberOfLines={1}>
              {selectedLocationObj?.name || "Location"}
            </Text>
            <Ionicons name="chevron-down" size={14} color={colors.muted} />
          </Pressable>

          {/* Speciality Picker */}
          <Pressable
            onPress={() => setSpecPickerVisible(true)}
            style={s.filterDropdownBtn}
          >
            <Ionicons name="medkit-outline" size={15} color={colors.primary} />
            <Text style={s.filterDropdownText} numberOfLines={1}>
              {selectedSpecObj?.name || "Speciality"}
            </Text>
            <Ionicons name="chevron-down" size={14} color={colors.muted} />
          </Pressable>
        </View>

        {/* Doctor Selector with Toggle (All vs With Diary) */}
        <View style={s.doctorSelectRow}>
          <Pressable
            onPress={() => setDoctorPickerVisible(true)}
            style={s.doctorPickerBtn}
          >
            <Ionicons name="person-circle-outline" size={20} color={colors.primary} />
            <Text style={s.doctorPickerText} numberOfLines={1}>
              {selectedDoctorObj ? selectedDoctorObj.name : "All Consultants / Doctors"}
            </Text>
            <Ionicons name="chevron-down" size={16} color={colors.muted} />
          </Pressable>

          {/* Toggle Button: All vs Diary */}
          <Pressable
            onPress={() => setWithDiaryOnly((prev) => !prev)}
            style={[
              s.diaryToggleBtn,
              withDiaryOnly && { backgroundColor: colors.primary, borderColor: colors.primary },
            ]}
          >
            <Ionicons
              name={withDiaryOnly ? "calendar" : "people-outline"}
              size={18}
              color={withDiaryOnly ? "#FFFFFF" : colors.primary}
            />
          </Pressable>
        </View>

        {/* Live Search and Charge Filter */}
        <View style={s.searchWrap}>
          <Ionicons name="search-outline" size={18} color={colors.muted} />
          <TextInput
            style={s.searchInput}
            placeholder="Search patient, UHID, token, doctor..."
            placeholderTextColor={colors.muted}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery("")}>
              <Ionicons name="close-circle" size={18} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>

        {/* View Switcher & Action Toolbar */}
        <View style={s.toolbarRow}>
          {/* Grid vs List View toggle */}
          <View style={s.viewSwitchGroup}>
            <Pressable
              onPress={() => setViewMode("grid")}
              style={[s.viewSwitchBtn, viewMode === "grid" && s.viewSwitchBtnActive]}
            >
              <Ionicons
                name="grid-outline"
                size={16}
                color={viewMode === "grid" ? "#FFFFFF" : colors.muted}
              />
            </Pressable>
            <Pressable
              onPress={() => setViewMode("list")}
              style={[s.viewSwitchBtn, viewMode === "list" && s.viewSwitchBtnActive]}
            >
              <Ionicons
                name="list-outline"
                size={16}
                color={viewMode === "list" ? "#FFFFFF" : colors.muted}
              />
            </Pressable>
          </View>

          {/* Charge Filter input */}
          <View style={s.chargeInputWrap}>
            <Ionicons name="receipt-outline" size={14} color={colors.muted} />
            <TextInput
              style={s.chargeInput}
              placeholder="Charge filter..."
              placeholderTextColor={colors.muted}
              value={chargeFilter}
              onChangeText={setChargeFilter}
            />
            {chargeFilter ? (
              <Pressable onPress={() => setChargeFilter("")}>
                <Ionicons name="close-circle" size={14} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>

          {/* Refresh Button */}
          <Pressable onPress={onRefresh} style={s.toolbarActionBtn}>
            <Ionicons name="refresh-outline" size={18} color={colors.primary} />
          </Pressable>

          {/* Set Diary Button */}
          <Pressable
            onPress={() => setDiaryModalVisible(true)}
            style={s.setDiaryPillBtn}
          >
            <Text style={s.setDiaryPillText}>Set Diary</Text>
          </Pressable>
        </View>

        {/* Status Count Badges (Pills) Row */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.statusPillsContainer}
        >
          {/* Available / Free Slots */}
          <Pressable
            onPress={() => setFilterStatus((prev) => (prev === "FREE" ? "ALL" : "FREE"))}
            style={[
              s.statusPill,
              filterStatus === "FREE"
                ? { backgroundColor: "#EF4444", borderColor: "#EF4444" }
                : { backgroundColor: isDark ? "#450A0A" : "#FEE2E2", borderColor: "#FCA5A5" },
            ]}
          >
            <Text style={[s.statusPillLabel, { color: filterStatus === "FREE" ? "#FFFFFF" : "#DC2626" }]}>
              Available
            </Text>
            <Text style={[s.statusPillCount, { color: filterStatus === "FREE" ? "#FFFFFF" : "#B91C1C" }]}>
              {counts.free}
            </Text>
          </Pressable>

          {/* Booked */}
          <Pressable
            onPress={() => setFilterStatus((prev) => (prev === "BOOKED" ? "ALL" : "BOOKED"))}
            style={[
              s.statusPill,
              filterStatus === "BOOKED"
                ? { backgroundColor: "#F59E0B", borderColor: "#F59E0B" }
                : { backgroundColor: isDark ? "#451A03" : "#FEF3C7", borderColor: "#FCD34D" },
            ]}
          >
            <Text style={[s.statusPillLabel, { color: filterStatus === "BOOKED" ? "#FFFFFF" : "#D97706" }]}>
              Booked
            </Text>
            <Text style={[s.statusPillCount, { color: filterStatus === "BOOKED" ? "#FFFFFF" : "#B45309" }]}>
              {counts.booked}
            </Text>
          </Pressable>

          {/* Arrived */}
          <Pressable
            onPress={() => setFilterStatus((prev) => (prev === "ARRIVED" ? "ALL" : "ARRIVED"))}
            style={[
              s.statusPill,
              filterStatus === "ARRIVED"
                ? { backgroundColor: "#0D9488", borderColor: "#0D9488" }
                : { backgroundColor: isDark ? "#042F2E" : "#CCFBF1", borderColor: "#99F6E4" },
            ]}
          >
            <Text style={[s.statusPillLabel, { color: filterStatus === "ARRIVED" ? "#FFFFFF" : "#0D9488" }]}>
              Arrived
            </Text>
            <Text style={[s.statusPillCount, { color: filterStatus === "ARRIVED" ? "#FFFFFF" : "#0F766E" }]}>
              {counts.arrived}
            </Text>
          </Pressable>

          {/* With Dr. */}
          <Pressable
            onPress={() => setFilterStatus((prev) => (prev === "BEING SEEN" ? "ALL" : "BEING SEEN"))}
            style={[
              s.statusPill,
              filterStatus === "BEING SEEN"
                ? { backgroundColor: "#6366F1", borderColor: "#6366F1" }
                : { backgroundColor: isDark ? "#1E1B4B" : "#E0E7FF", borderColor: "#C7D2FE" },
            ]}
          >
            <Text style={[s.statusPillLabel, { color: filterStatus === "BEING SEEN" ? "#FFFFFF" : "#4F46E5" }]}>
              With Dr.
            </Text>
            <Text style={[s.statusPillCount, { color: filterStatus === "BEING SEEN" ? "#FFFFFF" : "#4338CA" }]}>
              {counts.beingSeen}
            </Text>
          </Pressable>

          {/* Completed */}
          <Pressable
            onPress={() => setFilterStatus((prev) => (prev === "COMPLETED" ? "ALL" : "COMPLETED"))}
            style={[
              s.statusPill,
              filterStatus === "COMPLETED"
                ? { backgroundColor: "#10B981", borderColor: "#10B981" }
                : { backgroundColor: isDark ? "#022C22" : "#DCFCE7", borderColor: "#BBF7D0" },
            ]}
          >
            <Text style={[s.statusPillLabel, { color: filterStatus === "COMPLETED" ? "#FFFFFF" : "#16A34A" }]}>
              Completed
            </Text>
            <Text style={[s.statusPillCount, { color: filterStatus === "COMPLETED" ? "#FFFFFF" : "#15803D" }]}>
              {counts.completed}
            </Text>
          </Pressable>

          {/* Unpaid */}
          <Pressable
            onPress={() => setFilterStatus((prev) => (prev === "UNPAID" ? "ALL" : "UNPAID"))}
            style={[
              s.statusPill,
              filterStatus === "UNPAID"
                ? { backgroundColor: "#F43F5E", borderColor: "#F43F5E" }
                : { backgroundColor: isDark ? "#4C0519" : "#FFE4E6", borderColor: "#FECDD3" },
            ]}
          >
            <Text style={[s.statusPillLabel, { color: filterStatus === "UNPAID" ? "#FFFFFF" : "#E11D48" }]}>
              Unpaid
            </Text>
            <Text style={[s.statusPillCount, { color: filterStatus === "UNPAID" ? "#FFFFFF" : "#BE123C" }]}>
              {counts.completedUnpaid}
            </Text>
          </Pressable>

          {/* Paid */}
          <Pressable
            onPress={() => setFilterStatus((prev) => (prev === "PAID" ? "ALL" : "PAID"))}
            style={[
              s.statusPill,
              filterStatus === "PAID"
                ? { backgroundColor: "#059669", borderColor: "#059669" }
                : { backgroundColor: isDark ? "#064E3B" : "#D1FAE5", borderColor: "#A7F3D0" },
            ]}
          >
            <Text style={[s.statusPillLabel, { color: filterStatus === "PAID" ? "#FFFFFF" : "#059669" }]}>
              Paid
            </Text>
            <Text style={[s.statusPillCount, { color: filterStatus === "PAID" ? "#FFFFFF" : "#047857" }]}>
              {counts.completedPaid}
            </Text>
          </Pressable>

          {/* All */}
          {filterStatus !== "ALL" ? (
            <Pressable onPress={() => setFilterStatus("ALL")} style={s.clearFilterBtn}>
              <Text style={s.clearFilterText}>Show All ({counts.total})</Text>
            </Pressable>
          ) : null}
        </ScrollView>

        {/* Past Free Slots Info / Toggle Banner on Today's Date */}
        {isToday && counts.free > 0 && filterStatus !== "FREE" ? (
          <View style={s.pastSlotsBanner}>
            <Ionicons
              name={hidePastFreeSlots ? "filter-outline" : "eye-outline"}
              size={13}
              color={colors.primary}
            />
            <Text style={s.pastSlotsBannerText}>
              {hidePastFreeSlots
                ? "Patients prioritized • Hiding past slots"
                : "Showing all slots including past"}
            </Text>
            <Pressable
              onPress={() => setHidePastFreeSlots((prev) => !prev)}
              style={s.pastSlotsToggleBtn}
            >
              <Text style={s.pastSlotsToggleText}>
                {hidePastFreeSlots ? "Show Past" : "Hide Past"}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {/* Main Content Area */}
      {loading ? (
        <View style={s.center}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={s.mutedText}>Loading OPD Appointment Dashboard...</Text>
        </View>
      ) : error ? (
        <View style={s.center}>
          <Ionicons name="alert-circle-outline" size={42} color={colors.error} />
          <Text style={s.errorTitle}>{error}</Text>
          <Pressable onPress={fetchSlots} style={s.retryBtn}>
            <Text style={s.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : displaySlots.length === 0 ? (
        <View style={s.center}>
          <Ionicons name="calendar-outline" size={48} color={colors.line} />
          <Text style={s.emptyTitle}>No Appointments Found</Text>
          <Text style={s.emptySubtitle}>
            No patient slots match the current filter or date.
          </Text>
          {/* <View style={s.emptyActionRow}>
            <Pressable
              onPress={() => {
                setBookingPreselectedSlot(null);
                setBookingPreselectedSlotTime("");
                setBookingPreselectedDoctorId("");
                setBookingModalVisible(true);
              }}
              style={s.emptyActionPrimary}
            >
              <Ionicons name="add-circle" size={18} color="#FFFFFF" />
              <Text style={s.emptyActionPrimaryText}>Book Consultation</Text>
            </Pressable>
            <Pressable
              onPress={() => setLookupModalVisible(true)}
              style={s.emptyActionSecondary}
            >
              <Ionicons name="search" size={18} color={colors.primary} />
              <Text style={s.emptyActionSecondaryText}>Find Patient</Text>
            </Pressable>
          </View> */}
        </View>
      ) : viewMode === "grid" ? (
        /* GRID VIEW */
        <FlatList
          data={displaySlots}
          key="opd-grid-view"
          numColumns={2}
          columnWrapperStyle={{ gap: 10, paddingHorizontal: 12 }}
          keyExtractor={(item, index) =>
            String(
              item?.appointmentId
                ? `opd-apt-${item.appointmentId}-${index}`
                : `opd-slot-${index}-${item?.slotTime || "t"}`,
            )
          }
          refreshing={refreshing}
          onRefresh={onRefresh}
          contentContainerStyle={{ paddingVertical: 12, paddingBottom: 100 }}
          renderItem={({ item }) => {
            const style = getStatusStyle(item);
            const isFree = item.status === "Free";
            const isUpdating = updatingSlotId === item.appointmentId;

            if (isFree) {
              return (
                <View style={[s.gridCard, s.gridCardFree, { backgroundColor: style.bg, borderColor: style.border }]}>
                  <View style={[s.gridCardHeader, { width: "100%" }]}>
                    <Text style={s.gridCardTime}>{item.slotTime}</Text>
                    <View style={[s.freeBadge, { backgroundColor: style.badgeBg }]}>
                      <Text style={[s.freeBadgeText, { color: style.text }]}>FREE</Text>
                    </View>
                  </View>
                  <Text style={s.freeCardSub}>Available Slot</Text>
                  <Pressable
                    onPress={() => handleBookFreeSlot(item)}
                    style={s.freeBookBtn}
                  >
                    <Ionicons name="add" size={14} color="#FFFFFF" />
                    <Text style={s.freeBookBtnText}>Book</Text>
                  </Pressable>
                </View>
              );
            }

            return (
              <Pressable
                onPress={() => handleOpenSlot(item)}
                style={[s.gridCard, { borderColor: style.border, backgroundColor: style.bg }]}
              >
                {/* Top Accent Stripe */}
                <View style={{ height: 3, backgroundColor: style.topBar, borderRadius: 2, marginBottom: 6 }} />

                {/* Header row */}
                <View style={s.gridCardHeader}>
                  <View style={[s.gridTokenBadge, { backgroundColor: style.tokenBg }]}>
                    <Text style={[s.gridTokenText, { color: "#FFFFFF" }]}>
                      #{item.sequenceNumber || "—"}
                    </Text>
                  </View>
                  <Text style={s.gridCardTime}>{item.slotTime}</Text>
                </View>

                {/* Patient Name */}
                <Text style={s.gridPatientName} numberOfLines={1}>
                  {item.patientName}
                </Text>

                {/* Demographics */}
                <Text style={s.gridPatientMeta} numberOfLines={1}>
                  {item.gender} / {item.age} • {item.uhid}
                </Text>

                {/* Charge & Type */}
                <Text style={s.gridChargeName} numberOfLines={1}>
                  {item.chargeName || "OPD FOLLOWUP CHARGE"}
                </Text>

                <View style={s.gridFooterRow}>
                  <Text style={[s.gridStatusLabel, { color: style.text }]}>
                    {item.status}
                  </Text>
                  {item.appointmentAs === "Video" ? (
                    <Ionicons name="videocam-outline" size={16} color={colors.primary} />
                  ) : null}
                </View>

                {/* Quick Advance Button */}
                {item.status === "Booked" ? (
                  <Pressable
                    onPress={() => handleQuickAdvance(item)}
                    disabled={isUpdating}
                    style={[s.gridActionBtn, { backgroundColor: "#FEF3C7" }]}
                  >
                    {isUpdating ? (
                      <ActivityIndicator size="small" color="#D97706" />
                    ) : (
                      <>
                        <Ionicons name="log-in-outline" size={13} color="#D97706" />
                        <Text style={[s.gridActionBtnText, { color: "#D97706" }]}>Check In</Text>
                      </>
                    )}
                  </Pressable>
                ) : item.status === "Arrived" ? (
                  <Pressable
                    onPress={() => handleQuickAdvance(item)}
                    disabled={isUpdating}
                    style={[s.gridActionBtn, { backgroundColor: "#DBEAFE" }]}
                  >
                    {isUpdating ? (
                      <ActivityIndicator size="small" color="#2563EB" />
                    ) : (
                      <>
                        <Ionicons name="medkit-outline" size={13} color="#2563EB" />
                        <Text style={[s.gridActionBtnText, { color: "#2563EB" }]}>With Dr.</Text>
                      </>
                    )}
                  </Pressable>
                ) : item.status === "Being Seen" ? (
                  <Pressable
                    onPress={() => handleQuickAdvance(item)}
                    disabled={isUpdating}
                    style={[s.gridActionBtn, { backgroundColor: "#D1FAE5" }]}
                  >
                    {isUpdating ? (
                      <ActivityIndicator size="small" color="#059669" />
                    ) : (
                      <>
                        <Ionicons name="checkmark-done" size={13} color="#059669" />
                        <Text style={[s.gridActionBtnText, { color: "#059669" }]}>Complete</Text>
                      </>
                    )}
                  </Pressable>
                ) : null}
              </Pressable>
            );
          }}
        />
      ) : (
        /* LIST VIEW - Web Reference Matching */
        <FlatList
          data={displaySlots}
          key="opd-list-view"
          keyExtractor={(item, index) =>
            String(
              item?.appointmentId
                ? `opd-list-apt-${item.appointmentId}-${index}`
                : `opd-list-slot-${index}-${item?.slotTime || "t"}`,
            )
          }
          refreshing={refreshing}
          onRefresh={onRefresh}
          contentContainerStyle={{ padding: 12, paddingBottom: 100 }}
          renderItem={({ item }) => {
            const style = getStatusStyle(item);
            const isFree = item.status === "Free";
            const isUpdating = updatingSlotId === item.appointmentId;

            if (isFree) {
              return (
                <Pressable
                  onPress={() => handleBookFreeSlot(item)}
                  style={[s.webFreeListCard, { backgroundColor: style.bg, borderColor: style.border }]}
                >
                  <View style={[s.webListTopBar, { backgroundColor: style.topBar }]} />
                  <View style={s.webFreeListBody}>
                    <View style={s.webFreeLeft}>
                      <View style={s.webFreeCheckbox}>
                        <Ionicons name="time-outline" size={15} color="#E11D48" />
                      </View>
                      <Text style={s.webFreeTimeText}>Time : {item.slotTime}</Text>
                    </View>
                    <Pressable
                      onPress={() => handleBookFreeSlot(item)}
                      style={s.webFreeBookBtn}
                    >
                      <Ionicons name="add" size={14} color="#FFFFFF" />
                      <Text style={s.webFreeBookBtnText}>Book</Text>
                    </Pressable>
                  </View>
                </Pressable>
              );
            }

            return (
              <View style={[s.webListCard, { backgroundColor: style.bg, borderColor: style.border }]}>
                {/* Top Accent Stripe matching web */}
                <View style={[s.webListTopBar, { backgroundColor: style.topBar }]} />

                <View style={s.webListBody}>
                  {/* Row 1: Header with Token, Time & Status Pills */}
                  <View style={s.webHeaderRow}>
                    <View style={[s.webTokenBadge, { backgroundColor: style.tokenBg }]}>
                      <Ionicons name="ticket-outline" size={12} color="#FFFFFF" />
                      <Text style={s.webTokenBadgeText}>Token : {item.sequenceNumber || "—"}</Text>
                    </View>

                    <View style={s.webTimeRow}>
                      <Ionicons name="time-outline" size={14} color={colors.ink} />
                      <Text style={s.webTimeText}>{item.slotTime}</Text>
                    </View>

                    <View style={{ flex: 1 }} />

                    {/* Status Pill */}
                    <Pressable
                      onPress={() => handleOpenStatus(item)}
                      style={[s.webStatusTag, { backgroundColor: style.badgeBg, borderColor: style.border }]}
                      accessibilityLabel="Change status"
                    >
                      <Text style={[s.webStatusTagText, { color: style.text }]}>
                        {item.status || "Booked"}
                      </Text>
                    </Pressable>

                    {/* Payment Status Pill */}
                    {item.paymentStatus === 1 ? (
                      <View style={[s.webStatusTag, { backgroundColor: isDark ? "#064E3B" : "#DCFCE7", borderColor: "#BBF7D0" }]}>
                        <Text style={[s.webStatusTagText, { color: "#16A34A" }]}>Paid</Text>
                      </View>
                    ) : item.status === "Completed" ? (
                      <View style={[s.webStatusTag, { backgroundColor: isDark ? "#4C0519" : "#FFE4E6", borderColor: "#FECDD3" }]}>
                        <Text style={[s.webStatusTagText, { color: "#E11D48" }]}>Unpaid</Text>
                      </View>
                    ) : null}
                  </View>

                  {/* Row 2: Patient Info */}
                  <Pressable
                    onPress={() => handleOpenSlot(item)}
                    style={({ pressed }) => [s.webPatientRow, pressed && { opacity: 0.85 }]}
                  >
                    <View style={[s.webPatientIconBox, { backgroundColor: isDark ? colors.soft : "#FFFFFF" }]}>
                      <Ionicons name="person" size={16} color={style.text} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.webPatientName}>{item.patientName || "Patient"}</Text>
                      <Text style={s.webPatientMeta}>
                        {item.gender}&nbsp;/&nbsp;{item.age}Y&nbsp;•&nbsp;
                        <Text style={{ fontFamily: fonts.bold, color: colors.ink }}>{item.uhid || "—"}</Text>
                        {item.contactNumber ? ` • ${item.contactNumber}` : ""}
                      </Text>
                    </View>
                  </Pressable>

                  {/* Row 3: Service, Type & Payment Date (matching web columns) */}
                  <View style={s.webChipsRow}>
                    {/* Service */}
                    <View style={s.webInfoChip}>
                      <Ionicons name="document-text-outline" size={12} color={colors.muted} />
                      <Text style={s.webInfoChipLabel}>SERVICE :</Text>
                      <Text style={s.webInfoChipValue} numberOfLines={1}>
                        {item.chargeName || "OPD FOLLOWUP CHARGE"}
                      </Text>
                    </View>

                    {/* Type */}
                    <View style={s.webInfoChip}>
                      <Ionicons
                        name={item.appointmentAs === "Video" ? "videocam-outline" : "walk-outline"}
                        size={12}
                        color={colors.muted}
                      />
                      <Text style={s.webInfoChipLabel}>TYPE :</Text>
                      <Text style={s.webInfoChipValue}>{item.appointmentAs || "Walk"}</Text>
                    </View>

                    {/* Payment Date */}
                    {item.paymentDate ? (
                      <View style={s.webInfoChip}>
                        <Ionicons name="calendar-outline" size={12} color={colors.muted} />
                        <Text style={s.webInfoChipLabel}>PAYMENT DATE :</Text>
                        <Text style={s.webInfoChipValue}>{item.paymentDate}</Text>
                      </View>
                    ) : null}
                  </View>

                  <View style={s.webCardDivider} />

                  {/* Row 4: Action Footer */}
                  <View style={s.webFooterRow}>
                    {/* Quick Advance Button */}
                    {item.status === "Booked" ? (
                      <Pressable
                        onPress={() => handleQuickAdvance(item)}
                        disabled={isUpdating}
                        style={[s.webQuickBtn, { backgroundColor: isDark ? "#78350F" : "#FEF3C7", borderColor: "#FDE68A" }]}
                      >
                        {isUpdating ? (
                          <ActivityIndicator size="small" color="#D97706" />
                        ) : (
                          <>
                            <Ionicons name="log-in-outline" size={14} color="#D97706" />
                            <Text style={[s.webQuickBtnText, { color: "#D97706" }]}>Check In</Text>
                          </>
                        )}
                      </Pressable>
                    ) : item.status === "Arrived" ? (
                      <Pressable
                        onPress={() => handleQuickAdvance(item)}
                        disabled={isUpdating}
                        style={[s.webQuickBtn, { backgroundColor: isDark ? "#1E3A8A" : "#DBEAFE", borderColor: "#BFDBFE" }]}
                      >
                        {isUpdating ? (
                          <ActivityIndicator size="small" color="#2563EB" />
                        ) : (
                          <>
                            <Ionicons name="medkit-outline" size={14} color="#2563EB" />
                            <Text style={[s.webQuickBtnText, { color: "#2563EB" }]}>With Dr.</Text>
                          </>
                        )}
                      </Pressable>
                    ) : item.status === "Being Seen" ? (
                      <Pressable
                        onPress={() => handleQuickAdvance(item)}
                        disabled={isUpdating}
                        style={[s.webQuickBtn, { backgroundColor: isDark ? "#064E3B" : "#D1FAE5", borderColor: "#A7F3D0" }]}
                      >
                        {isUpdating ? (
                          <ActivityIndicator size="small" color="#059669" />
                        ) : (
                          <>
                            <Ionicons name="checkmark-done" size={14} color="#059669" />
                            <Text style={[s.webQuickBtnText, { color: "#059669" }]}>Complete Consult</Text>
                          </>
                        )}
                      </Pressable>
                    ) : null}

                    <View style={{ flex: 1 }} />

                    {/* Vitals Button */}
                    <Pressable
                      onPress={() => handleOpenVitals(item)}
                      style={s.webIconBtn}
                      accessibilityLabel="Record Vitals"
                    >
                      <Ionicons name="pulse" size={16} color={colors.primary} />
                    </Pressable>

                    {/* Convert to IPD */}
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: "/ipd/admit",
                          params: { initialSearch: item.uhid || item.patientId },
                        })
                      }
                      style={s.webIconBtn}
                      accessibilityLabel="Admit to IPD"
                    >
                      <Ionicons name="bed-outline" size={16} color={colors.accent} />
                    </Pressable>

                    {/* Day to Day Consultation Button (#dayToDay) */}
                    <Pressable
                      onPress={() => handleOpenSlot(item)}
                      style={s.webDayToDayBtn}
                      accessibilityLabel="Open Day to Day Workspace"
                    >
                      <Ionicons name="eye-outline" size={15} color="#FFFFFF" />
                      <Text style={s.webDayToDayBtnText}>Day to Day</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            );
          }}
        />
      )}

      {/* Floating Action: Book Consultation Button */}
      {/* <Pressable
        onPress={() => {
          setBookingPreselectedSlot(null);
          setBookingPreselectedSlotTime("");
          setBookingPreselectedDoctorId("");
          setBookingModalVisible(true);
        }}
        style={s.fab}
      >
        <Ionicons name="calendar" size={20} color="#FFFFFF" />
        <Text style={s.fabText}>+ Book Consultation</Text>
      </Pressable> */}

      {/* Full OPD Consultation Workspace */}
      <OpdPatientSheet
        visible={sheetVisible}
        patient={selectedPatient}
        slot={selectedSlot}
        onClose={() => setSheetVisible(false)}
        onStatusUpdated={fetchSlots}
      />

      {/* Vitals Sheet Modal */}
      <OpdVitalsModal
        visible={vitalsModalVisible}
        patient={selectedPatient}
        appointmentId={selectedSlot?.appointmentId}
        onClose={() => setVitalsModalVisible(false)}
        onSaved={fetchSlots}
      />

      {/* Status Modal */}
      <OpdStatusModal
        visible={statusModalVisible}
        slot={selectedSlot}
        onClose={() => setStatusModalVisible(false)}
        onUpdated={fetchSlots}
      />

      {/* Booking Modal */}
      <OpdBookingModal
        visible={bookingModalVisible}
        doctors={doctors}
        initialDate={date}
        preselectedDoctorId={bookingPreselectedDoctorId}
        preselectedSlotTime={bookingPreselectedSlotTime}
        preselectedSlot={bookingPreselectedSlot}
        onClose={() => setBookingModalVisible(false)}
        onSuccess={fetchSlots}
      />

      {/* Patient Registration Modal */}
      <OpdPatientRegistrationModal
        visible={registrationModalVisible}
        onClose={() => setRegistrationModalVisible(false)}
        onSelected={(patient) => {
          setSelectedPatient(patient);
          setSelectedSlot(null);
          setSheetVisible(true);
        }}
      />

      {/* Doctor Diary Setup Modal */}
      <OpdDiaryModal
        visible={diaryModalVisible}
        doctors={doctors}
        selectedDoctorId={selectedDoctorId === "0" ? "" : selectedDoctorId}
        onClose={() => setDiaryModalVisible(false)}
        onSaved={() => {
          loadDoctorsList();
          fetchSlots();
        }}
      />

      {/* All Patients Directory Lookup Modal */}
      <OpdPatientLookupModal
        visible={lookupModalVisible}
        onClose={() => setLookupModalVisible(false)}
        onSelectPatient={handleSelectFromLookup}
      />

      {/* Doctor Picker Modal */}
      <Modal
        visible={doctorPickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setDoctorPickerVisible(false)}
      >
        <Pressable
          style={s.modalOverlay}
          onPress={() => setDoctorPickerVisible(false)}
        >
          <View style={s.pickerSheet} onStartShouldSetResponder={() => true}>
            <View style={s.pickerSheetHeader}>
              <Text style={s.pickerSheetTitle}>Select Consultant / Doctor</Text>
              <Pressable
                onPress={() => setDoctorPickerVisible(false)}
                style={s.pickerCloseBtn}
              >
                <Ionicons name="close" size={20} color={colors.ink} />
              </Pressable>
            </View>

            <View style={s.pickerSearchWrap}>
              <Ionicons name="search-outline" size={16} color={colors.muted} />
              <TextInput
                style={s.pickerSearchInput}
                placeholder="Search consultant..."
                placeholderTextColor={colors.muted}
                value={doctorSearchQuery}
                onChangeText={setDoctorSearchQuery}
              />
            </View>

            <ScrollView style={{ maxHeight: 380 }}>
              <Pressable
                onPress={() => {
                  setSelectedDoctorId("0");
                  setDoctorPickerVisible(false);
                }}
                style={[
                  s.pickerItem,
                  selectedDoctorId === "0" && s.pickerItemActive,
                ]}
              >
                <Ionicons
                  name="people-outline"
                  size={18}
                  color={selectedDoctorId === "0" ? colors.primary : colors.muted}
                />
                <Text
                  style={[
                    s.pickerItemText,
                    selectedDoctorId === "0" && s.pickerItemTextActive,
                  ]}
                >
                  All Consultants / Doctors
                </Text>
              </Pressable>

              {filteredDoctorsForPicker.map((doc) => {
                const active = selectedDoctorId === doc.id;
                return (
                  <Pressable
                    key={doc.id}
                    onPress={() => {
                      setSelectedDoctorId(doc.id);
                      setDoctorPickerVisible(false);
                    }}
                    style={[s.pickerItem, active && s.pickerItemActive]}
                  >
                    <Ionicons
                      name="person-circle-outline"
                      size={20}
                      color={active ? colors.primary : colors.muted}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[s.pickerItemText, active && s.pickerItemTextActive]}>
                        {doc.name}
                      </Text>
                      {doc.specialization || doc.qualification ? (
                        <Text style={s.pickerItemSub}>
                          {[doc.specialization, doc.qualification].filter(Boolean).join(" • ")}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      {/* Location Picker Modal */}
      <Modal
        visible={locationPickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setLocationPickerVisible(false)}
      >
        <Pressable
          style={s.modalOverlay}
          onPress={() => setLocationPickerVisible(false)}
        >
          <View style={s.pickerSheet} onStartShouldSetResponder={() => true}>
            <View style={s.pickerSheetHeader}>
              <Text style={s.pickerSheetTitle}>Select Location</Text>
              <Pressable
                onPress={() => setLocationPickerVisible(false)}
                style={s.pickerCloseBtn}
              >
                <Ionicons name="close" size={20} color={colors.ink} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 300 }}>
              {locations.map((loc) => {
                const active = selectedLocationId === loc.id;
                return (
                  <Pressable
                    key={loc.id}
                    onPress={() => {
                      setSelectedLocationId(loc.id);
                      setLocationPickerVisible(false);
                    }}
                    style={[s.pickerItem, active && s.pickerItemActive]}
                  >
                    <Ionicons
                      name="business-outline"
                      size={18}
                      color={active ? colors.primary : colors.muted}
                    />
                    <Text style={[s.pickerItemText, active && s.pickerItemTextActive]}>
                      {loc.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      {/* Speciality Picker Modal */}
      <Modal
        visible={specPickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSpecPickerVisible(false)}
      >
        <Pressable
          style={s.modalOverlay}
          onPress={() => setSpecPickerVisible(false)}
        >
          <View style={s.pickerSheet} onStartShouldSetResponder={() => true}>
            <View style={s.pickerSheetHeader}>
              <Text style={s.pickerSheetTitle}>Select Speciality</Text>
              <Pressable
                onPress={() => setSpecPickerVisible(false)}
                style={s.pickerCloseBtn}
              >
                <Ionicons name="close" size={20} color={colors.ink} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 320 }}>
              <Pressable
                onPress={() => {
                  setSelectedSpecializationId("0");
                  setSpecPickerVisible(false);
                }}
                style={[
                  s.pickerItem,
                  selectedSpecializationId === "0" && s.pickerItemActive,
                ]}
              >
                <Ionicons
                  name="apps-outline"
                  size={18}
                  color={selectedSpecializationId === "0" ? colors.primary : colors.muted}
                />
                <Text
                  style={[
                    s.pickerItemText,
                    selectedSpecializationId === "0" && s.pickerItemTextActive,
                  ]}
                >
                  All Specialities
                </Text>
              </Pressable>

              {specializations.map((spec) => {
                const active = selectedSpecializationId === spec.id;
                return (
                  <Pressable
                    key={spec.id}
                    onPress={() => {
                      setSelectedSpecializationId(spec.id);
                      setSpecPickerVisible(false);
                    }}
                    style={[s.pickerItem, active && s.pickerItemActive]}
                  >
                    <Ionicons
                      name="medkit-outline"
                      size={18}
                      color={active ? colors.primary : colors.muted}
                    />
                    <Text style={[s.pickerItemText, active && s.pickerItemTextActive]}>
                      {spec.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
      <ConfiguredBottomNav activeKey="opd" />
    </View>
  );
}

function createOpdStyles(c: ThemeColors, isDark: boolean, theme: AppThemeName) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.background,
    },
    headerActionBtn: {
      borderRadius: 11,
      backgroundColor: c.white,
      borderColor: c.line,
      borderWidth: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    topPanel: {
      backgroundColor: c.white,
      paddingHorizontal: 14,
      paddingTop: 10,
      paddingBottom: 10,
      borderBottomWidth: 1,
      borderColor: c.line,
    },
    dateRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginBottom: 10,
    },
    dateNavBtn: {
      padding: 6,
      borderRadius: 8,
      backgroundColor: isDark ? c.soft : "#F1F5F9",
    },
    datePill: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingVertical: 6,
      paddingHorizontal: 12,
      borderRadius: 8,
      backgroundColor: isDark ? c.soft : "#F8FAFC",
      borderWidth: 1,
      borderColor: c.line,
    },
    dateText: {
      fontSize: 13,
      fontFamily: fonts.semibold,
      color: c.ink,
    },
    todayBtn: {
      paddingVertical: 6,
      paddingHorizontal: 10,
      borderRadius: 8,
      backgroundColor: c.primary,
    },
    todayBtnText: {
      color: "#FFFFFF",
      fontFamily: fonts.semibold,
      fontSize: 12,
    },
    dropdownsRow: {
      flexDirection: "row",
      gap: 8,
      marginBottom: 8,
    },
    filterDropdownBtn: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 8,
      backgroundColor: isDark ? c.soft : "#F8FAFC",
      borderWidth: 1,
      borderColor: c.line,
      gap: 4,
    },
    filterDropdownText: {
      fontSize: 12,
      fontFamily: fonts.medium,
      color: c.ink,
      flex: 1,
    },
    doctorSelectRow: {
      flexDirection: "row",
      gap: 8,
      marginBottom: 8,
      alignItems: "center",
    },
    doctorPickerBtn: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 8,
      backgroundColor: isDark ? c.soft : "#F8FAFC",
      borderWidth: 1,
      borderColor: c.line,
    },
    doctorPickerText: {
      fontSize: 12,
      fontFamily: fonts.medium,
      color: c.ink,
      flex: 1,
    },
    diaryToggleBtn: {
      width: 38,
      height: 38,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: c.line,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: isDark ? c.soft : "#F8FAFC",
    },
    searchWrap: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: isDark ? c.soft : "#F8FAFC",
      borderWidth: 1,
      borderColor: c.line,
      marginBottom: 8,
    },
    searchInput: {
      flex: 1,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: c.ink,
      padding: 0,
    },
    toolbarRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginBottom: 8,
    },
    viewSwitchGroup: {
      flexDirection: "row",
      borderRadius: 8,
      backgroundColor: isDark ? c.soft : "#F1F5F9",
      padding: 2,
    },
    viewSwitchBtn: {
      paddingHorizontal: 8,
      paddingVertical: 6,
      borderRadius: 6,
    },
    viewSwitchBtnActive: {
      backgroundColor: c.primary,
    },
    chargeInputWrap: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: 8,
      backgroundColor: isDark ? c.soft : "#F8FAFC",
      borderWidth: 1,
      borderColor: c.line,
    },
    chargeInput: {
      flex: 1,
      fontSize: 11,
      fontFamily: fonts.regular,
      color: c.ink,
      padding: 0,
    },
    toolbarActionBtn: {
      padding: 7,
      borderRadius: 8,
      backgroundColor: isDark ? c.soft : "#F1F5F9",
      borderWidth: 1,
      borderColor: c.line,
    },
    setDiaryPillBtn: {
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 8,
      backgroundColor: "#059669",
    },
    setDiaryPillText: {
      color: "#FFFFFF",
      fontFamily: fonts.semibold,
      fontSize: 11,
    },
    statusPillsContainer: {
      flexDirection: "row",
      gap: 6,
      paddingVertical: 4,
    },
    statusPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 16,
      borderWidth: 1,
    },
    statusPillActive: {
      transform: [{ scale: 1.05 }],
      elevation: 2,
    },
    statusPillLabel: {
      fontSize: 11,
      fontFamily: fonts.medium,
    },
    statusPillCount: {
      fontSize: 12,
      fontFamily: fonts.bold,
    },
    clearFilterBtn: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 16,
      backgroundColor: c.primary,
      justifyContent: "center",
    },
    clearFilterText: {
      color: "#FFFFFF",
      fontFamily: fonts.semibold,
      fontSize: 11,
    },
    pastSlotsBanner: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: 8,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: isDark ? c.soft : "#F1F5F9",
      borderWidth: 1,
      borderColor: c.line,
    },
    pastSlotsBannerText: {
      fontSize: 11,
      fontFamily: fonts.medium,
      color: c.muted,
      flex: 1,
      marginLeft: 6,
    },
    pastSlotsToggleBtn: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      backgroundColor: c.primary,
    },
    pastSlotsToggleText: {
      fontSize: 10,
      fontFamily: fonts.semibold,
      color: "#FFFFFF",
    },
    center: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      padding: 24,
    },
    mutedText: {
      marginTop: 10,
      fontSize: 13,
      fontFamily: fonts.medium,
      color: c.muted,
    },
    errorTitle: {
      marginTop: 10,
      fontSize: 14,
      fontFamily: fonts.medium,
      color: c.error,
      textAlign: "center",
    },
    retryBtn: {
      marginTop: 14,
      paddingHorizontal: 20,
      paddingVertical: 8,
      borderRadius: 8,
      backgroundColor: c.primary,
    },
    retryText: {
      color: "#FFFFFF",
      fontFamily: fonts.semibold,
      fontSize: 13,
    },
    emptyTitle: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: c.ink,
      marginTop: 14,
    },
    emptySubtitle: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: c.muted,
      marginTop: 4,
      textAlign: "center",
    },
    emptyActionRow: {
      flexDirection: "row",
      gap: 12,
      marginTop: 18,
    },
    emptyActionPrimary: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 16,
      paddingVertical: 9,
      borderRadius: 8,
      backgroundColor: c.primary,
    },
    emptyActionPrimaryText: {
      color: "#FFFFFF",
      fontFamily: fonts.semibold,
      fontSize: 13,
    },
    emptyActionSecondary: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 16,
      paddingVertical: 9,
      borderRadius: 8,
      backgroundColor: c.soft,
    },
    emptyActionSecondaryText: {
      color: c.primary,
      fontFamily: fonts.semibold,
      fontSize: 13,
    },
    // GRID STYLES
    gridCard: {
      flex: 1,
      minWidth: "47%",
      backgroundColor: c.white,
      borderRadius: 12,
      borderWidth: 1.5,
      padding: 10,
      marginBottom: 10,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.05,
      shadowRadius: 2,
      elevation: 1,
    },
    gridCardFree: {
      borderStyle: "dashed",
      borderColor: "#94A3B8",
      backgroundColor: isDark ? c.soft : "#F8FAFC",
      alignItems: "center",
      justifyContent: "center",
      minHeight: 125,
    },
    gridCardHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 6,
    },
    gridTokenBadge: {
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
    },
    gridTokenText: {
      fontSize: 11,
      fontFamily: fonts.bold,
    },
    gridCardTime: {
      fontSize: 11,
      fontFamily: fonts.medium,
      color: c.muted,
    },
    freeBadge: {
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
      backgroundColor: "#E2E8F0",
    },
    freeBadgeText: {
      fontSize: 9,
      fontFamily: fonts.bold,
      color: "#64748B",
    },
    freeCardSub: {
      fontSize: 12,
      fontFamily: fonts.medium,
      color: c.muted,
      marginVertical: 4,
    },
    freeBookBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      backgroundColor: "#059669",
      paddingHorizontal: 14,
      paddingVertical: 5,
      borderRadius: 6,
      marginTop: 4,
    },
    freeBookBtnText: {
      color: "#FFFFFF",
      fontFamily: fonts.semibold,
      fontSize: 11,
    },
    gridPatientName: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: c.ink,
      marginBottom: 2,
    },
    gridPatientMeta: {
      fontSize: 11,
      fontFamily: fonts.regular,
      color: c.muted,
      marginBottom: 4,
    },
    gridChargeName: {
      fontSize: 11,
      fontFamily: fonts.medium,
      color: c.primary,
      marginBottom: 6,
    },
    gridFooterRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      borderTopWidth: 1,
      borderColor: isDark ? c.line : "#F1F5F9",
      paddingTop: 6,
      marginBottom: 6,
    },
    gridStatusLabel: {
      fontSize: 11,
      fontFamily: fonts.semibold,
    },
    gridActionBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
      paddingVertical: 5,
      borderRadius: 6,
      marginTop: 2,
    },
    gridActionBtnText: {
      fontSize: 11,
      fontFamily: fonts.semibold,
    },
    // WEB LIST STYLES
    webListCard: {
      backgroundColor: c.white,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.line,
      marginBottom: 10,
      overflow: "hidden",
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.06,
      shadowRadius: 3,
      elevation: 2,
    },
    webListTopBar: {
      height: 4,
      width: "100%",
    },
    webListBody: {
      padding: 12,
    },
    webHeaderRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginBottom: 8,
    },
    webTokenBadge: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
    },
    webTokenBadgeText: {
      color: "#FFFFFF",
      fontFamily: fonts.bold,
      fontSize: 11,
    },
    webTimeRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
    },
    webTimeText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: c.ink,
    },
    webStatusTag: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      borderWidth: 1,
    },
    webStatusTagText: {
      fontFamily: fonts.bold,
      fontSize: 10,
    },
    webPatientRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      marginBottom: 8,
    },
    webPatientIconBox: {
      width: 34,
      height: 34,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: c.line,
    },
    webPatientName: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: c.ink,
    },
    webPatientMeta: {
      fontFamily: fonts.medium,
      fontSize: 12,
      color: c.muted,
      marginTop: 1,
    },
    webChipsRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      flexWrap: "wrap",
      marginBottom: 8,
    },
    webInfoChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 6,
      backgroundColor: isDark ? c.soft : "#FFFFFF",
      borderWidth: 1,
      borderColor: c.line,
    },
    webInfoChipLabel: {
      fontFamily: fonts.semibold,
      fontSize: 10,
      color: c.muted,
    },
    webInfoChipValue: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: c.ink,
    },
    webCardDivider: {
      height: 1,
      backgroundColor: isDark ? c.line : "#F1F5F9",
      marginBottom: 8,
    },
    webFooterRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    webQuickBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 8,
      borderWidth: 1,
    },
    webQuickBtnText: {
      fontFamily: fonts.bold,
      fontSize: 11,
    },
    webIconBtn: {
      width: 34,
      height: 34,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: c.line,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: isDark ? c.soft : "#FFFFFF",
    },
    webDayToDayBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      backgroundColor: c.primary,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 8,
    },
    webDayToDayBtnText: {
      color: "#FFFFFF",
      fontFamily: fonts.semibold,
      fontSize: 11,
    },
    webFreeListCard: {
      borderRadius: 12,
      borderWidth: 1,
      overflow: "hidden",
      marginBottom: 8,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.04,
      shadowRadius: 2,
      elevation: 1,
    },
    webFreeListBody: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    webFreeLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      flex: 1,
    },
    webFreeCheckbox: {
      width: 24,
      height: 24,
      borderRadius: 6,
      backgroundColor: "#FEE2E2",
      alignItems: "center",
      justifyContent: "center",
    },
    webFreeTimeText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: c.ink,
    },
    webFreeAvailableBadge: {
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
      backgroundColor: "#FEE2E2",
    },
    webFreeAvailableBadgeText: {
      fontSize: 9,
      fontFamily: fonts.bold,
      color: "#DC2626",
    },
    webFreeBookBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      backgroundColor: "#059669",
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 8,
    },
    webFreeBookBtnText: {
      color: "#FFFFFF",
      fontFamily: fonts.semibold,
      fontSize: 11,
    },
    fab: {
      position: "absolute",
      right: 18,
      bottom: 22,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: c.primary,
      paddingHorizontal: 18,
      paddingVertical: 12,
      borderRadius: 28,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.25,
      shadowRadius: 5,
      elevation: 5,
    },
    fabText: {
      color: "#FFFFFF",
      fontFamily: fonts.bold,
      fontSize: 14,
    },
    // PICKER MODALS
    modalOverlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.5)",
      justifyContent: "flex-end",
    },
    pickerSheet: {
      backgroundColor: c.white,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      padding: 16,
      maxHeight: "80%",
    },
    pickerSheetHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 12,
    },
    pickerSheetTitle: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: c.ink,
    },
    pickerCloseBtn: {
      padding: 4,
    },
    pickerSearchWrap: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: isDark ? c.soft : "#F1F5F9",
      marginBottom: 10,
    },
    pickerSearchInput: {
      flex: 1,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: c.ink,
      padding: 0,
    },
    pickerItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 10,
      paddingHorizontal: 8,
      borderBottomWidth: 1,
      borderColor: isDark ? c.line : "#F1F5F9",
    },
    pickerItemActive: {
      backgroundColor: isDark ? c.soft : "#EFF6FF",
      borderRadius: 8,
    },
    pickerItemText: {
      fontSize: 13,
      fontFamily: fonts.medium,
      color: c.ink,
    },
    pickerItemTextActive: {
      color: c.primary,
      fontFamily: fonts.bold,
    },
    pickerItemSub: {
      fontSize: 11,
      fontFamily: fonts.regular,
      color: c.muted,
      marginTop: 2,
    },
  });
}
export default OpdQueueScreen;
