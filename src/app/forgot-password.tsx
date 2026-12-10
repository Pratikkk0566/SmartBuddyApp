import React, { useState } from "react";
import { Pressable } from "react-native";
import { Stack, router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  Button,
  Card,
  ErrorNotice,
  Field,
  Heading,
  Muted,
  Screen,
  swal,
} from "../components/ui";
import { resetPassword } from "../services/auth";
import { colors as c } from "../theme";
export default function ForgotPassword() {
  const [step, setStep] = useState(0),
    [email, setEmail] = useState(""),
    [userId, setUser] = useState(""),
    [otp, setOtp] = useState(""),
    [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit() {
    if (busy) return;
    if (!userId.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email and user ID.");
      return;
    }
    if (step === 1 && !/^\d{6}$/.test(otp)) {
      setError("Enter the 6-digit OTP.");
      return;
    }
    if (step === 2 && (password.length < 6 || password !== confirm)) {
      setError("Use at least 6 characters and ensure both passwords match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (step === 0)
        await resetPassword("sendEmailOTP", {
          email: email.trim(),
          userId: userId.trim(),
        });
      if (step === 1)
        await resetPassword("verifyOTP", {
          userOtp: otp,
          userId: userId.trim(),
        });
      if (step === 2)
        await resetPassword("updatePassword", {
          password,
          email: email.trim(),
          userId: userId.trim(),
        });
      if (step === 2) {
        setPassword("");
        setConfirm("");
        setOtp("");
        swal.success(
          "Password Updated",
          "Your password has been changed successfully. You can now log in.",
        );
      }
      setStep(step + 1);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Unable to reset password.";
      setError(msg);
      swal.error("Reset Password Failed", msg);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen>
      <Stack.Screen
        options={{
          title: "Reset password",
          headerLeft: () => (
            <Pressable
              onPress={() => router.replace("/login")}
              hitSlop={10}
              style={{ marginRight: 12, padding: 4 }}
              accessibilityRole="button"
              accessibilityLabel="Back to login"
            >
              <Ionicons name="arrow-back" size={22} color={c.ink} />
            </Pressable>
          ),
        }}
      />
      <Heading
        title={step === 3 ? "Password updated" : "Reset your password"}
        subtitle={
          [
            "Enter your registered account details.",
            "Check your email for the verification code.",
            "Choose your new password.",
            "You can now sign in with your new password.",
          ][step]
        }
      />
      <Card>
        {step < 3 ? (
          <>
            <Field
              label="User ID"
              value={userId}
              onChangeText={setUser}
              autoCapitalize="none"
              editable={step === 0 && !busy}
            />
            <Field
              label="Registered email"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              editable={step === 0 && !busy}
            />
            {step === 1 ? (
              <Field
                label="Email OTP"
                value={otp}
                onChangeText={setOtp}
                maxLength={6}
                keyboardType="number-pad"
                autoComplete="one-time-code"
              />
            ) : null}
            {step === 2 ? (
              <>
                <Field
                  label="New password"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                />
                <Field
                  label="Confirm new password"
                  value={confirm}
                  onChangeText={setConfirm}
                  secureTextEntry
                />
              </>
            ) : null}
            <ErrorNotice message={error} />
            <Button
              title={["Send email OTP", "Verify OTP", "Update password"][step]}
              busy={busy}
              onPress={submit}
            />
          </>
        ) : (
          <>
            <Muted>Your password was successfully reset.</Muted>
            <Button
              title="Back to login"
              onPress={() => router.replace("/login")}
            />
          </>
        )}
      </Card>
    </Screen>
  );
}
