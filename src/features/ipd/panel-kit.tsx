import React, { useEffect, useRef, useState } from "react";
import { Text } from "react-native";
import { Label, Button, ErrorNotice, Muted, swal } from "../../components/ui";
import { TaskSheet } from "../../components/form-controls";
import { RecordCard, RecordList } from "../../components/records";
import {
  getSessionGeneration,
  assertSessionGeneration,
} from "../../core/client";
import { text, type RecordData } from "../../core/contracts";
import type { AssistantField } from "./assistant-model";
export const field = (
  key: string,
  label: string,
  format: AssistantField["format"] = "text",
  aliases: string[] = [],
): AssistantField => ({ key, label, format, aliases });
export function choice(
  key: string,
  label: string,
  list: RecordData[],
  ...labels: string[]
): AssistantField {
  return {
    key,
    label,
    format: "select",
    options: list
      .map((r) => ({
        value: text(r, "id", "bedid", "value"),
        label: text(r, ...labels, "name"),
      }))
      .filter((o) => o.value && o.label),
  };
}
export function RecordResults({
  data,
  error,
  loading,
}: {
  data: RecordData[] | null;
  error?: string;
  loading?: boolean;
}) {
  return (
    <>
      <ErrorNotice message={error || ""} />
      {loading ? (
        <Muted>Loading...</Muted>
      ) : data?.length ? (
        <RecordList items={data} />
      ) : !error ? (
        <Muted>No records available.</Muted>
      ) : null}
    </>
  );
}
export function useIpdAction(patient?: RecordData) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [review, setReview] = useState<{
      title: string;
      details: RecordData;
      action: () => Promise<unknown>;
      after?: () => void | Promise<unknown>;
    } | null>(null);
  const lock = useRef(false),
    alive = useRef(true),
    generation = useRef(getSessionGeneration());
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function run(
    action: () => Promise<unknown>,
    after?: () => void | Promise<unknown>,
  ) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      assertSessionGeneration(generation.current);
      await action();
      assertSessionGeneration(generation.current);
      if (!alive.current) return;
      setReview(null);
      setMessage("Server confirmed the update.");
      swal.success("Success", "Server confirmed the update.");
      await after?.();
    } catch (e) {
      if (alive.current) {
        const msg = e instanceof Error ? e.message : "The operation failed.";
        setError(msg);
        swal.error("Operation Failed", msg);
        throw e;
      }
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  const prompt = (
    title: string,
    details: RecordData,
    action: () => Promise<unknown>,
    after?: () => void | Promise<unknown>,
  ) => {
    setError("");
    setMessage("");
    setReview({ title, details, action, after });
  };
  const feedback = (
    <>
      <ErrorNotice message={error} />
      {message ? <Muted>{message}</Muted> : null}
      <TaskSheet
        title={review?.title || "Review action"}
        visible={!!review}
        onClose={() => {
          if (!busy) setReview(null);
        }}
      >
        {review ? (
          <>
            {patient ? (
              <>
                <Label>{text(patient, "patient_name", "patientname")}</Label>
                <Muted>
                  {[
                    text(patient, "uhid") ? `UHID: ${text(patient, "uhid")}` : "",
                    text(patient, "ipdseqno", "ipdno")
                      ? `IPD: ${text(patient, "ipdseqno", "ipdno")}`
                      : [text(patient, "wardname"), text(patient, "bedname")]
                          .filter(Boolean)
                          .join(" / "),
                  ]
                    .filter(Boolean)
                    .join(" • ") || "Selected patient"}
                </Muted>
              </>
            ) : null}
            <RecordCard item={review.details} />
            <ErrorNotice message={error} />
            <Text>
              Confirm this action for the selected patient and admission.
            </Text>
            <Button
              title="Confirm IPD action"
              busy={busy}
              onPress={() => {
                const actionTitle = review.title || "Confirm IPD Action";
                swal.confirm({
                  title: `${actionTitle}?`,
                  text: "Are you sure you want to proceed with this IPD update?",
                  confirmButtonText: "Yes, Confirm",
                  cancelButtonText: "Cancel",
                  onConfirm: () =>
                    void run(review.action, review.after).catch(() => {}),
                });
              }}
            />
          </>
        ) : null}
      </TaskSheet>
    </>
  );
  return { busy, error, prompt, run, feedback };
}
