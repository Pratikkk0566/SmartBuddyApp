import React from "react";
import { View } from "react-native";
import { Field, Label } from "../../components/ui";
import { DateField, DateTimeField, TaskSelect, TimeField } from "../../components/form-controls";
import { useAssistantTarget } from "./assistant";
import type { AssistantField } from "./assistant-model";

const longAnswer =
  /(?:address|remark|note|history|complaint|instruction|reason|description|assessment|details|comment)/i;

function placeholderFor(field: AssistantField) {
  if (field.placeholder) return field.placeholder;
  if (field.format === "date") return "YYYY-MM-DD";
  if (field.format === "time") return "HH:mm";
  return "Enter " + field.label.toLowerCase();
}

function needsParent(field: AssistantField, values: Record<string, string>) {
  if (field.key === "bedId") return !values.wardId;
  if (field.key === "cityId") return !values.stateId;
  if (field.key === "thirdPartyId" && "thirdPartyTypeId" in values)
    return !values.thirdPartyTypeId;
  return false;
}

export function IpdFormFields({
  id,
  title,
  fields,
  fieldRows,
  rowLabels,
  values,
  onChange,
  onSubmit,
  disabled = false,
}: {
  id: string;
  title: string;
  fields: AssistantField[];
  fieldRows?: AssistantField[][];
  rowLabels?: (string | undefined)[];
  values: Record<string, string>;
  onChange: (values: Record<string, string>) => void;
  onSubmit?: () => void | Promise<void>;
  disabled?: boolean;
}) {
  useAssistantTarget({
    id,
    title,
    fields,
    values,
    apply: (change) => onChange({ ...values, ...change }),
    submit: onSubmit,
    disabled,
  });

  function renderField(field: AssistantField, compact?: boolean) {
    const parentDisabled = needsParent(field, values);
    if (field.format === "select") {
      return (
        <TaskSelect
          label={field.label}
          disabled={disabled || parentDisabled}
          value={values[field.key] || ""}
          options={field.options || []}
          required={field.required}
          compact={compact}
          hint={
            parentDisabled
              ? field.key === "bedId"
                ? "Choose the admission ward first."
                : field.key === "cityId"
                  ? "Choose the state first."
                  : "Choose the third-party type first."
              : field.hint
          }
          onChange={(value) => onChange({ ...values, [field.key]: value })}
        />
      );
    }
    if (field.format === "date") {
      return (
        <DateField
          label={field.label}
          value={values[field.key] || ""}
          disabled={disabled}
          required={field.required}
          compact={compact}
          hint={field.hint}
          onChange={(value) => onChange({ ...values, [field.key]: value })}
        />
      );
    }
    if (field.format === "time") {
      return (
        <TimeField
          label={field.label}
          value={values[field.key] || ""}
          disabled={disabled}
          required={field.required}
          compact={compact}
          hint={field.hint}
          onChange={(value) => onChange({ ...values, [field.key]: value })}
        />
      );
    }
    if (
      field.format === "datetime" ||
      (field.key && /datetime/i.test(field.key))
    ) {
      return (
        <DateTimeField
          label={field.label}
          value={values[field.key] || ""}
          disabled={disabled}
          required={field.required}
          compact={compact}
          hint={field.hint}
          onChange={(value) => onChange({ ...values, [field.key]: value })}
        />
      );
    }
    return (
      <Field
        label={field.label}
        value={values[field.key] || ""}
        editable={!disabled}
        required={field.required}
        compact={compact}
        hint={field.hint}
        keyboardType={
          field.keyboard === "phone"
            ? "phone-pad"
            : field.keyboard === "email"
              ? "email-address"
              : field.format === "number"
                ? "decimal-pad"
                : "default"
        }
        multiline={
          field.singleLine === false ||
          (field.singleLine === undefined &&
            (!field.format || field.format === "text") &&
            longAnswer.test(field.label + " " + field.key))
        }
        placeholder={placeholderFor(field)}
        onChangeText={(value) => onChange({ ...values, [field.key]: value })}
      />
    );
  }

  const rows = fieldRows?.length ? fieldRows : fields.map((field) => [field]);
  return (
    <>
      {rows.map((row, rowIndex) => (
        <View key={row.map((field) => field.key).join("-") + rowIndex}>
          {rowLabels?.[rowIndex] ? <Label>{rowLabels[rowIndex]}</Label> : null}
          <View
            style={
              row.length > 1
                ? { flexDirection: "row", gap: 10, alignItems: "flex-start" }
                : undefined
            }
          >
            {row.map((field) => (
              <View
                key={field.key}
                style={
                  row.length > 1 ? { flex: 1, minWidth: 0 } : undefined
                }
              >
                {renderField(field, row.length > 1)}
              </View>
            ))}
          </View>
        </View>
      ))}
    </>
  );
}
