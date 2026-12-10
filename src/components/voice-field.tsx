import React, { useState } from "react";
import { Pressable } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Field, ErrorNotice, type IconName } from "./ui";
import { useDictation } from "../features/voice/use-dictation";
import {
  spokenDate,
  spokenTime,
  spokenNumber,
} from "../features/clinical/voice-parser";
import { colors } from "../theme";
import type { TextInputProps } from "react-native";
export function VoiceField({
  label,
  voiceFormat = "text",
  language = "en-IN",
  onChangeText,
  ...props
}: TextInputProps & {
  label: string;
  voiceFormat?: "text" | "number" | "date" | "time";
  language?: string;
  icon?: IconName;
}) {
  const [error, setError] = useState("");
  const speech = useDictation(props.editable === false);
  return (
    <>
      <Field
        label={label}
        {...props}
        onChangeText={(value) => {
          speech.cancel();
          setError("");
          onChangeText?.(value);
        }}
        trailing={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              (speech.active ? "Stop speaking " : "Speak ") + label
            }
            disabled={props.editable === false}
            onPress={() => {
              if (speech.active) {
                speech.cancel();
                return;
              }
              setError("");
              speech.start({
                language,
                onFinal: (text) => {
                  const value =
                    voiceFormat === "number"
                      ? spokenNumber(text)
                      : voiceFormat === "date"
                        ? spokenDate(text)
                        : voiceFormat === "time"
                          ? spokenTime(text)
                          : text;
                  if (value === null)
                    setError(
                      "Could not recognize a clear " +
                        voiceFormat +
                        ". Please retry or type it.",
                    );
                  else onChangeText?.(value);
                },
              });
            }}
            style={{ padding: 12 }}
          >
            <Ionicons
              name={speech.active ? "stop-circle-outline" : "mic-outline"}
              size={21}
              color={props.editable === false ? colors.muted : colors.primary}
            />
          </Pressable>
        }
      />
      <ErrorNotice message={error || speech.error} />
    </>
  );
}
