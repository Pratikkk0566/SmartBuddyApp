import React, { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppTheme } from "../../../core/theme-preferences";
import { colors as baseColors, fonts } from "../../../theme";
import { Button, Field, swal } from "../../../components/ui";
import { saveOpdPatientNote, type OpdPatientNoteItem } from "../../../services/opd";
import { SectionCard, createSectionStyles } from "./opd-section-ui";

export function OpdNotesSection({
  patientId,
  notesList,
  onSaved,
}: {
  patientId: string;
  notesList: OpdPatientNoteItem[];
  onSaved: () => void;
}) {
  const { colors: c, isDark } = useAppTheme();
  const s = useMemo(() => createStyles(c), [c]);
  const sec = useMemo(() => createSectionStyles(c, isDark), [c, isDark]);

  const [noteText, setNoteText] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!noteText.trim()) return;
    setSaving(true);
    try {
      await saveOpdPatientNote(patientId, noteText);
      setNoteText("");
      onSaved();
      swal.success("Saved", "Note saved successfully.");
    } catch (e: unknown) {
      swal.error("Error", e instanceof Error ? e.message : "Failed to save note.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SectionCard icon="create-outline" title="Add Patient Note">
        <Field
          label="Note"
          placeholder="Enter clinical or administrative note..."
          value={noteText}
          onChangeText={setNoteText}
          multiline
        />
        <Button
          title="Save Note"
          icon="save-outline"
          busy={saving}
          disabled={!noteText.trim()}
          onPress={handleSave}
        />
      </SectionCard>

      <SectionCard icon="document-text-outline" title={`Saved Notes (${notesList.length})`}>
        {notesList.length ? (
          notesList.map((n) => (
            <View key={n.id} style={s.noteCard}>
              <Text style={s.noteBody}>{n.notes}</Text>
              <Text style={s.noteMeta}>
                {[n.addedBy, n.dateTime].filter(Boolean).join(" • ") || "Recorded"}
              </Text>
            </View>
          ))
        ) : (
          <Text style={sec.help}>No notes recorded for this patient yet.</Text>
        )}
      </SectionCard>
    </>
  );
}

function createStyles(c: typeof baseColors) {
  return StyleSheet.create({
    noteCard: {
      padding: 12,
      borderRadius: 12,
      backgroundColor: c.background,
      borderWidth: 1,
      borderColor: c.line,
      gap: 4,
    },
    noteBody: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: c.ink,
      lineHeight: 19,
    },
    noteMeta: {
      fontFamily: fonts.medium,
      fontSize: 11,
      color: c.muted,
    },
  });
}
