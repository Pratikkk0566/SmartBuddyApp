import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Stack, router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors as c, elevation, fonts, radius } from "../theme";
import {
  fetchHolidays,
  fetchStaffBirthdays,
  fetchWorkplaceEvents,
  type HolidayItem,
  type StaffBirthday,
  type WorkplaceEvent,
} from "../services/events";
import { useResource } from "../hooks/useResource";
import { Loading, ErrorNotice } from "../components/ui";

type EventTab = "ALL" | "BIRTHDAYS" | "HOLIDAYS";

export default function EventsScreen() {
  const [selectedTab, setSelectedTab] = useState<EventTab>("ALL");
  const [search, setSearch] = useState("");
  const [wishedStaffIds, setWishedStaffIds] = useState<Record<string, boolean>>({});

  const loadAllEventData = useCallback(async () => {
    const [eventsRes, birthdaysRes, holidaysRes] = await Promise.allSettled([
      fetchWorkplaceEvents(),
      fetchStaffBirthdays(),
      fetchHolidays(),
    ]);

    return {
      events: eventsRes.status === "fulfilled" ? eventsRes.value : [],
      birthdays: birthdaysRes.status === "fulfilled" ? birthdaysRes.value : [],
      holidays: holidaysRes.status === "fulfilled" ? holidaysRes.value : [],
    };
  }, []);

  const resource = useResource(loadAllEventData);

  const events = useMemo(
    () => resource.data?.events || [],
    [resource.data?.events],
  );
  const birthdays = useMemo(
    () => resource.data?.birthdays || [],
    [resource.data?.birthdays],
  );
  const holidays = useMemo(
    () => resource.data?.holidays || [],
    [resource.data?.holidays],
  );

  const handleWish = (staff: StaffBirthday) => {
    setWishedStaffIds((prev) => ({ ...prev, [staff.id]: true }));
    Alert.alert(
      "Birthday Wishes Sent! 🎂🎉",
      `Your warm birthday wishes have been delivered to ${staff.fullName}.`,
    );
  };

  const query = search.trim().toLowerCase();

  const filteredEvents = useMemo(() => {
    if (!query) return events;
    return events.filter(
      (e: WorkplaceEvent) =>
        e.title.toLowerCase().includes(query) ||
        e.category.toLowerCase().includes(query) ||
        (e.location && e.location.toLowerCase().includes(query)) ||
        e.description.toLowerCase().includes(query),
    );
  }, [events, query]);

  const filteredBirthdays = useMemo(() => {
    if (!query) return birthdays;
    return birthdays.filter(
      (b: StaffBirthday) =>
        b.fullName.toLowerCase().includes(query) ||
        b.department.toLowerCase().includes(query) ||
        b.designation.toLowerCase().includes(query),
    );
  }, [birthdays, query]);

  const filteredHolidays = useMemo(() => {
    if (!query) return holidays;
    return holidays.filter(
      (h: HolidayItem) =>
        h.name.toLowerCase().includes(query) ||
        h.day.toLowerCase().includes(query) ||
        h.date.toLowerCase().includes(query),
    );
  }, [holidays, query]);

  const renderEventCard = (item: WorkplaceEvent) => {
    return (
      <View key={item.id} style={s.card}>
        <View style={s.cardHeader}>
          <View style={s.categoryBadge}>
            <Ionicons name="sparkles-outline" size={12} color={c.primary} />
            <Text style={s.categoryBadgeText}>{item.category || "Event"}</Text>
          </View>
          {item.date ? (
            <View style={s.datePill}>
              <Ionicons name="calendar-outline" size={12} color={c.muted} />
              <Text style={s.datePillText}>{item.date}</Text>
            </View>
          ) : null}
        </View>

        <Text style={s.cardTitle}>{item.title}</Text>
        {item.description ? (
          <Text style={s.cardDescription} numberOfLines={3}>
            {item.description}
          </Text>
        ) : null}

        <View style={s.cardFooter}>
          {item.time ? (
            <View style={s.metaItem}>
              <Ionicons name="time-outline" size={13} color={c.muted} />
              <Text style={s.metaText}>{item.time}</Text>
            </View>
          ) : null}
          {item.location ? (
            <View style={s.metaItem}>
              <Ionicons name="location-outline" size={13} color={c.muted} />
              <Text style={s.metaText}>{item.location}</Text>
            </View>
          ) : null}
        </View>
      </View>
    );
  };

  const renderBirthdayCard = (staff: StaffBirthday) => {
    const isWished = wishedStaffIds[staff.id];
    return (
      <View key={staff.id} style={[s.card, s.birthdayCard]}>
        <View style={s.birthdayTopRow}>
          <View style={s.birthdayAvatar}>
            <Text style={s.birthdayAvatarText}>
              {staff.fullName.charAt(0).toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={s.birthdayName}>{staff.fullName}</Text>
              <View style={s.todayBadge}>
                <Text style={s.todayBadgeText}>🎂 Today</Text>
              </View>
            </View>
            {staff.designation ? (
              <Text style={s.birthdaySubtitle}>{staff.designation}</Text>
            ) : null}
            {staff.department ? (
              <Text style={s.birthdayDept}>
                <Ionicons name="business-outline" size={11} color={c.muted} />{" "}
                {staff.department}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={s.birthdayFooter}>
          <View style={s.birthdayDobBox}>
            <Ionicons name="gift-outline" size={13} color="#D946EF" />
            <Text style={s.birthdayDobText}>
              {staff.dob ? `Born: ${staff.dob}` : "Celebration Day"}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Wish ${staff.fullName}`}
            onPress={() => handleWish(staff)}
            style={[s.wishButton, isWished && s.wishButtonSent]}
          >
            <Ionicons
              name={isWished ? "checkmark-circle" : "balloon-outline"}
              size={13}
              color={isWished ? c.success : "#D946EF"}
            />
            <Text style={[s.wishButtonText, isWished && { color: c.success }]}>
              {isWished ? "Wished!" : "Send Wishes"}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  };

  const renderHolidayCard = (holiday: HolidayItem) => {
    return (
      <View key={holiday.id} style={s.card}>
        <View style={s.cardHeader}>
          <View
            style={[
              s.categoryBadge,
              holiday.isOptional ? s.optionalBadge : s.holidayBadge,
            ]}
          >
            <Ionicons
              name={holiday.isOptional ? "bookmark-outline" : "flag-outline"}
              size={12}
              color={holiday.isOptional ? "#D97706" : c.primary}
            />
            <Text
              style={[
                s.categoryBadgeText,
                holiday.isOptional ? { color: "#D97706" } : null,
              ]}
            >
              {holiday.type || (holiday.isOptional ? "Optional" : "Public")}
            </Text>
          </View>
          <View style={s.datePill}>
            <Ionicons name="calendar-outline" size={12} color={c.muted} />
            <Text style={s.datePillText}>{holiday.date || "Hospital Holiday"}</Text>
          </View>
        </View>

        <Text style={s.cardTitle}>{holiday.name}</Text>
        {holiday.day ? (
          <View style={s.metaItem}>
            <Ionicons name="time-outline" size={13} color={c.muted} />
            <Text style={s.metaText}>{holiday.day}</Text>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={s.container}>
      <Stack.Screen options={{ headerShown: false }} />
      {/* Header bar */}
      <View style={s.headerBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))}
          hitSlop={8}
          style={s.backButton}
        >
          <Ionicons name="arrow-back" size={20} color={c.ink} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={s.headerTitle}>Events Management</Text>
          <Text style={s.headerSubtitle}>
            Workplace events, celebrations & holidays
          </Text>
        </View>
      </View>

      {/* Tabs */}
      <View style={s.tabsRow}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setSelectedTab("ALL")}
          style={[s.tabPill, selectedTab === "ALL" && s.tabPillActive]}
        >
          <Ionicons
            name="calendar"
            size={14}
            color={selectedTab === "ALL" ? c.white : c.muted}
          />
          <Text
            style={[
              s.tabPillText,
              selectedTab === "ALL" && s.tabPillTextActive,
            ]}
          >
            Events ({events.length})
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => setSelectedTab("BIRTHDAYS")}
          style={[s.tabPill, selectedTab === "BIRTHDAYS" && s.tabPillActive]}
        >
          <Ionicons
            name="gift"
            size={14}
            color={selectedTab === "BIRTHDAYS" ? c.white : c.muted}
          />
          <Text
            style={[
              s.tabPillText,
              selectedTab === "BIRTHDAYS" && s.tabPillTextActive,
            ]}
          >
            Birthdays ({birthdays.length})
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => setSelectedTab("HOLIDAYS")}
          style={[s.tabPill, selectedTab === "HOLIDAYS" && s.tabPillActive]}
        >
          <Ionicons
            name="sunny"
            size={14}
            color={selectedTab === "HOLIDAYS" ? c.white : c.muted}
          />
          <Text
            style={[
              s.tabPillText,
              selectedTab === "HOLIDAYS" && s.tabPillTextActive,
            ]}
          >
            Holidays ({holidays.length})
          </Text>
        </Pressable>
      </View>

      {/* Search Input */}
      <View style={s.searchContainer}>
        <Ionicons name="search-outline" size={16} color={c.muted} />
        <TextInput
          placeholder="Search events, names, dates..."
          placeholderTextColor={c.muted}
          value={search}
          onChangeText={setSearch}
          style={s.searchInput}
          clearButtonMode="while-editing"
        />
        {search ? (
          <Pressable hitSlop={6} onPress={() => setSearch("")}>
            <Ionicons name="close-circle" size={16} color={c.muted} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={s.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={resource.loading}
            onRefresh={resource.reload}
            tintColor={c.primary}
          />
        }
      >
        <ErrorNotice message={resource.error} />

        {resource.loading && !resource.data ? (
          <Loading />
        ) : selectedTab === "ALL" ? (
          filteredEvents.length > 0 ? (
            filteredEvents.map(renderEventCard)
          ) : (
            <View style={s.emptyState}>
              <View style={s.emptyIconCircle}>
                <Ionicons name="calendar-outline" size={32} color={c.muted} />
              </View>
              <Text style={s.emptyTitle}>No Events Found</Text>
              <Text style={s.emptySubtitle}>
                {search
                  ? "No workplace events match your search query."
                  : "There are no upcoming workplace events scheduled at this time."}
              </Text>
            </View>
          )
        ) : selectedTab === "BIRTHDAYS" ? (
          filteredBirthdays.length > 0 ? (
            filteredBirthdays.map(renderBirthdayCard)
          ) : (
            <View style={s.emptyState}>
              <View style={[s.emptyIconCircle, { backgroundColor: "#FDF2F8" }]}>
                <Ionicons name="gift-outline" size={32} color="#D946EF" />
              </View>
              <Text style={s.emptyTitle}>No Birthdays Today</Text>
              <Text style={s.emptySubtitle}>
                No staff members have birthdays scheduled for today. Enjoy the
                day!
              </Text>
            </View>
          )
        ) : selectedTab === "HOLIDAYS" ? (
          filteredHolidays.length > 0 ? (
            filteredHolidays.map(renderHolidayCard)
          ) : (
            <View style={s.emptyState}>
              <View style={[s.emptyIconCircle, { backgroundColor: "#FFFBEB" }]}>
                <Ionicons name="sunny-outline" size={32} color="#D97706" />
              </View>
              <Text style={s.emptyTitle}>No Holidays Listed</Text>
              <Text style={s.emptySubtitle}>
                {search
                  ? "No holidays match your search query."
                  : "No upcoming holidays found in the hospital calendar."}
              </Text>
            </View>
          )
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: c.background,
  },
  headerBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 12,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontFamily: fonts.bold,
    fontSize: 20,
    color: c.ink,
  },
  headerSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: c.muted,
  },
  tabsRow: {
    flexDirection: "row",
    paddingHorizontal: 20,
    gap: 8,
    marginBottom: 12,
  },
  tabPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: radius.control,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
  },
  tabPillActive: {
    backgroundColor: c.primary,
    borderColor: c.primary,
  },
  tabPillText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.ink,
  },
  tabPillTextActive: {
    color: c.white,
    fontFamily: fonts.semibold,
  },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.white,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: c.line,
    marginHorizontal: 20,
    marginBottom: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 13,
    color: c.ink,
    padding: 0,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingBottom: 36,
    gap: 12,
  },
  card: {
    backgroundColor: c.white,
    borderRadius: radius.card,
    padding: 16,
    borderWidth: 1,
    borderColor: c.line,
    ...elevation,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  categoryBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: c.soft,
  },
  categoryBadgeText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: c.primary,
  },
  holidayBadge: {
    backgroundColor: "#EFF6FF",
  },
  optionalBadge: {
    backgroundColor: "#FEF3C7",
  },
  datePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: c.background,
  },
  datePillText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: c.muted,
  },
  cardTitle: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: c.ink,
    marginBottom: 4,
  },
  cardDescription: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: c.muted,
    lineHeight: 18,
    marginBottom: 10,
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginTop: 4,
  },
  metaItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  metaText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: c.muted,
  },
  birthdayCard: {
    borderColor: "#FBCFE8",
  },
  birthdayTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  birthdayAvatar: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: "#FCE7F3",
    alignItems: "center",
    justifyContent: "center",
  },
  birthdayAvatarText: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: "#D946EF",
  },
  birthdayName: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: c.ink,
  },
  todayBadge: {
    backgroundColor: "#FDF2F8",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#FBCFE8",
  },
  todayBadgeText: {
    fontFamily: fonts.medium,
    fontSize: 10,
    color: "#D946EF",
  },
  birthdaySubtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: c.muted,
    marginTop: 1,
  },
  birthdayDept: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: c.muted,
    marginTop: 2,
  },
  birthdayFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#FDF2F8",
  },
  birthdayDobBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  birthdayDobText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: c.muted,
  },
  wishButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#FDF2F8",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#FBCFE8",
  },
  wishButtonSent: {
    backgroundColor: "#ECFDF5",
    borderColor: "#A7F3D0",
  },
  wishButtonText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: "#D946EF",
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
    paddingHorizontal: 24,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 22,
    backgroundColor: c.white,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
    borderWidth: 1,
    borderColor: c.line,
  },
  emptyTitle: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: c.ink,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: c.muted,
    textAlign: "center",
    lineHeight: 18,
  },
});
