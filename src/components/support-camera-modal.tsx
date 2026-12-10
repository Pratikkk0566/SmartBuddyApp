import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { CameraView, useCameraPermissions, type CameraType } from "expo-camera";
import { File as ExpoFile } from "expo-file-system";
import { colors as c, fonts } from "../theme";
import { Button } from "./ui";

export interface CapturedPhoto {
  uri: string;
  name: string;
  mimeType: string;
  size?: number;
}

export function SupportCameraModal({
  visible,
  onClose,
  onCapture,
}: {
  visible: boolean;
  onClose: () => void;
  onCapture: (photo: CapturedPhoto) => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [facing, setFacing] = useState<CameraType>("back");
  const [torch, setTorch] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [prevVisible, setPrevVisible] = useState(visible);

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setPreviewUri(null);
      setTorch(false);
      setCapturing(false);
      setCaptureError(null);
    }
  }

  const handleSnap = async () => {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    setCaptureError(null);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.55,
        skipProcessing: false,
      });
      if (photo?.uri) {
        setPreviewUri(photo.uri);
      } else {
        setCaptureError("Could not capture image. Please try again.");
      }
    } catch {
      setCaptureError("Camera capture failed. Please check camera availability or use Gallery.");
    } finally {
      setCapturing(false);
    }
  };

  const handleConfirm = async () => {
    if (!previewUri) return;
    let size: number | undefined;
    try {
      if (Platform.OS !== "web") {
        const fileInfo = new ExpoFile(previewUri);
        if (typeof fileInfo.size === "number" && fileInfo.size > 0) {
          size = fileInfo.size;
        }
      } else {
        const res = await fetch(previewUri);
        const blob = await res.blob();
        if (blob.size > 0) size = blob.size;
      }
    } catch {
      size = undefined;
    }
    const stamp = Date.now();
    onCapture({
      uri: previewUri,
      name: `support_photo_${stamp}.jpg`,
      mimeType: "image/jpeg",
      size,
    });
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      presentationStyle="fullScreen"
      statusBarTranslucent
    >
      <View style={s.container}>
        {!permission ? (
          <View style={s.centerBox}>
            <ActivityIndicator size="large" color={c.primary} />
            <Text style={s.infoText}>Initializing camera...</Text>
          </View>
        ) : !permission.granted ? (
          <SafeAreaView style={s.centerBox}>
            <Ionicons name="camera-outline" size={56} color={c.primary} />
            <Text style={s.permTitle}>Camera Permission Required</Text>
            <Text style={s.permDesc}>
              Allow camera access to take a photo of the issue directly for Support.
            </Text>
            <View style={{ width: "100%", maxWidth: 260, gap: 12, marginTop: 12 }}>
              <Button title="Grant Camera Access" onPress={() => requestPermission()} />
              <Button title="Cancel" secondary onPress={onClose} />
            </View>
          </SafeAreaView>
        ) : previewUri ? (
          <View style={s.container}>
            <Image source={{ uri: previewUri }} style={s.previewImage} resizeMode="contain" />
            <SafeAreaView style={s.previewFooter} edges={["bottom"]}>
              <Pressable
                onPress={() => setPreviewUri(null)}
                style={({ pressed }) => [s.retakeBtn, pressed && { opacity: 0.8 }]}
              >
                <Ionicons name="refresh" size={18} color="#FFFFFF" />
                <Text style={s.actionText}>Retake</Text>
              </Pressable>
              <Pressable
                onPress={handleConfirm}
                style={({ pressed }) => [s.usePhotoBtn, pressed && { opacity: 0.85 }]}
              >
                <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" />
                <Text style={s.actionText}>Use Photo</Text>
              </Pressable>
            </SafeAreaView>
          </View>
        ) : (
          <View style={s.container}>
            <CameraView
              ref={cameraRef}
              style={StyleSheet.absoluteFill}
              facing={facing}
              enableTorch={torch}
            />

            <SafeAreaView style={s.overlay} edges={["top", "bottom"]}>
              {/* Top Controls */}
              <View style={s.topBar}>
                <Pressable onPress={onClose} style={s.circleBtn}>
                  <Ionicons name="close" size={22} color="#FFFFFF" />
                </Pressable>
                <Text style={s.topTitle}>Take Issue Photo</Text>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  {Platform.OS !== "web" && (
                    <Pressable
                      onPress={() => setTorch((t) => !t)}
                      style={[s.circleBtn, torch && s.circleBtnActive]}
                    >
                      <Ionicons
                        name={torch ? "flash" : "flash-off"}
                        size={20}
                        color={torch ? c.primary : "#FFFFFF"}
                      />
                    </Pressable>
                  )}
                  <Pressable
                    onPress={() => setFacing((f) => (f === "back" ? "front" : "back"))}
                    style={s.circleBtn}
                  >
                    <Ionicons name="camera-reverse-outline" size={20} color="#FFFFFF" />
                  </Pressable>
                </View>
              </View>

              {/* Bottom Shutter */}
              <View style={s.bottomBar}>
                <Text style={s.hintText}>
                  {captureError || "Point camera at the screen or error and tap capture"}
                </Text>
                <Pressable
                  onPress={handleSnap}
                  disabled={capturing}
                  style={({ pressed }) => [
                    s.shutterOuter,
                    pressed && { transform: [{ scale: 0.94 }] },
                  ]}
                >
                  <View style={s.shutterInner}>
                    {capturing && <ActivityIndicator size="small" color={c.primary} />}
                  </View>
                </Pressable>
              </View>
            </SafeAreaView>
          </View>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000000",
  },
  centerBox: {
    flex: 1,
    backgroundColor: c.background,
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    gap: 12,
  },
  infoText: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: c.muted,
  },
  permTitle: {
    fontFamily: fonts.semibold,
    fontSize: 18,
    color: c.ink,
    textAlign: "center",
  },
  permDesc: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: c.muted,
    textAlign: "center",
    lineHeight: 20,
  },
  overlay: {
    flex: 1,
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  topTitle: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: "#FFFFFF",
  },
  circleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  circleBtnActive: {
    backgroundColor: "#FFFFFF",
  },
  bottomBar: {
    alignItems: "center",
    gap: 16,
    paddingBottom: 14,
  },
  hintText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: "rgba(255,255,255,0.88)",
    backgroundColor: "rgba(0,0,0,0.45)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    overflow: "hidden",
  },
  shutterOuter: {
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 4,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  shutterInner: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  previewImage: {
    flex: 1,
    width: "100%",
    backgroundColor: "#000000",
  },
  previewFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: "rgba(0,0,0,0.8)",
    gap: 14,
  },
  retakeBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 48,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.16)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
  },
  usePhotoBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 48,
    borderRadius: 12,
    backgroundColor: c.primary,
  },
  actionText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: "#FFFFFF",
  },
});
