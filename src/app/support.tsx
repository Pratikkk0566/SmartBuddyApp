import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../core/auth";
import { text } from "../core/contracts";
import { useAppTheme } from "../core/theme-preferences";
import { profileFromUserInformation } from "../services/data";
import { SupportCameraModal, type CapturedPhoto } from "../components/support-camera-modal";
import { swal } from "../components/ui";
import { colors as BaseColors, fonts } from "../theme";
import {
  createSupportTicket,
  formatSupportBytes,
  loadSupportModules,
  MAX_SUPPORT_IMAGE_BYTES,
  SUPPORT_PRIORITY_MAP,
  SUPPORT_QUERY_TYPES,
  type SupportImageAttachment,
  type SupportModuleOption,
} from "../services/support";

type ChatStep =
  | "queryType"
  | "module"
  | "mobile"
  | "description"
  | "image"
  | "confirm"
  | "submitted";

interface ChatMessage {
  id: string;
  sender: "bot" | "user";
  text: string;
  time: string;
  imageUri?: string;
  summary?: {
    queryType: string;
    priority: "HIGH" | "MEDIUM" | "LOW";
    module: string;
    mobile: string;
    description: string;
    imageName?: string;
    imageUri?: string;
  };
}

function nowTime(): string {
  const d = new Date();
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function priorityColors(priority: "HIGH" | "MEDIUM" | "LOW", isDark: boolean) {
  if (priority === "HIGH") {
    return {
      bg: isDark ? "rgba(239,68,68,0.18)" : "#FEE2E2",
      text: isDark ? "#FCA5A5" : "#B91C1C",
    };
  }
  if (priority === "LOW") {
    return {
      bg: isDark ? "rgba(16,185,129,0.18)" : "#DCFCE7",
      text: isDark ? "#6EE7B7" : "#15803D",
    };
  }
  return {
    bg: isDark ? "rgba(245,158,11,0.18)" : "#FEF3C7",
    text: isDark ? "#FCD34D" : "#B45309",
  };
}

export default function SupportChatScreen() {
  const { colors: c, isDark } = useAppTheme();
  const s = useMemo(() => createStyles(c, isDark), [c, isDark]);
  const insets = useSafeAreaInsets();
  const { session, userInformation } = useAuth();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const userProfile = useMemo(
    () => profileFromUserInformation(userInformation),
    [userInformation],
  );

  const userName = useMemo(() => {
    const full = text(userProfile, "fullName", "fullname", "name");
    const first = text(userProfile, "firstName", "firstname");
    const last = text(userProfile, "lastName", "lastname");
    const combined = [first, last].filter(Boolean).join(" ").trim();
    return full || combined || session?.userId || "there";
  }, [session?.userId, userProfile]);

  const savedMobile = useMemo(() => {
    const rawPhone = text(
      userProfile,
      "mobile",
      "mobileNumber",
      "phone",
      "contactNumber",
      "contact_number",
    );
    const digits = rawPhone.replace(/\D/g, "").slice(-10);
    return digits.length === 10 ? digits : "";
  }, [userProfile]);

  const [viewMode, setViewMode] = useState<"chat" | "form">("chat");
  const [step, setStep] = useState<ChatStep>("queryType");
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: "welcome-1",
      sender: "bot",
      text: `Hi ${userName}! I'm SmartCare Support. What kind of issue or request can I help you with today?`,
      time: nowTime(),
    },
  ]);

  // Ticket draft state matching web SupportPage.js (shared across Chat & Form modes)
  const [queryType, setQueryType] = useState("");
  const [moduleName, setModuleName] = useState("");
  const [mobile, setMobile] = useState("");
  const [description, setDescription] = useState("");
  const [image, setImage] = useState<SupportImageAttachment | null>(null);

  const [modules, setModules] = useState<SupportModuleOption[]>([]);
  const [loadingModules, setLoadingModules] = useState(true);
  const [moduleSearch, setModuleSearch] = useState("");
  const [inputText, setInputText] = useState("");
  const [inputError, setInputError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [cameraVisible, setCameraVisible] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  // Form-mode specific UI state
  const [pickerModal, setPickerModal] = useState<"queryType" | "module" | null>(null);
  const [formErrors, setFormErrors] = useState<{
    queryType?: string;
    module?: string;
    mobile?: string;
    description?: string;
  }>({});
  const [formSubmitted, setFormSubmitted] = useState<{ ticketId?: string } | null>(null);

  useEffect(() => {
    let active = true;
    loadSupportModules()
      .then((list) => {
        if (active) setModules(list);
      })
      .finally(() => {
        if (active) setLoadingModules(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const scrollToBottom = useCallback(() => {
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 80);
  }, []);

  useEffect(() => {
    const showSub = Keyboard.addListener("keyboardDidShow", () => {
      setKeyboardOpen(true);
      scrollToBottom();
    });
    const hideSub = Keyboard.addListener("keyboardDidHide", () => {
      setKeyboardOpen(false);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [scrollToBottom]);

  const pushMessages = useCallback(
    (...newMsgs: Omit<ChatMessage, "id" | "time">[]) => {
      const time = nowTime();
      setMessages((prev) => [
        ...prev,
        ...newMsgs.map((m, i) => ({
          ...m,
          id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          time,
        })),
      ]);
      scrollToBottom();
    },
    [scrollToBottom],
  );

  const resetChat = useCallback(() => {
    setStep("queryType");
    setQueryType("");
    setModuleName("");
    setMobile("");
    setDescription("");
    setImage(null);
    setModuleSearch("");
    setInputText("");
    setInputError("");
    setFormErrors({});
    setFormSubmitted(null);
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        sender: "bot",
        text: `Hi ${userName}! Let's start a new support request. What kind of issue or request can I help you with?`,
        time: nowTime(),
      },
    ]);
  }, [userName]);

  const handleSelectQueryType = useCallback(
    (selected: string) => {
      setQueryType(selected);
      setInputError("");
      pushMessages(
        { sender: "user", text: selected },
        {
          sender: "bot",
          text: `Got it — ${selected}. Which SmartCare module is this related to?`,
        },
      );
      setStep("module");
    },
    [pushMessages],
  );

  const handleSelectModule = useCallback(
    (selectedMod: string) => {
      setModuleName(selectedMod);
      setModuleSearch("");
      setInputError("");
      pushMessages(
        { sender: "user", text: selectedMod },
        {
          sender: "bot",
          text: "Please share your 10-digit mobile number so our support team can reach you.",
        },
      );
      setStep("mobile");
    },
    [pushMessages],
  );

  const handleSubmitMobile = useCallback(
    (value?: string) => {
      const cleaned = (value ?? inputText).replace(/\D/g, "");
      if (cleaned.length !== 10) {
        setInputError("Mobile number must be exactly 10 digits.");
        return;
      }
      setMobile(cleaned);
      setInputText("");
      setInputError("");
      pushMessages(
        { sender: "user", text: cleaned },
        {
          sender: "bot",
          text: "Please describe your issue or request in detail (up to 250 characters).",
        },
      );
      setStep("description");
    },
    [inputText, pushMessages],
  );

  const handleSubmitDescription = useCallback(() => {
    const trimmed = inputText.trim().slice(0, 250);
    if (!trimmed) {
      setInputError("Please enter a short description of your issue.");
      return;
    }
    setDescription(trimmed);
    setInputText("");
    setInputError("");
    pushMessages(
      { sender: "user", text: trimmed },
      {
        sender: "bot",
        text: "Would you like to attach a screenshot? (JPG or PNG, max 1 MB) — or tap Skip to continue.",
      },
    );
    setStep("image");
  }, [inputText, pushMessages]);

  const showConfirmationStep = useCallback(
    (attachedImg: SupportImageAttachment | null, userNoteText: string) => {
      const priority = SUPPORT_PRIORITY_MAP[queryType] || "MEDIUM";
      pushMessages(
        {
          sender: "user",
          text: userNoteText,
          imageUri: attachedImg?.uri,
        },
        {
          sender: "bot",
          text: "Here is your ticket summary. Please review and tap Submit Ticket:",
          summary: {
            queryType,
            priority,
            module: moduleName,
            mobile,
            description,
            imageName: attachedImg?.name,
            imageUri: attachedImg?.uri,
          },
        },
      );
      setStep("confirm");
    },
    [description, mobile, moduleName, pushMessages, queryType],
  );

  const handlePickImage = useCallback(async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["image/jpeg", "image/png"],
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) return;

      const asset = result.assets[0];
      const mime = (asset.mimeType || "").toLowerCase();
      const nameLower = (asset.name || "").toLowerCase();
      const isAllowedType =
        mime === "image/jpeg" ||
        mime === "image/jpg" ||
        mime === "image/png" ||
        nameLower.endsWith(".jpg") ||
        nameLower.endsWith(".jpeg") ||
        nameLower.endsWith(".png");

      if (!isAllowedType) {
        swal.warning("Invalid File", "Only JPG or PNG image files are allowed.");
        return;
      }

      const fileSize = asset.size ?? (asset as unknown as { file?: File }).file?.size;
      if (fileSize && fileSize > MAX_SUPPORT_IMAGE_BYTES) {
        swal.warning(
          "Image Too Large",
          `${asset.name} is ${formatSupportBytes(fileSize)}. Maximum allowed size is 1 MB.`,
        );
        return;
      }

      const picked: SupportImageAttachment = {
        uri: asset.uri,
        name: asset.name || "screenshot.png",
        size: fileSize,
        mimeType: mime || (nameLower.endsWith(".png") ? "image/png" : "image/jpeg"),
        webFile: (asset as unknown as { file?: File }).file,
      };

      setImage(picked);
      if (viewMode === "chat") {
        showConfirmationStep(
          picked,
          `Attached: ${picked.name}${picked.size ? ` (${formatSupportBytes(picked.size)})` : ""}`,
        );
      }
    } catch {
      swal.error("Attachment Error", "Could not open file picker. Please try again.");
    }
  }, [showConfirmationStep, viewMode]);

  const handleSkipImage = useCallback(() => {
    setImage(null);
    showConfirmationStep(null, "No screenshot attached (Skipped)");
  }, [showConfirmationStep]);

  const handleCameraCapture = useCallback(
    (photo: CapturedPhoto) => {
      if (photo.size && photo.size > MAX_SUPPORT_IMAGE_BYTES) {
        swal.warning(
          "Photo Too Large",
          `Captured photo is ${formatSupportBytes(photo.size)}. Maximum allowed size is 1 MB. Please retake.`,
        );
        return;
      }
      const captured: SupportImageAttachment = {
        uri: photo.uri,
        name: photo.name,
        size: photo.size,
        mimeType: photo.mimeType,
      };
      setImage(captured);
      if (viewMode === "chat") {
        showConfirmationStep(
          captured,
          `Captured photo: ${captured.name}${captured.size ? ` (${formatSupportBytes(captured.size)})` : ""}`,
        );
      }
    },
    [showConfirmationStep, viewMode],
  );

  const handleFormSubmit = useCallback(async () => {
    const errs: {
      queryType?: string;
      module?: string;
      mobile?: string;
      description?: string;
    } = {};
    if (!queryType) errs.queryType = "Please select a query type";
    if (!moduleName) errs.module = "Please select a module";
    const cleanedMobile = mobile.replace(/\D/g, "");
    if (!cleanedMobile) errs.mobile = "Mobile number is required";
    else if (cleanedMobile.length !== 10)
      errs.mobile = "Mobile number must be exactly 10 digits";
    if (!description.trim()) errs.description = "Please describe your issue";

    setFormErrors(errs);
    if (Object.keys(errs).length > 0 || submitting) return;

    setSubmitting(true);
    try {
      const res = await createSupportTicket({
        queryType,
        module: moduleName,
        alternateMobile: cleanedMobile,
        description: description.trim(),
        image,
      });
      setFormSubmitted({ ticketId: res.ticketId });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again.";
      swal.error("Submission Failed", msg);
    } finally {
      setSubmitting(false);
    }
  }, [description, image, mobile, moduleName, queryType, submitting]);

  const handleSubmitTicket = useCallback(async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await createSupportTicket({
        queryType,
        module: moduleName,
        alternateMobile: mobile,
        description,
        image,
      });

      const ticketLine = res.ticketId ? ` (Ticket ID: #${res.ticketId})` : "";
      pushMessages({
        sender: "bot",
        text: `Ticket Submitted!${ticketLine}\n\nThank you, ${userName}. Our support team has received your ${queryType} request for ${moduleName} and will contact you on ${mobile}.`,
      });
      setStep("submitted");
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again.";
      swal.error("Submission Failed", msg);
    } finally {
      setSubmitting(false);
    }
  }, [description, image, mobile, moduleName, pushMessages, queryType, submitting, userName]);

  const filteredModules = useMemo(() => {
    const q = moduleSearch.trim().toLowerCase();
    if (!q) return modules;
    return modules.filter((m) => m.name.toLowerCase().includes(q));
  }, [moduleSearch, modules]);

  const handleSendText = () => {
    if (step === "mobile") {
      handleSubmitMobile();
    } else if (step === "description") {
      handleSubmitDescription();
    }
  };

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      {/* Chat Header */}
      <View style={s.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={s.headerIconBtn}
        >
          <Ionicons name="arrow-back" size={20} color={c.ink} />
        </Pressable>

        <View style={s.headerIdentity}>
          <View style={s.botAvatar}>
            <Ionicons name="headset" size={18} color="#FFFFFF" />
            <View style={s.onlineDot} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.headerTitle} numberOfLines={1}>
              SmartCare Support
            </Text>
            <Text style={s.headerSubtitle} numberOfLines={1}>
              Online • Ticket Assistant
            </Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Start new support chat"
          onPress={resetChat}
          style={s.resetBtn}
        >
          <Ionicons name="refresh" size={16} color={c.primary} />
          <Text style={s.resetBtnText}>New</Text>
        </Pressable>
      </View>

      {/* Mode Switcher: Chat | Form */}
      <View style={s.modeBar}>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: viewMode === "chat" }}
          onPress={() => setViewMode("chat")}
          style={[s.modeTab, viewMode === "chat" && s.modeTabActive]}
        >
          <Ionicons
            name="chatbubbles-outline"
            size={15}
            color={viewMode === "chat" ? "#FFFFFF" : c.muted}
          />
          <Text style={[s.modeTabText, viewMode === "chat" && s.modeTabTextActive]}>
            Chat Assistant
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: viewMode === "form" }}
          onPress={() => setViewMode("form")}
          style={[s.modeTab, viewMode === "form" && s.modeTabActive]}
        >
          <Ionicons
            name="document-text-outline"
            size={15}
            color={viewMode === "form" ? "#FFFFFF" : c.muted}
          />
          <Text style={[s.modeTabText, viewMode === "form" && s.modeTabTextActive]}>
            Support Form
          </Text>
        </Pressable>
      </View>

      {/* Main Content: Chat Mode OR Form Mode */}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "web" ? undefined : "padding"}
        keyboardVerticalOffset={0}
      >
        {viewMode === "form" ? (
          <ScrollView
            style={s.chatScroll}
            contentContainerStyle={[
              s.formScrollContent,
              { paddingBottom: Math.max(insets.bottom + 20, 28) },
            ]}
            keyboardShouldPersistTaps="handled"
          >
            {formSubmitted ? (
              <View style={s.formSuccessCard}>
                <View style={s.successIconCircle}>
                  <Ionicons name="checkmark-circle" size={44} color="#16A34A" />
                </View>
                <Text style={s.successTitle}>Ticket Submitted!</Text>
                <Text style={s.successDesc}>
                  {formSubmitted.ticketId
                    ? `Ticket #${formSubmitted.ticketId} has been created.`
                    : "Your support ticket has been submitted successfully."}{" "}
                  Our team will reach out to you on {mobile}.
                </Text>

                <View style={s.summaryCard}>
                  <View style={s.summaryTopRow}>
                    <Text style={s.summaryLabel}>QUERY TYPE</Text>
                    <View
                      style={[
                        s.priorityPill,
                        {
                          backgroundColor: priorityColors(
                            SUPPORT_PRIORITY_MAP[queryType] || "MEDIUM",
                            isDark,
                          ).bg,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          s.priorityText,
                          {
                            color: priorityColors(
                              SUPPORT_PRIORITY_MAP[queryType] || "MEDIUM",
                              isDark,
                            ).text,
                          },
                        ]}
                      >
                        {SUPPORT_PRIORITY_MAP[queryType] || "MEDIUM"} PRIORITY
                      </Text>
                    </View>
                  </View>
                  <Text style={s.summaryValue}>{queryType}</Text>
                  <View style={s.summaryDivider} />
                  <Text style={s.summaryLabel}>MODULE</Text>
                  <Text style={s.summaryValue}>{moduleName}</Text>
                  <View style={s.summaryDivider} />
                  <Text style={s.summaryLabel}>DESCRIPTION</Text>
                  <Text style={s.summaryValue}>{description}</Text>
                </View>

                <View style={s.formSuccessActions}>
                  <Pressable
                    onPress={resetChat}
                    style={({ pressed }) => [s.primaryChatBtn, { flex: 1 }, pressed && s.btnPressed]}
                  >
                    <Ionicons name="add-circle-outline" size={17} color="#FFFFFF" />
                    <Text style={s.primaryChatBtnText}>Raise Another Ticket</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setViewMode("chat")}
                    style={({ pressed }) => [s.secondaryChatBtn, pressed && s.btnPressed]}
                  >
                    <Text style={s.secondaryChatBtnText}>Go to Chat</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <View style={s.formCard}>
                <Text style={s.formHeading}>Raise a Support Ticket</Text>
                <Text style={s.formSubheading}>
                  Fill in the details below and our team will assist you shortly.
                </Text>

                {/* Query Type* */}
                <View style={s.formGroup}>
                  <View style={s.formLabelRow}>
                    <Text style={s.formLabel}>
                      Query Type <Text style={s.reqStar}>*</Text>
                    </Text>
                    {queryType ? (
                      <View
                        style={[
                          s.priorityPill,
                          {
                            backgroundColor: priorityColors(
                              SUPPORT_PRIORITY_MAP[queryType] || "MEDIUM",
                              isDark,
                            ).bg,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            s.priorityText,
                            {
                              color: priorityColors(
                                SUPPORT_PRIORITY_MAP[queryType] || "MEDIUM",
                                isDark,
                              ).text,
                            },
                          ]}
                        >
                          {SUPPORT_PRIORITY_MAP[queryType] || "MEDIUM"}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Pressable
                    onPress={() => setPickerModal("queryType")}
                    style={[s.formSelect, formErrors.queryType && s.formFieldError]}
                  >
                    <Text
                      style={[s.formSelectText, !queryType && { color: c.muted }]}
                      numberOfLines={1}
                    >
                      {queryType || "Select Query Type"}
                    </Text>
                    <Ionicons name="chevron-down" size={18} color={c.muted} />
                  </Pressable>
                  {formErrors.queryType ? (
                    <Text style={s.formErrorMsg}>{formErrors.queryType}</Text>
                  ) : null}
                </View>

                {/* Module* */}
                <View style={s.formGroup}>
                  <Text style={s.formLabel}>
                    Module <Text style={s.reqStar}>*</Text>
                  </Text>
                  <Pressable
                    onPress={() => {
                      setModuleSearch("");
                      setPickerModal("module");
                    }}
                    style={[s.formSelect, formErrors.module && s.formFieldError]}
                  >
                    <Text
                      style={[s.formSelectText, !moduleName && { color: c.muted }]}
                      numberOfLines={1}
                    >
                      {moduleName || (loadingModules ? "Loading modules..." : "Select Module")}
                    </Text>
                    <Ionicons name="chevron-down" size={18} color={c.muted} />
                  </Pressable>
                  {formErrors.module ? (
                    <Text style={s.formErrorMsg}>{formErrors.module}</Text>
                  ) : null}
                </View>

                {/* Mobile Number* */}
                <View style={s.formGroup}>
                  <View style={s.formLabelRow}>
                    <Text style={s.formLabel}>
                      Mobile Number <Text style={s.reqStar}>*</Text>
                    </Text>
                    {savedMobile && mobile !== savedMobile ? (
                      <Pressable
                        onPress={() => {
                          setMobile(savedMobile);
                          setFormErrors((e) => ({ ...e, mobile: undefined }));
                        }}
                      >
                        <Text style={s.useSavedLink}>Use {savedMobile}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  <TextInput
                    style={[s.formInput, formErrors.mobile && s.formFieldError]}
                    placeholder="Enter 10-digit mobile number"
                    placeholderTextColor={c.muted}
                    keyboardType="phone-pad"
                    maxLength={10}
                    value={mobile}
                    onChangeText={(val) => {
                      setMobile(val.replace(/\D/g, "").slice(0, 10));
                      setFormErrors((e) => ({ ...e, mobile: undefined }));
                    }}
                  />
                  {formErrors.mobile ? (
                    <Text style={s.formErrorMsg}>{formErrors.mobile}</Text>
                  ) : null}
                </View>

                {/* Description* */}
                <View style={s.formGroup}>
                  <View style={s.formLabelRow}>
                    <Text style={s.formLabel}>
                      Issue Description <Text style={s.reqStar}>*</Text>
                    </Text>
                    <Text style={s.charCount}>{description.length}/250</Text>
                  </View>
                  <TextInput
                    style={[s.formTextarea, formErrors.description && s.formFieldError]}
                    placeholder="Describe your issue or request (max 250 characters)..."
                    placeholderTextColor={c.muted}
                    multiline
                    maxLength={250}
                    textAlignVertical="top"
                    value={description}
                    onChangeText={(val) => {
                      setDescription(val.slice(0, 250));
                      setFormErrors((e) => ({ ...e, description: undefined }));
                    }}
                  />
                  {formErrors.description ? (
                    <Text style={s.formErrorMsg}>{formErrors.description}</Text>
                  ) : null}
                </View>

                {/* Screenshot / Photo Attachment (Optional) */}
                <View style={s.formGroup}>
                  <Text style={s.formLabel}>
                    Screenshot / Photo <Text style={s.optionalTag}>(Optional, JPG/PNG, max 1 MB)</Text>
                  </Text>

                  {image ? (
                    <View style={s.formAttachPreview}>
                      <Image source={{ uri: image.uri }} style={s.formThumb} resizeMode="cover" />
                      <View style={{ flex: 1 }}>
                        <Text style={s.formAttachName} numberOfLines={1}>
                          {image.name}
                        </Text>
                        <Text style={s.formAttachSize}>
                          {image.size ? formatSupportBytes(image.size) : "Ready to upload"}
                        </Text>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Remove attachment"
                        onPress={() => setImage(null)}
                        style={s.removeImgBtn}
                      >
                        <Ionicons name="trash-outline" size={18} color="#DC2626" />
                      </Pressable>
                    </View>
                  ) : (
                    <View style={s.formAttachRow}>
                      <Pressable
                        onPress={() => setCameraVisible(true)}
                        style={({ pressed }) => [s.formAttachBtn, pressed && s.chipPressed]}
                      >
                        <Ionicons name="camera-outline" size={18} color={c.primary} />
                        <Text style={s.formAttachBtnText}>Take Photo</Text>
                      </Pressable>
                      <Pressable
                        onPress={handlePickImage}
                        style={({ pressed }) => [s.formAttachBtn, pressed && s.chipPressed]}
                      >
                        <Ionicons name="images-outline" size={18} color={c.primary} />
                        <Text style={s.formAttachBtnText}>Gallery / Files</Text>
                      </Pressable>
                    </View>
                  )}
                </View>

                {/* Submit Ticket Button */}
                <Pressable
                  onPress={handleFormSubmit}
                  disabled={submitting}
                  style={({ pressed }) => [
                    s.formSubmitBtn,
                    submitting && { opacity: 0.7 },
                    pressed && s.btnPressed,
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="send" size={16} color="#FFFFFF" />
                      <Text style={s.formSubmitBtnText}>Submit Ticket</Text>
                    </>
                  )}
                </Pressable>
              </View>
            )}
          </ScrollView>
        ) : (
          <>
            <ScrollView
              ref={scrollRef}
              style={s.chatScroll}
          contentContainerStyle={s.chatContent}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={scrollToBottom}
        >
          {messages.map((msg) => {
            const isUser = msg.sender === "user";
            return (
              <View
                key={msg.id}
                style={[s.msgRow, isUser ? s.msgRowUser : s.msgRowBot]}
              >
                {!isUser && (
                  <View style={s.miniBotBadge}>
                    <Ionicons name="headset" size={12} color="#FFFFFF" />
                  </View>
                )}

                <View
                  style={[
                    s.bubble,
                    isUser ? s.bubbleUser : s.bubbleBot,
                  ]}
                >
                  {msg.imageUri ? (
                    <Image
                      source={{ uri: msg.imageUri }}
                      style={s.chatImage}
                      resizeMode="cover"
                    />
                  ) : null}

                  <Text style={[s.bubbleText, isUser ? s.bubbleTextUser : s.bubbleTextBot]}>
                    {msg.text}
                  </Text>

                  {/* Ticket Summary Card inside Bot Bubble */}
                  {msg.summary ? (
                    <View style={s.summaryCard}>
                      <View style={s.summaryTopRow}>
                        <Text style={s.summaryLabel}>QUERY TYPE</Text>
                        <View
                          style={[
                            s.priorityPill,
                            {
                              backgroundColor: priorityColors(
                                msg.summary.priority,
                                isDark,
                              ).bg,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              s.priorityText,
                              {
                                color: priorityColors(
                                  msg.summary.priority,
                                  isDark,
                                ).text,
                              },
                            ]}
                          >
                            {msg.summary.priority} PRIORITY
                          </Text>
                        </View>
                      </View>
                      <Text style={s.summaryValue}>{msg.summary.queryType}</Text>

                      <View style={s.summaryDivider} />

                      <Text style={s.summaryLabel}>MODULE</Text>
                      <Text style={s.summaryValue}>{msg.summary.module}</Text>

                      <View style={s.summaryDivider} />

                      <Text style={s.summaryLabel}>MOBILE NUMBER</Text>
                      <Text style={s.summaryValue}>{msg.summary.mobile}</Text>

                      <View style={s.summaryDivider} />

                      <Text style={s.summaryLabel}>DESCRIPTION</Text>
                      <Text style={s.summaryValue}>{msg.summary.description}</Text>

                      {msg.summary.imageName ? (
                        <>
                          <View style={s.summaryDivider} />
                          <Text style={s.summaryLabel}>ATTACHMENT</Text>
                          <Text style={s.summaryValue}>{msg.summary.imageName}</Text>
                        </>
                      ) : null}
                    </View>
                  ) : null}

                  <Text style={[s.timeText, isUser ? s.timeTextUser : s.timeTextBot]}>
                    {msg.time}
                  </Text>
                </View>
              </View>
            );
          })}

          {/* Step-specific Interactive Quick Replies */}
          {step === "queryType" && (
            <View style={s.chipsSection}>
              <Text style={s.chipsHint}>Tap an option below:</Text>
              <View style={s.chipsWrap}>
                {SUPPORT_QUERY_TYPES.map((qt) => (
                  <Pressable
                    key={qt}
                    onPress={() => handleSelectQueryType(qt)}
                    style={({ pressed }) => [s.chip, pressed && s.chipPressed]}
                  >
                    <Text style={s.chipText}>{qt}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          {step === "module" && (
            <View style={s.chipsSection}>
              {loadingModules ? (
                <View style={s.loadingRow}>
                  <ActivityIndicator size="small" color={c.primary} />
                  <Text style={s.chipsHint}>Loading modules...</Text>
                </View>
              ) : (
                <>
                  {modules.length > 8 && (
                    <TextInput
                      style={s.moduleFilterInput}
                      placeholder="Filter modules..."
                      placeholderTextColor={c.muted}
                      value={moduleSearch}
                      onChangeText={setModuleSearch}
                    />
                  )}
                  <View style={s.chipsWrap}>
                    {filteredModules.map((mod, idx) => (
                      <Pressable
                        key={`${mod.id}-${idx}`}
                        onPress={() => handleSelectModule(mod.name)}
                        style={({ pressed }) => [s.chip, pressed && s.chipPressed]}
                      >
                        <Text style={s.chipText}>{mod.name}</Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              )}
            </View>
          )}

          {step === "mobile" && savedMobile ? (
            <View style={s.chipsSection}>
              <Text style={s.chipsHint}>Use your registered number or type below:</Text>
              <View style={s.chipsWrap}>
                <Pressable
                  onPress={() => handleSubmitMobile(savedMobile)}
                  style={({ pressed }) => [s.chip, pressed && s.chipPressed]}
                >
                  <Ionicons name="call-outline" size={14} color={c.primary} />
                  <Text style={s.chipText}>{savedMobile}</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {step === "image" && (
            <View style={s.actionRow}>
              <Pressable
                onPress={() => setCameraVisible(true)}
                style={({ pressed }) => [s.primaryChatBtn, pressed && s.btnPressed]}
              >
                <Ionicons name="camera-outline" size={17} color="#FFFFFF" />
                <Text style={s.primaryChatBtnText}>Take Photo</Text>
              </Pressable>
              <Pressable
                onPress={handlePickImage}
                style={({ pressed }) => [s.primaryChatBtn, pressed && s.btnPressed]}
              >
                <Ionicons name="images-outline" size={17} color="#FFFFFF" />
                <Text style={s.primaryChatBtnText}>Gallery / Files</Text>
              </Pressable>
              <Pressable
                onPress={handleSkipImage}
                style={({ pressed }) => [s.secondaryChatBtn, pressed && s.btnPressed]}
              >
                <Text style={s.secondaryChatBtnText}>Skip</Text>
              </Pressable>
            </View>
          )}

          {step === "confirm" && (
            <View style={s.actionRow}>
              <Pressable
                onPress={handleSubmitTicket}
                disabled={submitting}
                style={({ pressed }) => [
                  s.primaryChatBtn,
                  submitting && { opacity: 0.7 },
                  pressed && s.btnPressed,
                ]}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="send" size={15} color="#FFFFFF" />
                    <Text style={s.primaryChatBtnText}>Submit Ticket</Text>
                  </>
                )}
              </Pressable>
              <Pressable
                onPress={resetChat}
                disabled={submitting}
                style={({ pressed }) => [s.secondaryChatBtn, pressed && s.btnPressed]}
              >
                <Text style={s.secondaryChatBtnText}>Start Over</Text>
              </Pressable>
            </View>
          )}

          {step === "submitted" && (
            <View style={s.actionRow}>
              <Pressable
                onPress={resetChat}
                style={({ pressed }) => [s.primaryChatBtn, pressed && s.btnPressed]}
              >
                <Ionicons name="add-circle-outline" size={17} color="#FFFFFF" />
                <Text style={s.primaryChatBtnText}>Raise Another Ticket</Text>
              </Pressable>
              <Pressable
                onPress={() => router.back()}
                style={({ pressed }) => [s.secondaryChatBtn, pressed && s.btnPressed]}
              >
                <Text style={s.secondaryChatBtnText}>Done</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>

        {/* Bottom Composer Bar (active for mobile & description steps) */}
        <View
          style={[
            s.composerWrap,
            { paddingBottom: keyboardOpen ? 8 : Math.max(insets.bottom, 10) },
          ]}
        >
          {inputError ? <Text style={s.inputErrorText}>{inputError}</Text> : null}

          {step === "mobile" || step === "description" ? (
            <View style={s.composerRow}>
              <View style={s.composerInputBox}>
                <TextInput
                  style={s.composerInput}
                  placeholder={
                    step === "mobile"
                      ? "Enter 10-digit mobile number..."
                      : "Describe your issue (max 250 chars)..."
                  }
                  placeholderTextColor={c.muted}
                  value={inputText}
                  onChangeText={(val) => {
                    setInputError("");
                    if (step === "mobile") {
                      setInputText(val.replace(/\D/g, "").slice(0, 10));
                    } else {
                      setInputText(val.slice(0, 250));
                    }
                  }}
                  keyboardType={step === "mobile" ? "phone-pad" : "default"}
                  maxLength={step === "mobile" ? 10 : 250}
                  multiline={step === "description"}
                  returnKeyType={step === "mobile" ? "send" : "default"}
                  onSubmitEditing={step === "mobile" ? handleSendText : undefined}
                />
                {step === "description" && (
                  <Text style={s.charCount}>{inputText.length}/250</Text>
                )}
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send"
                onPress={handleSendText}
                style={({ pressed }) => [s.sendBtn, pressed && s.btnPressed]}
              >
                <Ionicons name="send" size={18} color="#FFFFFF" />
              </Pressable>
            </View>
          ) : (
            <View style={s.composerHintBar}>
              <Ionicons name="chatbubbles-outline" size={15} color={c.muted} />
              <Text style={s.composerHintText}>
                {step === "submitted"
                  ? "Ticket submitted. Tap Raise Another Ticket above if needed."
                  : "Please select an option above to continue."}
              </Text>
            </View>
          )}
        </View>
          </>
        )}
      </KeyboardAvoidingView>

      {/* Centered Popup Dialog for Dropdown Selection (Query Type & Module) */}
      <Modal
        visible={pickerModal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPickerModal(null)}
      >
        <View style={s.pickerOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setPickerModal(null)} />
          <View style={s.pickerPopup}>
            <View style={s.pickerHeader}>
              <Text style={s.pickerTitle}>
                {pickerModal === "queryType" ? "Select Query Type" : "Select Module"}
              </Text>
              <Pressable onPress={() => setPickerModal(null)} style={s.pickerCloseBtn}>
                <Ionicons name="close" size={20} color={c.ink} />
              </Pressable>
            </View>

            {pickerModal === "module" && (
              <TextInput
                style={[s.moduleFilterInput, { marginBottom: 10 }]}
                placeholder="Search module..."
                placeholderTextColor={c.muted}
                value={moduleSearch}
                onChangeText={setModuleSearch}
              />
            )}

            <ScrollView style={s.pickerScroll} keyboardShouldPersistTaps="handled">
              {pickerModal === "queryType"
                ? SUPPORT_QUERY_TYPES.map((qt) => {
                    const selected = queryType === qt;
                    const p = SUPPORT_PRIORITY_MAP[qt] || "MEDIUM";
                    return (
                      <Pressable
                        key={qt}
                        onPress={() => {
                          setQueryType(qt);
                          setFormErrors((e) => ({ ...e, queryType: undefined }));
                          setPickerModal(null);
                        }}
                        style={({ pressed }) => [
                          s.pickerOption,
                          selected && s.pickerOptionSelected,
                          pressed && { opacity: 0.75 },
                        ]}
                      >
                        <View style={s.pickerOptionLeft}>
                          <Ionicons
                            name={selected ? "radio-button-on" : "radio-button-off"}
                            size={18}
                            color={selected ? c.primary : c.muted}
                          />
                          <Text
                            style={[
                              s.pickerOptionText,
                              selected && { color: c.primary, fontFamily: fonts.semibold },
                            ]}
                          >
                            {qt}
                          </Text>
                        </View>
                        <View
                          style={[
                            s.priorityPill,
                            { backgroundColor: priorityColors(p, isDark).bg },
                          ]}
                        >
                          <Text
                            style={[s.priorityText, { color: priorityColors(p, isDark).text }]}
                          >
                            {p}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })
                : filteredModules.map((mod, idx) => {
                    const selected = moduleName === mod.name;
                    return (
                      <Pressable
                        key={`${mod.id}-${idx}`}
                        onPress={() => {
                          setModuleName(mod.name);
                          setFormErrors((e) => ({ ...e, module: undefined }));
                          setPickerModal(null);
                        }}
                        style={({ pressed }) => [
                          s.pickerOption,
                          selected && s.pickerOptionSelected,
                          pressed && { opacity: 0.75 },
                        ]}
                      >
                        <View style={s.pickerOptionLeft}>
                          <Ionicons
                            name={selected ? "radio-button-on" : "radio-button-off"}
                            size={18}
                            color={selected ? c.primary : c.muted}
                          />
                          <Text
                            style={[
                              s.pickerOptionText,
                              selected && { color: c.primary, fontFamily: fonts.semibold },
                            ]}
                          >
                            {mod.name}
                          </Text>
                        </View>
                        {selected ? (
                          <Ionicons name="checkmark-circle" size={18} color={c.primary} />
                        ) : null}
                      </Pressable>
                    );
                  })}
            </ScrollView>

            <Pressable
              onPress={() => setPickerModal(null)}
              style={({ pressed }) => [s.pickerDoneBtn, pressed && { opacity: 0.8 }]}
            >
              <Text style={s.pickerDoneBtnText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <SupportCameraModal
        visible={cameraVisible}
        onClose={() => setCameraVisible(false)}
        onCapture={handleCameraCapture}
      />
    </View>
  );
}

function createStyles(c: typeof BaseColors, isDark: boolean) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: c.background,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 14,
      paddingVertical: 12,
      backgroundColor: c.white,
      borderBottomWidth: 1,
      borderBottomColor: c.line,
      gap: 10,
    },
    headerIconBtn: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: c.background,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: c.line,
    },
    headerIdentity: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    botAvatar: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: c.primary,
      alignItems: "center",
      justifyContent: "center",
      position: "relative",
    },
    onlineDot: {
      position: "absolute",
      bottom: 0,
      right: 0,
      width: 11,
      height: 11,
      borderRadius: 6,
      backgroundColor: "#22C55E",
      borderWidth: 2,
      borderColor: c.white,
    },
    headerTitle: {
      fontFamily: fonts.semibold,
      fontSize: 15,
      color: c.ink,
    },
    headerSubtitle: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: "#16A34A",
    },
    resetBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 10,
      backgroundColor: c.soft,
      borderWidth: 1,
      borderColor: c.line,
    },
    resetBtnText: {
      fontFamily: fonts.medium,
      fontSize: 12,
      color: c.primary,
    },
    chatScroll: {
      flex: 1,
    },
    chatContent: {
      padding: 14,
      paddingBottom: 24,
      gap: 12,
      width: "100%",
      maxWidth: 720,
      alignSelf: "center",
    },
    msgRow: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: 8,
    },
    msgRowBot: {
      justifyContent: "flex-start",
    },
    msgRowUser: {
      justifyContent: "flex-end",
    },
    miniBotBadge: {
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: c.primary,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 2,
    },
    bubble: {
      maxWidth: "82%",
      borderRadius: 16,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    bubbleBot: {
      backgroundColor: c.white,
      borderWidth: 1,
      borderColor: c.line,
      borderBottomLeftRadius: 4,
    },
    bubbleUser: {
      backgroundColor: c.primary,
      borderBottomRightRadius: 4,
    },
    bubbleText: {
      fontFamily: fonts.regular,
      fontSize: 14,
      lineHeight: 20,
    },
    bubbleTextBot: {
      color: c.ink,
    },
    bubbleTextUser: {
      color: "#FFFFFF",
    },
    chatImage: {
      width: 180,
      height: 120,
      borderRadius: 10,
      marginBottom: 8,
    },
    timeText: {
      fontFamily: fonts.regular,
      fontSize: 10,
      marginTop: 4,
      alignSelf: "flex-end",
    },
    timeTextBot: {
      color: c.muted,
    },
    timeTextUser: {
      color: "rgba(255,255,255,0.78)",
    },
    summaryCard: {
      marginTop: 10,
      padding: 12,
      borderRadius: 12,
      backgroundColor: isDark ? "rgba(255,255,255,0.04)" : c.background,
      borderWidth: 1,
      borderColor: c.line,
    },
    summaryTopRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 2,
    },
    summaryLabel: {
      fontFamily: fonts.semibold,
      fontSize: 10,
      color: c.muted,
      letterSpacing: 0.4,
    },
    summaryValue: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: c.ink,
      marginTop: 2,
    },
    summaryDivider: {
      height: 1,
      backgroundColor: c.line,
      marginVertical: 8,
    },
    priorityPill: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 8,
    },
    priorityText: {
      fontFamily: fonts.semibold,
      fontSize: 10,
    },
    chipsSection: {
      marginLeft: 32,
      gap: 8,
    },
    chipsHint: {
      fontFamily: fonts.medium,
      fontSize: 12,
      color: c.muted,
    },
    loadingRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    moduleFilterInput: {
      height: 40,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: c.line,
      backgroundColor: c.white,
      paddingHorizontal: 12,
      fontFamily: fonts.regular,
      fontSize: 13,
      color: c.ink,
    },
    chipsWrap: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    chip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 13,
      paddingVertical: 9,
      minHeight: 38,
      borderRadius: 20,
      backgroundColor: c.white,
      borderWidth: 1,
      borderColor: c.primary,
    },
    chipPressed: {
      opacity: 0.75,
      backgroundColor: c.soft,
    },
    chipText: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: c.primary,
    },
    actionRow: {
      marginLeft: 32,
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 10,
    },
    primaryChatBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 7,
      backgroundColor: c.primary,
      paddingHorizontal: 16,
      paddingVertical: 11,
      minHeight: 44,
      borderRadius: 12,
    },
    primaryChatBtnText: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: "#FFFFFF",
    },
    secondaryChatBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: c.white,
      borderWidth: 1,
      borderColor: c.line,
      paddingHorizontal: 16,
      paddingVertical: 11,
      minHeight: 44,
      borderRadius: 12,
    },
    secondaryChatBtnText: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: c.ink,
    },
    btnPressed: {
      opacity: 0.8,
    },
    composerWrap: {
      backgroundColor: c.white,
      borderTopWidth: 1,
      borderTopColor: c.line,
      paddingHorizontal: 12,
      paddingTop: 8,
    },
    inputErrorText: {
      fontFamily: fonts.medium,
      fontSize: 12,
      color: "#DC2626",
      marginBottom: 6,
      marginLeft: 4,
    },
    composerRow: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: 8,
    },
    composerInputBox: {
      flex: 1,
      backgroundColor: c.background,
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: 20,
      paddingHorizontal: 14,
      paddingVertical: Platform.OS === "ios" ? 10 : 6,
      minHeight: 44,
      maxHeight: 110,
      justifyContent: "center",
    },
    composerInput: {
      fontFamily: fonts.regular,
      fontSize: 14,
      color: c.ink,
      padding: 0,
    },
    charCount: {
      fontFamily: fonts.regular,
      fontSize: 10,
      color: c.muted,
      alignSelf: "flex-end",
      marginTop: 2,
    },
    sendBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: c.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    composerHintBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingVertical: 10,
    },
    composerHintText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: c.muted,
    },
    modeBar: {
      flexDirection: "row",
      backgroundColor: c.white,
      paddingHorizontal: 14,
      paddingBottom: 10,
      paddingTop: 2,
      gap: 8,
      borderBottomWidth: 1,
      borderBottomColor: c.line,
    },
    modeTab: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      height: 38,
      borderRadius: 10,
      backgroundColor: c.background,
      borderWidth: 1,
      borderColor: c.line,
    },
    modeTabActive: {
      backgroundColor: c.primary,
      borderColor: c.primary,
    },
    modeTabText: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: c.muted,
    },
    modeTabTextActive: {
      color: "#FFFFFF",
      fontFamily: fonts.semibold,
    },
    formScrollContent: {
      padding: 14,
      width: "100%",
      maxWidth: 720,
      alignSelf: "center",
    },
    formCard: {
      backgroundColor: c.white,
      borderRadius: 16,
      padding: 16,
      borderWidth: 1,
      borderColor: c.line,
      gap: 14,
    },
    formHeading: {
      fontFamily: fonts.semibold,
      fontSize: 16,
      color: c.ink,
    },
    formSubheading: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: c.muted,
      marginTop: -8,
    },
    formGroup: {
      gap: 6,
    },
    formLabelRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    formLabel: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: c.ink,
    },
    reqStar: {
      color: "#DC2626",
    },
    optionalTag: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: c.muted,
    },
    useSavedLink: {
      fontFamily: fonts.medium,
      fontSize: 12,
      color: c.primary,
    },
    formSelect: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      height: 46,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.line,
      backgroundColor: c.background,
      paddingHorizontal: 13,
    },
    formSelectText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 14,
      color: c.ink,
      marginRight: 8,
    },
    formInput: {
      height: 46,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.line,
      backgroundColor: c.background,
      paddingHorizontal: 13,
      fontFamily: fonts.regular,
      fontSize: 14,
      color: c.ink,
    },
    formTextarea: {
      minHeight: 100,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.line,
      backgroundColor: c.background,
      paddingHorizontal: 13,
      paddingVertical: 11,
      fontFamily: fonts.regular,
      fontSize: 14,
      color: c.ink,
    },
    formFieldError: {
      borderColor: "#DC2626",
    },
    formErrorMsg: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: "#DC2626",
    },
    formAttachRow: {
      flexDirection: "row",
      gap: 10,
    },
    formAttachBtn: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 7,
      height: 46,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.primary,
      borderStyle: "dashed",
      backgroundColor: c.soft,
    },
    formAttachBtnText: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: c.primary,
    },
    formAttachPreview: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      padding: 10,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.line,
      backgroundColor: c.background,
    },
    formThumb: {
      width: 48,
      height: 48,
      borderRadius: 8,
    },
    formAttachName: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: c.ink,
    },
    formAttachSize: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: c.muted,
    },
    removeImgBtn: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: isDark ? "rgba(239,68,68,0.16)" : "#FEE2E2",
      alignItems: "center",
      justifyContent: "center",
    },
    formSubmitBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      height: 48,
      borderRadius: 12,
      backgroundColor: c.primary,
      marginTop: 4,
    },
    formSubmitBtnText: {
      fontFamily: fonts.semibold,
      fontSize: 15,
      color: "#FFFFFF",
    },
    formSuccessCard: {
      backgroundColor: c.white,
      borderRadius: 16,
      padding: 20,
      borderWidth: 1,
      borderColor: c.line,
      alignItems: "center",
      gap: 10,
    },
    successIconCircle: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: isDark ? "rgba(22,163,74,0.18)" : "#DCFCE7",
      alignItems: "center",
      justifyContent: "center",
    },
    successTitle: {
      fontFamily: fonts.semibold,
      fontSize: 18,
      color: c.ink,
    },
    successDesc: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: c.muted,
      textAlign: "center",
      lineHeight: 19,
    },
    formSuccessActions: {
      flexDirection: "row",
      gap: 10,
      width: "100%",
      marginTop: 8,
    },
    pickerOverlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.5)",
      justifyContent: "center",
      alignItems: "center",
      padding: 20,
    },
    pickerPopup: {
      width: "100%",
      maxWidth: 420,
      maxHeight: "78%",
      backgroundColor: c.white,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: c.line,
      shadowColor: "#000000",
      shadowOpacity: 0.2,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 6 },
      elevation: 12,
    },
    pickerScroll: {
      maxHeight: 340,
    },
    pickerHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 12,
    },
    pickerTitle: {
      fontFamily: fonts.semibold,
      fontSize: 16,
      color: c.ink,
    },
    pickerCloseBtn: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: c.background,
      alignItems: "center",
      justifyContent: "center",
    },
    pickerOption: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 12,
      paddingHorizontal: 10,
      borderRadius: 10,
      borderBottomWidth: 1,
      borderBottomColor: c.line,
      gap: 10,
    },
    pickerOptionLeft: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    pickerOptionSelected: {
      backgroundColor: c.soft,
    },
    pickerOptionText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 14,
      color: c.ink,
    },
    pickerDoneBtn: {
      marginTop: 12,
      height: 42,
      borderRadius: 10,
      backgroundColor: c.background,
      borderWidth: 1,
      borderColor: c.line,
      alignItems: "center",
      justifyContent: "center",
    },
    pickerDoneBtnText: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: c.ink,
    },
  });
}
