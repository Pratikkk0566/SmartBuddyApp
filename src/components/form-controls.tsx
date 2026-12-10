import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, Field, Label, Muted, Screen } from "./ui";
import { useReducedMotion } from "./motion";
import { colors as c, fonts } from "../theme";
import { localDate } from "../core/contracts";
export const taskStyles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  title: {
    fontFamily: fonts.semibold,
    color: c.ink,
    fontSize: 16,
    lineHeight: 25,
  },
  pill: {
    backgroundColor: c.soft,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  small: { fontFamily: fonts.medium, color: c.primary, fontSize: 11 },
  detail: {
    fontFamily: fonts.regular,
    color: c.muted,
    fontSize: 13,
    lineHeight: 23,
    marginBottom: 12,
  },
  hint: {
    color: c.muted,
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 6,
  },
});
export function TaskSheet({
  title,
  visible,
  onClose,
  children,
}: {
  title: string;
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  return (
    <Modal
      visible={visible}
      animationType={reduced ? "none" : "slide"}
      onRequestClose={onClose}
      presentationStyle="fullScreen"
    >
      <SafeAreaView
        edges={["top", "left", "right"]}
        style={{ flex: 1, backgroundColor: c.background }}
      >
        <Screen contentStyle={{ maxWidth: 680 }}>
          <View style={taskStyles.row}>
            <Text
              accessibilityRole="header"
              style={[taskStyles.title, { flex: 1 }]}
            >
              {title}
            </Text>
            <Button title="Close" secondary onPress={onClose} />
          </View>
          {children}
        </Screen>
      </SafeAreaView>
    </Modal>
  );
}
export function TaskSelect({
  label,
  value,
  options,
  onChange,
  disabled = false,
  required = false,
  hint,
  hideLabel = false,
  compact = false,
  placeholder,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; detail?: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  hint?: string;
  hideLabel?: boolean;
  compact?: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState("");
  const defaultLabel = placeholder || (label ? "Select " + label.toLowerCase() : "Select option");
  const selectableOptions = options.length
    ? [
        { value: "", label: defaultLabel },
        ...options.filter((option) => option.value),
      ]
    : [];
  const selected = selectableOptions.find(
    (option) => option.value && option.value === value,
  );
  const filteredOptions = selectableOptions.filter((option) =>
    (option.label + " " + (option.detail || ""))
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <View style={{ marginBottom: hideLabel ? 0 : 10 }}>
      {!hideLabel ? (
        <Label>
          {label}
          {required ? <Text style={{ color: c.error }}> *</Text> : null}
        </Label>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          label +
          ": " +
          (selected?.label ||
            (options.length
              ? defaultLabel
              : "No options available"))
        }
        accessibilityHint={"Open " + label.toLowerCase() + " options"}
        accessibilityState={{
          disabled,
          selected: !!selected,
        }}
        disabled={disabled}
        onPress={() => {
          setQuery("");
          setOpen(true);
        }}
        style={({ pressed }) => ({
          minHeight: compact ? 38 : 44,
          marginBottom: 0,
          paddingHorizontal: 12,
          paddingVertical: compact ? 7 : 9,
          borderWidth: 1,
          borderColor: c.line,
          borderRadius: 12,
          backgroundColor: disabled ? "#F5F7FA" : "#FAFBFE",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          opacity: pressed ? 0.8 : 1,
        })}
      >
        <Text
          style={{
            flex: 1,
            color: selected ? c.ink : c.muted,
            fontFamily: fonts.regular,
            fontSize: compact ? 13 : 13.5,
          }}
          numberOfLines={1}
          ellipsizeMode="tail"
        >
          {selected?.label ||
            (options.length
              ? defaultLabel
              : "No options available")}
        </Text>
        <Ionicons
          name={open ? "chevron-up" : "chevron-down"}
          size={17}
          color={c.muted}
        />
      </Pressable>
      {hint ? <Text style={taskStyles.hint}>{hint}</Text> : null}
      <TaskSheet title={label} visible={open} onClose={() => setOpen(false)}>
        {options.length ? (
          <Field
            label={"Search " + label.toLowerCase()}
            placeholder={"Search " + label.toLowerCase() + "..."}
            value={query}
            onChangeText={setQuery}
            trailing={
              query ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  hitSlop={8}
                  onPress={() => setQuery("")}
                >
                  <Ionicons name="close-circle" size={20} color={c.muted} />
                </Pressable>
              ) : null
            }
          />
        ) : null}
        {filteredOptions.length ? (
          filteredOptions.map((option) => (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityLabel={label + ": " + option.label}
              accessibilityState={{ selected: option.value === value }}
              aria-selected={option.value === value}
              onPress={() => {
                onChange(option.value);
                setOpen(false);
              }}
              style={{
                padding: 16,
                marginBottom: 8,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: c.line,
                backgroundColor: option.value === value ? c.soft : "white",
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <Text style={[taskStyles.title, { flex: 1 }]}>
                  {option.label}
                </Text>
                {option.value === value ? (
                  <Ionicons
                    name="checkmark-circle"
                    size={20}
                    color={c.primary}
                  />
                ) : null}
              </View>
              {option.detail ? <Muted>{option.detail}</Muted> : null}
            </Pressable>
          ))
        ) : (
          <Muted>
            {options.length
              ? "No matching options. Try another search."
              : "No options available. Refresh to try again."}
          </Muted>
        )}
      </TaskSheet>
    </View>
  );
}
function parseIsoDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const date = new Date(year, month - 1, day, 12, 0, 0);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null;
}
function formatDateInput(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)]
    .filter(Boolean)
    .join("/");
}
function inputDateToIso(value: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) return null;
  return parseIsoDate(match[3] + "-" + match[2] + "-" + match[1])
    ? match[3] + "-" + match[2] + "-" + match[1]
    : null;
}
function parseAnyDate(value: string): Date | null {
  if (!value) return null;
  const isoMatch = /^(\d{4})[-/](\d{2})[-/](\d{2})/.exec(value);
  if (isoMatch) {
    const y = Number(isoMatch[1]), m = Number(isoMatch[2]), d = Number(isoMatch[3]);
    const dt = new Date(y, m - 1, d, 12, 0, 0);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const dmyMatch = /^(\d{2})[-/](\d{2})[-/](\d{4})/.exec(value);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]), m = Number(dmyMatch[2]), y = Number(dmyMatch[3]);
    const dt = new Date(y, m - 1, d, 12, 0, 0);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  return null;
}

export type CalendarDayMark = {
  count?: number;
  hasUrgent?: boolean;
  hasCompleted?: boolean;
  hasPending?: boolean;
  color?: string;
};

export function CalendarGrid({
  value,
  onChange,
  marked = [],
  markedMap,
}: {
  value: string;
  onChange: (date: string) => void;
  marked?: string[];
  markedMap?: Record<string, CalendarDayMark>;
}) {
  const safe = parseIsoDate(value)
    ? value
    : inputDateToIso(value) || localDate();
  const [month, setMonth] = useState(() => {
    const date = parseIsoDate(safe) || parseAnyDate(value) || new Date();
    return new Date(date.getFullYear(), date.getMonth(), 1);
  });
  const [viewMode, setViewMode] = useState<"days" | "months" | "years">("days");

  const currentYear = month.getFullYear();
  const currentMonthIdx = month.getMonth();

  const first = new Date(currentYear, currentMonthIdx, 1);
  const count = new Date(currentYear, currentMonthIdx + 1, 0).getDate();

  function setCalendarMonth(next: Date) {
    setMonth(next);
  }

  const months = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  const monthsShort = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
  ];

  // Year range from 1940 to 2035
  const years = Array.from({ length: 96 }, (_, i) => 1940 + i);

  if (viewMode === "months") {
    return (
      <View style={{ marginBottom: 18 }}>
        <View style={[taskStyles.row, { justifyContent: "space-between", marginBottom: 16 }]}>
          <Text style={[taskStyles.title, { fontSize: 16 }]}>Select Month ({currentYear})</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setViewMode("days")}
            style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: c.soft }}
          >
            <Text style={{ fontFamily: fonts.medium, color: c.primary, fontSize: 13 }}>Done</Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {monthsShort.map((mName, idx) => {
            const isSelected = idx === currentMonthIdx;
            return (
              <Pressable
                key={mName}
                accessibilityRole="button"
                onPress={() => {
                  setCalendarMonth(new Date(currentYear, idx, 1));
                  setViewMode("days");
                }}
                style={{
                  width: "31%",
                  paddingVertical: 14,
                  borderRadius: 12,
                  backgroundColor: isSelected ? c.primary : c.soft,
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: 6,
                }}
              >
                <Text
                  style={{
                    fontFamily: fonts.semibold,
                    fontSize: 14,
                    color: isSelected ? "white" : c.ink,
                  }}
                >
                  {mName}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

  if (viewMode === "years") {
    return (
      <View style={{ marginBottom: 18 }}>
        <View style={[taskStyles.row, { justifyContent: "space-between", marginBottom: 16 }]}>
          <Text style={[taskStyles.title, { fontSize: 16 }]}>Select Year</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setViewMode("days")}
            style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: c.soft }}
          >
            <Text style={{ fontFamily: fonts.medium, color: c.primary, fontSize: 13 }}>Done</Text>
          </Pressable>
        </View>
        <ScrollView style={{ maxHeight: 280 }} showsVerticalScrollIndicator={true}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingBottom: 16 }}>
            {years.map((y) => {
              const isSelected = y === currentYear;
              return (
                <Pressable
                  key={y}
                  accessibilityRole="button"
                  onPress={() => {
                    setCalendarMonth(new Date(y, currentMonthIdx, 1));
                    setViewMode("days");
                  }}
                  style={{
                    width: "22.5%",
                    paddingVertical: 10,
                    borderRadius: 10,
                    backgroundColor: isSelected ? c.primary : c.soft,
                    alignItems: "center",
                    justifyContent: "center",
                    marginBottom: 4,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: isSelected ? fonts.bold : fonts.regular,
                      fontSize: 14,
                      color: isSelected ? "white" : c.ink,
                    }}
                  >
                    {y}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={{ marginBottom: 18 }}>
      {/* Month & Year Navigation Row */}
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 12,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          onPress={() => setCalendarMonth(new Date(currentYear, currentMonthIdx - 1, 1))}
          style={{
            width: 34,
            height: 34,
            borderRadius: 10,
            backgroundColor: c.soft,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name="chevron-back" size={17} color={c.primary} />
        </Pressable>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Pick month"
            onPress={() => setViewMode("months")}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 8,
              backgroundColor: c.soft,
            }}
          >
            <Text style={{ fontFamily: fonts.semibold, fontSize: 13, color: c.ink }}>
              {months[currentMonthIdx]}
            </Text>
            <Ionicons name="chevron-down" size={12} color={c.muted} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Pick year"
            onPress={() => setViewMode("years")}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 8,
              backgroundColor: c.soft,
            }}
          >
            <Text style={{ fontFamily: fonts.semibold, fontSize: 13, color: c.ink }}>
              {currentYear}
            </Text>
            <Ionicons name="chevron-down" size={12} color={c.muted} />
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next month"
          onPress={() => setCalendarMonth(new Date(currentYear, currentMonthIdx + 1, 1))}
          style={{
            width: 34,
            height: 34,
            borderRadius: 10,
            backgroundColor: c.soft,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name="chevron-forward" size={17} color={c.primary} />
        </Pressable>
      </View>

      {/* Week Day Labels */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 6 }}>
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, i) => (
          <Text
            key={i}
            style={{
              width: "14.2857%",
              textAlign: "center",
              color: i === 0 ? "#EF4444" : c.muted,
              fontFamily: fonts.medium,
              fontSize: 12,
              paddingVertical: 6,
            }}
          >
            {day}
          </Text>
        ))}
      </View>

      {/* Days Grid */}
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {Array.from({ length: first.getDay() + count }, (_, i) => {
          const day = i - first.getDay() + 1;
          if (day < 1) return <View key={i} style={{ width: "14.2857%" }} />;
          const date = localDate(new Date(currentYear, currentMonthIdx, day));
          const selected = date === safe;
          return (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={"Select date " + date}
              accessibilityState={{ selected }}
              aria-selected={selected}
              onPress={() => onChange(date)}
              style={{ width: "14.2857%", padding: 3 }}
            >
              <View
                style={{
                  alignItems: "center",
                  justifyContent: "center",
                  height: 42,
                  borderRadius: 10,
                  backgroundColor: selected ? c.primary : "white",
                  borderWidth: 1,
                  borderColor: selected ? c.primary : c.line,
                }}
              >
                <Text
                  style={{
                    fontFamily: selected ? fonts.bold : fonts.medium,
                    fontSize: 14,
                    color: selected ? "white" : c.ink,
                  }}
                >
                  {day}
                </Text>
                {markedMap && markedMap[date] ? (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      marginTop: 2,
                    }}
                  >
                    {markedMap[date].count && markedMap[date].count! > 1 ? (
                      <View
                        style={{
                          minWidth: 15,
                          height: 12,
                          paddingHorizontal: 3,
                          borderRadius: 6,
                          backgroundColor: selected
                            ? "white"
                            : markedMap[date].hasUrgent
                            ? "#EF4444"
                            : c.primary,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 8,
                            fontFamily: fonts.bold,
                            color: selected
                              ? (markedMap[date].hasUrgent ? "#EF4444" : c.primary)
                              : "white",
                            lineHeight: 10,
                          }}
                        >
                          {markedMap[date].count}
                        </Text>
                      </View>
                    ) : (
                      <View
                        style={{
                          width: 5,
                          height: 5,
                          borderRadius: 2.5,
                          backgroundColor: selected
                            ? "white"
                            : markedMap[date].hasUrgent
                            ? "#EF4444"
                            : markedMap[date].hasCompleted && !markedMap[date].hasPending
                            ? "#10B981"
                            : c.primary,
                        }}
                      />
                    )}
                  </View>
                ) : marked.includes(date) ? (
                  <View
                    style={{
                      width: 4,
                      height: 4,
                      borderRadius: 2,
                      marginTop: 2,
                      backgroundColor: selected ? "white" : c.accent,
                    }}
                  />
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      {/* Jump to Today Button */}
      <View style={{ alignItems: "center", marginTop: 10 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Jump to today"
          onPress={() => {
            const today = new Date();
            setCalendarMonth(today);
            onChange(localDate(today));
          }}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 14,
            paddingVertical: 7,
            borderRadius: 18,
            backgroundColor: c.soft,
          }}
        >
          <Ionicons name="today-outline" size={14} color={c.primary} />
          <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: c.primary }}>
            Jump to Today
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

export function displayDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? match[3] + "/" + match[2] + "/" + match[1] : value;
}

export function DateField({
  label,
  value,
  onChange,
  disabled = false,
  required = false,
  outputFormat,
  hint,
  hideLabel = false,
  compact = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  outputFormat?: "iso" | "dmy";
  hint?: string;
  hideLabel?: boolean;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(displayDate(value));
  const [inputError, setInputError] = useState("");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft(displayDate(value));
    setInputError("");
  }, [value]);

  const isDmyTarget = outputFormat === "dmy";

  function commit(next: string) {
    const formatted = formatDateInput(next);
    setDraft(formatted);
    if (!formatted) {
      setInputError("");
      onChange("");
      return;
    }
    const iso = inputDateToIso(formatted);
    if (!iso) {
      setInputError("Use DD/MM/YYYY, for example 23/10/2026.");
      return;
    }
    setInputError("");
    onChange(isDmyTarget ? formatted : iso);
  }

  return (
    <View style={{ marginBottom: hideLabel ? 0 : 10 }}>
      <Field
        label={label}
        hideLabel={hideLabel}
        compact={compact}
        value={draft}
        placeholder="DD/MM/YYYY"
        editable={!disabled}
        keyboardType="number-pad"
        maxLength={10}
        autoCapitalize="none"
        required={required}
        style={{ fontSize: 13, paddingHorizontal: 10 }}
        onChangeText={(next) => {
          const formatted = formatDateInput(next);
          setDraft(formatted);
          if (formatted.length === 10) commit(formatted);
          else setInputError("");
        }}
        onBlur={() => commit(draft)}
        trailing={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label + " calendar"}
            accessibilityHint="Open calendar"
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => {
              commit(draft);
              setOpen(true);
            }}
            hitSlop={8}
            style={{ padding: 6 }}
          >
            <Ionicons
              name="calendar-outline"
              size={18}
              color={disabled ? c.muted : c.primary}
            />
          </Pressable>
        }
      />
      {inputError ? (
        <Text
          style={{
            color: c.error,
            fontFamily: fonts.regular,
            fontSize: 11,
            marginTop: -8,
            marginBottom: 6,
          }}
        >
          {inputError}
        </Text>
      ) : null}
      {hint ? <Text style={taskStyles.hint}>{hint}</Text> : null}
      <TaskSheet title={label} visible={open} onClose={() => setOpen(false)}>
        <Muted>Choose a date, or jump directly to a month and year.</Muted>
        <CalendarGrid
          value={value}
          onChange={(date) => {
            const out = isDmyTarget ? displayDate(date) : date;
            setDraft(displayDate(date));
            onChange(out);
            setOpen(false);
          }}
        />
      </TaskSheet>
    </View>
  );
}

export function TimeField({
  label,
  value,
  onChange,
  disabled = false,
  required = false,
  withSeconds = true,
  hint,
  hideLabel = false,
  compact = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  withSeconds?: boolean;
  hint?: string;
  hideLabel?: boolean;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);

  const parseTime = (val: string) => {
    const parts = (val || "").split(":");
    const now = new Date();
    let h = parseInt(parts[0], 10);
    let m = parseInt(parts[1], 10);
    let s = parseInt(parts[2], 10);
    if (isNaN(h) || h < 0 || h > 23) h = now.getHours();
    if (isNaN(m) || m < 0 || m > 59) m = now.getMinutes();
    if (isNaN(s) || s < 0 || s > 59) s = now.getSeconds();
    return { h, m, s };
  };

  const initial = parseTime(value);
  const [hour, setHour] = useState(initial.h);
  const [minute, setMinute] = useState(initial.m);
  const [second, setSecond] = useState(initial.s);
  const [prevValue, setPrevValue] = useState(value);

  if (value !== prevValue) {
    setPrevValue(value);
    const p = parseTime(value);
    setHour(p.h);
    setMinute(p.m);
    setSecond(p.s);
  }

  const displayTime = value || (
    `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}${
      withSeconds ? ":" + String(second).padStart(2, "0") : ""
    }`
  );

  const setNow = () => {
    const now = new Date();
    const h = now.getHours();
    const m = now.getMinutes();
    const s = now.getSeconds();
    setHour(h);
    setMinute(m);
    setSecond(s);
    const formatted = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}${
      withSeconds ? ":" + String(s).padStart(2, "0") : ""
    }`;
    onChange(formatted);
  };

  const confirmTime = () => {
    const formatted = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}${
      withSeconds ? ":" + String(second).padStart(2, "0") : ""
    }`;
    onChange(formatted);
    setOpen(false);
  };

  return (
    <View style={{ marginBottom: hideLabel ? 0 : 10 }}>
      {!hideLabel ? (
        <Label>
          {label}
          {required ? <Text style={{ color: c.error }}> *</Text> : null}
        </Label>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${displayTime}`}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({
          minHeight: compact ? 38 : 44,
          paddingHorizontal: 12,
          paddingVertical: compact ? 7 : 9,
          borderWidth: 1,
          borderColor: c.line,
          borderRadius: 12,
          backgroundColor: disabled ? "#F5F7FA" : "#FAFBFE",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          opacity: pressed ? 0.8 : 1,
        })}
      >
        <Text
          style={{
            color: value ? c.ink : c.muted,
            fontFamily: fonts.medium,
            fontSize: compact ? 13 : 13.5,
          }}
        >
          {displayTime}
        </Text>
        <Ionicons name="time-outline" size={18} color={disabled ? c.muted : c.primary} />
      </Pressable>
      {hint ? <Text style={taskStyles.hint}>{hint}</Text> : null}

      <TaskSheet title={label || "Select time"} visible={open} onClose={() => setOpen(false)}>
        <View style={{ paddingBottom: 24 }}>
          {/* Active Preview Banner */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              paddingVertical: 16,
              backgroundColor: c.soft,
              borderRadius: 16,
              marginBottom: 16,
            }}
          >
            <View style={{ alignItems: "center" }}>
              <View
                style={{
                  backgroundColor: "white",
                  paddingHorizontal: 16,
                  paddingVertical: 8,
                  borderRadius: 10,
                  borderWidth: 1.5,
                  borderColor: c.primary,
                  minWidth: 60,
                  alignItems: "center",
                }}
              >
                <Text style={{ fontFamily: fonts.bold, fontSize: 24, color: c.primary }}>
                  {String(hour).padStart(2, "0")}
                </Text>
              </View>
              <Text style={{ fontFamily: fonts.medium, fontSize: 11, color: c.muted, marginTop: 4 }}>
                Hour (0-23)
              </Text>
            </View>

            <Text style={{ fontFamily: fonts.bold, fontSize: 24, color: c.primary, marginBottom: 16 }}>
              :
            </Text>

            <View style={{ alignItems: "center" }}>
              <View
                style={{
                  backgroundColor: "white",
                  paddingHorizontal: 16,
                  paddingVertical: 8,
                  borderRadius: 10,
                  borderWidth: 1.5,
                  borderColor: c.primary,
                  minWidth: 60,
                  alignItems: "center",
                }}
              >
                <Text style={{ fontFamily: fonts.bold, fontSize: 24, color: c.primary }}>
                  {String(minute).padStart(2, "0")}
                </Text>
              </View>
              <Text style={{ fontFamily: fonts.medium, fontSize: 11, color: c.muted, marginTop: 4 }}>
                Minute (0-59)
              </Text>
            </View>

            {withSeconds ? (
              <>
                <Text style={{ fontFamily: fonts.bold, fontSize: 24, color: c.primary, marginBottom: 16 }}>
                  :
                </Text>

                <View style={{ alignItems: "center" }}>
                  <View
                    style={{
                      backgroundColor: "white",
                      paddingHorizontal: 16,
                      paddingVertical: 8,
                      borderRadius: 10,
                      borderWidth: 1.5,
                      borderColor: c.primary,
                      minWidth: 60,
                      alignItems: "center",
                    }}
                  >
                    <Text style={{ fontFamily: fonts.bold, fontSize: 24, color: c.primary }}>
                      {String(second).padStart(2, "0")}
                    </Text>
                  </View>
                  <Text style={{ fontFamily: fonts.medium, fontSize: 11, color: c.muted, marginTop: 4 }}>
                    Second (0-59)
                  </Text>
                </View>
              </>
            ) : null}
          </View>

          {/* 3 Columns for Selection */}
          <View
            style={{
              flexDirection: "row",
              height: 230,
              borderWidth: 1,
              borderColor: c.line,
              borderRadius: 14,
              overflow: "hidden",
              marginBottom: 16,
            }}
          >
            {/* Hours Column */}
            <View style={{ flex: 1, borderRightWidth: 1, borderRightColor: c.line }}>
              <View style={{ backgroundColor: "#F3F4F6", paddingVertical: 6, alignItems: "center" }}>
                <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: c.ink }}>HR</Text>
              </View>
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 4 }}>
                {Array.from({ length: 24 }, (_, i) => i).map((h) => {
                  const isSel = h === hour;
                  return (
                    <Pressable
                      key={h}
                      onPress={() => setHour(h)}
                      style={{
                        paddingVertical: 8,
                        borderRadius: 8,
                        backgroundColor: isSel ? c.primary : "transparent",
                        alignItems: "center",
                        marginBottom: 2,
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: isSel ? fonts.bold : fonts.medium,
                          fontSize: 14,
                          color: isSel ? "white" : c.ink,
                        }}
                      >
                        {String(h).padStart(2, "0")}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {/* Minutes Column */}
            <View style={{ flex: 1, borderRightWidth: withSeconds ? 1 : 0, borderRightColor: c.line }}>
              <View style={{ backgroundColor: "#F3F4F6", paddingVertical: 6, alignItems: "center" }}>
                <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: c.ink }}>MIN</Text>
              </View>
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 4 }}>
                {Array.from({ length: 60 }, (_, i) => i).map((m) => {
                  const isSel = m === minute;
                  return (
                    <Pressable
                      key={m}
                      onPress={() => setMinute(m)}
                      style={{
                        paddingVertical: 8,
                        borderRadius: 8,
                        backgroundColor: isSel ? c.primary : "transparent",
                        alignItems: "center",
                        marginBottom: 2,
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: isSel ? fonts.bold : fonts.medium,
                          fontSize: 14,
                          color: isSel ? "white" : c.ink,
                        }}
                      >
                        {String(m).padStart(2, "0")}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {/* Seconds Column */}
            {withSeconds ? (
              <View style={{ flex: 1 }}>
                <View style={{ backgroundColor: "#F3F4F6", paddingVertical: 6, alignItems: "center" }}>
                  <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: c.ink }}>SEC</Text>
                </View>
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 4 }}>
                  {Array.from({ length: 60 }, (_, i) => i).map((s) => {
                    const isSel = s === second;
                    return (
                      <Pressable
                        key={s}
                        onPress={() => setSecond(s)}
                        style={{
                          paddingVertical: 8,
                          borderRadius: 8,
                          backgroundColor: isSel ? c.primary : "transparent",
                          alignItems: "center",
                          marginBottom: 2,
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: isSel ? fonts.bold : fonts.medium,
                            fontSize: 14,
                            color: isSel ? "white" : c.ink,
                          }}
                        >
                          {String(s).padStart(2, "0")}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}
          </View>

          {/* Quick Buttons */}
          <View style={{ gap: 10 }}>
            <Button title="Set to Current Time (Now)" secondary onPress={setNow} />
            <Button title="Confirm Time" onPress={confirmTime} />
          </View>
        </View>
      </TaskSheet>
    </View>
  );
}

export function DateTimeField({
  label,
  value,
  onChange,
  disabled = false,
  required = false,
  outputFormat = "dmy",
  withSeconds = true,
  hint,
  compact = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  outputFormat?: "dmy" | "iso";
  withSeconds?: boolean;
  hint?: string;
  compact?: boolean;
}) {
  const delimiter = value.includes("T") ? "T" : " ";
  const parts = (value || "").split(delimiter);
  const rawDate = parts[0] || "";
  const rawTime = parts[1] || "";

  const handleDateChange = (newDate: string) => {
    const timePart = rawTime || (withSeconds ? "12:00:00" : "12:00");
    const dStr = outputFormat === "dmy" ? displayDate(newDate) : (inputDateToIso(newDate) || newDate);
    onChange(dStr + (delimiter === "T" ? "T" : " ") + timePart);
  };

  const handleTimeChange = (newTime: string) => {
    const dStr = rawDate || (outputFormat === "dmy" ? displayDate(localDate()) : localDate());
    onChange(dStr + (delimiter === "T" ? "T" : " ") + newTime);
  };

  return (
    <View style={{ marginBottom: 14 }}>
      <Label>
        {label}
        {required ? <Text style={{ color: c.error }}> *</Text> : null}
      </Label>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1.3 }}>
          <DateField
            label="Date"
            hideLabel
            compact={compact}
            value={rawDate}
            outputFormat={outputFormat}
            disabled={disabled}
            onChange={handleDateChange}
          />
        </View>
        <View style={{ flex: 1 }}>
          <TimeField
            label="Time"
            hideLabel
            compact={compact}
            value={rawTime}
            withSeconds={withSeconds}
            disabled={disabled}
            onChange={handleTimeChange}
          />
        </View>
      </View>
      {hint ? <Text style={taskStyles.hint}>{hint}</Text> : null}
    </View>
  );
}

export function TaskDateTime({
  label = "",
  value,
  onChange,
  optional = false,
  disabled = false,
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  optional?: boolean;
  disabled?: boolean;
}) {
  const safeLabel = String(label || "").trim();
  const date = value.split("T")[0] || "";
  const time = value.split("T")[1]?.slice(0, 5) || "";

  return (
    <View style={{ marginBottom: 10 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 5,
        }}
      >
        <Label>
          {safeLabel || "Date & Time"}
        </Label>
        {optional && value ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={"Clear " + safeLabel}
            onPress={() => onChange("")}
            hitSlop={6}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 3,
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 6,
              backgroundColor: c.soft,
            }}
          >
            <Ionicons name="close-circle-outline" size={13} color={c.primary} />
            <Text
              style={{
                fontFamily: fonts.medium,
                fontSize: 11,
                color: c.primary,
              }}
            >
              Clear
            </Text>
          </Pressable>
        ) : null}
      </View>

      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1.3 }}>
          <DateField
            label="Date"
            hideLabel
            value={date}
            disabled={disabled}
            onChange={(next) =>
              onChange(next ? next + "T" + (time || "00:00") + ":00" : "")
            }
          />
        </View>
        <View style={{ flex: 1 }}>
          <TimeField
            label="Time"
            hideLabel
            value={time}
            withSeconds={false}
            disabled={disabled}
            onChange={(next) =>
              onChange((date || localDate()) + "T" + (next || "00:00") + ":00")
            }
          />
        </View>
      </View>
    </View>
  );
}