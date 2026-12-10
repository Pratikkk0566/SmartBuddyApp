import React, { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  CameraView,
  useCameraPermissions,
  type BarcodeScanningResult,
} from "expo-camera";
import { colors as c, fonts } from "../theme";
import { Button } from "./ui";

export function BarcodeScannerModal({
  visible,
  onClose,
  onScan,
}: {
  visible: boolean;
  onClose: () => void;
  onScan: (code: string) => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [torch, setTorch] = useState(false);
  const [prevVisible, setPrevVisible] = useState(visible);

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setScanned(false);
      setTorch(false);
    }
  }

  const handleBarcodeScanned = (result: BarcodeScanningResult) => {
    if (scanned) return;
    const data = result.data?.trim();
    if (data) {
      setScanned(true);
      onScan(data);
      onClose();
    }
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
          <SafeAreaView style={s.permissionContainer}>
            <View style={s.permissionCard}>
              <View style={s.iconCircle}>
                <Ionicons name="camera-outline" size={36} color={c.primary} />
              </View>
              <Text style={s.permTitle}>Camera Permission Required</Text>
              <Text style={s.permSubtitle}>
                Allow SmartBuddy camera access to scan medicine barcodes quickly.
              </Text>
              <View style={{ width: "100%", gap: 10, marginTop: 12 }}>
                <Button
                  title="Allow Camera"
                  onPress={() => void requestPermission()}
                />
                <Button title="Cancel" secondary onPress={onClose} />
              </View>
            </View>
          </SafeAreaView>
        ) : (
          <View style={StyleSheet.absoluteFill}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              enableTorch={torch}
              barcodeScannerSettings={{
                barcodeTypes: [
                  "qr",
                  "ean13",
                  "ean8",
                  "code128",
                  "code39",
                  "code93",
                  "upc_a",
                  "upc_e",
                  "codabar",
                  "itf14",
                ],
              }}
              onBarcodeScanned={scanned ? undefined : handleBarcodeScanned}
            />

            {/* Viewfinder Overlay */}
            <SafeAreaView style={s.overlay} edges={["top", "bottom"]}>
              {/* Top Navigation Bar */}
              <View style={s.navBar}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close scanner"
                  onPress={onClose}
                  style={s.roundBtn}
                >
                  <Ionicons name="close" size={22} color="white" />
                </Pressable>

                <Text style={s.headerTitle}>Scan Barcode</Text>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Toggle flash"
                  onPress={() => setTorch((t) => !t)}
                  style={[s.roundBtn, torch && s.roundBtnActive]}
                >
                  <Ionicons
                    name={torch ? "flash" : "flash-off-outline"}
                    size={20}
                    color={torch ? "#F59E0B" : "white"}
                  />
                </Pressable>
              </View>

              {/* Viewfinder Center Target */}
              <View style={s.viewfinderArea}>
                <View style={s.targetBox}>
                  {/* Four Corner Marks */}
                  <View style={[s.corner, s.cornerTL]} />
                  <View style={[s.corner, s.cornerTR]} />
                  <View style={[s.corner, s.cornerBL]} />
                  <View style={[s.corner, s.cornerBR]} />

                  {/* Scanning Laser Line */}
                  <View style={s.laserLine} />
                </View>
                <Text style={s.hintText}>
                  Align barcode inside the frame to scan
                </Text>
              </View>

              {/* Bottom Actions */}
              <View style={s.bottomBar}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  onPress={onClose}
                  style={s.cancelPill}
                >
                  <Text style={s.cancelPillText}>Cancel</Text>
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
    backgroundColor: "#000",
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  infoText: {
    color: "#FFF",
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  permissionContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: c.background,
  },
  permissionCard: {
    width: "100%",
    maxWidth: 380,
    backgroundColor: "#FFF",
    borderRadius: 20,
    padding: 24,
    alignItems: "center",
    borderWidth: 1,
    borderColor: c.line,
  },
  iconCircle: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  permTitle: {
    fontSize: 18,
    fontFamily: fonts.bold,
    color: c.ink,
    textAlign: "center",
    marginBottom: 8,
  },
  permSubtitle: {
    fontSize: 13,
    fontFamily: fonts.regular,
    color: c.muted,
    textAlign: "center",
    lineHeight: 19,
    marginBottom: 12,
  },
  overlay: {
    flex: 1,
    justifyContent: "space-between",
  },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: Platform.OS === "android" ? 20 : 10,
  },
  headerTitle: {
    color: "#FFF",
    fontFamily: fonts.semibold,
    fontSize: 16,
  },
  roundBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(0, 0, 0, 0.45)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.2)",
  },
  roundBtnActive: {
    backgroundColor: "rgba(255, 255, 255, 0.25)",
    borderColor: "#F59E0B",
  },
  viewfinderArea: {
    alignItems: "center",
    justifyContent: "center",
  },
  targetBox: {
    width: 270,
    height: 180,
    borderRadius: 16,
    position: "relative",
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.05)",
  },
  laserLine: {
    width: "90%",
    height: 2,
    backgroundColor: "#EF4444",
    shadowColor: "#EF4444",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 6,
    elevation: 4,
  },
  corner: {
    position: "absolute",
    width: 28,
    height: 28,
    borderColor: "#38BDF8",
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderTopLeftRadius: 16,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderTopRightRadius: 16,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: 16,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: 16,
  },
  hintText: {
    color: "rgba(255, 255, 255, 0.8)",
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 20,
    textAlign: "center",
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 20,
  },
  bottomBar: {
    alignItems: "center",
    paddingBottom: 24,
  },
  cancelPill: {
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 25,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.3)",
  },
  cancelPillText: {
    color: "#FFF",
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
});
