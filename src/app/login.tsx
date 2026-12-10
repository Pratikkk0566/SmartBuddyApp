import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { AuthShell } from "../components/auth-shell";
import { Button, ErrorNotice, Field, IconBadge, swal } from "../components/ui";
import {
  completeLoginWithoutOtp,
  LOGIN_OTP_REQUIRED,
  login,
} from "../services/auth";
import { colors as c, fonts } from "../theme";
export default function Login() {
  const [username, setUsername] = useState(""),
    [password, setPassword] = useState("");
  const [hidden, setHidden] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit() {
    if (busy) return;
    if (!username.trim() || !password.trim()) {
      setError("Please enter your username and password.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await login(username, password);
      setPassword("");
      if (LOGIN_OTP_REQUIRED) {
        router.push("/otp");
      } else {
        // Temporary direct-home mode; OTP remains available behind the flag.
        await completeLoginWithoutOtp();
        router.replace("/(tabs)");
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Sign-in failed.";
      setError(msg);
      swal.error("Sign-in Failed", msg);
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthShell>
      <View style={s.intro}>
        {/* <IconBadge name="hand-left-outline" size={48} /> */}
        <Text style={s.eyebrow}>WELCOME BACK</Text>
        <Text accessibilityRole="header" style={s.title}>
          Login to SmartBuddy
        </Text>
        <Text style={s.subtitle}>
          A fresh start to a more connected workday.
        </Text>
      </View>
      <Field
        label="Username"
        icon="person-outline"
        placeholder="Enter your username"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        value={username}
        onChangeText={(value) => {
          setUsername(value);
          if (error) setError("");
        }}
        editable={!busy}
        returnKeyType="next"
      />
      <Field
        label="Password"
        icon="lock-closed-outline"
        placeholder="Enter your password"
        autoCapitalize="none"
        secureTextEntry={hidden}
        autoComplete="current-password"
        value={password}
        onChangeText={(value) => {
          setPassword(value);
          if (error) setError("");
        }}
        editable={!busy}
        onSubmitEditing={submit}
        returnKeyType="go"
        trailing={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? "Show password" : "Hide password"}
            accessibilityState={{ checked: !hidden }}
            onPress={() => setHidden(!hidden)}
            hitSlop={8}
            style={s.eye}
          >
            <Ionicons
              name={hidden ? "eye-outline" : "eye-off-outline"}
              size={20}
              color={c.muted}
            />
          </Pressable>
        }
      />
      <View style={s.links}>
        <View style={s.secureLabel}>
          <Ionicons
            name="shield-checkmark-outline"
            size={14}
            color={c.accent}
          />
          <Text style={s.secureText}>
            {LOGIN_OTP_REQUIRED ? "OTP protected" : "Direct sign-in enabled"}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/forgot-password")}
          style={{ paddingVertical: 9 }}
        >
          <Text style={s.link}>Forgot password?</Text>
        </Pressable>
      </View>
      <ErrorNotice message={error} />
      <Button title="Login" icon="arrow-forward" busy={busy} onPress={submit} />
      <View style={s.divider} />
      <View style={s.foot}>
        <View style={s.footIcon}>
          <Ionicons name="sparkles-outline" size={17} color={c.accent} />
        </View>
        <Text style={s.footText}>
          Patient care, people and priorities.{"\n"}Together in one place.
        </Text>
      </View>
    </AuthShell>
  );
}
const s = StyleSheet.create({
  intro: { marginBottom: 29 },
  eyebrow: {
    color: c.accent,
    letterSpacing: 1.8,
    fontSize: 12,
    fontFamily: fonts.semibold,
    marginTop: 22,
    marginBottom: 8,
  },
  title: {
    fontFamily: fonts.semibold,
    color: c.ink,
    fontSize: 28,
    lineHeight: 39,
    letterSpacing: -0.9,
  },
  subtitle: {
    color: c.muted,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 22,
    marginTop: 9,
  },
  eye: { padding: 11 },
  links: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginTop: -7,
    marginBottom: 15,
    flexWrap: "wrap",
  },
  link: { color: c.primary, fontFamily: fonts.semibold, fontSize: 11 },
  secureLabel: { flexDirection: "row", alignItems: "center", gap: 5 },
  secureText: { fontFamily: fonts.regular, color: c.muted, fontSize: 10 },
  divider: {
    backgroundColor: c.line,
    height: 1,
    marginTop: 27,
    marginBottom: 20,
  },
  foot: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  footIcon: {
    width: 37,
    height: 37,
    borderRadius: 12,
    backgroundColor: c.tealSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  footText: {
    fontFamily: fonts.regular,
    color: c.muted,
    fontSize: 10,
    lineHeight: 19,
  },
});
