import { endpoints } from "../config/api";
import { request, getSession } from "../core/client";
import { rows } from "../core/contracts";

export interface DischargePatientItem {
  addmissionId: number | string;
  clientId: string;
  abrivationId: string; // UHID
  patientName: string;
  age: string;
  gender: string;
  payBy: string;
  wardId: number | string;
  wardName: string;
  bedId: number | string;
  bedName: string;
  practitionerId: number | string;
  practitionerName: string;
  disInitiateStatus?: number | string;
  disInitiateTime?: string;
  disFormStatus?: number | string;
  disFormTime?: string;
  disMedicineStatus?: number | string;
  disMdicineTime?: string;
  disBillStatus?: number | string;
  disBillTime?: string;
  disNursingStatus?: number | string;
  disNursingTime?: string;
  dischargeEndDate?: string;
  diffTime?: string;
  dischargeDate?: string;
  treatmentStatus?: number | string;
  tretatmneEpisodeId?: number | string;
  contact_number?: string;
  address?: string;
  conditionId?: number | string;
  whoPay?: string;
  qualification?: string;
  admissionDate?: string;
  policyNo?: string;
  policyExcess?: string;
  mlcNo?: string;
}

export interface DischargeFilters {
  fromDate: string;
  toDate: string;
  patientSearchName?: string;
  patientType?: string; // "" All, "Self", "Third Party"
  dischargeStatus?: string; // "" All, "1" Initiated, "2" Form Completed, "3" Medicine, "4" Account, "5" Nursing Advice, "6" Discharged
  practitionerId?: number | string;
  pagination?: string;
}

export interface DischargeChecklistItem {
  discharge_check_name_id_patient: string | number;
  discharge_check_name: string;
  status: number | string;
}

export interface DischargeStepItem {
  stepid: number | string;
  stepname?: string;
  status: number | string;
  discharge_checklist_name_array?: DischargeChecklistItem[];
}

/**
 * Fetch total discharge count for today
 */
export async function fetchDischargeCount(): Promise<number> {
  try {
    const res = await request(endpoints.dischargeCount, { method: "GET" });
    if (typeof res === "number") return res;
    if (res && typeof res === "object") {
      const dataVal = (res as Record<string, unknown>).data;
      if (typeof dataVal === "number") return dataVal;
      if (typeof dataVal === "string" && !isNaN(Number(dataVal))) return Number(dataVal);
      const countVal = (res as Record<string, unknown>).count;
      if (typeof countVal === "number") return countVal;
    }
    const parsed = Number(res);
    return isNaN(parsed) ? 0 : parsed;
  } catch (err) {
    console.warn("fetchDischargeCount warning:", err);
    return 0;
  }
}

/**
 * Fetch list of discharge dashboard patients with filters
 */
export async function fetchDischargeDashboard(
  filters: DischargeFilters,
): Promise<DischargePatientItem[]> {
  const body = {
    fromDate: String(filters.fromDate || ""),
    toDate: String(filters.toDate || ""),
    patientSearchName: String(filters.patientSearchName || ""),
    patientType: String(filters.patientType || ""),
    dischargeStatus: String(filters.dischargeStatus ?? "1"),
    practitionerId: filters.practitionerId ? String(filters.practitionerId) : "",
    pagination: String(filters.pagination || "0,25"),
  };

  const res = await request(endpoints.dischargeDashboard, {
    method: "POST",
    body,
  });

  if (Array.isArray(res)) return res as DischargePatientItem[];
  if (res && typeof res === "object" && Array.isArray((res as any).data)) {
    return (res as any).data as DischargePatientItem[];
  }
  return (rows(res) as unknown as DischargePatientItem[]) || [];
}

/**
 * Fetch 4-step checklist for a patient's discharge episode
 */
export async function fetchDischargeProcessList(
  dischargeEpisodeId: number | string,
): Promise<DischargeStepItem[]> {
  const url = `${endpoints.dischargeProcessList}${dischargeEpisodeId}`;
  const res = await request(url, { method: "GET" });
  if (Array.isArray(res)) return res as DischargeStepItem[];
  if (res && Array.isArray((res as any).data)) return (res as any).data as DischargeStepItem[];
  return [];
}

/**
 * Start or stop patient discharge workflow
 * flag: 1 = start discharge, 0 = stop discharge
 */
export async function toggleDischargeStartStop(params: {
  episodeId: number | string;
  flag: number;
  clientId?: string | number;
}): Promise<boolean> {
  const session = getSession();
  const userId = session?.userId ? String(session.userId) : "0";

  const res = await request(endpoints.dischargeStartStop, {
    method: "POST",
    body: {
      dischargeid: Number(params.episodeId),
      userid: userId,
      flag: params.flag,
      clientId: params.clientId || 0,
    },
  });

  return Boolean(res);
}

/**
 * Update step clearance in discharge workflow
 * process_number: 1 = Form, 2 = Medicine, 3 = Billing/Account, 4 = Nursing
 */
export async function updateStepDischargeProcess(params: {
  processNumber: number;
  episodeId: number | string;
  status?: number;
}): Promise<boolean> {
  const session = getSession();
  const userId = session?.userId ? String(session.userId) : "0";

  const res = await request(endpoints.updateStepDischargeProcess, {
    method: "POST",
    body: {
      process_number: params.processNumber,
      status: params.status ?? 1,
      userid: userId,
      dischargeid: Number(params.episodeId),
    },
  });

  return Boolean(res);
}

/**
 * Update step status via updateStatus endpoint (Medicine, Billing, Nursing)
 * step: 1 = Medicine, 2 = Billing, 3 = Nursing
 */
export async function updateDischargeStatusDirect(params: {
  step: 1 | 2 | 3;
  episodeId: number | string;
  item?: Partial<DischargePatientItem>;
}): Promise<any> {
  const session = getSession();
  const userId = session?.userId ? String(session.userId) : "0";
  const item = params.item || {};

  const body: Record<string, unknown> = {
    treatmentEpisodeId: Number(params.episodeId),
    statusUpdate: params.step,
    staus: 1,
    userId,
  };

  if (params.step === 2 && item) {
    // Billing clearance extra details
    body.patientFullName = item.patientName || "";
    body.whoPay = item.payBy || item.whoPay || "Self";
    body.clientId = item.clientId || "";
    body.practitionerId = item.practitionerId || "";
    body.addmissionId = item.addmissionId || "";
    body.admissionDate = item.admissionDate || "";
    body.dischargeDate = item.dischargeDate || "";
    body.wardId = item.wardId || "";
    body.bedId = item.bedId || "";
  }

  const res = await request(endpoints.updateDischargeStatus, {
    method: "POST",
    body,
  });

  return res;
}

/**
 * Final complete patient discharge
 */
export async function completePatientDischarge(params: {
  episodeId: number | string;
  patientId: string;
  admissionId: number | string;
  bedId: number | string;
}): Promise<boolean> {
  const session = getSession();
  const userId = session?.userId ? String(session.userId) : "0";

  const res = await request(endpoints.completeDischarge, {
    method: "POST",
    patientId: params.patientId,
    body: {
      dischargeid: Number(params.episodeId),
      patientid: params.patientId,
      addmission_id: params.admissionId,
      bedid: Number(params.bedId),
      userid: userId,
    },
  });

  return res !== 0 && Boolean(res);
}

/**
 * Re-admit patient (Cancel/Undo discharge)
 */
export async function reAdmitPatient(params: {
  wardId: number | string;
  bedId: number | string;
  admissionId: number | string;
  episodeId: number | string;
  note?: string;
}): Promise<number> {
  const res = await request(endpoints.reAdmitPatient, {
    method: "POST",
    body: {
      wardId: params.wardId,
      addmissionId: params.admissionId,
      bedId: params.bedId,
      tretatmneEpisodeId: params.episodeId,
      addmissionNote: params.note || "Readmission from discharge",
    },
  });

  return typeof res === "number" ? res : (res ? 1 : 0);
}

