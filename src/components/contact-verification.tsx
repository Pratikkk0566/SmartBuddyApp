import React, { useState } from "react";
import { Button, Card, ErrorNotice, Field, Label, Muted } from "./ui";
import { contactVerification } from "../services/contact-verification";
export function ContactVerification() {
  const [channel, setChannel] = useState<"email" | "mobile">("mobile"),
    [contact, setContact] = useState(""),
    [otp, setOtp] = useState("");
  const [sent, setSent] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [verified, setVerified] = useState(false);
  async function act() {
    setBusy(true);
    setError("");
    try {
      await contactVerification(
        channel,
        sent ? "verify" : "send",
        contact,
        otp,
      );
      if (sent) setVerified(true);
      else setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <Label>Verify contact details</Label>
      <Button
        title={channel === "mobile" ? "Switch to email" : "Switch to mobile"}
        secondary
        disabled={busy}
        onPress={() => {
          setChannel(channel === "mobile" ? "email" : "mobile");
          setContact("");
          setOtp("");
          setSent(false);
          setVerified(false);
          setError("");
        }}
      />
      <Field
        label={channel === "mobile" ? "Mobile number" : "Email"}
        value={contact}
        onChangeText={setContact}
        keyboardType={channel === "mobile" ? "phone-pad" : "email-address"}
        autoCapitalize="none"
        editable={!sent && !busy}
      />
      {sent && !verified ? (
        <Field
          label="OTP"
          value={otp}
          onChangeText={setOtp}
          keyboardType="number-pad"
          maxLength={6}
          autoComplete="one-time-code"
        />
      ) : null}
      <ErrorNotice message={error} />
      {verified ? (
        <Muted>Contact verified successfully.</Muted>
      ) : (
        <Button
          title={sent ? "Verify OTP" : "Send OTP"}
          busy={busy}
          onPress={act}
        />
      )}
      {sent ? (
        <Button
          title="Start again"
          secondary
          disabled={busy}
          onPress={() => {
            setSent(false);
            setVerified(false);
            setOtp("");
            setError("");
          }}
        />
      ) : null}
    </Card>
  );
}
