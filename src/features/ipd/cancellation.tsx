import React, { useState } from "react";
import { router } from "expo-router";
import { Card, Label, Button } from "../../components/ui";
import type { RecordData } from "../../core/contracts";
import { cancelAdmission } from "../../services/ipd-admission";
import { IpdFormFields } from "./form";
import { useIpdAction, field } from "./panel-kit";
export function AdmissionCancellation({
  patient,
  onUpdated,
}: {
  patient: RecordData;
  onUpdated: () => Promise<void>;
}) {
  const [v, setV] = useState<Record<string, string>>({}),
    action = useIpdAction(patient || undefined);
  return (
    <Card>
      <Label>Cancel admission</Label>
      <IpdFormFields
        id="cancel-admission"
        title="Admission cancellation"
        fields={[field("reason", "Cancellation reason")]}
        values={v}
        onChange={setV}
        disabled={action.busy}
      />
      <Button
        title="Review admission cancellation"
        secondary
        onPress={() =>
          action.prompt(
            "Cancel selected admission",
            v,
            () => cancelAdmission(patient, v.reason || ""),
            () => router.replace("/(tabs)/ipd"),
          )
        }
      />
      {action.feedback}
    </Card>
  );
}
