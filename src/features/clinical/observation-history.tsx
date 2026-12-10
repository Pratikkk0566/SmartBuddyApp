import React, { useCallback, useState } from "react";
import { Text, View } from "react-native";
import {
  Button,
  Card,
  Empty,
  ErrorNotice,
  Label,
  Loading,
  Muted,
} from "../../components/ui";
import { IpdFormFields } from "../ipd/form";
import { useResource } from "../../hooks/useResource";
import { loadObservationHistory } from "../../services/observations";
import { localDate, type RecordData } from "../../core/contracts";
import { validObservationDate, type ObservationKind } from "./model";
import { colors, fonts } from "../../theme";
export function ObservationHistory({
  kind,
  patient,
  revision,
}: {
  kind: ObservationKind;
  patient: RecordData;
  revision: number;
}) {
  const [from, setFrom] = useState(localDate()),
    [to, setTo] = useState(localDate()),
    [applied, setApplied] = useState({ from: localDate(), to: localDate() }),
    [error, setError] = useState("");
  const loader = useCallback(() => {
      void revision;
      return loadObservationHistory(kind, patient, applied.from, applied.to);
    }, [kind, patient, applied, revision]),
    resource = useResource(loader);
  function apply() {
    try {
      validObservationDate(from);
      validObservationDate(to);
      if (from > to)
        throw new Error("The start date must be on or before the end date.");
      setError("");
      if (from === applied.from && to === applied.to) void resource.reload();
      else setApplied({ from, to });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Choose a valid date range.");
    }
  }
  return (
    <Card>
      <Label>
        {kind === "vitals" ? "Vital history" : "Intake / output history"}
      </Label>
      <Muted>Records for this admission and the selected dates.</Muted>
      <IpdFormFields
        id={kind + "-history"}
        title={(kind === "vitals" ? "Vital" : "Intake") + " history dates"}
        fields={[
          { key: "from", label: "History from date", format: "date" },
          { key: "to", label: "History to date", format: "date" },
        ]}
        values={{ from, to }}
        onChange={(v) => {
          setFrom(v.from);
          setTo(v.to);
        }}
      />
      <Button
        title="Apply history dates"
        secondary
        busy={resource.loading}
        onPress={apply}
      />
      <ErrorNotice message={error || resource.error} />
      {resource.loading ? (
        <Loading />
      ) : resource.data?.rows.length ? (
        resource.data.rows.map((row) => (
          <View
            key={row.id}
            style={{
              marginVertical: 10,
              padding: 14,
              borderWidth: 1,
              borderColor: colors.line,
              borderRadius: 14,
            }}
          >
            {resource.data!.headers.map((header, index) => (
              <View
                key={index}
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  gap: 14,
                  paddingVertical: 5,
                }}
              >
                <Text
                  style={{
                    fontFamily: fonts.medium,
                    color: colors.muted,
                    flex: 1,
                  }}
                >
                  {header}
                </Text>
                <Text
                  style={{
                    fontFamily: fonts.semibold,
                    color: colors.ink,
                    flex: 1,
                    textAlign: "right",
                  }}
                >
                  {row.cells[index]}
                </Text>
              </View>
            ))}
          </View>
        ))
      ) : !resource.error ? (
        <Empty
          title="No observations for these dates"
          description="Choose another date range or record a new measurement."
        />
      ) : null}
    </Card>
  );
}
