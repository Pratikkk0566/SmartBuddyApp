import React, { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Button, ErrorNotice, Field } from "../../components/ui";
import { DateField, TaskSelect } from "../../components/form-controls";
import { fonts, type AppThemeName, type colors as ThemeColors } from "../../theme";
import { useAppTheme } from "../../core/theme-preferences";
import { setOpdDiary } from "../../services/opd";
import type { OpdDoctorOption } from "./types";

const isoToday = () => new Date().toISOString().slice(0, 10);
const days = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

function mondayOf(iso: string) {
  const d = new Date(iso + "T00:00:00");
  const offset = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - offset);
  return d.toISOString().slice(0, 10);
}

export function OpdDiaryModal({
  visible,
  doctors,
  selectedDoctorId,
  onClose,
  onSaved,
}: {
  visible: boolean;
  doctors: OpdDoctorOption[];
  selectedDoctorId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { colors: c, isDark, theme } = useAppTheme();
  const s = useMemo(() => createDiaryStyles(c, isDark, theme), [c, isDark, theme]);

  const [doctorId, setDoctorId] = useState(selectedDoctorId || "");
  const [date, setDate] = useState(isoToday());
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("17:00");
  const [duration, setDuration] = useState("00:15");
  const [weeks, setWeeks] = useState("4");
  const [selectedDays, setSelectedDays] = useState<string[]>([
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const doctor = useMemo(
    () => doctors.find((item) => item.id === doctorId),
    [doctors, doctorId],
  );

  const save = async () => {
    if (!doctor) {
      setError("Select a doctor before setting the diary.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await setOpdDiary({
        practitionerId: doctor.id,
        practitionerName: doctor.name,
        specializationId: 0,
        startDate: mondayOf(date),
        days: selectedDays,
        startTime,
        endTime,
        duration,
        weeks,
      });
      onSaved();
      onClose();
    } catch (e: any) {
      setError(e?.message || "Unable to set this doctor diary.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={s.overlay}>
        <View style={s.sheet}>
          <View style={s.header}>
            <View>
              <Text style={s.title}>Set Doctor Diary</Text>
              <Text style={s.subtitle}>
                Live booking slots are created from this schedule.
              </Text>
            </View>
            <Pressable onPress={onClose} style={s.close}>
              <Ionicons name="close" size={20} color={c.ink} />
            </Pressable>
          </View>
          <ScrollView
            contentContainerStyle={s.body}
            keyboardShouldPersistTaps="handled"
          >
            <ErrorNotice message={error} />
            <TaskSelect
              label="Consultant"
              value={doctorId}
              onChange={setDoctorId}
              required
              options={doctors.map((d) => ({
                value: d.id,
                label: d.name,
                detail: d.specialization || d.qualification,
              }))}
            />
            <DateField
              label="Week starting"
              value={date}
              onChange={setDate}
              required
              hint="Any selected date is safely saved from its Monday."
            />
            <View style={s.pair}>
              <View style={{ flex: 1 }}>
                <Field
                  label="Start time"
                  value={startTime}
                  placeholder="09:00"
                  keyboardType="numbers-and-punctuation"
                  onChangeText={setStartTime}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Field
                  label="End time"
                  value={endTime}
                  placeholder="17:00"
                  keyboardType="numbers-and-punctuation"
                  onChangeText={setEndTime}
                />
              </View>
            </View>
            <TaskSelect
              label="Slot duration"
              value={duration}
              onChange={setDuration}
              required
              options={[
                "00:05",
                "00:10",
                "00:15",
                "00:20",
                "00:30",
                "00:45",
                "01:00",
              ].map((v) => ({
                value: v,
                label:
                  v.replace("00:", "") +
                  (v.startsWith("00") ? " minutes" : " hour"),
              }))}
            />
            <TaskSelect
              label="Repeat for"
              value={weeks}
              onChange={setWeeks}
              required
              options={[1, 2, 4, 8, 12, 26, 52].map((v) => ({
                value: String(v),
                label: v + " week" + (v > 1 ? "s" : ""),
              }))}
            />
            <Text style={s.label}>Working days</Text>
            <View style={s.days}>
              {days.map((day) => {
                const active = selectedDays.includes(day);
                return (
                  <Pressable
                    key={day}
                    onPress={() =>
                      setSelectedDays((old) =>
                        active ? old.filter((x) => x !== day) : [...old, day],
                      )
                    }
                    style={[s.day, active && s.dayActive]}
                  >
                    <Text style={[s.dayText, active && s.dayTextActive]}>
                      {day.slice(0, 3)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Button
              title="Set live diary"
              busy={busy}
              disabled={!doctorId || !selectedDays.length}
              icon="calendar-outline"
              onPress={save}
            />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function createDiaryStyles(
  c: typeof ThemeColors,
  isDark: boolean,
  _theme: AppThemeName,
) {
  return StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: "rgba(15,23,42,.55)",
      justifyContent: "flex-end",
    },
    sheet: {
      maxHeight: "92%",
      backgroundColor: c.white,
      borderTopLeftRadius: 26,
      borderTopRightRadius: 26,
    },
    header: {
      padding: 18,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderBottomWidth: 1,
      borderColor: c.line,
    },
    title: { fontFamily: fonts.bold, fontSize: 18, color: c.ink },
    subtitle: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: c.muted,
      marginTop: 3,
    },
    close: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: c.soft,
      alignItems: "center",
      justifyContent: "center",
    },
    body: { padding: 18, paddingBottom: 28 },
    pair: { flexDirection: "row", gap: 10 },
    label: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: c.ink,
      marginBottom: 8,
    },
    days: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
    day: {
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: c.line,
      backgroundColor: isDark ? c.soft : "#F8FAFC",
    },
    dayActive: { backgroundColor: c.primary, borderColor: c.primary },
    dayText: { fontFamily: fonts.medium, color: c.ink, fontSize: 12 },
    dayTextActive: { color: "#FFFFFF", fontFamily: fonts.semibold },
  });
}
