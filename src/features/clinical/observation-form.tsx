import React, { useCallback, useRef, useState } from "react";
import {
  Button,
  Card,
  ErrorNotice,
  Label,
  Muted,
  Loading,
  Empty,
  swal,
} from "../../components/ui";
import { useResource } from "../../hooks/useResource";
import {
  loadObservationMasters,
  saveObservations,
} from "../../services/observations";
import { localDate, text, type RecordData } from "../../core/contracts";
import {
  measurementFields,
  observationContext,
  type ObservationKind,
} from "./model";
import { IpdFormFields } from "../ipd/form";
import { useIpdAction } from "../ipd/panel-kit";
import type { AssistantField } from "../ipd/assistant-model";

const webVitalKeys = new Set([
  "temperature",
  "heartRate",
  "respiratoryRate",
  "systolicBp",
  "diastolicBp",
  "rbs",
  "spo2",
]);

const webVitalLabels: Record<string, string> = {
  temperature: "Temp F",
  heartRate: "HR",
  respiratoryRate: "RR",
  systolicBp: "Sys BP",
  diastolicBp: "Dia BP",
  rbs: "RBS",
  spo2: "SpO2",
};

/** Placeholder + example values for vitals */
const webVitalPlaceholders: Record<string, { placeholder: string; example: string }> = {
  temperature: { placeholder: "e.g. 98.6", example: "98.6" },
  heartRate: { placeholder: "e.g. 72", example: "72" },
  respiratoryRate: { placeholder: "e.g. 16", example: "16" },
  systolicBp: { placeholder: "e.g. 120", example: "120" },
  diastolicBp: { placeholder: "e.g. 80", example: "80" },
  rbs: { placeholder: "e.g. 110", example: "110" },
  spo2: { placeholder: "e.g. 98", example: "98" },
};

export function ObservationForm({
  patient,
  kind = "vitals",
}: {
  patient: RecordData;
  kind?: ObservationKind;
}) {
  const gender = text(patient, "gender", "sex"),
    resource = useResource(
      useCallback(async () => {
        const masters = await loadObservationMasters(kind);
        const allFields = measurementFields(masters, gender);
        const fields =
          kind === "vitals"
            ? allFields.filter((field) => webVitalKeys.has(field.key))
            : allFields;
        const allowedIds = new Set(fields.map((field) => field.id));
        return {
          masters:
            kind === "vitals"
              ? masters.filter((row) =>
                  allowedIds.has(text(row, "id", "vitalMasterId", "vital_master_id")),
                )
              : masters,
          fields,
        };
      }, [kind, gender]),
    );

  const [values, setValues] = useState<Record<string, string>>({
      __date: localDate(),
      __time: new Date().toTimeString().slice(0, 5),
      __fullname: "",          // full name field
    });

  const action = useIpdAction(patient),
    pending = useRef(false);

  let scopeError = "";
  try {
    observationContext(patient);
  } catch (e) {
    scopeError = (e as Error).message;
  }

  const fields: AssistantField[] = [
    // Full name (new field)
    {
      key: "__fullname",
      label: "Full name",
      aliases: ["name", "fullname", "patient name"],
      format: "text",
      placeholder: "",
      // example: "John Doe",
    },
    {
      key: "__date",
      label: kind === "vitals" ? "Date" : "Collection date",
      aliases: ["date"],
      format: "date",
      placeholder: "YYYY-MM-DD",
      // example: localDate(),
    },
    {
      key: "__time",
      label: "Collection time",
      aliases: ["time"],
      format: "time",
      placeholder: "HH:MM",
      // example: "14:30",
    },
    ...(resource.data?.fields || []).map((f) => {
      const vitalMeta = kind === "vitals" ? webVitalPlaceholders[f.key] : undefined;

      return {
        key: f.id,
        label:
          kind === "vitals"
            ? webVitalLabels[f.key] || f.label
            : f.label + (f.unit ? " (" + f.unit + ")" : ""),
        format: "number" as const,
        aliases: f.aliases,
        measurement: f,
        // placeholders + examples
        placeholder: vitalMeta?.placeholder ?? (f.unit ? `e.g. value in ${f.unit}` : "Enter value"),
        example: vitalMeta?.example,
      };
    }),
  ];

  async function persist() {
    if (pending.current) return;
    pending.current = true;
    try {
      await saveObservations(
        patient,
        resource.data?.masters || [],
        values,
        values.__date,
        values.__time,
      );
      // keep date/time + clear measured values (and optionally keep name)
      setValues({
        __date: values.__date,
        __time: values.__time,
        __fullname: values.__fullname || "",
      });
    } finally {
      pending.current = false;
    }
  }

  const formDisabled =
    action.busy ||
    resource.loading ||
    !!resource.error ||
    !!scopeError ||
    !resource.data?.fields.length;

  return (
    <>
      <Card>
        <Label>{kind === "vitals" ? "Vitals" : "Intake / Output"}</Label>
        <Muted>{kind === "vitals" ? "Record current patient vitals." : "Record current intake and output values."}</Muted>
        <ErrorNotice message={scopeError || resource.error} />
        {resource.loading ? <Loading /> : null}

        <IpdFormFields
          id={kind}
          title={kind === "vitals" ? "Vitals" : "Intake / output"}
          fields={fields}
          values={values}
          onChange={setValues}
          disabled={formDisabled}
          onSubmit={() => action.run(persist)}
        />

        {!resource.loading &&
        !resource.error &&
        !resource.data?.fields.length ? (
          <Empty title="No measurements configured" />
        ) : null}

        <Button
          title={kind === "vitals" ? "Save vitals" : "Save intake / output"}
          disabled={resource.loading || !!scopeError || !resource.data?.fields.length}
          busy={action.busy}
          onPress={() => {
            const pName = text(patient, "patient_name", "patientname", "name") || "this patient";
            swal.confirm({
              title: kind === "vitals" ? "Save Vitals?" : "Save Intake / Output?",
              text: `Are you sure you want to save ${kind === "vitals" ? "vital signs" : "intake and output records"} for ${pName}?`,
              confirmButtonText: "Yes, Save",
              cancelButtonText: "Cancel",
              onConfirm: () => void action.run(persist),
            });
          }}
        />
        {resource.error ? (
          <Button
            title="Retry measurements"
            secondary
            onPress={resource.reload}
          />
        ) : null}
        {action.feedback}
      </Card>

    </>
  );
}
