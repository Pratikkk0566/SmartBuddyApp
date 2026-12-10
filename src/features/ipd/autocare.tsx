import React, { useCallback, useState } from "react";
import {
  Button,
  Card,
  ErrorNotice,
  Label,
  Loading,
  Muted,
} from "../../components/ui";
import { RecordCard } from "../../components/records";
import { useResource } from "../../hooks/useResource";
import { text, type RecordData } from "../../core/contracts";
import { loadIpdSettings, enabled } from "../../services/ipd-admission";
import * as api from "../../services/ipd-autocare";
import { IpdFormFields } from "./form";
import { choice, useIpdAction } from "./panel-kit";
export function AutoCarePanel({ patient }: { patient: RecordData }) {
  const settings = useResource(loadIpdSettings),
    action = useIpdAction(patient),
    [v, setV] = useState<Record<string, string>>({}),
    [selected, setSelected] = useState<string[]>([]);
  const allowed = enabled(settings.data?.access.ipd_autocare_sclyte);
  const diagnoses = useResource(
    useCallback(
      () =>
        allowed ? api.loadAutoCareDiagnoses(patient) : Promise.resolve([]),
      [allowed, patient],
    ),
  );
  const problems = useResource(
    useCallback(
      async () => ({
        diagnosis: v.diagnosisId,
        items:
          allowed && v.diagnosisId
            ? await api.loadAutoCareProblems(patient, v.diagnosisId)
            : [],
      }),
      [allowed, patient, v.diagnosisId],
    ),
  );
  const currentProblems =
    problems.data && problems.data.diagnosis === v.diagnosisId
      ? problems.data.items
      : [];
  const details = useResource(
    useCallback(
      async () => ({
        selection: selected.join(","),
        items: allowed ? await api.loadAutoCareDetails(patient, selected) : [],
      }),
      [allowed, patient, selected],
    ),
  );
  const shown =
    details.data?.selection === selected.join(",") ? details.data.items : [];
  const save = () => api.saveAutoCare(patient, v.diagnosisId, selected);
  if (settings.loading) return <Loading />;
  if (settings.error) return <ErrorNotice message={settings.error} />;
  if (!allowed)
    return <Muted>Your account does not have Auto Care access.</Muted>;
  return (
    <Card>
      <Label>Auto Care</Label>
      <Muted>
        Choose a diagnosis and problems. Review the configured interventions
        before inserting them into this admission&apos;s EMR.
      </Muted>
      <ErrorNotice
        message={diagnoses.error || problems.error || details.error}
      />
      <IpdFormFields
        id="auto-care"
        title="Auto Care"
        fields={[
          choice(
            "diagnosisId",
            "Auto Care diagnosis",
            diagnoses.data || [],
            "name",
          ),
        ]}
        values={v}
        onChange={(next) => {
          setV(next);
          setSelected([]);
        }}
        disabled={action.busy || diagnoses.loading}
        onSubmit={() => action.run(save)}
      />
      {problems.loading ? <Loading /> : null}
      {currentProblems.length ? (
        <>
          <Button
            title="Select all Auto Care problems"
            secondary
            disabled={action.busy}
            onPress={() =>
              setSelected(currentProblems.map((row) => text(row, "id")))
            }
          />
          <Button
            title="Clear Auto Care problems"
            secondary
            disabled={action.busy}
            onPress={() => setSelected([])}
          />
        </>
      ) : null}
      {currentProblems.map((row) => {
        const id = text(row, "id"),
          checked = selected.includes(id);
        return (
          <Button
            key={id}
            title={
              (checked ? "Selected: " : "Select: ") + text(row, "problem_name")
            }
            secondary={!checked}
            disabled={action.busy || !id}
            onPress={() =>
              setSelected((values) =>
                checked
                  ? values.filter((value) => value !== id)
                  : [...values, id],
              )
            }
          />
        );
      })}
      {details.loading ? (
        <Loading />
      ) : (
        shown.map((row, index) => (
          <RecordCard
            key={index}
            item={{
              Diagnosis: text(row, "name"),
              Problem: text(row, "problem_name"),
              Intervention: text(row, "intervention"),
            }}
          />
        ))
      )}
      <Button
        title="Review Auto Care insertion"
        disabled={
          action.busy ||
          !selected.length ||
          problems.loading ||
          details.loading ||
          !!details.error
        }
        onPress={() =>
          action.prompt(
            "Insert Auto Care into EMR",
            {
              diagnosis: text(
                (diagnoses.data || []).find(
                  (row) => text(row, "id") === v.diagnosisId,
                ) || {},
                "name",
              ),
              problems: currentProblems
                .filter((row) => selected.includes(text(row, "id")))
                .map((row) => text(row, "problem_name")),
              interventions: shown,
            },
            save,
          )
        }
      />
      <Button
        title="Refresh Auto Care masters"
        secondary
        disabled={action.busy}
        onPress={async () => {
          await Promise.all([
            diagnoses.reload(),
            problems.reload(),
            details.reload(),
          ]);
        }}
      />
      {action.feedback}
    </Card>
  );
}
