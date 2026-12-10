import React, { useCallback, useState } from "react";
import { Button, Card, ErrorNotice, Label, Loading } from "../../components/ui";
import { TaskSelect } from "../../components/form-controls";
import { useResource } from "../../hooks/useResource";
import { text } from "../../core/contracts";
import { ipdLookup, optionRow } from "../../services/ipd";
export function NursingTemplates({
  onApply,
  disabled = false,
}: {
  onApply: (values: Record<string, string>) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false),
    [ids, setIds] = useState({ diagnosis: "", planning: "", intervention: "" });
  return (
    <>
      <Button
        title={open ? "Hide nursing templates" : "Use nursing templates"}
        secondary
        disabled={disabled}
        onPress={() => setOpen(!open)}
      />
      {open ? (
        <NursingTemplateChoices
          ids={ids}
          onIds={setIds}
          onApply={onApply}
          disabled={disabled}
        />
      ) : null}
    </>
  );
}
function NursingTemplateChoices({
  ids,
  onIds,
  onApply,
  disabled,
}: {
  ids: { diagnosis: string; planning: string; intervention: string };
  onIds: (v: {
    diagnosis: string;
    planning: string;
    intervention: string;
  }) => void;
  onApply: (v: Record<string, string>) => void;
  disabled: boolean;
}) {
  const diagnosis = useResource(
    useCallback(() => ipdLookup("NURSEDIAGNOSISLIST"), []),
  );
  const planning = useResource(
    useCallback(
      () =>
        ids.diagnosis
          ? ipdLookup("NURSEPLANNINGLIST", ids.diagnosis)
          : Promise.resolve([]),
      [ids.diagnosis],
    ),
  );
  const intervention = useResource(
    useCallback(
      () =>
        ids.planning
          ? ipdLookup("NURSEINTERVATIONLIST", ids.planning)
          : Promise.resolve([]),
      [ids.planning],
    ),
  );
  const selections = [
    ["diagnosis", "Diagnosis template", diagnosis],
    ["planning", "Planning template", planning],
    ["intervention", "Intervention template", intervention],
  ] as const;
  return (
    <Card>
      <Label>Nursing templates</Label>
      <ErrorNotice
        message={diagnosis.error || planning.error || intervention.error}
      />
      {selections.map(([key, label, resource]) => (
        <TaskSelect
          key={key}
          label={label}
          value={ids[key]}
          options={(resource.data || []).map((r) => ({
            value: text(r, "id"),
            label: text(r, "name"),
          }))}
          disabled={disabled || resource.loading}
          onChange={(value) =>
            onIds(
              key === "diagnosis"
                ? { diagnosis: value, planning: "", intervention: "" }
                : key === "planning"
                  ? { ...ids, planning: value, intervention: "" }
                  : { ...ids, intervention: value },
            )
          }
        />
      ))}
      {diagnosis.loading || planning.loading || intervention.loading ? (
        <Loading />
      ) : null}
      <Button
        title="Apply nursing template"
        disabled={
          disabled ||
          !ids.diagnosis ||
          !ids.planning ||
          !ids.intervention ||
          planning.loading ||
          intervention.loading
        }
        onPress={() =>
          onApply(
            Object.fromEntries(
              selections.map(([key, , resource]) => [
                key,
                text(optionRow(resource.data || [], ids[key], key), "name"),
              ]),
            ),
          )
        }
      />
    </Card>
  );
}
