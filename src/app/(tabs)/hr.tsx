import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Stack, router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as Location from "expo-location";
import { CameraView, useCameraPermissions } from "expo-camera";
import {
  Button,
  Card,
  Empty,
  ErrorNotice,
  Field,
  Heading,
  IconBadge,
  IconName,
  Loading,
  Muted,
  RowLink,
  Screen,
  swal,
} from "../../components/ui";
import { colors as c, fonts, elevation } from "../../theme";
import { DateField } from "../../components/form-controls";
import { useResource } from "../../hooks/useResource";
import {
  loadStaffAssignedHolidays,
  loadStaffDashboard,
  loadStaffLeaveBalances,
  loadStaffLeaveRequests,
  loadStaffMonthlyRoster,
  loadStaffPayrollSlips,
  loadStaffWeeklyOff,
  loadTodayAttendance,
  resolveStaffEmployeeIdentity,
  submitPunch,
  submitLeaveApplication,
  normalizeStaffAttendance,
} from "../../services/data";
import { getSession } from "../../core/client";
import {
  RecordData,
  record,
  rows,
  text,
  localDate,
} from "../../core/contracts";
import {
  ensureUserInformation,
  employeeProfileFromUserInformation,
} from "../../core/user-information";
import { printHrReport } from "../../features/hr/print";
import { HrReportSection } from "../../features/hr/report";

export const hrSections = [
  ["profile", "Employee profile", "Your employment details", "person-outline"],
  [
    "attendance",
    "My attendance",
    "Attendance punch logs & history",
    "finger-print-outline",
  ],
  [
    "shifts",
    "Shift roster",
    "Your schedule for the coming week",
    "time-outline",
  ],
  [
    "leaves",
    "Leave requests",
    "Track applications and status",
    "calendar-outline",
  ],
  ["balance", "Leave balance", "Your available entitlement", "leaf-outline"],
  [
    "holidays",
    "Holiday calendar",
    "Upcoming hospital holidays",
    "sunny-outline",
  ],
  ["payroll", "Payroll", "Your monthly pay summary", "wallet-outline"],
] as const;

type TodayAttendanceData = {
  punchedIn: boolean;
  punchedOut: boolean;
  inTime?: string;
  outTime?: string;
  totalWorkingHours?: string;
  status?: string;
};

type DashboardData = {
  profile: RecordData | null;
  attendance: RecordData[];
  todayAttendance: TodayAttendanceData;
  leaves: RecordData[];
  balance: RecordData[];
  shifts: RecordData[];
  holidays: RecordData[];
  payroll: RecordData[];
  weeklyOffDays: string[];
  currentShiftName: string;
  currentShiftTimings: string;
  errors: string[];
};

const emptyDashboard = (): DashboardData => ({
  profile: null,
  attendance: [],
  todayAttendance: {
    punchedIn: false,
    punchedOut: false,
    inTime: "",
    outTime: "",
    totalWorkingHours: "",
    status: "NOT_PUNCHED",
  },
  leaves: [],
  balance: [],
  shifts: [],
  holidays: [],
  payroll: [],
  weeklyOffDays: [],
  currentShiftName: "",
  currentShiftTimings: "",
  errors: [],
});

function safeRows(value: unknown): RecordData[] {
  try {
    return rows(value);
  } catch {
    const root = record(value);
    const data = record(root.data ?? value);
    return Object.keys(data).length ? [data] : [];
  }
}

function staffObject(value: unknown): RecordData {
  let current = value;
  for (let depth = 0; depth < 6; depth++) {
    if (Array.isArray(current)) return record(current[0]);
    const root = record(current);
    if (root.data === undefined || root.data === current) return root;
    current = root.data;
  }
  throw new Error("Staff dashboard response is too deeply nested.");
}

function dashboardRows(value: RecordData, ...keys: string[]): RecordData[] {
  const source = keys.find((key) => value[key] !== undefined);
  return source ? safeRows(value[source]) : [];
}

function first(items: RecordData[]): RecordData {
  return items[0] || {};
}

function value(item: RecordData, ...keys: string[]): string {
  return text(item, ...keys) || "?";
}

function numberValue(item: RecordData, ...keys: string[]): string {
  const raw = text(item, ...keys);
  if (!raw) return "?";
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? String(parsed) : raw;
}

function openSection(section: string) {
  router.push({ pathname: "/hr/[section]", params: { section } });
}

function SectionTitle({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={s.sectionTitle}>
      <Text style={s.sectionHeading}>{title}</Text>
      {action && onAction ? (
        <Text accessibilityRole="button" onPress={onAction} style={s.action}>
          {action}
        </Text>
      ) : null}
    </View>
  );
}

function Metric({
  icon,
  label,
  value,
  tone = "indigo",
}: {
  icon: IconName;
  label: string;
  value: string;
  tone?: "indigo" | "teal" | "amber";
}) {
  return (
    <View style={s.metric}>
      <IconBadge name={icon} tone={tone} size={38} />
      <Text style={s.metricValue} numberOfLines={1}>
        {value}
      </Text>
      <Text style={s.metricLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function DashboardModule({ item }: { item: (typeof hrSections)[number] }) {
  const [key, title, detail, icon] = item;
  return (
    <RowLink
      title={title}
      detail={detail}
      icon={icon as IconName}
      tone={
        key === "holidays" || key === "payroll"
          ? "amber"
          : key === "balance"
            ? "teal"
            : "indigo"
      }
      onPress={() => openSection(key)}
    />
  );
}

export default function Hr() {
  const session = getSession();
  const today = localDate();

  // Punch modal state
  const [punchModalVisible, setPunchModalVisible] = useState(false);
  const [punchDirection, setPunchDirection] = useState<"IN" | "OUT">("IN");
  const [gpsLoading, setGpsLoading] = useState(false);
  const [coords, setCoords] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [locationAddress, setLocationAddress] = useState("");
  const [gpsError, setGpsError] = useState("");
  const [photoBase64, setPhotoBase64] = useState("");
  const [photoUri, setPhotoUri] = useState("");
  const [isRemote, setIsRemote] = useState(false);
  const [punchSubmitting, setPunchSubmitting] = useState(false);
  const [punchNotice, setPunchNotice] = useState("");
  const [punchError, setPunchError] = useState("");
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const cameraRef = useRef<any>(null);

  // Leave apply modal state
  const [leaveModalVisible, setLeaveModalVisible] = useState(false);
  const [leaveTypeId, setLeaveTypeId] = useState<number | null>(null);
  const [leaveTypeCode, setLeaveTypeCode] = useState("");
  const [leaveFrom, setLeaveFrom] = useState(today);
  const [leaveTo, setLeaveTo] = useState(today);
  const [leaveHalfDay, setLeaveHalfDay] = useState(false);
  const [leaveHalfDayType, setLeaveHalfDayType] = useState<
    "FIRST_HALF" | "SECOND_HALF"
  >("FIRST_HALF");
  const [leaveReason, setLeaveReason] = useState("");
  const [leaveContact, setLeaveContact] = useState("");
  const [leaveSubmitting, setLeaveSubmitting] = useState(false);
  const [leaveNotice, setLeaveNotice] = useState("");
  const [leaveApplyError, setLeaveApplyError] = useState("");
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState("");

  const loader = useCallback(async (): Promise<DashboardData> => {
    const dashboard = emptyDashboard();
    try {
      await resolveStaffEmployeeIdentity();
      const userInformation = await ensureUserInformation();
      dashboard.profile = employeeProfileFromUserInformation(userInformation);
    } catch (error) {
      dashboard.errors.push(
        error instanceof Error
          ? error.message
          : "Employee identity could not be resolved.",
      );
      return dashboard;
    }

    let staffData: RecordData = {};
    try {
      const staffRes = await loadStaffDashboard();
      staffData = staffObject(staffRes);
    } catch {
      dashboard.errors.push("Staff dashboard could not be loaded.");
    }

    const dashboardProfile = [
      staffData.profile,
      staffData.employeeProfile,
      staffData.staffProfile,
    ]
      .map(record)
      .find((candidate) => Object.keys(candidate).length);
    if (dashboardProfile)
      dashboard.profile = { ...dashboard.profile, ...dashboardProfile };
    const dashboardAttendance =
      staffData.todayAttendance ??
      staffData.todayStatus ??
      staffData.attendance;
    if (dashboardAttendance !== undefined) {
      dashboard.todayAttendance = normalizeStaffAttendance(dashboardAttendance);
      const attendanceRow = staffObject(dashboardAttendance);
      if (Object.keys(attendanceRow).length)
        dashboard.attendance = [attendanceRow];
    }
    dashboard.balance = dashboardRows(
      staffData,
      "leaveBalances",
      "leaveBalance",
      "leave_balance",
    );
    dashboard.holidays = dashboardRows(
      staffData,
      "upcomingHolidays",
      "holidays",
      "holidayList",
    );
    const weeklyOff = staffData.weeklyOffDays ?? staffData.weeklyOff;
    dashboard.weeklyOffDays = Array.isArray(weeklyOff)
      ? weeklyOff.map((item) =>
          typeof item === "object"
            ? text(record(item), "dayOfWeek", "day", "name") || "Weekly off"
            : String(item),
        )
      : weeklyOff !== undefined
        ? safeRows(weeklyOff).map(
            (item) => text(item, "dayOfWeek", "day", "name") || "Weekly off",
          )
        : [];
    const currentShift = record(staffData.currentShift ?? staffData.shift);
    dashboard.currentShiftName =
      text(staffData, "currentShiftName", "current_shift_name") ||
      text(currentShift, "shiftName", "name", "shift");
    dashboard.currentShiftTimings =
      text(staffData, "currentShiftTimings", "current_shift_timings") ||
      [
        text(currentShift, "startTime", "fromTime", "inTime"),
        text(currentShift, "endTime", "toTime", "outTime"),
      ]
        .filter(Boolean)
        .join(" - ");

    const [
      todayResult,
      balanceResult,
      leavesResult,
      shiftsResult,
      holidaysResult,
      weeklyOffResult,
      payrollResult,
    ] = await Promise.allSettled([
      loadTodayAttendance(),
      loadStaffLeaveBalances(),
      loadStaffLeaveRequests(),
      loadStaffMonthlyRoster(
        Number(today.slice(0, 4)),
        Number(today.slice(5, 7)),
      ),
      loadStaffAssignedHolidays(),
      loadStaffWeeklyOff(),
      loadStaffPayrollSlips(),
    ]);
    const moduleResults = [
      ["Attendance", todayResult],
      ["Leave balance", balanceResult],
      ["Leave requests", leavesResult],
      ["Shift roster", shiftsResult],
      ["Holidays", holidaysResult],
      ["Weekly off", weeklyOffResult],
      ["Payroll", payrollResult],
    ] as const;
    for (const [label, result] of moduleResults) {
      if (result.status === "rejected") {
        dashboard.errors.push(
          label +
            ": " +
            (result.reason instanceof Error
              ? result.reason.message
              : "Unable to load."),
        );
        continue;
      }
      if (label === "Attendance") {
        const t = staffObject(result.value);
        if (Object.keys(t).length) {
          dashboard.todayAttendance = normalizeStaffAttendance(result.value);
          dashboard.attendance = [t];
        }
      } else if (label === "Leave balance" && !dashboard.balance.length)
        dashboard.balance = safeRows(result.value);
      else if (label === "Leave requests")
        dashboard.leaves = safeRows(result.value);
      else if (label === "Shift roster")
        dashboard.shifts = safeRows(result.value);
      else if (label === "Holidays" && !dashboard.holidays.length)
        dashboard.holidays = safeRows(result.value);
      else if (label === "Weekly off" && !dashboard.weeklyOffDays.length)
        dashboard.weeklyOffDays = safeRows(result.value).map(
          (item) => text(item, "dayOfWeek", "day", "name") || "Weekly off",
        );
      else if (label === "Payroll") dashboard.payroll = safeRows(result.value);
    }

    return dashboard;
  }, [today]);

  const resource = useResource(loader);
  const data = resource.data || emptyDashboard();
  const profile = data.profile || {};
  const fullName =
    [
      text(profile, "firstName", "first_name", "firstname"),
      text(profile, "lastName", "last_name", "lastname"),
    ]
      .filter(Boolean)
      .join(" ") ||
    text(profile, "fullName", "full_name", "name", "employeeName") ||
    [session?.firstName, session?.lastName].filter(Boolean).join(" ") ||
    session?.userId ||
    "Team member";

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const balance = first(data.balance);
  const leaveRequest = first(data.leaves);
  const payroll = first(data.payroll);
  const shift = first(data.shifts);
  const holiday = first(data.holidays);
  const todayPunch = data.todayAttendance;

  async function printDashboard() {
    setPrinting(true);
    setPrintError("");
    const sections: HrReportSection[] = [
      {
        title: "Employee profile",
        items: Object.keys(profile).length ? [profile] : [],
      },
      { title: "Today's attendance", items: [todayPunch] },
      { title: "Leave balances", items: data.balance },
      { title: "Leave requests", items: data.leaves },
      { title: "Shift roster", items: data.shifts },
      { title: "Holidays", items: data.holidays },
      {
        title: "Weekly off",
        items: data.weeklyOffDays.map((day) => ({ dayOfWeek: day })),
      },
      { title: "Payroll", items: data.payroll },
    ];
    try {
      await printHrReport(
        "My HR Dashboard",
        sections,
        fullName,
        session?.empId || "",
      );
    } catch (error) {
      setPrintError(
        error instanceof Error
          ? error.message
          : "Could not print My HR report.",
      );
    } finally {
      setPrinting(false);
    }
  }

  // Punch actions
  async function startPunch(direction: "IN" | "OUT") {
    setPunchDirection(direction);
    setPunchNotice("");
    setPunchError("");
    setPhotoBase64("");
    setPhotoUri("");
    setPunchModalVisible(true);
    setGpsLoading(true);
    setGpsError("");

    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setGpsError("Location permission denied. Please allow GPS to punch.");
        setGpsLoading(false);
        return;
      }
      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setCoords({
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
      });
      try {
        const [addr] = await Location.reverseGeocodeAsync({
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
        });
        if (addr) {
          const parts = [addr.name, addr.street, addr.city, addr.region].filter(
            Boolean,
          );
          setLocationAddress(
            parts.join(", ") ||
              `${loc.coords.latitude.toFixed(4)}, ${loc.coords.longitude.toFixed(4)}`,
          );
        } else {
          setLocationAddress(
            `${loc.coords.latitude.toFixed(4)}, ${loc.coords.longitude.toFixed(4)}`,
          );
        }
      } catch {
        setLocationAddress(
          `${loc.coords.latitude.toFixed(4)}, ${loc.coords.longitude.toFixed(4)}`,
        );
      }
    } catch (e) {
      setGpsError(
        e instanceof Error ? e.message : "Could not determine GPS location.",
      );
    } finally {
      setGpsLoading(false);
    }
  }

  async function captureSelfie() {
    if (!cameraRef.current) return;
    try {
      const pic = await cameraRef.current.takePictureAsync({
        quality: 0.5,
        base64: true,
      });
      if (pic) {
        setPhotoUri(pic.uri);
        setPhotoBase64(pic.base64 || "");
      }
    } catch (e) {
      setPunchError(
        "Could not take photo: " +
          (e instanceof Error ? e.message : "Camera error"),
      );
    }
  }

  function handleConfirmPunch() {
    if (!photoBase64) {
      setPunchError(
        "Selfie is required for attendance verification. Please take a photo first.",
      );
      return;
    }
    if (!isRemote && !coords) {
      setPunchError(
        "Location is required for an office punch. Please allow GPS or choose remote punch.",
      );
      return;
    }
    swal.confirm({
      title: `Confirm Punch ${punchDirection}?`,
      text: `Are you sure you want to record your attendance punch ${punchDirection} now?`,
      confirmButtonText: `Yes, Punch ${punchDirection}`,
      cancelButtonText: "Cancel",
      onConfirm: async () => {
        setPunchSubmitting(true);
        setPunchError("");
        setPunchNotice("");
        try {
          const res = await submitPunch({
            direction: punchDirection,
            latitude: coords?.latitude,
            longitude: coords?.longitude,
            locationAddress,
            faceImageBase64: photoBase64,
            isRemotePunch: isRemote,
          });
          const resData = record(res);
          const msg =
            text(resData, "message") ||
            (punchDirection === "IN"
              ? "Punched IN successfully!"
              : "Punched OUT successfully!");
          setPunchNotice(msg);
          swal.success(`Punch ${punchDirection} Successful`, msg);
          setTimeout(() => {
            setPunchModalVisible(false);
            resource.reload();
          }, 1500);
        } catch (e) {
          const errMsg = e instanceof Error ? e.message : "Punch failed. Please retry.";
          setPunchError(errMsg);
          swal.error("Punch Failed", errMsg);
        } finally {
          setPunchSubmitting(false);
        }
      },
    });
  }

  // Leave apply actions
  function handleApplyLeave() {
    if (!leaveFrom || !leaveTo) {
      setLeaveApplyError("Please select both from and to dates.");
      swal.warning("Dates Required", "Please select both from and to dates.");
      return;
    }
    swal.confirm({
      title: "Submit Leave Application?",
      text: `Are you sure you want to apply for ${leaveTypeCode || "leave"} from ${leaveFrom} to ${leaveTo}?`,
      confirmButtonText: "Yes, Apply",
      cancelButtonText: "Cancel",
      onConfirm: async () => {
        setLeaveSubmitting(true);
        setLeaveApplyError("");
        setLeaveNotice("");
        try {
          await submitLeaveApplication({
            leaveNameId: leaveTypeId || undefined,
            fromDate: leaveFrom,
            toDate: leaveTo,
            halfDay: leaveHalfDay,
            halfDayType: leaveHalfDay ? leaveHalfDayType : undefined,
            reason: leaveReason,
            contactDetails: leaveContact,
          });
          setLeaveNotice("Leave application submitted successfully!");
          swal.success("Leave Applied", "Your leave application has been submitted.");
          setTimeout(() => {
            setLeaveModalVisible(false);
            setLeaveReason("");
            setLeaveContact("");
            resource.reload();
          }, 1500);
        } catch (e) {
          const errMsg = e instanceof Error ? e.message : "Failed to apply leave.";
          setLeaveApplyError(errMsg);
          swal.error("Application Failed", errMsg);
        } finally {
          setLeaveSubmitting(false);
        }
      },
    });
  }

  function openLeaveModal() {
    const firstLeave = data.balance[0];
    const id = Number(text(firstLeave, "leaveNameId", "leaveTypeId", "id"));
    if (Number.isFinite(id) && id > 0) setLeaveTypeId(id);
    setLeaveTypeCode(text(firstLeave, "leaveCode", "leaveTypeCode", "code"));
    setLeaveModalVisible(true);
  }

  const isPunchedIn = todayPunch.punchedIn;
  const isPunchedOut = todayPunch.punchedOut;
  const punchStatusColor = isPunchedOut
    ? c.muted
    : isPunchedIn
      ? c.accent
      : c.error;

  return (
    <Screen bottomInset={false}>
      <Stack.Screen options={{ title: "My HR" }} />
      <Heading title={greeting + ", " + fullName} eyebrow="MY HR & ESS" />

      {/* Staff Identity Card */}
      <View style={s.identityBanner}>
        <IconBadge name="person-circle-outline" tone="teal" size={46} />
        <View style={{ flex: 1 }}>
          <Text style={s.bannerTitle}>{fullName}</Text>
          <Text style={s.bannerText}>
            {value(
              profile,
              "designationName",
              "jobTitle",
              "jobtitle",
              "designation",
              "role",
            )}{" "}
            | {value(profile, "departmentName", "department", "branchName")}
          </Text>
          <Text style={s.bannerText}>
            Emp ID:{" "}
            {session?.empId || value(profile, "empId", "employeeId", "code")}
          </Text>
        </View>
      </View>

      {/* TODAY'S ATTENDANCE & PUNCH CARD */}
      <SectionTitle
        title="Today's Attendance"
        action="Punch history"
        onAction={() => openSection("attendance")}
      />
      <Card>
        <View style={s.punchHeader}>
          <View style={{ flex: 1 }}>
            <Text style={s.punchDateTitle}>Today: {today}</Text>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                marginTop: 4,
              }}
            >
              <View
                style={[s.statusDot, { backgroundColor: punchStatusColor }]}
              />
              <Text style={[s.punchStatusText, { color: punchStatusColor }]}>
                {isPunchedOut
                  ? "Shift Completed"
                  : isPunchedIn
                    ? "Currently Punched IN"
                    : "Not Punched Today"}
              </Text>
            </View>
          </View>
          <View
            style={[
              s.statusPill,
              { backgroundColor: isPunchedIn ? c.tealSoft : c.soft },
            ]}
          >
            <Ionicons
              name={isPunchedIn ? "checkmark-circle" : "time-outline"}
              size={16}
              color={isPunchedIn ? c.accent : c.muted}
            />
            <Text
              style={[
                s.statusPillText,
                { color: isPunchedIn ? c.accent : c.ink },
              ]}
            >
              {todayPunch.status || (isPunchedIn ? "PRESENT" : "ABSENT")}
            </Text>
          </View>
        </View>

        <View style={s.punchTimesGrid}>
          <View style={s.punchTimeCell}>
            <Text style={s.punchTimeLabel}>Check-In</Text>
            <Text style={s.punchTimeVal}>{todayPunch.inTime || "--:--"}</Text>
          </View>
          <View style={s.punchDivider} />
          <View style={s.punchTimeCell}>
            <Text style={s.punchTimeLabel}>Check-Out</Text>
            <Text style={s.punchTimeVal}>{todayPunch.outTime || "--:--"}</Text>
          </View>
          <View style={s.punchDivider} />
          <View style={s.punchTimeCell}>
            <Text style={s.punchTimeLabel}>Working Hours</Text>
            <Text style={s.punchTimeVal}>
              {todayPunch.totalWorkingHours || "00:00"}
            </Text>
          </View>
        </View>

        <View style={s.punchActionRow}>
          <TouchableOpacity
            style={[
              s.punchActionButton,
              { backgroundColor: c.accent },
              isPunchedIn && !isPunchedOut && { opacity: 0.6 },
            ]}
            onPress={() => startPunch("IN")}
          >
            <Ionicons name="enter-outline" size={20} color="#fff" />
            <Text style={s.punchActionBtnText}>
              {isPunchedIn ? "Punch IN Again" : "Check IN"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              s.punchActionButton,
              { backgroundColor: c.primary },
              !isPunchedIn && { opacity: 0.5 },
            ]}
            disabled={!isPunchedIn}
            onPress={() => startPunch("OUT")}
          >
            <Ionicons name="exit-outline" size={20} color="#fff" />
            <Text style={s.punchActionBtnText}>Check OUT</Text>
          </TouchableOpacity>
        </View>
      </Card>

      <ErrorNotice
        message={resource.error || data.errors.slice(0, 2).join(" ")}
      />
      {resource.loading ? <Loading /> : null}
      <Button
        title="Refresh dashboard"
        secondary
        busy={resource.loading}
        onPress={resource.reload}
        icon="refresh-outline"
      />
      <Button
        title="Print My HR report"
        secondary
        busy={printing}
        disabled={resource.loading || printing}
        onPress={() => {
          void printDashboard();
        }}
        icon="print-outline"
      />
      <ErrorNotice message={printError} />

      {/* At A Glance Metrics: only fields supplied by Staff ESS APIs. */}
      <SectionTitle title="At a glance" />
      <Card>
        <View style={s.metricsRow}>
          <Metric
            icon="checkmark-circle-outline"
            label="Today's status"
            value={
              todayPunch.status ||
              (todayPunch.punchedIn ? "PRESENT" : "NOT PUNCHED")
            }
            tone="teal"
          />
          <Metric
            icon="calendar-outline"
            label="Leave balance"
            value={numberValue(
              balance,
              "remainingBalance",
              "available",
              "availableLeaves",
              "balance",
            )}
            tone="amber"
          />
          <Metric
            icon="wallet-outline"
            label="Net salary"
            value={value(
              payroll,
              "netSalary",
              "net_salary",
              "netPay",
              "netpay",
            )}
          />
        </View>
      </Card>

      {/* Quick Access Grid */}
      <SectionTitle title="Quick access" />
      <Card>
        <DashboardModule item={hrSections[1]} />
        <DashboardModule item={hrSections[3]} />
        <DashboardModule item={hrSections[2]} />
        <DashboardModule item={hrSections[6]} />
      </Card>

      {/* Today's attendance details */}
      <SectionTitle
        title="Today's attendance"
        action="View details"
        onAction={() => openSection("attendance")}
      />
      <Card>
        <View style={s.snapshotGrid}>
          <Snapshot label="Status" value={todayPunch.status || "NOT PUNCHED"} />
          <Snapshot label="Check-in" value={todayPunch.inTime || "--:--"} />
          <Snapshot label="Check-out" value={todayPunch.outTime || "--:--"} />
          <Snapshot
            label="Working hours"
            value={todayPunch.totalWorkingHours || "0h 0m"}
          />
        </View>
      </Card>

      {/* Leave Balance & Apply Leave */}
      <SectionTitle
        title="Leave balance"
        action="+ Apply leave"
        onAction={openLeaveModal}
      />
      {data.balance.length ? (
        <Card>
          {data.balance.slice(0, 4).map((item, index) => (
            <View
              key={
                String(index) + value(item, "leaveType", "leaveName", "name")
              }
              style={s.balanceRow}
            >
              <View style={{ flex: 1 }}>
                <Text style={s.rowTitle}>
                  {value(item, "leaveName", "leaveType", "name")}
                </Text>
                <Text style={s.rowHint}>
                  {value(
                    item,
                    "totalUtilized",
                    "used",
                    "usedLeaves",
                    "availed",
                  )}{" "}
                  used /{" "}
                  {value(
                    item,
                    "totalCredited",
                    "totalEntitled",
                    "entitled",
                    "total",
                  )}{" "}
                  total
                </Text>
              </View>
              <Text style={s.balanceValue}>
                {value(
                  item,
                  "remainingBalance",
                  "available",
                  "availableLeaves",
                  "balance",
                )}
              </Text>
            </View>
          ))}
          <TouchableOpacity
            style={s.applyLeaveQuickBtn}
            onPress={openLeaveModal}
          >
            <Ionicons name="add-circle-outline" size={18} color={c.primary} />
            <Text style={s.applyLeaveQuickText}>Apply for Leave</Text>
          </TouchableOpacity>
        </Card>
      ) : (
        <Empty
          title="No leave balance"
          description="Leave entitlement will appear here when HR publishes it."
          icon="leaf-outline"
        />
      )}

      {/* Leave Requests */}
      <SectionTitle
        title="Leave requests"
        action="View all"
        onAction={() => openSection("leaves")}
      />
      <Card>
        {data.leaves.length ? (
          <View style={s.nextShift}>
            <IconBadge name="calendar-outline" tone="indigo" size={48} />
            <View style={{ flex: 1 }}>
              <Text style={s.rowTitle}>
                {value(leaveRequest, "leaveType", "leaveName", "name", "type")}
              </Text>
              <Text style={s.rowHint}>
                {value(
                  leaveRequest,
                  "fromDate",
                  "startDate",
                  "applicationDate",
                )}{" "}
                to {value(leaveRequest, "toDate", "endDate")}
              </Text>
              <Text
                style={[
                  s.rowHint,
                  { fontFamily: fonts.semibold, color: c.accent },
                ]}
              >
                {value(
                  leaveRequest,
                  "status",
                  "requestStatus",
                  "approvalStatus",
                )}
              </Text>
            </View>
          </View>
        ) : (
          <Muted>
            No leave requests were returned for the current employee.
          </Muted>
        )}
      </Card>

      {/* Next Shift */}
      <SectionTitle
        title="Next shift"
        action="Open roster"
        onAction={() => openSection("shifts")}
      />
      <Card>
        {data.shifts.length ? (
          <View style={s.nextShift}>
            <IconBadge name="time-outline" tone="teal" size={48} />
            <View style={{ flex: 1 }}>
              <Text style={s.rowTitle}>
                {value(shift, "shiftName", "shift", "shiftType", "name")}
              </Text>
              <Text style={s.rowHint}>
                {value(shift, "date", "shiftDate", "rosterDate", "fromDate")}
              </Text>
              <Text style={s.rowHint}>
                {value(shift, "startTime", "fromTime", "inTime")} to{" "}
                {value(shift, "endTime", "toTime", "outTime")}
              </Text>
            </View>
          </View>
        ) : (
          <Muted>No upcoming shift was returned for the next seven days.</Muted>
        )}
      </Card>

      {/* Upcoming Holiday */}
      <SectionTitle
        title="Upcoming holiday"
        action="View calendar"
        onAction={() => openSection("holidays")}
      />
      <Card>
        {data.holidays.length ? (
          <View style={s.nextShift}>
            <IconBadge name="sunny-outline" tone="amber" size={48} />
            <View style={{ flex: 1 }}>
              <Text style={s.rowTitle}>
                {value(
                  holiday,
                  "holidayName",
                  "holiday_name",
                  "name",
                  "description",
                )}
              </Text>
              <Text style={s.rowHint}>
                {value(holiday, "holidayDate", "date", "fromDate")}
              </Text>
            </View>
          </View>
        ) : (
          <Muted>No upcoming holiday was returned.</Muted>
        )}
      </Card>

      {/* All Modules */}
      <SectionTitle title="All My HR modules" />
      <Card>
        {hrSections.map((item) => (
          <DashboardModule key={item[0]} item={item} />
        ))}
      </Card>
      <Muted>
        Employee: {session?.empId || "Resolving from HR profile"} | User:{" "}
        {session?.userId || "?"}
      </Muted>

      {/* ============================================================== */}
      {/* PUNCH MODAL (LOCATION + FACE AUTHENTICATION)                  */}
      {/* ============================================================== */}
      <Modal
        visible={punchModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setPunchModalVisible(false)}
      >
        <View style={s.modalOverlay}>
          <View style={s.modalContainer}>
            <View style={s.modalHeader}>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
              >
                <IconBadge
                  name={
                    punchDirection === "IN" ? "enter-outline" : "exit-outline"
                  }
                  tone={punchDirection === "IN" ? "teal" : "indigo"}
                  size={36}
                />
                <Text style={s.modalTitle}>
                  {punchDirection === "IN"
                    ? "Attendance Check-IN"
                    : "Attendance Check-OUT"}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setPunchModalVisible(false)}>
                <Ionicons
                  name="close-circle-outline"
                  size={28}
                  color={c.muted}
                />
              </TouchableOpacity>
            </View>

            {/* GPS Location Section */}
            <View style={s.modalSection}>
              <Text style={s.modalSubheading}>1. Location Validation</Text>
              {gpsLoading ? (
                <View style={s.gpsStatusRow}>
                  <ActivityIndicator size="small" color={c.primary} />
                  <Text style={s.gpsText}>
                    Fetching live GPS coordinates...
                  </Text>
                </View>
              ) : coords ? (
                <View style={s.gpsSuccessBox}>
                  <Ionicons name="location" size={18} color={c.accent} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.gpsText} numberOfLines={2}>
                      {locationAddress ||
                        `Lat: ${coords.latitude.toFixed(5)}, Lon: ${coords.longitude.toFixed(5)}`}
                    </Text>
                    <Text style={s.gpsCoordSub}>
                      Coordinates: {coords.latitude.toFixed(5)},{" "}
                      {coords.longitude.toFixed(5)}
                    </Text>
                  </View>
                </View>
              ) : (
                <Text
                  style={{
                    color: c.error,
                    fontFamily: fonts.regular,
                    fontSize: 12,
                  }}
                >
                  {gpsError || "GPS not available."}
                </Text>
              )}
            </View>

            {/* Face Authentication / Selfie Section */}
            <View style={s.modalSection}>
              <Text style={s.modalSubheading}>
                2. Face Authentication (Selfie)
              </Text>
              {photoUri ? (
                <View style={s.photoPreviewWrap}>
                  <Image source={{ uri: photoUri }} style={s.selfiePreview} />
                  <TouchableOpacity
                    style={s.retakeBtn}
                    onPress={() => {
                      setPhotoUri("");
                      setPhotoBase64("");
                    }}
                  >
                    <Ionicons
                      name="camera-reverse-outline"
                      size={16}
                      color="#fff"
                    />
                    <Text style={s.retakeBtnText}>Retake Photo</Text>
                  </TouchableOpacity>
                </View>
              ) : cameraPermission?.granted ? (
                <View style={s.cameraBox}>
                  <CameraView
                    ref={cameraRef}
                    facing="front"
                    style={s.cameraView}
                  />
                  <TouchableOpacity style={s.snapBtn} onPress={captureSelfie}>
                    <Ionicons name="camera" size={22} color="#fff" />
                    <Text style={s.snapBtnText}>Capture Face</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={s.permissionBox}>
                  <Text style={s.permissionText}>
                    Camera permission is required for face authentication.
                  </Text>
                  <Button
                    title="Grant Camera Access"
                    secondary
                    onPress={() => requestCameraPermission()}
                  />
                </View>
              )}
            </View>

            {/* Remote / Field Duty Toggle */}
            <View style={s.remoteRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.remoteTitle}>Outdoor / Remote Punch</Text>
                <Text style={s.remoteSub}>
                  Enable if working on-duty outside office
                </Text>
              </View>
              <Switch
                value={isRemote}
                onValueChange={setIsRemote}
                trackColor={{ false: "#D1D5DB", true: c.accent }}
              />
            </View>

            {punchNotice ? (
              <View style={s.successAlert}>
                <Ionicons name="checkmark-circle" size={18} color="#059669" />
                <Text style={s.successAlertText}>{punchNotice}</Text>
              </View>
            ) : null}

            {punchError ? <ErrorNotice message={punchError} /> : null}

            <Button
              title={
                punchDirection === "IN"
                  ? "Confirm Check IN"
                  : "Confirm Check OUT"
              }
              busy={punchSubmitting}
              disabled={
                punchSubmitting || !photoBase64 || (!coords && !isRemote)
              }
              onPress={handleConfirmPunch}
            />
          </View>
        </View>
      </Modal>

      {/* ============================================================== */}
      {/* LEAVE APPLY MODAL                                             */}
      {/* ============================================================== */}
      <Modal
        visible={leaveModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setLeaveModalVisible(false)}
      >
        <View style={s.modalOverlay}>
          <View style={s.modalContainer}>
            <View style={s.modalHeader}>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
              >
                <IconBadge name="calendar" tone="amber" size={36} />
                <Text style={s.modalTitle}>Apply for Leave</Text>
              </View>
              <TouchableOpacity onPress={() => setLeaveModalVisible(false)}>
                <Ionicons
                  name="close-circle-outline"
                  size={28}
                  color={c.muted}
                />
              </TouchableOpacity>
            </View>

            {/* Leave Type Select */}
            <View style={{ marginBottom: 12 }}>
              <Text style={s.fieldLabel}>Leave Type</Text>
              <View style={s.leaveTypePills}>
                {data.balance.length ? (
                  data.balance.slice(0, 6).map((item, index) => {
                    const id = Number(
                      text(item, "leaveNameId", "leaveTypeId", "id"),
                    );
                    const code =
                      text(item, "leaveCode", "leaveTypeCode", "code") ||
                      `LEAVE-${index + 1}`;
                    const label =
                      text(item, "leaveName", "leaveType", "name") || code;
                    return (
                      <TouchableOpacity
                        key={`${code}-${id || index}`}
                        style={[
                          s.typePill,
                          leaveTypeCode === code && s.typePillActive,
                        ]}
                        onPress={() => {
                          if (Number.isFinite(id) && id > 0) setLeaveTypeId(id);
                          setLeaveTypeCode(code);
                        }}
                      >
                        <Text
                          style={[
                            s.typePillText,
                            leaveTypeCode === code && s.typePillTextActive,
                          ]}
                        >
                          {label} ({code})
                        </Text>
                      </TouchableOpacity>
                    );
                  })
                ) : (
                  <Muted>No leave types are available from HR.</Muted>
                )}
              </View>
            </View>

            {/* Date Select */}
            <View style={s.dateRow}>
              <View style={{ flex: 1 }}>
                <DateField
                  label="From Date"
                  value={leaveFrom}
                  onChange={setLeaveFrom}
                />
              </View>
              <View style={{ flex: 1 }}>
                <DateField
                  label="To Date"
                  value={leaveTo}
                  onChange={setLeaveTo}
                />
              </View>
            </View>

            {/* Half Day Option */}
            <View style={s.remoteRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.remoteTitle}>Half Day</Text>
                <Text style={s.remoteSub}>Apply for half working day</Text>
              </View>
              <Switch
                value={leaveHalfDay}
                onValueChange={setLeaveHalfDay}
                trackColor={{ false: "#D1D5DB", true: c.amber }}
              />
            </View>

            {leaveHalfDay ? (
              <View style={{ flexDirection: "row", gap: 10, marginBottom: 12 }}>
                <TouchableOpacity
                  style={[
                    s.halfDayPill,
                    leaveHalfDayType === "FIRST_HALF" && s.halfDayPillActive,
                  ]}
                  onPress={() => setLeaveHalfDayType("FIRST_HALF")}
                >
                  <Text
                    style={[
                      s.halfDayText,
                      leaveHalfDayType === "FIRST_HALF" && s.halfDayTextActive,
                    ]}
                  >
                    First Half
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    s.halfDayPill,
                    leaveHalfDayType === "SECOND_HALF" && s.halfDayPillActive,
                  ]}
                  onPress={() => setLeaveHalfDayType("SECOND_HALF")}
                >
                  <Text
                    style={[
                      s.halfDayText,
                      leaveHalfDayType === "SECOND_HALF" && s.halfDayTextActive,
                    ]}
                  >
                    Second Half
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {/* Reason */}
            <Field
              label="Reason for Leave"
              value={leaveReason}
              onChangeText={setLeaveReason}
              placeholder="e.g. Family function / Medical checkup"
              multiline
            />

            {/* Emergency Contact */}
            <Field
              label="Contact Number during Leave"
              value={leaveContact}
              onChangeText={setLeaveContact}
              placeholder="Optional phone number"
              keyboardType="phone-pad"
            />

            {leaveNotice ? (
              <View style={s.successAlert}>
                <Ionicons name="checkmark-circle" size={18} color="#059669" />
                <Text style={s.successAlertText}>{leaveNotice}</Text>
              </View>
            ) : null}

            {leaveApplyError ? <ErrorNotice message={leaveApplyError} /> : null}

            <Button
              title="Submit Leave Request"
              busy={leaveSubmitting}
              disabled={leaveSubmitting || !leaveTypeId || !leaveReason.trim()}
              onPress={handleApplyLeave}
            />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function Snapshot({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.snapshot}>
      <Text style={s.snapshotValue}>{value}</Text>
      <Text style={s.snapshotLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  topRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  filterTitle: {
    color: c.ink,
    fontFamily: fonts.semibold,
    fontSize: 14,
    marginBottom: 4,
  },
  filterHint: {
    color: c.muted,
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 17,
    marginBottom: 10,
  },
  dateRow: { flexDirection: "row", gap: 10 },
  eyebrow: {
    color: c.accent,
    fontFamily: fonts.semibold,
    fontSize: 10,
    letterSpacing: 1.7,
    marginBottom: 8,
  },
  identityBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: c.tealSoft,
    borderRadius: 22,
    padding: 18,
    marginBottom: 18,
    ...elevation,
  },
  bannerTitle: {
    color: c.accent,
    fontFamily: fonts.semibold,
    fontSize: 14,
    marginBottom: 5,
  },
  bannerText: {
    color: "#497B80",
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 18,
  },
  sectionTitle: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 18,
    marginBottom: 10,
  },
  sectionHeading: { color: c.ink, fontFamily: fonts.semibold, fontSize: 17 },
  action: { color: c.primary, fontFamily: fonts.semibold, fontSize: 12 },
  metricsRow: { flexDirection: "row", gap: 8 },
  metric: { flex: 1, alignItems: "center", minWidth: 0 },
  metricValue: {
    color: c.ink,
    fontFamily: fonts.bold,
    fontSize: 16,
    marginTop: 8,
    maxWidth: "100%",
  },
  metricLabel: {
    color: c.muted,
    fontFamily: fonts.regular,
    fontSize: 10,
    marginTop: 2,
    textAlign: "center",
  },
  snapshotGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  snapshot: {
    width: "47%",
    backgroundColor: c.soft,
    borderRadius: 14,
    padding: 13,
  },
  snapshotValue: { color: c.primary, fontFamily: fonts.bold, fontSize: 19 },
  snapshotLabel: {
    color: c.muted,
    fontFamily: fonts.regular,
    fontSize: 10,
    marginTop: 3,
  },
  balanceRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  rowTitle: { color: c.ink, fontFamily: fonts.semibold, fontSize: 13 },
  rowHint: {
    color: c.muted,
    fontFamily: fonts.regular,
    fontSize: 11,
    marginTop: 3,
  },
  balanceValue: { color: c.primary, fontFamily: fonts.bold, fontSize: 18 },
  nextShift: { flexDirection: "row", alignItems: "center", gap: 14 },
  applyLeaveQuickBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    marginTop: 8,
  },
  applyLeaveQuickText: {
    color: c.primary,
    fontFamily: fonts.semibold,
    fontSize: 13,
  },

  // Punch card styles
  punchHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  punchDateTitle: { color: c.ink, fontFamily: fonts.bold, fontSize: 14 },
  punchStatusText: { fontFamily: fonts.semibold, fontSize: 12 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  statusPillText: { fontFamily: fonts.bold, fontSize: 11 },
  punchTimesGrid: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    backgroundColor: c.soft,
    borderRadius: 14,
    paddingVertical: 12,
    marginBottom: 14,
  },
  punchTimeCell: { alignItems: "center", flex: 1 },
  punchTimeLabel: { color: c.muted, fontFamily: fonts.regular, fontSize: 10 },
  punchTimeVal: {
    color: c.ink,
    fontFamily: fonts.bold,
    fontSize: 15,
    marginTop: 3,
  },
  punchDivider: { width: 1, height: 26, backgroundColor: c.line },
  punchActionRow: { flexDirection: "row", gap: 10 },
  punchActionButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    borderRadius: 14,
  },
  punchActionBtnText: { color: "#fff", fontFamily: fonts.bold, fontSize: 13 },

  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  modalContainer: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: "90%",
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
    paddingBottom: 12,
  },
  modalTitle: { color: c.ink, fontFamily: fonts.bold, fontSize: 16 },
  modalSection: { marginBottom: 14 },
  modalSubheading: {
    color: c.ink,
    fontFamily: fonts.semibold,
    fontSize: 13,
    marginBottom: 8,
  },
  gpsStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
  },
  gpsSuccessBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: c.tealSoft,
    padding: 10,
    borderRadius: 10,
  },
  gpsText: { color: c.ink, fontFamily: fonts.medium, fontSize: 12 },
  gpsCoordSub: {
    color: c.muted,
    fontFamily: fonts.regular,
    fontSize: 10,
    marginTop: 2,
  },
  cameraBox: {
    height: 180,
    borderRadius: 14,
    overflow: "hidden",
    position: "relative",
    backgroundColor: "#000",
  },
  cameraView: { flex: 1 },
  snapBtn: {
    position: "absolute",
    bottom: 10,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: c.accent,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  snapBtnText: { color: "#fff", fontFamily: fonts.bold, fontSize: 12 },
  photoPreviewWrap: {
    alignItems: "center",
    gap: 10,
    padding: 8,
    backgroundColor: c.soft,
    borderRadius: 14,
  },
  selfiePreview: { width: 140, height: 140, borderRadius: 70 },
  retakeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: c.ink,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  retakeBtnText: { color: "#fff", fontFamily: fonts.medium, fontSize: 11 },
  permissionBox: {
    padding: 12,
    backgroundColor: c.soft,
    borderRadius: 12,
    alignItems: "center",
  },
  permissionText: {
    color: c.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
    textAlign: "center",
    marginBottom: 8,
  },
  remoteRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
    marginBottom: 10,
  },
  remoteTitle: { color: c.ink, fontFamily: fonts.semibold, fontSize: 13 },
  remoteSub: { color: c.muted, fontFamily: fonts.regular, fontSize: 11 },
  successAlert: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#D1FAE5",
    padding: 10,
    borderRadius: 10,
    marginBottom: 10,
  },
  successAlertText: {
    color: "#065F46",
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  fieldLabel: {
    color: c.ink,
    fontFamily: fonts.semibold,
    fontSize: 12,
    marginBottom: 6,
  },
  leaveTypePills: { flexDirection: "row", gap: 8 },
  typePill: {
    flex: 1,
    paddingVertical: 8,
    alignItems: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: "#fff",
  },
  typePillActive: { borderColor: c.primary, backgroundColor: c.soft },
  typePillText: { color: c.muted, fontFamily: fonts.medium, fontSize: 11 },
  typePillTextActive: { color: c.primary, fontFamily: fonts.bold },
  halfDayPill: {
    flex: 1,
    paddingVertical: 8,
    alignItems: "center",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: c.line,
  },
  halfDayPillActive: { borderColor: c.amber, backgroundColor: c.amberSoft },
  halfDayText: { color: c.muted, fontFamily: fonts.medium, fontSize: 11 },
  halfDayTextActive: { color: c.amber, fontFamily: fonts.bold },
});
