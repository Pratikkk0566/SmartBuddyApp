const trim = (value: string) => value.replace(/\/+$/, "");
const defaultHrHost =
  typeof window !== "undefined" && process.env.NODE_ENV !== "production"
    ? "http://localhost:9099"
    : "http://103.177.84.241:9099";
export const hosts = {
  main: trim(
    (process.env.EXPO_PUBLIC_SMARTCARE_BASE_URL || "http://103.159.239.222").replace(/:80$/, ""),
  ),
  // The active HRMS gateway exposes the new /hr/staff routes. Override this
  // with EXPO_PUBLIC_HR_BASE_URL for a deployed gateway after its CORS/route
  // configuration is verified.
  hr: trim(process.env.EXPO_PUBLIC_HR_BASE_URL || defaultHrHost),
  sam: trim(
    process.env.EXPO_PUBLIC_SAM_BASE_URL || "http://103.159.239.222:9091",
  ),
  remoteAddr: process.env.EXPO_PUBLIC_REMOTE_ADDR || "103.159.239.222",
};
export const endpoints = {
  login: hosts.main + "/security/auth/login",
  logout: hosts.main + "/security/auth/logout",
  refresh: hosts.main + "/security/auth/refresh",
  user: hosts.main + "/smartcaremain/userinformation",
  patients: hosts.main + "/ipd/patient/all",
  tasks: hosts.main + "/master/task/master/fetch",
  updateTask: hosts.main + "/master/task/master/update",
  events: hosts.main + "/master/eventmanagement/getall",
  staffDob: hosts.main + "/smartcaremain/clinic/dob",
  notes: hosts.main + "/ipd/patient/daytodaynotes/fetch",
  saveNotes: hosts.main + "/ipd/patient/daytodaynotes/save",
  vitals: hosts.main + "/ipd/common/get/vitals",
  saveVitals: hosts.main + "/ipd/common/save/timewise/vitals",
  treatmentSheet: hosts.main + "/ipd/patient/get/treatmentGivenSheet",
  password: hosts.main + "/smartcaremain/passwordupdate",
  mobileSend: hosts.main + "/master/ipd/notes/sendMobOTP",
  mobileVerify: hosts.main + "/master/ipd/notes/verifyMobOTP",
  emailSend: hosts.main + "/master/ipd/notes/sendEmailOTP",
  emailVerify: hosts.main + "/master/ipd/notes/sendEmailOTP/verifyOTP",
  // My HR uses only the staff-service endpoints below.
  staffDashboard: hosts.hr + "/hr/staff/dashboard/overview",
  staffCheckIn: hosts.hr + "/hr/staff/attendance/check-in",
  staffCheckOut: hosts.hr + "/hr/staff/attendance/check-out",
  staffTodayAttendance: hosts.hr + "/hr/staff/attendance/today-status",
  staffPunchHistory: hosts.hr + "/hr/staff/attendance/punch-history",
  staffLeaveBalance: hosts.hr + "/hr/staff/leave/balance",
  staffApplyLeave: hosts.hr + "/hr/staff/leave/apply",
  staffMyLeaves: hosts.hr + "/hr/staff/leave/my-requests",
  staffMonthlyRoster: hosts.hr + "/hr/staff/roster/monthly",
  staffHolidays: hosts.hr + "/hr/staff/roster/holidays",
  staffWeeklyOff: hosts.hr + "/hr/staff/roster/weekly-off",
  staffPayrollSlips: hosts.hr + "/hr/staff/payroll/slips",
  staffPayrollSlipDetails: hosts.hr + "/hr/staff/payroll/slip-details",
  staffProfile: hosts.hr + "/hr/staff/profile",
  // IPD Discharge endpoints
  dischargeCount: hosts.main + "/ipd/discharge/count",
  dischargeDashboard: hosts.main + "/ipd/discharge/dischargeDashboard",
  updateDischargeStatus: hosts.main + "/ipd/discharge/updateStatus",
  dischargeStartStop: hosts.main + "/ipd/discharge/startstop",
  completeDischarge: hosts.main + "/ipd/discharge/complete",
  reAdmitPatient: hosts.main + "/ipd/discharge/readmit",
  dischargeProcessList: hosts.main + "/ipd/discharge/patientchecklist/",
  updateStepDischargeProcess: hosts.main + "/ipd/discharge/update/step/process",
};
