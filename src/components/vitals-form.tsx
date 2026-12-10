import React from "react";
import type { RecordData } from "../core/contracts";
import { ObservationForm } from "../features/clinical/observation-form";
export function VitalsForm({
  patient,
}: {
  patient: RecordData;
  onSaved?: () => void;
}) {
  return <ObservationForm patient={patient} />;
}
