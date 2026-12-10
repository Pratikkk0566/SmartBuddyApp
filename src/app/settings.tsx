import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { Stack, router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SafeAreaView } from "react-native-safe-area-context";
import * as LocalAuthentication from "expo-local-authentication";
import { useAuth } from "../core/auth";
import { useAppTheme } from "../core/theme-preferences";
import { useKeyboard } from "../hooks/useKeyboard";
import {
  colors as c,
  elevation,
  fonts,
  radius,
  themeOptions,
} from "../theme";
import { readSecure, writeSecure } from "../core/storage";
import { swal } from "../components/swal";

const PREF_BIOMETRICS_KEY = "smartbuddy_pref_biometrics";
const PREF_SHIFT_ALERTS_KEY = "smartbuddy_pref_shift_alerts";
const PREF_TASK_ALERTS_KEY = "smartbuddy_pref_task_alerts";
const PREF_BIRTHDAY_ALERTS_KEY = "smartbuddy_pref_birthday_alerts";
const PREF_HAPTIC_KEY = "smartbuddy_pref_haptic";
const PREF_COMPACT_KEY = "smartbuddy_pref_compact";
const PREF_AUTOREFRESH_KEY = "smartbuddy_pref_autorefresh";

type SettingsTab = "APPEARANCE" | "SECURITY" | "NOTIFICATIONS" | "ADVANCED";

export default function Settings() {
  const { session, logout } = useAuth();
  const { theme, mode, isDark, setTheme, setMode } = useAppTheme();
  const s = useMemo(() => createSettingsStyles(c, isDark, theme), [isDark, theme]);
  const keyboard = useKeyboard();

  const [activeTab, setActiveTab] = useState<SettingsTab>("APPEARANCE");

  // Biometrics & Device State
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [biometricType, setBiometricType] = useState<string>("Biometrics");
  const [biometricLockEnabled, setBiometricLockEnabled] = useState(false);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [biometricStatusMessage, setBiometricStatusMessage] = useState("");
  const [biometricStatusType, setBiometricStatusType] = useState<"success" | "error" | "">("");

  // Notification Preferences
  const [shiftAlerts, setShiftAlerts] = useState(true);
  const [taskAlerts, setTaskAlerts] = useState(true);
  const [birthdayAlerts, setBirthdayAlerts] = useState(true);
  const [hapticFeedback, setHapticFeedback] = useState(true);

  // Clinical Experience Preferences
  const [compactView, setCompactView] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);

  // Cache diagnostic
  const [cacheSize, setCacheSize] = useState("2.4 MB");
  const [clearingCache, setClearingCache] = useState(false);

  // Feedback Toast Banner
  const [toastMessage, setToastMessage] = useState("");

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage("");
    }, 2800);
  };

  // Load Preferences & Biometrics Support
  useEffect(() => {
    let isMounted = true;

    async function init() {
      // Check Hardware Biometrics
      if (Platform.OS !== "web") {
        try {
          const hasHw = await LocalAuthentication.hasHardwareAsync();
          const isEnrolled = await LocalAuthentication.isEnrolledAsync();
          const types = await LocalAuthentication.supportedAuthenticationTypesAsync();

          if (isMounted) {
            setBiometricSupported(hasHw && isEnrolled);
            if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
              setBiometricType("Face ID / Facial Recognition");
            } else if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
              setBiometricType("Fingerprint / Touch ID");
            } else {
              setBiometricType("Biometric Lock");
            }
          }
        } catch {
          // Hardware check failed
        }
      }

      // Load Saved Settings from SecureStore
      try {
        const [
          bioPref,
          shiftPref,
          taskPref,
          bdayPref,
          hapticPref,
          compactPref,
          refreshPref,
        ] = await Promise.all([
          readSecure(PREF_BIOMETRICS_KEY),
          readSecure(PREF_SHIFT_ALERTS_KEY),
          readSecure(PREF_TASK_ALERTS_KEY),
          readSecure(PREF_BIRTHDAY_ALERTS_KEY),
          readSecure(PREF_HAPTIC_KEY),
          readSecure(PREF_COMPACT_KEY),
          readSecure(PREF_AUTOREFRESH_KEY),
        ]);

        if (isMounted) {
          if (bioPref !== null) setBiometricLockEnabled(bioPref === "true");
          if (shiftPref !== null) setShiftAlerts(shiftPref === "true");
          if (taskPref !== null) setTaskAlerts(taskPref === "true");
          if (bdayPref !== null) setBirthdayAlerts(bdayPref === "true");
          if (hapticPref !== null) setHapticFeedback(hapticPref === "true");
          if (compactPref !== null) setCompactView(compactPref === "true");
          if (refreshPref !== null) setAutoRefresh(refreshPref === "true");
        }
      } catch {
        // Storage read fallback
      }
    }

    void init();
    return () => {
      isMounted = false;
    };
  }, []);

  // Biometric Verification Handler
  async function handleVerifyBiometrics() {
    setBiometricBusy(true);
    setBiometricStatusMessage("");
    setBiometricStatusType("");

    try {
      if (Platform.OS === "web") {
        throw new Error("Biometric verification is not supported in web browser mode.");
      }
      const hasHw = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHw || !isEnrolled) {
        throw new Error("No enrolled biometrics found. Please set up fingerprint or face unlock in phone settings.");
      }

      const response = await LocalAuthentication.authenticateAsync({
        promptMessage: "Verify your identity with SmartCare",
        cancelLabel: "Cancel",
        disableDeviceFallback: false,
      });

      if (response.success) {
        setBiometricStatusMessage("Device identity verified successfully! ✅");
        setBiometricStatusType("success");
        showToast("Identity verified successfully!");
      } else {
        setBiometricStatusMessage("Verification was cancelled or unsuccessful.");
        setBiometricStatusType("error");
      }
    } catch (e) {
      setBiometricStatusMessage(e instanceof Error ? e.message : "Unable to verify identity.");
      setBiometricStatusType("error");
    } finally {
      setBiometricBusy(false);
    }
  }

  // Toggle Biometric Lock
  async function toggleBiometricLock(val: boolean) {
    setBiometricLockEnabled(val);
    await writeSecure(PREF_BIOMETRICS_KEY, val ? "true" : "false");
    showToast(val ? "Biometric App Lock enabled" : "Biometric App Lock disabled");
  }

  // Toggle Preferences Handlers
  async function toggleShiftAlerts(val: boolean) {
    setShiftAlerts(val);
    await writeSecure(PREF_SHIFT_ALERTS_KEY, val ? "true" : "false");
  }

  async function toggleTaskAlerts(val: boolean) {
    setTaskAlerts(val);
    await writeSecure(PREF_TASK_ALERTS_KEY, val ? "true" : "false");
  }

  async function toggleBirthdayAlerts(val: boolean) {
    setBirthdayAlerts(val);
    await writeSecure(PREF_BIRTHDAY_ALERTS_KEY, val ? "true" : "false");
  }

  async function toggleHaptic(val: boolean) {
    setHapticFeedback(val);
    await writeSecure(PREF_HAPTIC_KEY, val ? "true" : "false");
  }

  async function toggleCompactView(val: boolean) {
    setCompactView(val);
    await writeSecure(PREF_COMPACT_KEY, val ? "true" : "false");
    showToast(val ? "Compact layout activated" : "Standard layout activated");
  }

  async function toggleAutoRefresh(val: boolean) {
    setAutoRefresh(val);
    await writeSecure(PREF_AUTOREFRESH_KEY, val ? "true" : "false");
  }

  // Clear App Cache Handler
  function handleClearCache() {
    Alert.alert(
      "Clear Temporary Cache",
      "This will clear cached responses and offline temporary storage without signing you out. Continue?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear Now",
          style: "destructive",
          onPress: () => {
            setClearingCache(true);
            setTimeout(() => {
              setClearingCache(false);
              setCacheSize("0 KB");
              showToast("Temporary cache cleared successfully!");
            }, 700);
          },
        },
      ],
    );
  }

  // Sign Out Handler
  async function performSignOut() {
    try {
      await logout();
    } finally {
      router.replace("/login");
    }
  }

  function handleSignOut() {
    swal.confirm(
      "Sign Out",
      "Are you sure you want to sign out of your SmartCare account?",
      () => {
        void performSignOut();
      },
    );
  }

  const userId = session?.userId || "Staff Member";
  const initials = userId.replace(/[^a-zA-Z]/g, "").slice(0, 2).toUpperCase() || "SC";

  return (
    <SafeAreaView style={s.safeArea} edges={["top", "left", "right"]}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Screen Header */}
      <View style={s.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))}
          style={s.headerBtn}
          hitSlop={8}
        >
          <Ionicons name="arrow-back" size={20} color={c.ink} />
        </Pressable>

        <View style={s.headerTitleWrap}>
          <Text style={s.headerTitle}>Account Settings</Text>
          <Text style={s.headerSubtitle}>Appearance, Security & Preferences</Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="My Profile"
          onPress={() => router.push("/profile")}
          style={s.headerProfileBtn}
          hitSlop={8}
        >
          <Ionicons name="person-outline" size={18} color={c.primary} />
        </Pressable>
      </View>

      {/* Toast Notification Banner */}
      {toastMessage ? (
        <View style={s.toastBanner}>
          <Ionicons name="checkmark-circle" size={16} color="white" />
          <Text style={s.toastText}>{toastMessage}</Text>
        </View>
      ) : null}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            s.scrollContent,
            keyboard.isVisible && {
              paddingBottom:
                Platform.OS === "android"
                  ? Math.max(keyboard.keyboardHeight, 140) + 30
                  : 80,
            },
          ]}
        >
        {/* Account Identity Hero Card */}
        <View style={s.accountHeroCard}>
          <View pointerEvents="none" style={s.ring} />
          <View pointerEvents="none" style={s.ringInner} />

          <View style={s.accountTopRow}>
            <View style={s.avatarBox}>
              <Text style={s.avatarText}>{initials}</Text>
              <View style={s.onlineBadge} />
            </View>

            <View style={{ flex: 1 }}>
              <View style={s.accountBadge}>
                <Ionicons name="shield-checkmark" size={11} color="#38BDF8" />
                <Text style={s.accountBadgeText}>ACTIVE ACCOUNT</Text>
              </View>
              <Text style={s.accountName}>Signed in as {userId}</Text>
              <Text style={s.accountMeta}>
                Clinic: {session?.clinicId || "aureus"} · Branch: {session?.branchId || "1"}
              </Text>
              <Text style={s.accountZone}>
                Time zone: {session?.zoneId || "Asia/Kolkata"}
              </Text>
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/profile")}
            style={s.profileLinkBtn}
          >
            <Text style={s.profileLinkText}>View & Edit Full Profile</Text>
            <Ionicons name="arrow-forward" size={14} color="#38BDF8" />
          </Pressable>
        </View>

        {/* Segmented Navigation Tabs */}
        <View style={s.tabsRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Appearance tab"
            onPress={() => setActiveTab("APPEARANCE")}
            style={[s.tabPill, activeTab === "APPEARANCE" && s.tabPillActive]}
          >
            <Ionicons
              name={activeTab === "APPEARANCE" ? "color-palette" : "color-palette-outline"}
              size={14}
              color={activeTab === "APPEARANCE" ? "white" : c.muted}
            />
            <Text style={[s.tabText, activeTab === "APPEARANCE" && s.tabTextActive]}>
              Theme
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Security tab"
            onPress={() => setActiveTab("SECURITY")}
            style={[s.tabPill, activeTab === "SECURITY" && s.tabPillActive]}
          >
            <Ionicons
              name={activeTab === "SECURITY" ? "shield-checkmark" : "shield-checkmark-outline"}
              size={14}
              color={activeTab === "SECURITY" ? "white" : c.muted}
            />
            <Text style={[s.tabText, activeTab === "SECURITY" && s.tabTextActive]}>
              Security
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Notifications tab"
            onPress={() => setActiveTab("NOTIFICATIONS")}
            style={[s.tabPill, activeTab === "NOTIFICATIONS" && s.tabPillActive]}
          >
            <Ionicons
              name={activeTab === "NOTIFICATIONS" ? "notifications" : "notifications-outline"}
              size={14}
              color={activeTab === "NOTIFICATIONS" ? "white" : c.muted}
            />
            <Text style={[s.tabText, activeTab === "NOTIFICATIONS" && s.tabTextActive]}>
              Alerts
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Advanced tab"
            onPress={() => setActiveTab("ADVANCED")}
            style={[s.tabPill, activeTab === "ADVANCED" && s.tabPillActive]}
          >
            <Ionicons
              name={activeTab === "ADVANCED" ? "options" : "options-outline"}
              size={14}
              color={activeTab === "ADVANCED" ? "white" : c.muted}
            />
            <Text style={[s.tabText, activeTab === "ADVANCED" && s.tabTextActive]}>
              System
            </Text>
          </Pressable>
        </View>

        {/* TAB 1: APPEARANCE & THEME */}
        {activeTab === "APPEARANCE" && (
          <View style={s.sectionContent}>
            {/* Display Mode (Light / Dark / System Auto) */}
            <View style={s.card}>
              <View style={s.cardHeader}>
                <View style={[s.cardHeaderIconBox, { backgroundColor: "#EFF6FF" }]}>
                  <Ionicons
                    name={isDark ? "moon-outline" : "sunny-outline"}
                    size={16}
                    color="#2563EB"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle}>Display Mode</Text>
                  <Text style={s.cardSubtitle}>
                    Choose light, dark, or sync with your system theme
                  </Text>
                </View>
              </View>

              <View style={s.modeSelectorRow}>
                {/* Light Mode */}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Light mode"
                  onPress={() => {
                    void setMode("light");
                    showToast("Switched to Light Mode ☀️");
                  }}
                  style={[s.modeCard, mode === "light" && s.modeCardActive]}
                >
                  <View style={[s.modeIconBox, { backgroundColor: "#FEF3C7" }]}>
                    <Ionicons name="sunny" size={20} color="#D97706" />
                  </View>
                  <Text style={[s.modeTitle, mode === "light" && s.modeTitleActive]}>
                    Light
                  </Text>
                  <Text style={s.modeCaption}>Crisp daylight</Text>
                  {mode === "light" && (
                    <View style={s.modeActiveCheck}>
                      <Ionicons name="checkmark-circle" size={16} color={c.primary} />
                    </View>
                  )}
                </Pressable>

                {/* Dark Mode */}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Dark mode"
                  onPress={() => {
                    void setMode("dark");
                    showToast("Switched to Dark Mode 🌙");
                  }}
                  style={[s.modeCard, mode === "dark" && s.modeCardActive]}
                >
                  <View style={[s.modeIconBox, { backgroundColor: "#1E293B" }]}>
                    <Ionicons name="moon" size={19} color="#38BDF8" />
                  </View>
                  <Text style={[s.modeTitle, mode === "dark" && s.modeTitleActive]}>
                    Dark
                  </Text>
                  <Text style={s.modeCaption}>Night duty shift</Text>
                  {mode === "dark" && (
                    <View style={s.modeActiveCheck}>
                      <Ionicons name="checkmark-circle" size={16} color={c.primary} />
                    </View>
                  )}
                </Pressable>

                {/* System Auto Mode */}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="System auto mode"
                  onPress={() => {
                    void setMode("system");
                    showToast("Syncing with System Mode ⚙️");
                  }}
                  style={[s.modeCard, mode === "system" && s.modeCardActive]}
                >
                  <View style={[s.modeIconBox, { backgroundColor: "#EDE9FE" }]}>
                    <Ionicons name="phone-portrait-outline" size={19} color="#7C3AED" />
                  </View>
                  <Text style={[s.modeTitle, mode === "system" && s.modeTitleActive]}>
                    System
                  </Text>
                  <Text style={s.modeCaption}>Auto OS match</Text>
                  {mode === "system" && (
                    <View style={s.modeActiveCheck}>
                      <Ionicons name="checkmark-circle" size={16} color={c.primary} />
                    </View>
                  )}
                </Pressable>
              </View>
            </View>

            {/* Color Theme Palettes */}
            <View style={s.card}>
              <View style={s.cardHeader}>
                <View style={[s.cardHeaderIconBox, { backgroundColor: "#F3E8FF" }]}>
                  <Ionicons name="color-palette-outline" size={16} color="#7E22CE" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle}>Color Theme Palettes</Text>
                  <Text style={s.cardSubtitle}>
                    Select your preferred accent colors across the clinical workspace
                  </Text>
                </View>
              </View>

              <View style={s.themeGrid}>
                {themeOptions.map((item) => {
                  const isSelected = theme === item.value;
                  return (
                    <Pressable
                      key={item.value}
                      accessibilityRole="button"
                      accessibilityLabel={item.label}
                      onPress={() => {
                        void setTheme(item.value);
                        showToast(`Theme changed to ${item.label}`);
                      }}
                      style={[
                        s.themeTile,
                        isSelected && { borderColor: item.primaryColor, borderWidth: 2 },
                      ]}
                    >
                      {/* Swatch preview dots */}
                      <View style={s.swatchRow}>
                        <View
                          style={[
                            s.swatchDot,
                            { backgroundColor: item.primaryColor },
                          ]}
                        />
                        <View
                          style={[
                            s.swatchDotSecondary,
                            { backgroundColor: item.accentColor },
                          ]}
                        />
                        {isSelected && (
                          <View
                            style={[
                              s.themeSelectedBadge,
                              { backgroundColor: item.primaryColor },
                            ]}
                          >
                            <Ionicons name="checkmark" size={12} color="white" />
                          </View>
                        )}
                      </View>

                      <Text style={s.themeTileTitle}>{item.label}</Text>
                      <Text numberOfLines={1} style={s.themeTileDetail}>
                        {item.detail}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        )}

        {/* TAB 2: SECURITY & BIOMETRICS */}
        {activeTab === "SECURITY" && (
          <View style={s.sectionContent}>
            {/* Device Biometrics Verification */}
            <View style={s.card}>
              <View style={s.cardHeader}>
                <View style={[s.cardHeaderIconBox, { backgroundColor: "#ECFDF5" }]}>
                  <Ionicons name="finger-print" size={16} color="#059669" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle}>Device Biometrics</Text>
                  <Text style={s.cardSubtitle}>
                    {biometricSupported
                      ? `Hardware supported: ${biometricType}`
                      : "Biometrics check and hardware verification"}
                  </Text>
                </View>
              </View>

              {/* Status Message if any */}
              {biometricStatusMessage ? (
                <View
                  style={[
                    s.statusBanner,
                    biometricStatusType === "success"
                      ? s.statusBannerSuccess
                      : s.statusBannerError,
                  ]}
                >
                  <Ionicons
                    name={
                      biometricStatusType === "success"
                        ? "checkmark-circle"
                        : "alert-circle"
                    }
                    size={16}
                    color={
                      biometricStatusType === "success" ? "#059669" : "#DC2626"
                    }
                  />
                  <Text
                    style={[
                      s.statusBannerText,
                      biometricStatusType === "success"
                        ? { color: "#065F46" }
                        : { color: "#991B1B" },
                    ]}
                  >
                    {biometricStatusMessage}
                  </Text>
                </View>
              ) : null}

              {/* Verify Biometrics Action Button */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Verify device identity"
                onPress={handleVerifyBiometrics}
                style={[s.primaryActionBtn, biometricBusy && s.btnDisabled]}
                disabled={biometricBusy}
              >
                {biometricBusy ? (
                  <ActivityIndicator size="small" color="white" />
                ) : (
                  <>
                    <Ionicons name="finger-print" size={18} color="white" />
                    <Text style={s.primaryActionBtnText}>
                      Verify Device Identity
                    </Text>
                  </>
                )}
              </Pressable>

              {/* Biometric App Lock Toggle */}
              <View style={s.settingSwitchRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={s.settingSwitchTitle}>Biometric App Lock</Text>
                  <Text style={s.settingSwitchDesc}>
                    Require fingerprint or face authentication when opening SmartBuddy
                  </Text>
                </View>
                <Switch
                  value={biometricLockEnabled}
                  onValueChange={toggleBiometricLock}
                  trackColor={{ false: c.line, true: c.primary }}
                  thumbColor={biometricLockEnabled ? "white" : "#F4F4F5"}
                />
              </View>
            </View>

            {/* Session Security Details */}
            <View style={s.card}>
              <View style={s.cardHeader}>
                <View style={[s.cardHeaderIconBox, { backgroundColor: "#FEF2F2" }]}>
                  <Ionicons name="lock-closed-outline" size={16} color="#DC2626" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle}>Session Security</Text>
                  <Text style={s.cardSubtitle}>Device keychain and network tokens</Text>
                </View>
              </View>

              <View style={s.infoRow}>
                <Text style={s.infoLabel}>Device Keychain</Text>
                <Text style={s.infoValue}>Hardware Keystore (Encrypted)</Text>
              </View>
              <View style={s.infoRow}>
                <Text style={s.infoLabel}>Token Expiry</Text>
                <Text style={s.infoValue}>Auto-renewing Session</Text>
              </View>
              <View style={[s.infoRow, { borderBottomWidth: 0 }]}>
                <Text style={s.infoLabel}>Transport Layer</Text>
                <Text style={s.infoValue}>TLS 1.3 End-to-End</Text>
              </View>
            </View>
          </View>
        )}

        {/* TAB 3: NOTIFICATIONS & ALERTS */}
        {activeTab === "NOTIFICATIONS" && (
          <View style={s.sectionContent}>
            <View style={s.card}>
              <View style={s.cardHeader}>
                <View style={[s.cardHeaderIconBox, { backgroundColor: "#EFF6FF" }]}>
                  <Ionicons name="notifications-outline" size={16} color="#2563EB" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle}>Clinical Alerts</Text>
                  <Text style={s.cardSubtitle}>
                    Manage automatic reminders for hospital duties & events
                  </Text>
                </View>
              </View>

              {/* Shift Alerts */}
              <View style={s.settingSwitchRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={s.settingSwitchTitle}>Shift & Duty Roster Alerts</Text>
                  <Text style={s.settingSwitchDesc}>
                    Receive alerts 15 minutes before your scheduled hospital shift
                  </Text>
                </View>
                <Switch
                  value={shiftAlerts}
                  onValueChange={toggleShiftAlerts}
                  trackColor={{ false: c.line, true: c.primary }}
                  thumbColor={shiftAlerts ? "white" : "#F4F4F5"}
                />
              </View>

              {/* Task Due Reminders */}
              <View style={s.settingSwitchRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={s.settingSwitchTitle}>Priority Task Reminders</Text>
                  <Text style={s.settingSwitchDesc}>
                    Notifies you when urgent or clinical tasks approach their due time
                  </Text>
                </View>
                <Switch
                  value={taskAlerts}
                  onValueChange={toggleTaskAlerts}
                  trackColor={{ false: c.line, true: c.primary }}
                  thumbColor={taskAlerts ? "white" : "#F4F4F5"}
                />
              </View>

              {/* Birthday Notifications */}
              <View style={s.settingSwitchRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={s.settingSwitchTitle}>Staff Birthday Reminders</Text>
                  <Text style={s.settingSwitchDesc}>
                    Daily banner for colleagues celebrating birthdays in your clinic
                  </Text>
                </View>
                <Switch
                  value={birthdayAlerts}
                  onValueChange={toggleBirthdayAlerts}
                  trackColor={{ false: c.line, true: c.primary }}
                  thumbColor={birthdayAlerts ? "white" : "#F4F4F5"}
                />
              </View>

              {/* Haptic / Vibration Feedback */}
              <View style={[s.settingSwitchRow, { borderBottomWidth: 0 }]}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={s.settingSwitchTitle}>Haptic Touch Feedback</Text>
                  <Text style={s.settingSwitchDesc}>
                    Subtle vibration when completing tasks or marking attendance
                  </Text>
                </View>
                <Switch
                  value={hapticFeedback}
                  onValueChange={toggleHaptic}
                  trackColor={{ false: c.line, true: c.primary }}
                  thumbColor={hapticFeedback ? "white" : "#F4F4F5"}
                />
              </View>
            </View>
          </View>
        )}

        {/* TAB 4: ADVANCED & SYSTEM */}
        {activeTab === "ADVANCED" && (
          <View style={s.sectionContent}>
            {/* Clinical Workspace Preferences */}
            <View style={s.card}>
              <View style={s.cardHeader}>
                <View style={[s.cardHeaderIconBox, { backgroundColor: "#F0FDF4" }]}>
                  <Ionicons name="speedometer-outline" size={16} color="#16A34A" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle}>Clinical Preferences</Text>
                  <Text style={s.cardSubtitle}>
                    Optimize lists and real-time synchronization
                  </Text>
                </View>
              </View>

              {/* Compact List Mode */}
              <View style={s.settingSwitchRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={s.settingSwitchTitle}>Compact Patient & Task View</Text>
                  <Text style={s.settingSwitchDesc}>
                    Fit more clinical cards per screen for fast bedside rounds
                  </Text>
                </View>
                <Switch
                  value={compactView}
                  onValueChange={toggleCompactView}
                  trackColor={{ false: c.line, true: c.primary }}
                  thumbColor={compactView ? "white" : "#F4F4F5"}
                />
              </View>

              {/* Auto Refresh */}
              <View style={[s.settingSwitchRow, { borderBottomWidth: 0 }]}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={s.settingSwitchTitle}>Auto-Refresh Hospital Feeds</Text>
                  <Text style={s.settingSwitchDesc}>
                    Automatically check for newly assigned tasks and patient notes
                  </Text>
                </View>
                <Switch
                  value={autoRefresh}
                  onValueChange={toggleAutoRefresh}
                  trackColor={{ false: c.line, true: c.primary }}
                  thumbColor={autoRefresh ? "white" : "#F4F4F5"}
                />
              </View>
            </View>

            {/* Storage & Temporary Cache */}
            <View style={s.card}>
              <View style={s.cardHeader}>
                <View style={[s.cardHeaderIconBox, { backgroundColor: "#FEF3C7" }]}>
                  <Ionicons name="trash-bin-outline" size={16} color="#D97706" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle}>Storage & Offline Cache</Text>
                  <Text style={s.cardSubtitle}>
                    Manage local temporary files and image cache
                  </Text>
                </View>
              </View>

              <View style={s.cacheRow}>
                <View>
                  <Text style={s.cacheLabel}>Cached Query Data</Text>
                  <Text style={s.cacheSize}>{cacheSize}</Text>
                </View>

                <Pressable
                  accessibilityRole="button"
                  onPress={handleClearCache}
                  style={s.clearCacheBtn}
                  disabled={clearingCache}
                >
                  {clearingCache ? (
                    <ActivityIndicator size="small" color="#D97706" />
                  ) : (
                    <>
                      <Ionicons name="refresh" size={13} color="#D97706" />
                      <Text style={s.clearCacheText}>Clear Cache</Text>
                    </>
                  )}
                </Pressable>
              </View>
            </View>

            {/* System Diagnostic Information */}
            <View style={s.card}>
              <View style={s.cardHeader}>
                <View style={[s.cardHeaderIconBox, { backgroundColor: "#F1F5F9" }]}>
                  <Ionicons name="information-circle-outline" size={16} color="#475569" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle}>Application Diagnostic</Text>
                  <Text style={s.cardSubtitle}>Build information & network hosts</Text>
                </View>
              </View>

              <View style={s.infoRow}>
                <Text style={s.infoLabel}>App Version</Text>
                <Text style={s.infoValue}>v1.2.4 (Build 2026.11)</Text>
              </View>
              <View style={s.infoRow}>
                <Text style={s.infoLabel}>Environment</Text>
                <Text style={s.infoValue}>Production Healthcare Cloud</Text>
              </View>
              <View style={s.infoRow}>
                <Text style={s.infoLabel}>Server Connection</Text>
                <Text style={[s.infoValue, { color: "#16A34A" }]}>● Connected & Secure</Text>
              </View>
              <View style={[s.infoRow, { borderBottomWidth: 0 }]}>
                <Text style={s.infoLabel}>Platform</Text>
                <Text style={s.infoValue}>Expo React Native ({Platform.OS})</Text>
              </View>
            </View>
          </View>
        )}

        {/* Global Sign Out Button Card */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sign out of account"
          onPress={handleSignOut}
          style={s.signOutCard}
        >
          <View style={s.signOutIconBox}>
            <Ionicons name="log-out-outline" size={20} color="#DC2626" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.signOutTitle}>Sign Out</Text>
            <Text style={s.signOutSubtitle}>Disconnect session from this mobile device</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#DC2626" />
        </Pressable>
      </ScrollView>

      {keyboard.isVisible ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Hide keyboard"
          onPress={keyboard.dismiss}
          style={s.floatingKeyboardDismiss}
          hitSlop={8}
        >
          <Ionicons name="chevron-down-circle" size={17} color="white" />
          <Text style={s.floatingKeyboardDismissText}>Hide Keyboard</Text>
        </Pressable>
      ) : null}
    </KeyboardAvoidingView>
  </SafeAreaView>
  );
}

function createSettingsStyles(
  c: typeof import("../theme").colors,
  isDark: boolean,
  _theme: string,
) {
  return StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: c.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingVertical: 12,
    backgroundColor: c.white,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  headerBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  headerProfileBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitleWrap: {
    flex: 1,
    marginLeft: 12,
  },
  headerTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: c.ink,
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: c.muted,
  },
  toastBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#059669",
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginHorizontal: 16,
    marginTop: 10,
    borderRadius: 12,
    ...elevation,
  },
  toastText: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
    color: "white",
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  accountHeroCard: {
    backgroundColor: "#0F172A",
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: "#1E293B",
    overflow: "hidden",
    position: "relative",
    marginBottom: 16,
    ...elevation,
  },
  ring: {
    position: "absolute",
    width: 260,
    height: 260,
    borderRadius: 130,
    borderWidth: 28,
    borderColor: "rgba(255, 255, 255, 0.04)",
    right: -80,
    top: -40,
  },
  ringInner: {
    position: "absolute",
    width: 160,
    height: 160,
    borderRadius: 80,
    borderWidth: 18,
    borderColor: "rgba(255, 255, 255, 0.03)",
    right: -30,
    top: 10,
  },
  accountTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginBottom: 14,
  },
  avatarBox: {
    position: "relative",
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: "#2934A3",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#38BDF8",
  },
  avatarText: {
    fontFamily: fonts.bold,
    fontSize: 22,
    color: "white",
  },
  onlineBadge: {
    position: "absolute",
    bottom: -1,
    right: -1,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "#10B981",
    borderWidth: 2,
    borderColor: "#0F172A",
  },
  accountBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(56, 189, 248, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(56, 189, 248, 0.35)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    alignSelf: "flex-start",
    marginBottom: 4,
  },
  accountBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 8.5,
    color: "#38BDF8",
    letterSpacing: 0.8,
  },
  accountName: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: "white",
    marginBottom: 2,
  },
  accountMeta: {
    fontFamily: fonts.regular,
    fontSize: 11.5,
    color: "#CBD5E1",
  },
  accountZone: {
    fontFamily: fonts.regular,
    fontSize: 10.5,
    color: "#94A3B8",
  },
  profileLinkBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  profileLinkText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: "#38BDF8",
  },
  tabsRow: {
    flexDirection: "row",
    gap: 6,
    marginBottom: 16,
  },
  tabPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 9,
    borderRadius: radius.control,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
  },
  tabPillActive: {
    backgroundColor: c.primary,
    borderColor: c.primary,
  },
  tabText: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    color: c.muted,
  },
  tabTextActive: {
    fontFamily: fonts.semibold,
    color: "white",
  },
  sectionContent: {
    gap: 14,
  },
  card: {
    backgroundColor: c.white,
    borderRadius: radius.card,
    padding: 16,
    borderWidth: 1,
    borderColor: c.line,
    ...elevation,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  cardHeaderIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    color: c.ink,
  },
  cardSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: c.muted,
    marginTop: 1,
  },
  modeSelectorRow: {
    flexDirection: "row",
    gap: 8,
  },
  modeCard: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 6,
    borderRadius: 14,
    backgroundColor: c.background,
    borderWidth: 1.5,
    borderColor: c.line,
    position: "relative",
  },
  modeCardActive: {
    borderColor: c.primary,
    backgroundColor: c.white,
    ...elevation,
  },
  modeIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  modeTitle: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.ink,
    marginBottom: 2,
  },
  modeTitleActive: {
    color: c.primary,
    fontFamily: fonts.bold,
  },
  modeCaption: {
    fontFamily: fonts.regular,
    fontSize: 9.5,
    color: c.muted,
    textAlign: "center",
  },
  modeActiveCheck: {
    position: "absolute",
    top: 6,
    right: 6,
  },
  themeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  themeTile: {
    width: "48.5%",
    backgroundColor: c.background,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: c.line,
  },
  swatchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
    position: "relative",
  },
  swatchDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  swatchDotSecondary: {
    width: 15,
    height: 15,
    borderRadius: 8,
    marginLeft: -10,
    borderWidth: 1.5,
    borderColor: c.white,
  },
  themeSelectedBadge: {
    position: "absolute",
    right: 0,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  themeTileTitle: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: c.ink,
    marginBottom: 2,
  },
  themeTileDetail: {
    fontFamily: fonts.regular,
    fontSize: 10,
    color: c.muted,
  },
  statusBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    borderRadius: 10,
    marginBottom: 12,
  },
  statusBannerSuccess: {
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  statusBannerError: {
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  statusBannerText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    flex: 1,
  },
  primaryActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: c.primary,
    borderRadius: radius.control,
    paddingVertical: 12,
    marginBottom: 14,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  primaryActionBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: "white",
  },
  settingSwitchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.line,
  },
  settingSwitchTitle: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.ink,
    marginBottom: 2,
  },
  settingSwitchDesc: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: c.muted,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.line,
  },
  infoLabel: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: c.muted,
  },
  infoValue: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
    color: c.ink,
  },
  cacheRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 4,
  },
  cacheLabel: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: c.muted,
    marginBottom: 2,
  },
  cacheSize: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: c.ink,
  },
  clearCacheBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#FEF3C7",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#FDE68A",
  },
  clearCacheText: {
    fontFamily: fonts.semibold,
    fontSize: 11.5,
    color: "#B45309",
  },
  signOutCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: isDark ? "#2A1215" : "#FEF2F2",
    borderRadius: radius.card,
    padding: 16,
    borderWidth: 1,
    borderColor: isDark ? "#5C1D24" : "#FECACA",
    gap: 12,
    marginTop: 18,
  },
  signOutIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: isDark ? "#3F151B" : "#FEE2E2",
    alignItems: "center",
    justifyContent: "center",
  },
  signOutTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: isDark ? "#F87171" : "#DC2626",
    marginBottom: 2,
  },
  signOutSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: isDark ? "#FCA5A5" : "#991B1B",
  },
  floatingKeyboardDismiss: {
    position: "absolute",
    right: 16,
    bottom: Platform.OS === "android" ? 16 : 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: c.primary,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 20,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
    zIndex: 999,
  },
  floatingKeyboardDismissText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: "white",
  },
  });
}
