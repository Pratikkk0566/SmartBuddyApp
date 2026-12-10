import {
  request,
  getSessionGeneration,
  assertSessionGeneration,
} from "../core/client";
import { ipdUrl } from "../config/ipd-api";
import { text, type RecordData } from "../core/contracts";
import { observationContext } from "../features/clinical/model";
import { numericId, optionRow, scopedRows, ipdWrite } from "./ipd";
import { loadIpdSettings, requireIpdPermission } from "./ipd-admission";
export async function loadAutoCareDiagnoses(patient: RecordData) {
  const ctx = observationContext(patient);
  return scopedRows(
    await request(ipdUrl("AUTOCAREDIAGNOSISLIST", ctx.admissionId), {
      patientId: ctx.patientId,
    }),
    patient,
  );
}
export async function loadAutoCareProblems(
  patient: RecordData,
  diagnosisId: string,
) {
  const ctx = observationContext(patient);
  numericId(diagnosisId, "diagnosis");
  return scopedRows(
    await request(
      ipdUrl("DIAGNOSISPROBLEMLIST", encodeURIComponent(diagnosisId)),
      { patientId: ctx.patientId },
    ),
    patient,
  );
}
export async function loadAutoCareDetails(
  patient: RecordData,
  problemChoiceIds: string[],
) {
  if (!problemChoiceIds.length) return [];
  const ctx = observationContext(patient),
    ids = [...new Set(problemChoiceIds)].map((id) =>
      numericId(id, "problem selection"),
    );
  return scopedRows(
    await request(ipdUrl("PROBLEMDETAILS", "0/" + ids.join(",")), {
      patientId: ctx.patientId,
    }),
    patient,
  );
}
export async function saveAutoCare(
  patient: RecordData,
  diagnosisId: string,
  problemChoiceIds: string[],
) {
  const generation = getSessionGeneration(),
    ctx = observationContext(patient),
    settings = await loadIpdSettings();
  requireIpdPermission(settings.access, "ipd_autocare_sclyte");
  optionRow(await loadAutoCareDiagnoses(patient), diagnosisId, "diagnosis");
  if (!problemChoiceIds.length)
    throw new Error("Select at least one Auto Care problem.");
  const masters = await loadAutoCareProblems(patient, diagnosisId),
    problems = [...new Set(problemChoiceIds)].map((id) =>
      optionRow(masters, id, "Auto Care problem"),
    );
  const ids = problems.map((row) =>
    numericId(text(row, "problem_id"), "source problem"),
  );
  if (new Set(ids).size !== ids.length)
    throw new Error(
      "The server returned duplicate Auto Care problem IDs. Refresh before saving.",
    );
  const details = await loadAutoCareDetails(patient, problemChoiceIds);
  if (
    !details.length ||
    ids.some((id) => !details.some((row) => Number(row.problem_id) === id))
  )
    throw new Error(
      "Intervention details were not returned for every selected problem. Refresh before saving.",
    );
  assertSessionGeneration(generation);
  return ipdWrite(
    "AUTOCAREEMRINSERT",
    patient,
    {
      ipdid: ctx.admissionId,
      patientid: ctx.patientId,
      diagnosisid: numericId(diagnosisId, "diagnosis"),
      problemids: ids.join(","),
    },
    "",
    "POST",
    undefined,
    true,
  );
}
