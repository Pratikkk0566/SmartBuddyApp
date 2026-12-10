import { endpoints } from "../config/api";
import {
  request,
  getSession,
  getSessionGeneration,
  assertSessionGeneration,
} from "../core/client";
import { confirmedMutation } from "../core/mutations";
import { text, type RecordData } from "../core/contracts";
import {
  clinicalRows,
  measurementFields,
  observationContext,
  observationTable,
  validObservationDate,
  validObservationTime,
  type ObservationKind,
} from "../features/clinical/model";
export async function loadObservationMasters(kind: ObservationKind) {
  return clinicalRows(
    await request(endpoints.vitals + (kind === "intake" ? "/2" : "")),
  );
}
export async function loadObservationHistory(
  kind: ObservationKind,
  patient: RecordData,
  fromDate: string,
  toDate: string,
) {
  const context = observationContext(patient);
  validObservationDate(fromDate);
  validObservationDate(toDate);
  if (fromDate > toDate)
    throw new Error("The start date must be on or before the end date.");
  const result = await request(endpoints.treatmentSheet, {
    method: "POST",
    patientId: context.patientId,
    body: {
      patientId: context.patientId,
      addmissionId: context.admissionId,
      fromDate,
      toDate,
      recordType: kind === "vitals" ? 8 : 9,
    },
  });
  return observationTable(result, kind, patient);
}
export async function saveObservations(
  patient: RecordData,
  masters: RecordData[],
  values: Record<string, string>,
  date: string,
  time: string,
) {
  const generation = getSessionGeneration(),
    session = getSession(),
    context = observationContext(patient);
  if (!session?.verified) throw new Error("Please sign in again.");
  validObservationDate(date);
  validObservationTime(time);
  const validMasters = masters.filter(
    (row) =>
      Number.isSafeInteger(
        Number(text(row, "id", "vitalMasterId", "vital_master_id")),
      ) && Number(text(row, "id", "vitalMasterId", "vital_master_id")) > 0,
  );
  const fields = measurementFields(validMasters);
  const entries = fields
    .map((field) => ({
      id: field.id,
      finding: (values[field.id] || "").trim(),
    }))
    .filter((item) => item.finding !== "");
  if (!entries.length) throw new Error("Enter at least one measurement.");
  if (
    entries.some(
      (item) =>
        !/^\d+(\.\d+)?$/.test(item.finding) ||
        !Number.isFinite(Number(item.finding)),
    )
  )
    throw new Error("Enter valid numbers for measurement readings.");
  if (
    !Number.isSafeInteger(Number(session.branchId)) ||
    Number(session.branchId) <= 0
  )
    throw new Error("A valid branch is required. Please sign in again.");
  const body = entries.map((item) => ({
    patientId: context.patientId,
    addmissionId: context.admissionId,
    date,
    time,
    finding: item.finding,
    vitalMasterId: Number(item.id),
    userId: session.userId,
    branchId: Number(session.branchId),
    clinicId: session.clinicId,
  }));
  // Vitals and intake share an endpoint and the same admission-level duplicate guard.
  const result = await confirmedMutation(
    "vitals:" + context.patientId + ":" + context.admissionId,
    () =>
      request(endpoints.saveVitals, {
        method: "POST",
        patientId: context.patientId,
        body,
      }),
  );
  assertSessionGeneration(generation);
  return result;
}
