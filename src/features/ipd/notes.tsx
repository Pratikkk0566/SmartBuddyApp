import React, { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { Button, Card, Empty, ErrorNotice, Label, Loading, Muted, swal } from "../../components/ui";
import { useResource } from "../../hooks/useResource";
import { loadPatientRecords, saveNote } from "../../services/data";
import { endpoints } from "../../config/api";
import { request } from "../../core/client";
import { confirmedMutation } from "../../core/mutations";
import { text, type RecordData } from "../../core/contracts";
import { observationContext } from "../clinical/model";
import { checkScope, ipdSession } from "../../services/ipd";
import { IpdFormFields } from "./form";
import { useIpdAction, field } from "./panel-kit";
function admissionDay(admissionDate: string) {
  const raw = admissionDate.trim().split(" ")[0];
  const dmy = /^(\d{2})-(\d{2})-(\d{4})$/.exec(raw);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  const start = dmy
    ? new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]))
    : iso
      ? new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))
      : new Date(raw);
  if (Number.isNaN(start.getTime())) return 1;
  const today = new Date();
  const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime();
  const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  return Math.max(1, Math.ceil((todayDay - startDay) / 86400000));
}

function formatNoteDate(date: Date) {
  if (Number.isNaN(date.getTime())) return "Date not available";
  const hours = date.getHours();
  const suffix = hours >= 12 ? "PM" : "AM";
  const hour = hours % 12 || 12;
  return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()} ${String(hour).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")} ${suffix}`;
}

function noteDate(value: unknown) {
  const raw = String(value ?? "").trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(raw);
  if (iso) {
    return formatNoteDate(new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), Number(iso[4]), Number(iso[5]), Number(iso[6] || 0)));
  }
  const dmy = /^(\d{2})-(\d{2})-(\d{4})[ T](\d{2}):(\d{2})/.exec(raw);
  if (dmy) return formatNoteDate(new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]), Number(dmy[4]), Number(dmy[5])));
  const slash = /^(\d{2})\/(\d{2})\/(\d{4})[ T](\d{2}):(\d{2})\s*(AM|PM)?/i.exec(raw);
  if (slash) {
    let hours = Number(slash[4]);
    const meridiem = slash[6]?.toUpperCase();
    if (meridiem === "PM" && hours < 12) hours += 12;
    if (meridiem === "AM" && hours === 12) hours = 0;
    return formatNoteDate(new Date(Number(slash[3]), Number(slash[2]) - 1, Number(slash[1]), hours, Number(slash[5])));
  }
  return raw || "Date not available";
}

function activeNote(note: RecordData) {
  const status = text(note, "status").toLowerCase();
  return !status || (status !== "0" && status !== "false");
}

export function NotesPanel({ patient }: { patient: RecordData }) {
  const day = useMemo(() => admissionDay(text(patient, "admissiondate")), [patient]);
  const [v, setV] = useState<Record<string, string>>({ day: String(day), notes: "" });
  const [editing, setEditing] = useState<RecordData | null>(null);
  const action = useIpdAction(patient || undefined);
  const resource = useResource(useCallback(() => loadPatientRecords("notes", patient), [patient]));
  const notes = (resource.data || []).filter(activeNote);

  const update = (item: RecordData, notesText: string) => {
    try {
      checkScope(item, patient);
    } catch {
      observationContext(patient);
    }
    const clean = notesText.trim();
    if (!clean) throw new Error("Enter a clinical note.");
    const context = observationContext(patient), session = ipdSession();
    return confirmedMutation("note:" + context.patientId + ":" + context.admissionId, () =>
      request(endpoints.saveNotes, {
        method: "POST",
        patientId: context.patientId,
        body: {
          admissiondate: text(patient, "admissiondate"),
          ipdid: context.admissionId,
          notes: clean,
          day: Number(text(item, "day")) || day,
          id: Number(text(item, "id")) || 0,
          createdByUserId: text(item, "createdByUserId", "createdBy", "userid") || session.userId,
          status: 1,
        },
      }),
    );
  };
  const save = () => editing ? update(editing, v.notes) : saveNote(patient, v.notes.trim(), day);
  const after = async () => {
    setV({ day: String(day), notes: "" });
    setEditing(null);
    await resource.reload();
  };
  return (
    <>
      <Card>
        <Label>{editing ? "Edit day-to-day note" : `Enter notes for (Day: ${day})`}</Label>
        <Muted>{editing ? `Editing note from ${noteDate(editing.date || editing.createdDate)}` : "Add a clinical note for this admission day."}</Muted>
        <ErrorNotice message={resource.error} />
        <IpdFormFields id="day-to-day-notes" title="Day-to-day notes" fields={[field("notes", "Notes", undefined, ["note", "day to day notes"])]} values={v} onChange={setV} onSubmit={() => action.run(save, after)} disabled={action.busy} />
        <Button
          title={editing ? "Update note" : "Save note"}
          busy={action.busy}
          disabled={!v.notes.trim()}
          onPress={() => {
            swal.confirm({
              title: editing ? "Update Clinical Note?" : "Save Clinical Note?",
              text: editing ? `Save changes to clinical note for Day ${v.day}?` : `Save clinical note for Day ${day}?`,
              confirmButtonText: editing ? "Yes, Update" : "Yes, Save",
              cancelButtonText: "Cancel",
              onConfirm: () => void action.run(save, after),
            });
          }}
        />
        {editing ? <Button title="Cancel edit" secondary disabled={action.busy} onPress={() => { setEditing(null); setV({ day: String(day), notes: "" }); }} /> : null}
        {action.feedback}
      </Card>
      <Card>
        <Label>Previous notes</Label>
        {resource.loading ? <Loading /> : null}
        <ErrorNotice message={resource.error} />
        {!resource.loading && !notes.length && !resource.error ? <Empty title="No previous notes" description="Saved day-to-day notes will appear here." icon="create-outline" /> : null}
        {notes.map((note, index) => {
          const id = text(note, "id") || String(index);
          return <Card key={id}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 10, marginBottom: 5 }}>
              <Label>Day {text(note, "day") || "-"}</Label>
              <Muted>{noteDate(note.date || note.createdDate || note.created_date || note.updatedDate || note.lastmodified || note.created_at)}</Muted>
            </View>
            <Muted>By {text(note, "createdByUserId", "createdBy", "userid") || "Staff"}</Muted>
            <Label>{text(note, "notes") || "No note text"}</Label>
            <Button title="Edit" secondary disabled={action.busy || !text(note, "id")} onPress={() => { setEditing(note); setV({ day: text(note, "day") || String(day), notes: text(note, "notes") }); }} />
          </Card>;
        })}
      </Card>
    </>
  );
}
