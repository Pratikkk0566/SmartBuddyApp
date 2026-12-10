import React from "react";
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { router, Href } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  Button,
  Card,
  ErrorNotice,
  Heading,
  IconBadge,
  RowLink,
  Screen,
} from "../../components/ui";
import { MotionPressable, MotionView } from "../../components/motion";
import { useAuth } from "../../core/auth";
import { useResource } from "../../hooks/useResource";
import {
  loadPatients,
  profileFromUserInformation,
} from "../../services/data";
import { loadTaskWorkspace } from "../../services/tasks";
import {
  fetchTodayBirthdays,
  fetchWorkplaceEvents,
  type StaffBirthday,
} from "../../services/events";
import { fetchDischargeCount } from "../../services/discharge";
import { localDate, text } from "../../core/contracts";
import { colors as c, elevation, fonts, radius } from "../../theme";
import { useAppTheme } from "../../core/theme-preferences";
import { type AppModuleKey, isModuleEnabled } from "../../config/modules";
const shortcuts: {
  module: AppModuleKey;
  title: string;
  detail: string;
  href: Href;
  icon: keyof typeof Ionicons.glyphMap;
  tone: "indigo" | "teal" | "amber";
}[] = [
  {
    module: "opd",
    title: "OPD patients",
    detail: "Daily clinic, queue & vitals",
    href: "/opd",
    icon: "medkit-outline",
    tone: "teal",
  },
  {
    module: "ipd",
    title: "IPD patients",
    detail: "Care & clinical records",
    href: "/(tabs)/ipd",
    icon: "bed-outline",
    tone: "indigo",
  },
  {
    module: "discharge",
    title: "Discharges",
    detail: "Discharge & clearance",
    href: "/ipd/discharge",
    icon: "log-out-outline",
    tone: "indigo",
  },
  {
    module: "indent",
    title: "Indent Dashboard",
    detail: "Requisitions & stock transfers",
    href: "/inventory/indent",
    icon: "document-text-outline",
    tone: "teal",
  },
  {
    module: "hr",
    title: "My HR",
    detail: "Your people workspace",
    href: "/(tabs)/hr",
    icon: "people-outline",
    tone: "teal",
  },
  {
    module: "tasks",
    title: "My tasks",
    detail: "Make room for priorities",
    href: "/(tabs)/tasks",
    icon: "checkbox-outline",
    tone: "amber",
  },
];

type WorkspaceSlide = {
  id: string;
  module: AppModuleKey;
  bgColor: string;
  borderColor: string;
  accentColor: string;
  buttonTextColor: string;
  badge: string;
  badgeIcon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  action: string;
  href: Href;
  trailingIcon: keyof typeof Ionicons.glyphMap;
  metrics: { icon: keyof typeof Ionicons.glyphMap; label: string }[];
};

export default function Home() {
  const { isDark, theme } = useAppTheme();
  const s = getHomeStyles(c, isDark, theme);

  const {
    session,
    userInformation,
    userInformationError,
    refreshUserInformation,
  } = useAuth();
  const profile = profileFromUserInformation(userInformation);
  const { width } = useWindowDimensions();
  const [activeSlide, setActiveSlide] = React.useState(0);
  const [birthdayModalVisible, setBirthdayModalVisible] = React.useState(false);
  const [wishedStaffIds, setWishedStaffIds] = React.useState<Record<string, boolean>>({});

  const birthdaysResource = useResource(fetchTodayBirthdays);
  const eventsResource = useResource(fetchWorkplaceEvents);
  const patientsResource = useResource(loadPatients);
  const tasksResource = useResource(loadTaskWorkspace);
  const dischargeResource = useResource(fetchDischargeCount);

  const birthdays = birthdaysResource.data || [];
  const events = eventsResource.data || [];
  const patientsCount = patientsResource.data?.length ?? null;
  const todayDischargeCount = dischargeResource.data ?? 0;
  const tasksData = tasksResource.data?.tasks ?? [];
  const todayKey = localDate();
  const todayTasksCount = tasksData.filter(
    (t) => t.dueDate?.startsWith(todayKey) || t.status === "TODAY",
  ).length;

  const workspaceSlides: WorkspaceSlide[] = [
    {
      id: "opd",
      module: "opd",
      bgColor: "#0C4A6E",
      borderColor: "#0284C7",
      accentColor: "#38BDF8",
      buttonTextColor: "#0C4A6E",
      badge: "OUTPATIENT CLINIC",
      badgeIcon: "medkit",
      title: "OPD Consultations",
      body: "Manage daily outpatient queue, tokens, vitals, EMR notes & prescriptions.",
      action: "Open OPD Queue",
      href: "/opd",
      trailingIcon: "people",
      metrics: [
        { icon: "calendar-outline", label: "Today's Queue" },
        { icon: "fitness-outline", label: "Clinic Vitals" },
        { icon: "clipboard-outline", label: "Consultation" },
      ],
    },
    {
      id: "ipd",
      module: "ipd",
      bgColor: "#0F1A3A",
      borderColor: "#22356B",
      accentColor: "#38BDF8",
      buttonTextColor: "#0F1A3A",
      badge: "CLINICAL WORKSPACE",
      badgeIcon: "pulse",
      title: "Inpatient Care",
      body: "Track admitted patients, bedside vitals & round orders in real time.",
      action: "Open patient overview",
      href: "/(tabs)/ipd",
      trailingIcon: "heart",
      metrics: [
        {
          icon: "bed-outline",
          label: patientsCount != null ? `${patientsCount} In-House` : "Patients",
        },
        ...(isModuleEnabled("discharge")
          ? [
              {
                icon: "log-out-outline" as const,
                label: `${todayDischargeCount} Discharges`,
              },
            ]
          : []),
        { icon: "fitness-outline", label: "Vitals & Rounds" },
      ],
    },
    {
      id: "hr",
      module: "hr",
      bgColor: "#064E3B",
      borderColor: "#0E7055",
      accentColor: "#34D399",
      buttonTextColor: "#064E3B",
      badge: "PEOPLE & WORKFORCE",
      badgeIcon: "people",
      title: "HR & Shift Roster",
      body: "Log smart punch, check duty schedules, leave balances & team directory.",
      action: "Open My HR",
      href: "/(tabs)/hr",
      trailingIcon: "finger-print",
      metrics: [
        { icon: "finger-print-outline", label: "Smart Punch" },
        { icon: "time-outline", label: "Shift Roster" },
        { icon: "calendar-outline", label: "Leave Balance" },
      ],
    },
    {
      id: "indent",
      module: "indent",
      bgColor: "#042F2E",
      borderColor: "#0D9488",
      accentColor: "#2DD4BF",
      buttonTextColor: "#042F2E",
      badge: "STOCK & INVENTORY",
      badgeIcon: "cart",
      title: "Indent Dashboard",
      body: "Department store transfers, requisitions, HOD approvals & delivery notes.",
      action: "Open Indents",
      href: "/inventory/indent",
      trailingIcon: "cube",
      metrics: [
        { icon: "cube-outline", label: "Store Requisitions" },
        { icon: "checkmark-circle-outline", label: "HOD Approvals" },
        { icon: "paper-plane-outline", label: "Deliveries" },
      ],
    },
    {
      id: "tasks",
      module: "tasks",
      bgColor: "#2E1065",
      borderColor: "#581C87",
      accentColor: "#FBBF24",
      buttonTextColor: "#2E1065",
      badge: "SMART PRIORITIES",
      badgeIcon: "checkbox",
      title: "Tasks & Operations",
      body: "Keep track of scheduled clinical tasks, priority alerts & recurring duties.",
      action: "Open my tasks",
      href: "/(tabs)/tasks",
      trailingIcon: "sparkles",
      metrics: [
        {
          icon: "time-outline",
          label: `${todayTasksCount} Due Today`,
        },
        { icon: "notifications-outline", label: "Timely Alerts" },
        { icon: "repeat-outline", label: "Recurring Duty" },
      ],
    },
  ];

  const visibleSlides = workspaceSlides.filter((slide) =>
    isModuleEnabled(slide.module),
  );
  const safeActiveSlide = Math.min(
    activeSlide,
    Math.max(0, visibleSlides.length - 1),
  );
  const visibleShortcuts = shortcuts.filter((item) =>
    isModuleEnabled(item.module),
  );
  const showEventsModule = isModuleEnabled("events");
  const showDischargeModule = isModuleEnabled("discharge");
  const showHrModule = isModuleEnabled("hr");
  const hasAnyEventCard =
    showEventsModule || showDischargeModule || showHrModule;
  const stayConnectedLinks: {
    module: AppModuleKey;
    title: string;
    detail: string;
    icon: keyof typeof Ionicons.glyphMap;
    tone?: "indigo" | "teal" | "amber";
    href: Href;
  }[] = [
    {
      module: "opd",
      title: "OPD Patients & Queue",
      detail: "Today's consultations, tokens & waiting list",
      icon: "medkit-outline",
      tone: "teal",
      href: "/opd",
    },
    {
      module: "events",
      title: "Events",
      detail: "What's happening at your workplace",
      icon: "calendar-outline",
      tone: "amber",
      href: "/events",
    },
    {
      module: "profile",
      title: "My profile",
      detail: "A little more about you",
      icon: "person-outline",
      tone: "teal",
      href: "/profile",
    },
    {
      module: "support",
      title: "Help & Support Chat",
      detail: "Raise a support ticket via chat assistant",
      icon: "headset-outline",
      tone: "teal",
      href: "/support",
    },
    {
      module: "settings",
      title: "Settings",
      detail: "Your account and security",
      icon: "settings-outline",
      href: "/settings",
    },
  ];
  const visibleStayConnected = stayConnectedLinks.filter((item) =>
    isModuleEnabled(item.module),
  );

  const handleWish = (staff: StaffBirthday) => {
    setWishedStaffIds((prev) => ({ ...prev, [staff.id]: true }));
    Alert.alert(
      "Birthday Wishes Sent! 🎂🎉",
      `Your warm birthday wishes have been delivered to ${staff.fullName}.`,
    );
  };

  const slideWidth = Math.max(270, Math.min(width - 40, 560));
  const firstName =
    text(profile, "firstName", "firstname", "name") ||
    session?.userId ||
    "there";
  const hour = new Date().getHours(),
    greeting =
      hour < 12
        ? "Good morning"
        : hour < 17
          ? "Good afternoon"
          : "Good evening";
  return (
    <Screen bottomInset={false}>
      <View style={s.greetingRow}>
        <View style={{ flex: 1 }}>
          <Text style={s.date}>
            {new Date().toLocaleDateString("en-IN", {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </Text>
          <Text style={s.greeting}>
            {greeting},{"\n"}
            {firstName}
          </Text>
        </View>
        <View style={s.avatar}>
          <Text style={s.initial}>{firstName.charAt(0).toUpperCase()}</Text>
          <View style={s.online} />
        </View>
      </View>
      {userInformationError ? (
        <>
          <ErrorNotice message={userInformationError} />
          <Button
            title="Retry profile"
            secondary
            onPress={() => {
              void refreshUserInformation().catch(() => {});
            }}
          />
        </>
      ) : null}
      {visibleSlides.length > 0 ? (
        <MotionView delay={50}>
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            snapToInterval={slideWidth}
            decelerationRate="fast"
            onMomentumScrollEnd={(event) =>
              setActiveSlide(
                Math.min(
                  visibleSlides.length - 1,
                  Math.max(0, Math.round(event.nativeEvent.contentOffset.x / slideWidth)),
                ),
              )
            }
            contentContainerStyle={s.heroSliderContent}
          >
            {visibleSlides.map((slide) => (
            <View
              key={slide.id}
              style={[
                s.hero,
                {
                  width: slideWidth,
                  marginBottom: 0,
                  backgroundColor: slide.bgColor,
                  borderColor: slide.borderColor,
                },
              ]}
            >
              {/* Concentric subtle glowing rings */}
              <View pointerEvents="none" style={s.ring} />
              <View pointerEvents="none" style={s.ringInner} />

              {/* Status Badge & Floating Trailing Icon */}
              <View style={s.heroTop}>
                <View
                  style={[
                    s.heroBadge,
                    {
                      backgroundColor: slide.accentColor + "1A",
                      borderColor: slide.accentColor + "4D",
                    },
                  ]}
                >
                  <Ionicons
                    name={slide.badgeIcon}
                    size={12}
                    color={slide.accentColor}
                  />
                  <Text
                    style={[
                      s.heroBadgeText,
                      { color: slide.accentColor },
                    ]}
                  >
                    {slide.badge}
                  </Text>
                </View>

                <View
                  style={[
                    s.heroTrailingIconBox,
                    {
                      backgroundColor: "rgba(255,255,255,0.08)",
                      borderColor: "rgba(255,255,255,0.14)",
                    },
                  ]}
                >
                  <Ionicons
                    name={slide.trailingIcon}
                    size={18}
                    color={slide.accentColor}
                  />
                </View>
              </View>

              {/* Title & Body */}
              <Text style={s.heroTitle}>{slide.title}</Text>
              <Text style={s.heroBody}>{slide.body}</Text>

              {/* Informative Metrics Row */}
              <View style={s.heroMetricsRow}>
                {slide.metrics.map((m, idx) => (
                  <View key={idx} style={s.heroMetricChip}>
                    <Ionicons name={m.icon} size={11} color={slide.accentColor} />
                    <Text style={s.heroMetricText}>{m.label}</Text>
                  </View>
                ))}
              </View>

              {/* Prominent Action Button */}
              <MotionPressable
                accessibilityRole="button"
                accessibilityLabel={slide.action}
                onPress={() => router.push(slide.href)}
                style={s.heroButton}
              >
                <Text
                  style={[
                    s.heroButtonText,
                    { color: slide.buttonTextColor },
                  ]}
                >
                  {slide.action}
                </Text>
                <Ionicons
                  name="arrow-forward"
                  size={15}
                  color={slide.buttonTextColor}
                />
              </MotionPressable>
            </View>
          ))}
        </ScrollView>
        {visibleSlides.length > 1 ? (
          <View style={s.heroDots}>
            {visibleSlides.map((slide, index) => {
              const isActive = index === safeActiveSlide;
              return (
                <View
                  key={slide.id}
                  style={[
                    s.heroDot,
                    isActive && [
                      s.heroDotActive,
                      {
                        backgroundColor:
                          visibleSlides[safeActiveSlide]?.accentColor || c.primary,
                      },
                    ],
                  ]}
                />
              );
            })}
          </View>
        ) : (
          <View style={{ height: 20 }} />
        )}
      </MotionView>
      ) : null}

      {/* Today's Events Section (Matching Flutter smartcarehomescreen) */}
      {hasAnyEventCard ? (
        <>
          <View style={s.eventsHeaderRow}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
              <View style={s.eventsIconBox}>
                <Ionicons name="calendar" size={15} color={c.primary} />
              </View>
              <View>
                <Text style={s.eventsSectionTitle}>Today{"'"}s Events</Text>
                <Text style={s.eventsSectionCaption}>WHAT{"'"}S HAPPENING</Text>
              </View>
            </View>
            {showEventsModule ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/events")}
                hitSlop={6}
                style={s.eventsViewAllBtn}
              >
                <Text style={s.eventsViewAllText}>View all</Text>
                <Ionicons name="arrow-forward" size={12} color={c.primary} />
              </Pressable>
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.eventsScrollContent}
          >
            {/* Birthdays Card */}
            {showEventsModule ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Today's Birthdays"
                onPress={() => setBirthdayModalVisible(true)}
                style={[s.eventCard, s.birthdayEventCard]}
              >
                <View style={s.eventCardTop}>
                  <View style={[s.eventCardIconBox, { backgroundColor: "#FCE7F3" }]}>
                    <Ionicons name="gift" size={17} color="#EC4899" />
                  </View>
                  <Text style={[s.eventCardCount, { color: "#EC4899" }]}>
                    {birthdays.length}
                  </Text>
                </View>
                <Text style={s.eventCardTitle}>Birthdays</Text>
                <View style={s.eventCardFooter}>
                  <Text style={s.eventCardAction}>View Details</Text>
                  <Ionicons name="arrow-forward" size={11} color={c.muted} />
                </View>
              </Pressable>
            ) : null}

            {/* Today Discharge Card */}
            {showDischargeModule ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Today Discharge"
                onPress={() => router.push("/ipd/discharge")}
                style={[s.eventCard, s.dischargeEventCard]}
              >
                <View style={s.eventCardTop}>
                  <View style={[s.eventCardIconBox, { backgroundColor: isDark ? "rgba(244, 63, 94, 0.2)" : "#FFE4E6" }]}>
                    <Ionicons name="log-out" size={17} color="#E11D48" />
                  </View>
                  <Text style={[s.eventCardCount, { color: "#E11D48" }]}>
                    {todayDischargeCount}
                  </Text>
                </View>
                <Text style={s.eventCardTitle}>Discharge</Text>
                <View style={s.eventCardFooter}>
                  <Text style={s.eventCardAction}>Dashboard</Text>
                  <Ionicons name="arrow-forward" size={11} color={c.muted} />
                </View>
              </Pressable>
            ) : null}

            {/* Attendance Card */}
            {showHrModule ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Attendance"
                onPress={() => router.push("/(tabs)/hr")}
                style={[s.eventCard, s.attendanceEventCard]}
              >
                <View style={s.eventCardTop}>
                  <View style={[s.eventCardIconBox, { backgroundColor: "#D1FAE5" }]}>
                    <Ionicons name="finger-print" size={17} color="#10B981" />
                  </View>
                  <Text style={[s.eventCardCount, { color: "#10B981" }]}>Active</Text>
                </View>
                <Text style={s.eventCardTitle}>Attendance</Text>
                <View style={s.eventCardFooter}>
                  <Text style={s.eventCardAction}>Log Punch</Text>
                  <Ionicons name="arrow-forward" size={11} color={c.muted} />
                </View>
              </Pressable>
            ) : null}

            {/* My Shift Card */}
            {showHrModule ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="My Shift"
                onPress={() => router.push("/(tabs)/hr")}
                style={[s.eventCard, s.shiftEventCard]}
              >
                <View style={s.eventCardTop}>
                  <View style={[s.eventCardIconBox, { backgroundColor: "#EEF2FF" }]}>
                    <Ionicons name="time" size={17} color="#6366F1" />
                  </View>
                  <Text style={[s.eventCardCount, { color: "#6366F1" }]}>Roster</Text>
                </View>
                <Text style={s.eventCardTitle}>My Shift</Text>
                <View style={s.eventCardFooter}>
                  <Text style={s.eventCardAction}>View Shift</Text>
                  <Ionicons name="arrow-forward" size={11} color={c.muted} />
                </View>
              </Pressable>
            ) : null}

            {/* Workplace Events Card */}
            {showEventsModule ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Workplace Events"
                onPress={() => router.push("/events")}
                style={[s.eventCard, s.workplaceEventCard]}
              >
                <View style={s.eventCardTop}>
                  <View style={[s.eventCardIconBox, { backgroundColor: "#FEF3C7" }]}>
                    <Ionicons name="sparkles" size={17} color="#F59E0B" />
                  </View>
                  <Text style={[s.eventCardCount, { color: "#F59E0B" }]}>
                    {events.length}
                  </Text>
                </View>
                <Text style={s.eventCardTitle}>Events</Text>
                <View style={s.eventCardFooter}>
                  <Text style={s.eventCardAction}>Explore</Text>
                  <Ionicons name="arrow-forward" size={11} color={c.muted} />
                </View>
              </Pressable>
            ) : null}
          </ScrollView>
        </>
      ) : null}

      {/* Birthday Celebration Callout if birthdays > 0 */}
      {showEventsModule && birthdays.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setBirthdayModalVisible(true)}
          style={s.birthdayBanner}
        >
          <View style={s.birthdayBannerIconBox}>
            <Ionicons name="gift" size={20} color="#EC4899" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.birthdayBannerTitle}>
              Today{"'"}s Birthdays ({birthdays.length} Staff)
            </Text>
            <Text style={s.birthdayBannerSub} numberOfLines={1}>
              {birthdays.map((b) => b.fullName).join(", ")}
            </Text>
          </View>
          <View style={s.birthdayBannerPill}>
            <Text style={s.birthdayBannerPillText}>Celebrate 🎂</Text>
          </View>
        </Pressable>
      ) : null}

      {visibleShortcuts.length > 0 ? (
        <>
          <Heading
            title="Made for your workday"
            subtitle="Your everyday essentials, one tap away"
            eyebrow="QUICK ACCESS"
          />
          <View style={s.grid}>
            {visibleShortcuts.map((item, index) => (
              <MotionView
                key={item.title}
                delay={90 + index * 45}
                style={s.tileWrap}
              >
                <MotionPressable
                  accessibilityRole="button"
                  accessibilityLabel={item.title}
                  onPress={() => router.push(item.href)}
                  style={({ pressed }) => [
                    s.shortcut,
                    pressed && { borderColor: "#C6CEEE" },
                  ]}
                >
                  <View style={s.tileTop}>
                    <IconBadge name={item.icon} tone={item.tone} />
                    <Ionicons
                      name="arrow-up-right-box-outline"
                      size={17}
                      color="#A6AFC0"
                    />
                  </View>
                  <Text style={s.tileTitle}>{item.title}</Text>
                  <Text style={s.tileDetail}>{item.detail}</Text>
                </MotionPressable>
              </MotionView>
            ))}
          </View>
        </>
      ) : null}
      {visibleStayConnected.length > 0 ? (
        <>
          <View style={s.sectionTitle}>
            <Text style={s.sectionLabel}>Stay connected</Text>
            <Text style={s.sectionCaption}>YOUR SMARTBUDDY</Text>
          </View>
          <Card>
            {visibleStayConnected.map((item) => (
              <RowLink
                key={item.module}
                title={item.title}
                detail={item.detail}
                icon={item.icon}
                tone={item.tone}
                onPress={() => router.push(item.href)}
              />
            ))}
          </Card>
        </>
      ) : null}
      <View style={s.footer}>
        <Ionicons name="heart" size={12} color={c.accent} />
        <Text style={s.footerText}>Here for the people who care.</Text>
      </View>

      {/* Today's Birthdays Modal Sheet */}
      <Modal
        visible={birthdayModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setBirthdayModalVisible(false)}
      >
        <View style={s.modalOverlay}>
          <Pressable
            style={s.modalBackdrop}
            onPress={() => setBirthdayModalVisible(false)}
          />
          <View style={s.modalSheet}>
            <View style={s.modalDragHandle} />
            <View style={s.modalHeader}>
              <View style={s.modalHeaderIconBox}>
                <Ionicons name="gift" size={20} color="#EC4899" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.modalTitle}>Today{"'"}s Birthdays</Text>
                <Text style={s.modalSubtitle}>
                  {new Date().toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </Text>
              </View>
              <View style={s.modalBadge}>
                <Text style={s.modalBadgeText}>{birthdays.length} Staff</Text>
              </View>
            </View>

            <ScrollView
              style={{ maxHeight: 380 }}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 10, paddingVertical: 8 }}
            >
              {birthdays.length > 0 ? (
                birthdays.map((staff) => {
                  const wished = wishedStaffIds[staff.id];
                  return (
                    <View key={staff.id} style={s.modalStaffCard}>
                      <View style={s.modalAvatar}>
                        <Text style={s.modalAvatarText}>
                          {staff.fullName.charAt(0).toUpperCase()}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.modalStaffName}>{staff.fullName}</Text>
                        {staff.designation ? (
                          <Text style={s.modalStaffRole}>
                            {staff.designation}
                          </Text>
                        ) : null}
                        {staff.department ? (
                          <Text style={s.modalStaffDept}>
                            <Ionicons
                              name="business-outline"
                              size={11}
                              color={c.muted}
                            />{" "}
                            {staff.department}
                          </Text>
                        ) : null}
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => handleWish(staff)}
                        style={[s.modalWishBtn, wished && s.modalWishBtnSent]}
                      >
                        <Ionicons
                          name={wished ? "checkmark-circle" : "balloon-outline"}
                          size={13}
                          color={wished ? c.success : "#EC4899"}
                        />
                        <Text
                          style={[
                            s.modalWishBtnText,
                            wished && { color: c.success },
                          ]}
                        >
                          {wished ? "Wished!" : "Wish"}
                        </Text>
                      </Pressable>
                    </View>
                  );
                })
              ) : (
                <View style={s.emptyBirthdaysBox}>
                  <Ionicons name="gift-outline" size={40} color="#FBCFE8" />
                  <Text style={s.emptyBirthdaysTitle}>No Birthdays Today</Text>
                  <Text style={s.emptyBirthdaysSub}>
                    No staff members have birthdays scheduled for today. Enjoy
                    the day!
                  </Text>
                </View>
              )}
            </ScrollView>

            <Button
              title="Close"
              secondary
              onPress={() => setBirthdayModalVisible(false)}
            />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}
const homeStylesCache = new Map<string, ReturnType<typeof makeHomeStyles>>();

function getHomeStyles(colors: typeof c, isDark: boolean, theme: string) {
  const key = `${theme}-${isDark ? "dark" : "light"}`;
  let cached = homeStylesCache.get(key);
  if (!cached) {
    cached = makeHomeStyles(colors, isDark);
    homeStylesCache.set(key, cached);
  }
  return cached;
}

function makeHomeStyles(colors: typeof c, isDark: boolean) {
  return StyleSheet.create({
  eventsHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
    marginTop: 6,
  },
  eventsIconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: colors.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  eventsSectionTitle: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: colors.ink,
  },
  eventsSectionCaption: {
    fontFamily: fonts.medium,
    fontSize: 9,
    color: "#8A96AC",
    letterSpacing: 0.8,
  },
  eventsViewAllBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  eventsViewAllText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.primary,
  },
  eventsScrollContent: {
    gap: 12,
    paddingBottom: 4,
    marginBottom: 14,
  },
  eventCard: {
    width: 135,
    backgroundColor: colors.white,
    borderRadius: radius.card,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.line,
    ...elevation,
  },
  birthdayEventCard: {
    borderColor: isDark ? "rgba(244, 114, 182, 0.4)" : "#FBCFE8",
  },
  dischargeEventCard: {
    borderColor: isDark ? "rgba(244, 63, 94, 0.4)" : "#FECDD3",
  },
  attendanceEventCard: {
    borderColor: isDark ? "rgba(52, 211, 153, 0.4)" : "#A7F3D0",
  },
  shiftEventCard: {
    borderColor: isDark ? "rgba(167, 139, 250, 0.4)" : "#DDD6FE",
  },
  workplaceEventCard: {
    borderColor: isDark ? "rgba(251, 191, 36, 0.4)" : "#FDE68A",
  },
  eventCardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  eventCardIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  eventCardCount: {
    fontFamily: fonts.bold,
    fontSize: 16,
  },
  eventCardTitle: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.ink,
    marginBottom: 4,
  },
  eventCardFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  eventCardAction: {
    fontFamily: fonts.regular,
    fontSize: 10,
    color: colors.muted,
  },
  birthdayBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: isDark ? "rgba(236, 72, 153, 0.12)" : "#FDF2F8",
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: isDark ? "rgba(236, 72, 153, 0.3)" : "#FBCFE8",
    padding: 12,
    gap: 10,
    marginBottom: 16,
  },
  birthdayBannerIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: isDark ? "rgba(236, 72, 153, 0.2)" : "#FCE7F3",
    alignItems: "center",
    justifyContent: "center",
  },
  birthdayBannerTitle: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: isDark ? "#F472B6" : "#BE185D",
  },
  birthdayBannerSub: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: isDark ? "#FBCFE8" : "#9D174D",
  },
  birthdayBannerPill: {
    backgroundColor: isDark ? "rgba(236, 72, 153, 0.25)" : "#FCE7F3",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  birthdayBannerPillText: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    color: isDark ? "#F472B6" : "#BE185D",
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(15, 23, 42, 0.65)",
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
  },
  modalSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.large,
    borderTopRightRadius: radius.large,
    padding: 20,
    maxHeight: "85%",
  },
  modalDragHandle: {
    width: 48,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.line,
    alignSelf: "center",
    marginBottom: 14,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 14,
  },
  modalHeaderIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: isDark ? "rgba(236, 72, 153, 0.2)" : "#FCE7F3",
    alignItems: "center",
    justifyContent: "center",
  },
  modalTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.ink,
  },
  modalSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.muted,
  },
  modalBadge: {
    backgroundColor: isDark ? "rgba(236, 72, 153, 0.15)" : "#FDF2F8",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: isDark ? "rgba(236, 72, 153, 0.3)" : "#FBCFE8",
  },
  modalBadgeText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: isDark ? "#F472B6" : "#BE185D",
  },
  modalStaffCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: isDark ? "#111827" : colors.background,
    padding: 12,
    borderRadius: radius.control,
    gap: 10,
  },
  modalAvatar: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: isDark ? "rgba(236, 72, 153, 0.25)" : "#FCE7F3",
    alignItems: "center",
    justifyContent: "center",
  },
  modalAvatarText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: isDark ? "#F472B6" : "#BE185D",
  },
  modalStaffName: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.ink,
  },
  modalStaffRole: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.muted,
  },
  modalStaffDept: {
    fontFamily: fonts.regular,
    fontSize: 10,
    color: colors.muted,
  },
  modalWishBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: isDark ? "rgba(236, 72, 153, 0.15)" : "#FDF2F8",
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: isDark ? "rgba(236, 72, 153, 0.3)" : "#FBCFE8",
  },
  modalWishBtnSent: {
    backgroundColor: isDark ? "rgba(16, 185, 129, 0.15)" : "#ECFDF5",
    borderColor: isDark ? "rgba(16, 185, 129, 0.3)" : "#A7F3D0",
  },
  modalWishBtnText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: isDark ? "#F472B6" : "#BE185D",
  },
  emptyBirthdaysBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 28,
    gap: 6,
  },
  emptyBirthdaysTitle: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: colors.ink,
  },
  emptyBirthdaysSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.muted,
    textAlign: "center",
  },
  greetingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 18,
    marginBottom: 25,
  },
  date: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 11,
    marginBottom: 8,
  },
  greeting: {
    color: colors.ink,
    fontFamily: fonts.semibold,
    fontSize: 26,
    lineHeight: 37,
    letterSpacing: -0.7,
  },
  avatar: {
    width: 53,
    height: 53,
    borderRadius: 19,
    backgroundColor: colors.tealSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  initial: { fontSize: 23, color: colors.accent, fontFamily: fonts.semibold },
  online: {
    position: "absolute",
    bottom: 1,
    right: 1,
    height: 12,
    width: 12,
    borderRadius: 7,
    backgroundColor: colors.accent,
    borderWidth: 3,
    borderColor: colors.background,
  },
  heroSliderContent: { gap: 12, paddingBottom: 2 },
  heroDots: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    marginTop: 10,
    marginBottom: 20,
  },
  heroDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.line },
  heroDotActive: { width: 22, height: 6, borderRadius: 3, backgroundColor: colors.primary },
  hero: {
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    overflow: "hidden",
    position: "relative",
    ...elevation,
  },
  ring: {
    position: "absolute",
    width: 280,
    height: 280,
    borderRadius: 140,
    borderWidth: 32,
    borderColor: "rgba(255, 255, 255, 0.04)",
    right: -100,
    top: -40,
  },
  ringInner: {
    position: "absolute",
    width: 170,
    height: 170,
    borderRadius: 85,
    borderWidth: 20,
    borderColor: "rgba(255, 255, 255, 0.03)",
    right: -45,
    top: 15,
  },
  heroTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  heroBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 20,
    borderWidth: 1,
  },
  heroBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 9.5,
    letterSpacing: 0.9,
    textTransform: "uppercase",
  },
  heroTrailingIconBox: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: {
    color: "#FFFFFF",
    fontSize: 22,
    fontFamily: fonts.bold,
    letterSpacing: -0.4,
    marginTop: 14,
  },
  heroBody: {
    color: "#CBD5E1",
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
  },
  heroMetricsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 14,
  },
  heroMetricChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4.5,
    backgroundColor: "rgba(255, 255, 255, 0.10)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.16)",
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 8,
  },
  heroMetricText: {
    color: "#F1F5F9",
    fontFamily: fonts.medium,
    fontSize: 10.5,
  },
  heroButton: {
    marginTop: 16,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  heroButtonText: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginBottom: 26 },
  tileWrap: { flexGrow: 1, flexBasis: "45%", minWidth: 130 },
  shortcut: {
    backgroundColor: colors.white,
    padding: 18,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: colors.line,
    minHeight: 160,
    ...elevation,
  },
  tileTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 19,
  },
  tileTitle: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.ink,
    marginBottom: 5,
  },
  tileDetail: {
    fontFamily: fonts.regular,
    fontSize: 10,
    lineHeight: 18,
    color: colors.muted,
  },
  sectionTitle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 13,
    gap: 8,
  },
  sectionLabel: { fontSize: 17, fontFamily: fonts.semibold, color: colors.ink },
  sectionCaption: {
    color: "#8A96AC",
    fontFamily: fonts.medium,
    fontSize: 8,
    letterSpacing: 1.2,
  },
  footer: {
    flexDirection: "row",
    gap: 7,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 6,
  },
  footerText: { fontFamily: fonts.regular, fontSize: 10, color: colors.muted },
  });
}
