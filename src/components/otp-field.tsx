import React from "react";
import { Field } from "./ui";
import { fonts } from "../theme";

export function OtpField({
  value,
  onChangeText,
  editable = true,
  autoFocus = false,
  label = "Verification code",
}: {
  value: string;
  onChangeText: (value: string) => void;
  editable?: boolean;
  autoFocus?: boolean;
  label?: string;
}) {
  return (
    <Field
      label={label}
      value={value}
      onChangeText={(text) => onChangeText(text.replace(/\D/g, "").slice(0, 6))}
      keyboardType="number-pad"
      inputMode="numeric"
      maxLength={6}
      autoComplete="one-time-code"
      textContentType="oneTimeCode"
      autoCorrect={false}
      editable={editable}
      autoFocus={autoFocus}
      placeholder="000000"
      style={{
        letterSpacing: 6,
        textAlign: "center",
        fontSize: 22,
        fontFamily: fonts.medium,
      }}
    />
  );
}
