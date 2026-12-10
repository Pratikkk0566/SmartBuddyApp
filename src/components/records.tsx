import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { RecordData, isInternalTechnicalId, record, text } from "../core/contracts";
import { readableEntries } from "../services/data";
import { Card, Empty, Label, Muted } from "./ui";
import { colors as c, fonts } from "../theme";
export function RecordCard({
  item,
  title,
}: {
  item: RecordData;
  title?: string;
}) {
  const entries = readableEntries(item);
  return (
    <Card>
      {title ? <Label>{title}</Label> : null}
      {entries.map(([label, value]) => (
        <View key={label} style={s.row}>
          <Text style={s.label}>{label}</Text>
          <Text selectable style={s.value}>
            {value}
          </Text>
        </View>
      ))}
      {!entries.length ? <Muted>No details available.</Muted> : null}
      {Object.entries(item)
        .filter(
          ([key, value]) =>
            !/token|password|secret|accessinfo|configuration/i.test(key) &&
            !isInternalTechnicalId(key) &&
            Array.isArray(value),
        )
        .map(([key, value]) => (
          <View key={key} style={{ marginTop: 18 }}>
            <Label>{key.replace(/_/g, " ")}</Label>
            {(value as unknown[])
              .slice(0, 60)
              .map((row, i) =>
                typeof row === "object" && row ? (
                  <RecordCard key={i} item={record(row)} />
                ) : (
                  <Muted key={i}>{String(row)}</Muted>
                ),
              )}
          </View>
        ))}
    </Card>
  );
}
export function RecordList({ items }: { items: RecordData[] }) {
  return items.length ? (
    <>
      {items.map((item, i) => (
        <RecordCard
          key={text(item, "id", "taskId", "employeeId") || i}
          item={item}
        />
      ))}
    </>
  ) : (
    <Empty />
  );
}
const s = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    alignItems: "flex-start",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#F0F3F8",
  },
  label: {
    color: c.muted,
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 22,
    textTransform: "capitalize",
    flexBasis: "35%",
    flexGrow: 1,
    minWidth: 90,
  },
  value: {
    color: c.ink,
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 22,
    flexBasis: "57%",
    flexGrow: 1,
    minWidth: 100,
  },
});
