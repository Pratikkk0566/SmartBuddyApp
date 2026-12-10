import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Stack, router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../core/auth";
import { profileFromUserInformation } from "../services/data";
import { contactVerification } from "../services/contact-verification";
import { text } from "../core/contracts";
import { colors as c, elevation, fonts, radius } from "../theme";
import { ErrorNotice } from "../components/ui";
import { useAppTheme } from "../core/theme-preferences";
import { swal } from "../components/swal";

type ProfileTab = "PERSONAL" | "WORKPLACE" | "SECURITY";

export default function Profile() {
  const { isDark, theme } = useAppTheme();
  const s = getProfileStyles(c, isDark, theme);

  const {
    session,
    userInformation,
    userInformationError,
    refreshUserInformation,
    logout,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<ProfileTab>("PERSONAL");
  const [refreshing, setRefreshing] = useState(false);

  // Contact Verification State
  const [verifyChannel, setVerifyChannel] = useState<"mobile" | "email">("mobile");
  const [verifyContact, setVerifyContact] = useState("");
  const [verifyOtp, setVerifyOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyError, setVerifyError] = useState("");
  const [verifySuccess, setVerifySuccess] = useState(false);

  const profile = profileFromUserInformation(userInformation);

  // Field Extractions
  const initial = text(profile, "initial", "Initial");
  const firstName = text(profile, "firstName", "firstname", "first_name", "First Name");
  const lastName = text(profile, "lastName", "lastname", "last_name", "Last name");
  const fullName =
    text(profile, "fullName", "fullname", "name") ||
    [initial, firstName, lastName].filter(Boolean).join(" ") ||
    session?.userId ||
    "Staff Member";

  const initials = (
    (firstName?.[0] || "") + (lastName?.[0] || "") ||
    fullName.replace(/[^a-zA-Z]/g, "").slice(0, 2) ||
    session?.userId?.slice(0, 2) ||
    "SM"
  ).toUpperCase();

  const mobileNo = text(profile, "mobileNo", "mobileno", "phone", "mobile", "Mobile No");
  const email = text(profile, "email", "Email");
  const country = text(profile, "country", "Country") || "Indian";
  const address = text(profile, "address", "Address");
  const city = text(profile, "city", "City");
  const state = text(profile, "state", "State");
  const pinCode = text(profile, "pinCode", "pincode", "Pin Code", "zipCode");

  const branchAbbr = text(profile, "branchAbrivation", "branchAbbreviation", "Branch Abrivation") || session?.branchId || "SCD/";
  const clinicId = session?.clinicId || "";
  const userId = session?.userId || text(profile, "userId", "userid") || "";
  const empId = session?.empId || text(profile, "empId", "employeeId");
  const empCode = session?.empCode || text(profile, "empCode", "code");
  const userType = text(profile, "userType", "usertype", "User Type") || "4";
  const sectionName = text(profile, "sectionName", "section_name", "department", "Section Name");
  const globalAccess = text(profile, "globalaccess", "globalAccess", "Globalaccess");
  const hasDiary = text(profile, "hasDiary", "hasdiary", "Has Diary");
  const loginStatus = text(profile, "loginStatus", "Login Status") || "1";

  // Actions
  async function refresh() {
    setRefreshing(true);
    try {
      await refreshUserInformation();
    } catch {
      // The auth provider retains the error.
    } finally {
      setRefreshing(false);
    }
  }

  async function performLogout() {
    try {
      await logout();
    } finally {
      router.replace("/login");
    }
  }

  function handleLogout() {
    swal.confirm(
      "Log Out",
      "Are you sure you want to log out of your account on this device?",
      () => {
        void performLogout();
      },
    );
  }

  function handleCall(phone: string) {
    if (!phone) return;
    const cleanPhone = phone.replace(/[^0-9+]/g, "");
    Linking.openURL(`tel:${cleanPhone}`).catch(() => {
      Alert.alert("Call Unavailable", `Unable to place a call to ${phone}`);
    });
  }

  function handleEmail(emailAddress: string) {
    if (!emailAddress) return;
    Linking.openURL(`mailto:${emailAddress}`).catch(() => {
      Alert.alert("Email Unavailable", `Unable to compose email to ${emailAddress}`);
    });
  }

  async function handleSendOrVerifyOtp() {
    const targetContact = verifyContact.trim() || (verifyChannel === "mobile" ? mobileNo : email);
    if (!targetContact) {
      setVerifyError(`Please enter a valid ${verifyChannel === "mobile" ? "mobile number" : "email address"}.`);
      return;
    }
    if (otpSent && (!verifyOtp || verifyOtp.trim().length !== 6)) {
      setVerifyError("Please enter the 6-digit OTP code.");
      return;
    }

    setVerifyBusy(true);
    setVerifyError("");
    try {
      await contactVerification(
        verifyChannel,
        otpSent ? "verify" : "send",
        targetContact,
        verifyOtp.trim(),
      );
      if (otpSent) {
        setVerifySuccess(true);
      } else {
        setOtpSent(true);
      }
    } catch (e) {
      setVerifyError(e instanceof Error ? e.message : "Verification failed. Please try again.");
    } finally {
      setVerifyBusy(false);
    }
  }

  function resetVerification() {
    setOtpSent(false);
    setVerifySuccess(false);
    setVerifyOtp("");
    setVerifyError("");
  }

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
          <Text style={s.headerTitle}>My Profile</Text>
          <Text style={s.headerSubtitle}>Staff Identity & Settings</Text>
        </View>

        <View style={s.headerActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh profile"
            onPress={refresh}
            style={s.headerBtn}
            disabled={refreshing}
            hitSlop={8}
          >
            {refreshing ? (
              <ActivityIndicator size="small" color={c.primary} />
            ) : (
              <Ionicons name="refresh-outline" size={19} color={c.primary} />
            )}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Log out"
            onPress={handleLogout}
            style={[s.headerBtn, s.headerLogoutBtn]}
            hitSlop={8}
          >
            <Ionicons name="log-out-outline" size={19} color="#EF4444" />
          </Pressable>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={c.primary}
            colors={[c.primary]}
          />
        }
      >
        {/* Error Notice */}
        <ErrorNotice message={userInformationError} />

        {/* Executive Healthcare ID Hero Card */}
        <View style={s.heroCard}>
          {/* Subtle concentric decorative rings */}
          <View pointerEvents="none" style={s.ring} />
          <View pointerEvents="none" style={s.ringInner} />

          {/* Hero Top Bar */}
          <View style={s.heroTopBar}>
            <View style={s.heroStatusBadge}>
              <View style={s.heroStatusDot} />
              <Text style={s.heroStatusText}>VERIFIED CLINICAL STAFF</Text>
            </View>
            <View style={s.heroBranchBadge}>
              <Ionicons name="business-outline" size={11} color="#94A3B8" />
              <Text style={s.heroBranchText}>{branchAbbr}</Text>
            </View>
          </View>

          {/* Hero Main Info Row */}
          <View style={s.heroMainRow}>
            <View style={s.heroAvatarWrap}>
              <View style={s.heroAvatar}>
                <Text style={s.heroAvatarText}>{initials}</Text>
              </View>
              <View style={s.onlineBadge} />
            </View>

            <View style={s.heroTextContent}>
              <Text style={s.heroName}>{fullName}</Text>
              <Text style={s.heroRole}>
                {sectionName || "Healthcare Professional"} · Type {userType}
              </Text>
              <View style={s.heroIdChip}>
                <Ionicons name="id-card-outline" size={11} color="#38BDF8" />
                <Text style={s.heroIdText}>ID: {userId || empCode || "Staff"}</Text>
              </View>
            </View>
          </View>

          {/* Hero Highlights Chips */}
          <View style={s.heroChipsRow}>
            <View style={s.heroChip}>
              <Ionicons
                name={mobileNo ? "checkmark-circle" : "alert-circle-outline"}
                size={12}
                color={mobileNo ? "#34D399" : "#FBBF24"}
              />
              <Text style={s.heroChipText}>
                {mobileNo ? "Mobile Linked" : "Phone Pending"}
              </Text>
            </View>
            <View style={s.heroChip}>
              <Ionicons
                name="shield-checkmark"
                size={12}
                color={globalAccess === "1" ? "#38BDF8" : "#94A3B8"}
              />
              <Text style={s.heroChipText}>
                {globalAccess === "1" ? "Global Access" : "Branch Scoped"}
              </Text>
            </View>
            <View style={s.heroChip}>
              <Ionicons name="pulse" size={12} color="#10B981" />
              <Text style={s.heroChipText}>Session Active</Text>
            </View>
          </View>
        </View>

        {/* Segmented Tabs Bar */}
        <View style={s.tabsRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Personal details"
            onPress={() => setActiveTab("PERSONAL")}
            style={[s.tabPill, activeTab === "PERSONAL" && s.tabPillActive]}
          >
            <Ionicons
              name={activeTab === "PERSONAL" ? "person" : "person-outline"}
              size={14}
              color={activeTab === "PERSONAL" ? "white" : c.muted}
            />
            <Text style={[s.tabText, activeTab === "PERSONAL" && s.tabTextActive]}>
              Personal
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Workplace details"
            onPress={() => setActiveTab("WORKPLACE")}
            style={[s.tabPill, activeTab === "WORKPLACE" && s.tabPillActive]}
          >
            <Ionicons
              name={activeTab === "WORKPLACE" ? "business" : "business-outline"}
              size={14}
              color={activeTab === "WORKPLACE" ? "white" : c.muted}
            />
            <Text style={[s.tabText, activeTab === "WORKPLACE" && s.tabTextActive]}>
              Workplace
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Security and verification"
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
        </View>

        {/* Tab 1: Personal Information */}
        {activeTab === "PERSONAL" && (
          <View style={s.sectionContent}>
            {/* Primary Details Card */}
            <View style={s.card}>
              <View style={s.cardHeader}>
                <View style={[s.cardHeaderIconBox, { backgroundColor: "#EFF6FF" }]}>
                  <Ionicons name="person-outline" size={16} color="#2563EB" />
                </View>
                <Text style={s.cardTitle}>Personal Information</Text>
              </View>

              <InfoRow
                icon="person-circle-outline"
                iconColor="#2563EB"
                label="Full Name"
                value={fullName}
              />

              <InfoRow
                icon="call-outline"
                iconColor="#10B981"
                label="Mobile Number"
                value={mobileNo || "Not provided"}
                action={
                  mobileNo ? (
                    <Pressable
                      onPress={() => handleCall(mobileNo)}
                      style={s.actionPill}
                      hitSlop={6}
                    >
                      <Ionicons name="call" size={11} color={c.primary} />
                      <Text style={s.actionPillText}>Call</Text>
                    </Pressable>
                  ) : null
                }
              />

              <InfoRow
                icon="mail-outline"
                iconColor="#8B5CF6"
                label="Email Address"
                value={email || "Not linked"}
                action={
                  email ? (
                    <Pressable
                      onPress={() => handleEmail(email)}
                      style={s.actionPill}
                      hitSlop={6}
                    >
                      <Ionicons name="mail" size={11} color={c.primary} />
                      <Text style={s.actionPillText}>Email</Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={() => {
                        setVerifyChannel("email");
                        setActiveTab("SECURITY");
                      }}
                      style={[s.actionPill, { backgroundColor: "#FEF3C7" }]}
                      hitSlop={6}
                    >
                      <Ionicons name="add" size={11} color="#D97706" />
                      <Text style={[s.actionPillText, { color: "#D97706" }]}>Link</Text>
                    </Pressable>
                  )
                }
              />

              <InfoRow
                icon="globe-outline"
                iconColor="#F59E0B"
                label="Nationality"
                value={country}
                isLast
              />
            </View>

            {/* Address Card */}
            <View style={s.card}>
              <View style={s.cardHeader}>
                <View style={[s.cardHeaderIconBox, { backgroundColor: "#FEF2F2" }]}>
                  <Ionicons name="location-outline" size={16} color="#EF4444" />
                </View>
                <Text style={s.cardTitle}>Residential & Location</Text>
              </View>

              <InfoRow
                icon="home-outline"
                iconColor="#EF4444"
                label="Address"
                value={address || "Not specified"}
              />

              <InfoRow
                icon="map-outline"
                iconColor="#06B6D4"
                label="City & State"
                value={[city, state].filter(Boolean).join(", ") || "Not specified"}
              />

              <InfoRow
                icon="navigate-outline"
                iconColor="#6366F1"
                label="PIN / Postal Code"
                value={pinCode || "—"}
                isLast
              />
            </View>
          </View>
        )}

        {/* Tab 2: Workplace Details */}
        {activeTab === "WORKPLACE" && (
          <View style={s.sectionContent}>
            {/* Hospital & Assignment Card */}
            <View style={s.card}>
              <View style={s.cardHeader}>
                <View style={[s.cardHeaderIconBox, { backgroundColor: "#EFF6FF" }]}>
                  <Ionicons name="business-outline" size={16} color="#2563EB" />
                </View>
                <Text style={s.cardTitle}>Clinic & Assignment</Text>
              </View>

              <InfoRow
                icon="business-outline"
                iconColor="#2563EB"
                label="Branch Code"
                value={branchAbbr}
              />

              <InfoRow
                icon="medkit-outline"
                iconColor="#087F8C"
                label="Clinic Identifier"
                value={clinicId || "SmartCare Clinic"}
              />

              <InfoRow
                icon="id-card-outline"
                iconColor="#8B5CF6"
                label="Staff Code / User ID"
                value={empCode || empId || userId || "—"}
              />

              <InfoRow
                icon="grid-outline"
                iconColor="#10B981"
                label="Department / Section"
                value={sectionName || "Clinical & Healthcare Operations"}
                isLast
              />
            </View>

            {/* Permissions & Network Card */}
            <View style={s.card}>
              <View style={s.cardHeader}>
                <View style={[s.cardHeaderIconBox, { backgroundColor: "#FDF4FF" }]}>
                  <Ionicons name="shield-checkmark-outline" size={16} color="#A855F7" />
                </View>
                <Text style={s.cardTitle}>System Roles & Access</Text>
              </View>

              <InfoRow
                icon="shield-checkmark-outline"
                iconColor="#F59E0B"
                label="System User Type"
                value={`Type ${userType} (Clinical Staff)`}
              />

              <InfoRow
                icon="key-outline"
                iconColor="#6366F1"
                label="Global Access Scope"
                value={
                  globalAccess === "1"
                    ? "Enabled (Multi-Branch Access)"
                    : "Standard (Branch Only)"
                }
              />

              <InfoRow
                icon="book-outline"
                iconColor="#EC4899"
                label="Digital Duty Diary"
                value={hasDiary === "1" ? "Enabled & Assigned" : "Not Configured"}
              />

              {/* {clinicIp ? (
                <InfoRow
                  icon="wifi-outline"
                  iconColor="#0284C7"
                  label="Primary Authorized IP"
                  value={clinicIp}
                />
              ) : null} */}

              {/* {clinicIpAlt ? (
                <InfoRow
                  icon="hardware-chip-outline"
                  iconColor="#64748B"
                  label="Secondary Network IP"
                  value={clinicIpAlt}
                />
              ) : null} */}
               

              <InfoRow
                icon="radio-button-on-outline"
                iconColor="#10B981"
                label="System Login Status"
                value={loginStatus === "1" ? "Active Session (Status 1)" : "Inactive"}
                isLast
              />
            </View>
          </View>
        )}

        {/* Tab 3: Security & Contact Verification */}
        
        {activeTab === "SECURITY" && (
          <View style={s.sectionContent}>
            {/* Contact Verification Card */}
            <View style={s.card}>
              <View style={s.cardHeader}>
                <View style={[s.cardHeaderIconBox, { backgroundColor: "#ECFDF5" }]}>
                  <Ionicons name="shield-checkmark-outline" size={16} color="#10B981" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle}>Contact Verification</Text>
                  <Text style={s.cardSubtitle}>
                    Verify or update your phone or email using a secure one-time OTP
                  </Text>
                </View>
              </View>

              {/* Channel Selector Pills */}
              <View style={s.channelRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setVerifyChannel("mobile");
                    resetVerification();
                  }}
                  style={[
                    s.channelPill,
                    verifyChannel === "mobile" && s.channelPillActive,
                  ]}
                >
                  <Ionicons
                    name="call-outline"
                    size={14}
                    color={verifyChannel === "mobile" ? "white" : c.ink}
                  />
                  <Text
                    style={[
                      s.channelPillText,
                      verifyChannel === "mobile" && s.channelPillTextActive,
                    ]}
                  >
                    Mobile Phone
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setVerifyChannel("email");
                    resetVerification();
                  }}
                  style={[
                    s.channelPill,
                    verifyChannel === "email" && s.channelPillActive,
                  ]}
                >
                  <Ionicons
                    name="mail-outline"
                    size={14}
                    color={verifyChannel === "email" ? "white" : c.ink}
                  />
                  <Text
                    style={[
                      s.channelPillText,
                      verifyChannel === "email" && s.channelPillTextActive,
                    ]}
                  >
                    Email Address
                  </Text>
                </Pressable>
              </View>

              {/* Input for Mobile / Email */}
              <View style={s.inputGroup}>
                <Text style={s.inputLabel}>
                  {verifyChannel === "mobile" ? "Mobile Number" : "Email Address"}
                </Text>
                <View style={s.inputBox}>
                  <Ionicons
                    name={verifyChannel === "mobile" ? "call-outline" : "mail-outline"}
                    size={16}
                    color={c.muted}
                  />
                  <TextInput
                    style={s.textInput}
                    placeholder={
                      verifyChannel === "mobile"
                        ? "Enter 10-digit mobile number"
                        : "Enter your email address"
                    }
                    placeholderTextColor={c.muted}
                    value={verifyContact || (verifyChannel === "mobile" ? mobileNo : email)}
                    onChangeText={setVerifyContact}
                    keyboardType={verifyChannel === "mobile" ? "phone-pad" : "email-address"}
                    autoCapitalize="none"
                    editable={!otpSent && !verifyBusy}
                  />
                </View>
              </View>

              {/* OTP Field when sent */}
              {otpSent && !verifySuccess ? (
                <View style={s.inputGroup}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <Text style={s.inputLabel}>Enter 6-Digit OTP</Text>
                    <Pressable onPress={resetVerification}>
                      <Text style={s.inputHelperLink}>Change Contact</Text>
                    </Pressable>
                  </View>
                  <View style={s.inputBox}>
                    <Ionicons name="key-outline" size={16} color={c.muted} />
                    <TextInput
                      style={[s.textInput, { letterSpacing: 3, fontFamily: fonts.bold }]}
                      placeholder="• • • • • •"
                      placeholderTextColor={c.muted}
                      value={verifyOtp}
                      onChangeText={setVerifyOtp}
                      keyboardType="number-pad"
                      maxLength={6}
                      editable={!verifyBusy}
                    />
                  </View>
                </View>
              ) : null}

              {/* Error Notice */}
              {verifyError ? (
                <View style={s.errorBox}>
                  <Ionicons name="alert-circle" size={15} color="#EF4444" />
                  <Text style={s.errorText}>{verifyError}</Text>
                </View>
              ) : null}

              {/* Success Notice */}
              {verifySuccess ? (
                <View style={s.successBox}>
                  <Ionicons name="checkmark-circle" size={18} color="#10B981" />
                  <Text style={s.successText}>
                    {verifyChannel === "mobile" ? "Mobile number" : "Email"} verified
                    successfully!
                  </Text>
                </View>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  onPress={handleSendOrVerifyOtp}
                  style={[s.primaryBtn, verifyBusy && s.primaryBtnDisabled]}
                  disabled={verifyBusy}
                >
                  {verifyBusy ? (
                    <ActivityIndicator size="small" color="white" />
                  ) : (
                    <>
                      <Ionicons
                        name={otpSent ? "checkmark-done-circle" : "send"}
                        size={15}
                        color="white"
                      />
                      <Text style={s.primaryBtnText}>
                        {otpSent ? "Verify OTP" : "Send Verification OTP"}
                      </Text>
                    </>
                  )}
                </Pressable>
              )}

              {otpSent && !verifySuccess ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={resetVerification}
                  style={s.secondaryBtn}
                  disabled={verifyBusy}
                >
                  <Text style={s.secondaryBtnText}>Start Again</Text>
                </Pressable>
              ) : null}
            </View>

            {/* Active Session Card */}
            <View style={s.card}>
              <View style={s.cardHeader}>
                <View style={[s.cardHeaderIconBox, { backgroundColor: "#FEF3C7" }]}>
                  <Ionicons name="lock-closed-outline" size={16} color="#D97706" />
                </View>
                <Text style={s.cardTitle}>Account Security</Text>
              </View>

              <InfoRow
                icon="finger-print-outline"
                iconColor="#2563EB"
                label="Current User ID"
                value={userId || "Active"}
              />

              <InfoRow
                icon="shield-outline"
                iconColor="#10B981"
                label="Security Protocol"
                value="SmartCare Token Authentication (TLS 1.3)"
              />

              <InfoRow
                icon="checkmark-done-outline"
                iconColor="#8B5CF6"
                label="Session Verification"
                value={session?.verified ? "Verified User" : "Provisional"}
                isLast
              />
            </View>

            {/* Sign Out Card */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Sign out of account"
              onPress={handleLogout}
              style={s.logoutCard}
            >
              <View style={s.logoutIconBox}>
                <Ionicons name="log-out-outline" size={20} color="#EF4444" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.logoutTitle}>Sign Out from SmartBuddy</Text>
                <Text style={s.logoutSubtitle}>Safely disconnect your account from this device</Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color="#EF4444" />
            </Pressable>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

// Reusable Info Row Component
function InfoRow({
  icon,
  iconColor,
  label,
  value,
  action,
  isLast = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  label: string;
  value: string;
  action?: React.ReactNode;
  isLast?: boolean;
}) {
  const { isDark, theme } = useAppTheme();
  const s = getProfileStyles(c, isDark, theme);

  return (
    <View style={[s.infoRow, !isLast && s.infoRowBorder]}>
      <View style={[s.infoIconBox, { backgroundColor: iconColor + "15" }]}>
        <Ionicons name={icon} size={15} color={iconColor} />
      </View>
      <View style={s.infoContent}>
        <Text style={s.infoLabel}>{label}</Text>
        <Text style={s.infoValue}>{value}</Text>
      </View>
      {action ? <View style={s.infoActionWrap}>{action}</View> : null}
    </View>
  );
}

const stylesCache = new Map<string, ReturnType<typeof makeProfileStyles>>();

function getProfileStyles(colors: typeof c, isDark: boolean, theme: string) {
  const key = `${theme}-${isDark ? "dark" : "light"}`;
  let cached = stylesCache.get(key);
  if (!cached) {
    cached = makeProfileStyles(colors, isDark);
    stylesCache.set(key, cached);
  }
  return cached;
}

function makeProfileStyles(colors: typeof c, isDark: boolean) {
  return StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingVertical: 12,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  headerBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  headerLogoutBtn: {
    backgroundColor: isDark ? "rgba(239, 68, 68, 0.18)" : "#FEE2E2",
  },
  headerTitleWrap: {
    flex: 1,
    marginLeft: 12,
  },
  headerTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.ink,
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.muted,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  heroCard: {
    backgroundColor: isDark ? "#0B1120" : "#0F172A",
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: isDark ? "#1E293B" : "#1E293B",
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
  heroTopBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  heroStatusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(56, 189, 248, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(56, 189, 248, 0.35)",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 20,
  },
  heroStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#38BDF8",
  },
  heroStatusText: {
    fontFamily: fonts.bold,
    fontSize: 9,
    color: "#38BDF8",
    letterSpacing: 0.8,
  },
  heroBranchBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
  },
  heroBranchText: {
    fontFamily: fonts.medium,
    fontSize: 10.5,
    color: "#CBD5E1",
  },
  heroMainRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginBottom: 18,
  },
  heroAvatarWrap: {
    position: "relative",
  },
  heroAvatar: {
    width: 68,
    height: 68,
    borderRadius: 24,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#38BDF8",
  },
  heroAvatarText: {
    fontFamily: fonts.bold,
    fontSize: 24,
    color: "white",
  },
  onlineBadge: {
    position: "absolute",
    bottom: -1,
    right: -1,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#10B981",
    borderWidth: 2.5,
    borderColor: "#0F172A",
  },
  heroTextContent: {
    flex: 1,
  },
  heroName: {
    fontFamily: fonts.bold,
    fontSize: 20,
    color: "white",
    letterSpacing: -0.4,
    marginBottom: 3,
  },
  heroRole: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: "#94A3B8",
    marginBottom: 7,
  },
  heroIdChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 6,
    alignSelf: "flex-start",
  },
  heroIdText: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    color: "#38BDF8",
  },
  heroChipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.08)",
    paddingTop: 14,
  },
  heroChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 8,
  },
  heroChipText: {
    fontFamily: fonts.regular,
    fontSize: 10.5,
    color: "#E2E8F0",
  },
  tabsRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 16,
  },
  tabPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: radius.control,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
  },
  tabPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  tabText: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.muted,
  },
  tabTextActive: {
    fontFamily: fonts.semibold,
    color: "white",
  },
  sectionContent: {
    gap: 14,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.card,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
    ...elevation,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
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
    color: colors.ink,
  },
  cardSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.muted,
    marginTop: 2,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    gap: 12,
  },
  infoRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  infoIconBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  infoContent: {
    flex: 1,
  },
  infoLabel: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.muted,
    marginBottom: 2,
  },
  infoValue: {
    fontFamily: fonts.semibold,
    fontSize: 13.5,
    color: colors.ink,
  },
  infoActionWrap: {
    marginLeft: 8,
  },
  actionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.soft,
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 8,
  },
  actionPillText: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    color: colors.primary,
  },
  channelRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 14,
  },
  channelPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: colors.soft,
    borderWidth: 1,
    borderColor: "transparent",
  },
  channelPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  channelPillText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.ink,
  },
  channelPillTextActive: {
    fontFamily: fonts.semibold,
    color: "white",
  },
  inputGroup: {
    marginBottom: 14,
  },
  inputLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.ink,
    marginBottom: 6,
  },
  inputHelperLink: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.primary,
  },
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: isDark ? "#111827" : colors.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  textInput: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.ink,
    padding: 0,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: isDark ? "rgba(239, 68, 68, 0.15)" : "#FEF2F2",
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: isDark ? "rgba(239, 68, 68, 0.35)" : "#FCA5A5",
  },
  errorText: {
    fontFamily: fonts.regular,
    fontSize: 11.5,
    color: isDark ? "#FCA5A5" : "#B91C1C",
    flex: 1,
  },
  successBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: isDark ? "rgba(16, 185, 129, 0.15)" : "#ECFDF5",
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: isDark ? "rgba(16, 185, 129, 0.35)" : "#6EE7B7",
  },
  successText: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
    color: isDark ? "#6EE7B7" : "#047857",
    flex: 1,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: radius.control,
    paddingVertical: 13,
    marginTop: 4,
  },
  primaryBtnDisabled: {
    opacity: 0.65,
  },
  primaryBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: "white",
  },
  secondaryBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    marginTop: 6,
  },
  secondaryBtnText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.muted,
  },
  logoutCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: isDark ? "rgba(220, 38, 38, 0.12)" : "#FEF2F2",
    borderRadius: radius.card,
    padding: 16,
    borderWidth: 1,
    borderColor: isDark ? "rgba(220, 38, 38, 0.25)" : "#FECACA",
    gap: 12,
    marginTop: 4,
  },
  logoutIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: isDark ? "rgba(239, 68, 68, 0.2)" : "#FEE2E2",
    alignItems: "center",
    justifyContent: "center",
  },
  logoutTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: isDark ? "#F87171" : "#DC2626",
    marginBottom: 2,
  },
  logoutSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: isDark ? "#FCA5A5" : "#991B1B",
  },
  });
}
