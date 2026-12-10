import { hosts } from "./api";

export const opdPaths = {
  // OPD Appointment & Queue
  OPDDASHBOARDLIST: "/smartcaremain/opd/appointment/dashboardlist",
  BOOKOPDAPPOINTMENT: "/smartcaremain/opd/appointment/book",
  OPDMODIFYAPPOINTMENT: "/smartcaremain/opd/appointment/modify",
  OPDRECORDACTIVITYLOG: "/smartcaremain/opd/appointment/recordactivitylog",
  APPOINTMENTPREVIEW: "/smartcaremain/opd/appointment/preview",
  OPDCOUNTBYPATIENT: "/smartcaremain/opd/appointment/countbypatient/",
  OPDFOLLOWUPLIST: "/smartcaremain/followup/getAll",
  GETOPDSLOTQUEUE: "/master/opdSlotQueue/getAll",
  SAVEOPDSLOTQUEUE: "/master/opdSlotQueue/save",
  PATIENTTREATMENTEPISODELIST: "/smartcaremain/treatmentepisode/getList",
  BOOKOPDAPPOINMENTWITHPAYMENT: "/billing/payment/opdappointment",
  NEWBOOKOPDAPPOINMENTWITHPAYMENT: "/billing/payment/againstopd",
  SAVERECORDPAYMENT: "/billing/payment/savedetailsforreport",

  // Patient Info & Search
  MAINPATIENTLIST: "/smartcaremain/patient/fetchlist",
  PATIENTINFO: "/smartcaremain/patient/information/",
  CHECKPATIENTBYMOBILE: "/smartcaremain/patient/findbymobile/",

  // OPD Vitals
  PATIENTVITALS: "/smartcaremain/opd/appointment/fetch/vitals/",
  SAVEPATIENTVITALS: "/smartcaremain/opd/appointment/save/vitals",
  PATIENTVITALSLIST: "/smartcaremain/patient/vitallist/",
  PATIENTVITALSHISTORY: "/smartcaremain/patient/vitaldatahistory",
  EDITPATIENTINFO: "/smartcaremain/patient/getPatientInfoForUpdate",
  UPDATEPATIENT: "/smartcaremain/patient/updatePatientInformation",
  IPDPATIENTADMITCHECK: "/ipd/patient/isallreadyadmited/",

  // Doctors & Masters
  PRACTITIONERLIST: "/smartcaremain/practitionerlist",
  PRACTITIONERLISTWITHDIARY: "/smartcaremain/practitioner/withdiary",
  DEPARTMENTLOCATION: "/billing/charges/location/list",
  SPECIALIZATIONLIST: "/smartcaremain/clinic/specializationlist",
  GETOPDCHARGES: "/master/charge/getOpdCharges",
  LASTOPDDETAILS: "/billing/statement/patientinfoandlastopddetails/",

  // Doctor diary and live availability
  SETPRACTIONERDIARY: "/smartcaremain/clinic/savepractitionerdiary",
  GETPRACTITIONERDIARYDETAILS: "/smartcaremain/clinic/getpractitionerdiarydetails",

  // Follow-up and complete consultation
  BOOKFOLLOWUPAPPOINTMENT: "/smartcaremain/opd/appointment/bookfollowupForclinicalnotes",
  SAVECLINICALNOTES: "/smartcaremain/clinicalnotes/save",
  SAVEALLERGIES: "/smartcaremain/emr/allergy/save",
  PATIENTALLERGIESLIST: "/smartcaremain/emr/allergy/getAll/",
  SAVEPRESCRIPTIONRECORD: "/smartcaremain/priscription/save",
  MEDICINENAMELIST: "/smartcaremain/priscriptionmaster/medicinelist",
  NEWSAVEINVESTIGATION: "/smartcaremain/investigation/savetestrequest",
  INVESTIGATIONTYPELIST: "/smartcaremain/investigation/master/testtypelist/",
  INVESTIGATIONNEWPARAMETERLIST: "/smartcaremain/investigation/master/parameterlist",

  // OPD charges (the user explicitly requested OPD charges; IPD billing stays excluded)
  CHARGETYPELIST: "/billing/charges/chargetype/list",
  DETAILEDCHARGENAMELIST: "/billing/charges/master-detail-list",
  NEWCREATECHARGE: "/billing/charges/createnew",

  // Session Modal Actions (Notes, Docs, Packages, Account)
  GETBYIPDNOTES: "/master/ipd/notes/get/by/",
  IPDNOTESSAVE: "/master/ipd/notes/save",
  UPLOADPATIENTDOCUMENT: "/smartcaremain/patient/uploadDocuments",
  PACKAGELISTIPD: "/billing/packagemaster/parentlist/",
  APPLYPACKAGE: "/billing/patientpackage/apply",
  PATIENTVIEWACCOUNT: "/billing/statement/newview",
} as const;

export type OpdEndpointKey = keyof typeof opdPaths;

export function opdUrl(key: OpdEndpointKey, suffix = ""): string {
  const path = opdPaths[key];
  if (!path) throw new Error("Unknown OPD endpoint: " + String(key));
  return hosts.main + path + suffix;
}
