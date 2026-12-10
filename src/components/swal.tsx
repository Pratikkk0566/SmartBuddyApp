import React, { useEffect, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors, fonts } from "../theme";

export type SwalIcon = "success" | "error" | "warning" | "info";

export type SwalOptions = {
  title?: string;
  text?: string;
  message?: string;
  icon?: SwalIcon;
  confirmButtonText?: string;
  cancelButtonText?: string;
  showCancelButton?: boolean;
  onConfirm?: () => void | Promise<void>;
  onCancel?: () => void;
  allowOutsideClick?: boolean;
};

type SwalState = (SwalOptions & { visible: boolean }) | null;

type SwalListener = (state: SwalState) => void;
const listeners = new Set<SwalListener>();

let currentState: SwalState = null;

function notify(state: SwalState) {
  currentState = state;
  listeners.forEach((listener) => listener(state));
}

/**
 * SweetAlert (Swal) mobile dialog service.
 * Call anywhere in the app to display animated modal alerts for API responses, errors, confirmations.
 */
export function swal(options: SwalOptions) {
  notify({
    visible: true,
    confirmButtonText: options.confirmButtonText || "OK",
    cancelButtonText: options.cancelButtonText || "Cancel",
    allowOutsideClick: options.allowOutsideClick ?? false,
    ...options,
  });
}

swal.success = (title: string, message?: string, onConfirm?: () => void | Promise<void>) => {
  swal({
    icon: "success",
    title: title || "Success",
    text: message || "",
    confirmButtonText: "OK",
    onConfirm,
  });
};

swal.error = (title: string, message?: string, onConfirm?: () => void | Promise<void>) => {
  swal({
    icon: "error",
    title: title || "Error",
    text: message || "An unexpected error occurred. Please try again.",
    confirmButtonText: "OK",
    onConfirm,
  });
};

swal.warning = (title: string, message?: string, onConfirm?: () => void | Promise<void>) => {
  swal({
    icon: "warning",
    title: title || "Warning",
    text: message || "",
    confirmButtonText: "Understood",
    onConfirm,
  });
};

swal.info = (title: string, message?: string, onConfirm?: () => void | Promise<void>) => {
  swal({
    icon: "info",
    title: title || "Notice",
    text: message || "",
    confirmButtonText: "OK",
    onConfirm,
  });
};

swal.confirm = (
  optionsOrTitle:
    | {
        title: string;
        text?: string;
        confirmButtonText?: string;
        cancelButtonText?: string;
        onConfirm: () => void | Promise<void>;
        onCancel?: () => void;
      }
    | string,
  messageOrConfirm?: string | (() => void | Promise<void>),
  maybeConfirm?: () => void | Promise<void>,
) => {
  if (typeof optionsOrTitle === "string") {
    const title = optionsOrTitle;
    const text = typeof messageOrConfirm === "string" ? messageOrConfirm : "";
    const onConfirm =
      typeof messageOrConfirm === "function"
        ? messageOrConfirm
        : (maybeConfirm || (() => {}));
    swal({
      icon: "warning",
      title,
      text,
      showCancelButton: true,
      confirmButtonText: "Confirm",
      cancelButtonText: "Cancel",
      onConfirm,
    });
  } else {
    const {
      title,
      text,
      confirmButtonText = "Confirm",
      cancelButtonText = "Cancel",
      onConfirm,
      onCancel,
    } = optionsOrTitle;
    swal({
      icon: "warning",
      title,
      text,
      showCancelButton: true,
      confirmButtonText,
      cancelButtonText,
      onConfirm,
      onCancel,
    });
  }
};

swal.close = () => {
  notify(null);
};

const ICON_THEMES = {
  success: {
    iconName: "checkmark" as const,
    haloColor: "#D1FAE5",
    badgeColor: "#10B981",
    btnColor: "#10B981",
  },
  error: {
    iconName: "close" as const,
    haloColor: "#FEE2E2",
    badgeColor: "#EF4444",
    btnColor: "#EF4444",
  },
  warning: {
    iconName: "warning" as const,
    haloColor: "#FEF3C7",
    badgeColor: "#F59E0B",
    btnColor: "#F59E0B",
  },
  info: {
    iconName: "information" as const,
    haloColor: "#DBEAFE",
    badgeColor: "#3B82F6",
    btnColor: "#3B82F6",
  },
};

/**
 * Root component that displays the SweetAlert dialog.
 * Mounted once at the application root (RootLayout / AppShell).
 */
export function SwalContainer() {
  const [dialog, setDialog] = useState<SwalState>(currentState);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const listener: SwalListener = (state) => {
      setDialog(state);
      setBusy(false);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  if (!dialog || !dialog.visible) return null;

  const iconType: SwalIcon = dialog.icon || "info";
  const iconTheme = ICON_THEMES[iconType];
  const messageText = dialog.text || dialog.message || "";

  const handleConfirm = async () => {
    if (busy) return;
    try {
      if (dialog.onConfirm) {
        setBusy(true);
        await dialog.onConfirm();
      }
      swal.close();
    } catch {
      // Keep alert open if callback fails
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = () => {
    if (busy) return;
    try {
      dialog.onCancel?.();
    } finally {
      swal.close();
    }
  };

  return (
    <Modal
      transparent
      animationType="fade"
      visible={dialog.visible}
      onRequestClose={dialog.allowOutsideClick ? swal.close : undefined}
      statusBarTranslucent
    >
      <View style={s.overlay}>
        <Pressable
          style={s.backdrop}
          onPress={dialog.allowOutsideClick ? swal.close : undefined}
        />
        <View style={s.card}>
          {/* Top Animated Icon Halo */}
          <View style={[s.iconHalo, { backgroundColor: iconTheme.haloColor }]}>
            <View style={[s.iconBadge, { backgroundColor: iconTheme.badgeColor }]}>
              <Ionicons name={iconTheme.iconName} size={32} color="#FFFFFF" />
            </View>
          </View>

          {/* Title */}
          {dialog.title ? (
            <Text style={s.title}>{dialog.title}</Text>
          ) : null}

          {/* Message / Description */}
          {messageText ? (
            <ScrollView
              style={s.scrollWrap}
              contentContainerStyle={s.scrollContent}
              bounces={false}
              showsVerticalScrollIndicator={false}
            >
              <Text style={s.message}>{messageText}</Text>
            </ScrollView>
          ) : null}

          {/* Action Buttons */}
          <View style={dialog.showCancelButton ? s.actionsRow : s.actionsColumn}>
            {dialog.showCancelButton ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={dialog.cancelButtonText || "Cancel"}
                disabled={busy}
                onPress={handleCancel}
                style={s.cancelBtn}
              >
                <Text style={s.cancelBtnText}>
                  {dialog.cancelButtonText || "Cancel"}
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={dialog.confirmButtonText || "OK"}
              disabled={busy}
              onPress={() => void handleConfirm()}
              style={[
                s.confirmBtn,
                dialog.showCancelButton ? { flex: 1 } : { width: "100%" },
                { backgroundColor: iconTheme.btnColor },
                busy && { opacity: 0.7 },
              ]}
            >
              <Text style={s.confirmBtnText}>
                {busy ? "Please wait..." : (dialog.confirmButtonText || "OK")}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.65)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    zIndex: 99999,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  card: {
    width: "100%",
    maxWidth: 350,
    backgroundColor: colors.white,
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 20,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.line,
    ...Platform.select({
      ios: {
        shadowColor: "#000000",
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.28,
        shadowRadius: 20,
      },
      android: {
        elevation: 12,
      },
    }),
  },
  iconHalo: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  iconBadge: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.2,
        shadowRadius: 6,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.ink,
    textAlign: "center",
    marginBottom: 6,
  },
  scrollWrap: {
    maxHeight: 180,
    width: "100%",
    marginVertical: 4,
  },
  scrollContent: {
    paddingVertical: 4,
    alignItems: "center",
  },
  message: {
    fontFamily: fonts.regular,
    fontSize: 13.5,
    lineHeight: 20,
    color: colors.muted,
    textAlign: "center",
  },
  actionsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 18,
    width: "100%",
  },
  actionsColumn: {
    width: "100%",
    marginTop: 16,
  },
  confirmBtn: {
    minHeight: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  confirmBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: "#FFFFFF",
  },
  cancelBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    backgroundColor: colors.soft,
    borderWidth: 1,
    borderColor: colors.line,
  },
  cancelBtnText: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.ink,
  },
});

