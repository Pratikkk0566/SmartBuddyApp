import React from "react";
import { OpdWorkspace } from "./opd-workspace";
import type { OpdAppointmentSlot, OpdPatientInfo } from "./types";

/** Backward-compatible entry point: the patient sheet is now the full OPD workspace. */
export function OpdPatientSheet(props: {
  visible: boolean;
  patient: OpdPatientInfo | null;
  slot?: OpdAppointmentSlot | null;
  onClose: () => void;
  onStatusUpdated?: () => void;
}) {
  return <OpdWorkspace {...props} />;
}
