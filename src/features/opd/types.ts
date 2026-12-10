import type { RecordData } from "../../core/contracts";

export interface OpdPatientInfo {
  patientId: string;
  uhid: string;
  name: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  age: string;
  gender: string;
  contactNumber: string;
  address: string;
  bloodGroup?: string;
  whoPay?: string;
  thirdPartyCompanyName?: string;
  thirdPartyId?: number | string;
  campId?: number | string;
  email?: string;
  raw: RecordData;
}

export interface OpdAppointmentSlot {
  appointmentId: string;
  patientId: string;
  patientName: string;
  uhid: string;
  gender: string;
  age: string;
  contactNumber: string;
  address: string;
  whoPay: string;
  thirdPartyCompanyName?: string;
  practitionerId: string;
  practitionerName: string;
  doctorQualification?: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  slotTime: string;
  sequenceNumber: string;
  status: OpdAppointmentStatus;
  paymentStatus: number; // 0 = unpaid, 1 = paid
  chargeName: string;
  chargeAmount: number;
  appointmentAs?: string; // In-Person, Video, etc.
  paymentDate?: string;
  raw: RecordData;
}

export type OpdAppointmentStatus =
  | "Free"
  | "Booked" // 0
  | "Arrived" // 1
  | "Being Seen" // 2
  | "Completed" // 3 (unpaid) or 4 (paid)
  | "Cancelled"
  | "DNA"
  | "Unknown";

export interface OpdLocationOption {
  id: string;
  name: string;
}

export interface OpdSpecializationOption {
  id: string;
  name: string;
}

export interface OpdInvestigationDraft {
  testId?: string | number;
  testName: string;
  typeId?: string | number;
  typeName?: string;
  priority?: "Routine" | "Urgent" | "Stat";
  indication?: string;
}

export interface OpdVitalsData {
  id?: string | number;
  dateTime?: string;
  temperature?: string; // temprature / tempr
  sysBp?: string; // sysbp
  diaBp?: string; // diabp
  pulse?: string; // pulse
  spo2?: string; // spo
  rbs?: string; // rbs / sugar
  fastingSugar?: string; // sugarfasting
  postMealSugar?: string; // sugarpostmeal
  respiratoryRate?: string; // respiratoryRate / rr
  heartRate?: string; // heartRate
  height?: string; // height in cm
  weight?: string; // weight in kg
  bmi?: string; // bmi
  raw?: RecordData;
}

export interface SaveOpdVitalsInput {
  patientId: string | number;
  appointmentId?: string | number;
  temperature?: string;
  sysBp?: string;
  diaBp?: string;
  pulse?: string;
  spo2?: string;
  rbs?: string;
  fastingSugar?: string;
  postMealSugar?: string;
  respiratoryRate?: string;
  heartRate?: string;
  height?: string;
  weight?: string;
  bmi?: string;
}

export interface OpdPatientEditInput {
  patientId: string | number;
  firstName: string;
  middleName?: string;
  lastName: string;
  mobile: string;
  gender: string;
  address: string;
  email?: string;
}

export interface OpdDoctorOption {
  id: string;
  name: string;
  specialization?: string;
  specializationId?: string;
  qualification?: string;
}

export interface BookOpdAppointmentInput {
  patientId: string | number;
  patientName: string;
  practitionerId: string | number;
  practitionerName: string;
  appointmentDate: string; // YYYY-MM-DD
  startTime?: string; // HH:MM
  endTime?: string; // HH:MM
  duration?: string;
  slotId?: number | string;
  appointmentType?: string; // 'Walk' | 'Phone' | 'Video'
  whopay?: string; // 'Self' | 'Third Party'
  chargeAmount?: string | number;
  chargeId?: string | number;
  chargeName?: string;
  isCasuality?: boolean | number;
  seenByDoctorId?: string | number;
  conditionId?: string | number;
  treatmentEpisodeId?: string | number;
  withPayment?: boolean;
  paymentMode?: string;
  payNote?: string;
  discountAmount?: number;
  discountType?: "NONE" | "PERCENT" | "AMOUNT";
  discountValue?: number;
  partPayments?: {
    paymentType: string;
    amount: number;
    payNote: string;
    chequeno?: string;
  }[];
  thirdPartyId?: number;
}


export interface OpdDiarySlot {
  slotId: string;
  startTime: string;
  endTime: string;
  duration: string;
  available: boolean;
  appointmentId?: string;
  raw: RecordData;
}

export interface OpdDiaryInput {
  practitionerId: string | number;
  practitionerName: string;
  specializationId?: string | number;
  branchId?: string | number;
  startDate: string;
  days: string[];
  startTime: string;
  endTime: string;
  duration: string;
  weeks: string | number;
}

export interface OpdFollowUpInput {
  patientId: string | number;
  practitionerId: string | number;
  appointmentId?: string | number;
  specializationId?: string | number;
  specialization?: string;
  patientName: string;
  practitionerName: string;
  payee?: string;
  thirdPartyId?: string | number;
  followUpDate: string;
}

export interface OpdChargeDraft {
  chargeId?: string | number;
  chargeName: string;
  chargeTypeId?: string | number;
  chargeType?: string;
  unitPrice: string | number;
  quantity?: string | number;
  discountPercent?: string | number;
  chargeCode?: string;
}

export interface OpdClinicalNoteInput {
  patientId: string | number;
  appointmentId?: string | number;
  practitionerId: string | number;
  departmentName?: string;
  complaints: string[];
  diagnosis: string[];
  allergies: string;
  prescription: string;
  investigations: string[];
  followUpDate?: string;
  history?: string;
  examination?: string;
  plan?: string;
}
