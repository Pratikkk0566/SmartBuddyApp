import { Pressable, StyleSheet, Text, View } from "react-native";
import React, { useEffect, useRef, useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Redirect, Stack, router } from "expo-router";
import {
  Button,
  Card,
  ErrorNotice,
  Field,
  IconBadge,
  Muted,
  Screen,
  swal,
} from "../components/ui";
import { OtpField } from "../components/otp-field";
import { useAuth } from "../core/auth";
import { getSessionGeneration } from "../core/client";
import { useCooldown } from "../hooks/useCooldown";
import {
  invalidateOtpChallenge,
  sendOtp,
  verifyOtp,
  type LoginOtpChallenge,
} from "../services/auth";
import { type ContactChannel } from "../services/contact-verification";
import { colors as c, fonts } from "../theme";

export default function Otp() {
  const { session, logout } = useAuth();
  if (!session) return <Redirect href="/login" />;
  if (session.verified) return <Redirect href="/(tabs)" />;
  return <LoginOtpForm key={getSessionGeneration()} onCancel={logout} />;
}
function LoginOtpForm({ onCancel }: { onCancel: () => Promise<void> }) {
  const [channel, setChannel] = useState<ContactChannel>("email");
  const [contacts, setContacts] = useState({ email: "", mobile: "" });
  const [challenge, setChallenge] = useState<LoginOtpChallenge | null>(null);
  const challengeRef = useRef<LoginOtpChallenge | null>(null);
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false),
    [sending, setSending] = useState(false),
    [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState("");
  const {
    remaining: cooldown,
    start: startCooldown,
    reset: resetCooldown,
  } = useCooldown();
  const operation = useRef(false),
    alive = useRef(true);
  const locked = busy || sending || cancelling;
  const isEmail = channel === "email";
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      invalidateOtpChallenge(challengeRef.current);
    };
  }, []);
  function choose(next: ContactChannel) {
    if (operation.current) return;
    invalidateOtpChallenge(challengeRef.current);
    challengeRef.current = null;
    setChallenge(null);
    setChannel(next);
    setOtp("");
    setError("");
    resetCooldown();
  }
  async function send() {
    if (operation.current || cooldown > 0) return;
    operation.current = true;
    setSending(true);
    setError("");
    try {
      const next = await sendOtp(
        channel,
        challengeRef.current?.contact || contacts[channel],
      );
      if (!alive.current) {
        invalidateOtpChallenge(next);
        return;
      }
      challengeRef.current = next;
      setChallenge(next);
      setOtp("");
      startCooldown(300);
    } catch (e) {
      if (alive.current) {
        const msg =
          e instanceof Error ? e.message : "Unable to send OTP. Please retry.";
        setError(msg);
        swal.error("OTP Error", msg);
      }
    } finally {
      operation.current = false;
      if (alive.current) setSending(false);
    }
  }
  async function verify(code = otp) {
    const sent = challengeRef.current;
    if (operation.current || !sent) return;
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the 6-digit verification code.");
      return;
    }
    operation.current = true;
    setBusy(true);
    setError("");
    try {
      await verifyOtp(code, sent);
      if (alive.current) router.replace("/(tabs)");
    } catch (e) {
      if (alive.current) {
        const msg = e instanceof Error ? e.message : "Verification failed.";
        setError(msg);
        swal.error("Verification Failed", msg);
      }
    } finally {
      operation.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function cancel() {
    if (operation.current) return;
    operation.current = true;
    setCancelling(true);
    setError("");
    invalidateOtpChallenge(challengeRef.current);
    try {
      await onCancel();
      if (alive.current) router.replace("/login");
    } catch (e) {
      if (alive.current)
        setError(e instanceof Error ? e.message : "Unable to cancel sign in.");
    } finally {
      operation.current = false;
      if (alive.current) setCancelling(false);
    }
  }
  return (
    <Screen contentStyle={{ maxWidth: 480 }}>
      <Stack.Screen
        options={{
          title: "Verify your account",
          headerLeft: () => (
            <Pressable
              onPress={() => {
                void cancel();
              }}
              hitSlop={10}
              style={{ marginRight: 12, padding: 4 }}
              accessibilityRole="button"
              accessibilityLabel="Cancel verification"
            >
              <Ionicons name="arrow-back" size={22} color={c.ink} />
            </Pressable>
          ),
        }}
      />
      <View style={s.intro}>
        <IconBadge name="shield-checkmark-outline" tone="teal" size={46} />
        <View style={{ flex: 1 }}>
          <Text style={s.eyebrow}>SECURE SIGN IN</Text>
          <Text accessibilityRole="header" style={s.title}>
            Verify your account
          </Text>
        </View>
      </View>
      <Card>
        <Text style={s.label}>
          {challenge
            ? "Enter your verification code"
            : "Choose your verification method"}
        </Text>
        <Muted>
          {challenge
            ? "We sent a code to " + challenge.contact + "."
            : "Choose Email or Mobile and enter the contact where you want to receive your OTP."}
        </Muted>
        <View style={s.channels} accessibilityRole="tablist">
          {(["email", "mobile"] as const).map((value) => {
            const selected = value === channel;
            return (
              <Pressable
                key={value}
                accessibilityRole="tab"
                accessibilityLabel={value === "email" ? "Email" : "Mobile"}
                accessibilityState={{ selected, disabled: locked }}
                aria-selected={selected}
                aria-disabled={locked}
                disabled={locked}
                onPress={() => {
                  if (!selected) choose(value);
                }}
                style={[
                  s.channel,
                  selected && s.selected,
                  locked && { opacity: 0.6 },
                ]}
              >
                <Ionicons
                  name={
                    value === "email"
                      ? "mail-outline"
                      : "phone-portrait-outline"
                  }
                  size={20}
                  color={selected ? c.white : c.muted}
                />
                <Text style={[s.channelText, selected && s.selectedText]}>
                  {value === "email" ? "Email" : "Mobile"}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {challenge ? (
          <>
            <View style={s.destination}>
              <Text style={s.destinationLabel}>
                {isEmail ? "EMAIL ADDRESS" : "MOBILE NUMBER"}
              </Text>
              <Text selectable style={s.destinationText}>
                {challenge.contact}
              </Text>
            </View>
            <OtpField
              key={challenge.contact + ":" + channel}
              value={otp}
              autoFocus
              editable={!locked}
              onChangeText={(value) => {
                setOtp(value);
                setError("");
                if (value.length === 6) void verify(value);
              }}
            />
          </>
        ) : (
          <Field
            label={isEmail ? "Email address" : "Mobile number"}
            icon={isEmail ? "mail-outline" : "phone-portrait-outline"}
            placeholder={
              isEmail
                ? "Enter your email address"
                : "Enter your 10-digit mobile number"
            }
            keyboardType={isEmail ? "email-address" : "phone-pad"}
            autoComplete={isEmail ? "email" : "tel"}
            autoCapitalize="none"
            autoCorrect={false}
            value={contacts[channel]}
            editable={!locked}
            onChangeText={(value) => {
              setContacts((previous) => ({ ...previous, [channel]: value }));
              setError("");
            }}
            onSubmitEditing={() => {
              void send();
            }}
          />
        )}
        <ErrorNotice message={error} />
        {challenge ? (
          <>
            <Button
              title="Verify & continue"
              onPress={() => {
                void verify();
              }}
              busy={busy}
              disabled={otp.length !== 6 || sending || cancelling}
            />
            <Button
              title={
                cooldown ? "Resend code in " + cooldown + "s" : "Resend code"
              }
              secondary
              busy={sending}
              disabled={cooldown > 0 || busy || cancelling}
              onPress={() => {
                void send();
              }}
            />
            <Button
              title={isEmail ? "Change email" : "Change mobile"}
              secondary
              disabled={locked}
              onPress={() => choose(channel)}
            />
          </>
        ) : (
          <Button
            title={isEmail ? "Send email OTP" : "Send mobile OTP"}
            icon="arrow-forward"
            busy={sending}
            disabled={busy || cancelling}
            onPress={() => {
              void send();
            }}
          />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cancel sign in"
          accessibilityState={{ disabled: locked, busy: cancelling }}
          disabled={locked}
          onPress={() => {
            void cancel();
          }}
          style={[s.cancel, locked && { opacity: 0.5 }]}
        >
          <Text style={s.cancelText}>
            {cancelling ? "Cancelling..." : "Cancel sign in"}
          </Text>
        </Pressable>
      </Card>
    </Screen>
  );
}
const s = StyleSheet.create({
  intro: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 18,
  },
  eyebrow: {
    color: c.accent,
    fontFamily: fonts.semibold,
    fontSize: 9,
    letterSpacing: 1.3,
    marginBottom: 3,
  },
  title: {
    color: c.ink,
    fontFamily: fonts.semibold,
    fontSize: 21,
    lineHeight: 29,
  },
  label: {
    color: c.ink,
    fontFamily: fonts.semibold,
    fontSize: 14,
    marginBottom: 8,
  },
  channels: {
    flexDirection: "row",
    backgroundColor: c.background,
    borderRadius: 14,
    padding: 5,
    gap: 5,
    marginVertical: 20,
  },
  channel: {
    flex: 1,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
    borderRadius: 10,
  },
  selected: { backgroundColor: c.primary },
  channelText: { color: c.muted, fontFamily: fonts.semibold, fontSize: 13 },
  selectedText: { color: c.white },
  destination: {
    backgroundColor: c.tealSoft,
    borderRadius: 12,
    padding: 14,
    marginBottom: 18,
  },
  destinationLabel: {
    color: c.accent,
    fontFamily: fonts.semibold,
    fontSize: 9,
    letterSpacing: 1.1,
    marginBottom: 4,
  },
  destinationText: { color: c.ink, fontFamily: fonts.medium, fontSize: 14 },
  cancel: {
    minHeight: 44,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 4,
  },
  cancelText: { color: c.muted, fontFamily: fonts.medium, fontSize: 12 },
});
