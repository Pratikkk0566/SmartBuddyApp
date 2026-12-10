import React, { useMemo } from "react";
import { StyleSheet, Text, View, Pressable, Share, Platform } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { fonts, radius, type AppThemeName, type colors as ThemeColors } from "../../theme";
import { useAppTheme } from "../../core/theme-preferences";
import type { OpdPatientInfo } from "./types";

/**
 * Standard ISO/IEC 15417 Code 128B module patterns (values 0..106).
 * Each string of 6 digits represents alternating [bar, space, bar, space, bar, space] widths (1..4).
 * Index 106 (Stop) has 7 elements [2,3,3,1,1,1,2].
 */
const CODE128_PATTERNS: readonly string[] = [
  "212222","222122","222221","121223","121322","131222","122213","122312","132212","221213",
  "221312","231212","112232","122132","122231","113222","123122","123221","223211","221132",
  "221231","213212","223112","312131","311222","321122","321221","312212","322112","322211",
  "212123","212321","232121","111323","131123","131321","112313","132113","132311","211313",
  "231113","231311","112133","112331","132131","113123","113321","133121","313121","211331",
  "231131","213113","213311","213131","311123","311321","331121","312113","312311","332111",
  "314111","221411","431111","111224","111422","121124","121421","141122","141221","112214",
  "112412","122114","122411","142112","142211","241211","221114","413111","241112","134111",
  "111242","121142","121241","114212","124112","124211","411212","421112","421211","212141",
  "214121","412121","111143","111341","131141","114113","114311","411113","411311","113141",
  "114131","311141","411131","211412","211214","211232","2331112",
];

function encodeCode128Auto(raw: string): { width: number; isBar: boolean }[] {
  const input = (raw || "00000000").replace(/[^\x20-\x7E]/g, "") || "00000000";
  const codes: number[] = [];

  // Choose Start C if string starts with >= 4 digits (or entire string is >= 2 even digits)
  const leadingDigits = input.match(/^\d+/)?.[0]?.length ?? 0;
  let mode: "B" | "C" =
    leadingDigits >= 4 || (leadingDigits >= 2 && leadingDigits === input.length && leadingDigits % 2 === 0)
      ? "C"
      : "B";

  codes.push(mode === "C" ? 105 : 104); // Start C or Start B

  let i = 0;
  while (i < input.length) {
    if (mode === "C") {
      if (i + 1 < input.length && /\d\d/.test(input.slice(i, i + 2))) {
        codes.push(Number(input.slice(i, i + 2)));
        i += 2;
      } else {
        codes.push(100); // Switch to Code B
        mode = "B";
      }
    } else {
      const remDigits = input.slice(i).match(/^\d+/)?.[0]?.length ?? 0;
      if (remDigits >= 4) {
        codes.push(99); // Switch to Code C
        mode = "C";
      } else {
        codes.push(input.charCodeAt(i) - 32);
        i += 1;
      }
    }
  }

  let checksum = codes[0];
  for (let idx = 1; idx < codes.length; idx++) {
    checksum += codes[idx] * idx;
  }
  codes.push(checksum % 103);
  codes.push(106); // Stop

  const segments: { width: number; isBar: boolean }[] = [];
  for (const sym of codes) {
    const pattern = CODE128_PATTERNS[sym] || CODE128_PATTERNS[0];
    for (let j = 0; j < pattern.length; j++) {
      segments.push({
        width: Number(pattern[j]),
        isBar: j % 2 === 0,
      });
    }
  }
  return segments;
}

/**
 * Spec-compliant Code 128 (Auto B/C) barcode renderer with exact integer module widths
 * so 1D laser & mobile camera scanners read exact 1:2:3:4 bar/space ratios without subpixel skew.
 */
function VisualBarcode({ value, s }: { value: string; s: any }) {
  const cleanValue = (value || "NO-IDENTIFIER").trim();
  const [wrapWidth, setWrapWidth] = React.useState(0);
  const segments = useMemo(() => encodeCode128Auto(cleanValue), [cleanValue]);
  const totalModules = useMemo(
    () => segments.reduce((sum, seg) => sum + seg.width, 0),
    [segments],
  );

  // Use exact integer moduleWidth (2px if it fits with 16px quiet zones on both sides, else 1px)
  const moduleWidth = wrapWidth > 0 && totalModules * 2 + 32 <= wrapWidth ? 2 : 1;

  return (
    <View
      onLayout={(e) => setWrapWidth(e.nativeEvent.layout.width)}
      style={{ width: "100%", alignItems: "center" }}
    >
      <View
        style={[
          s.barcodeContainer,
          {
            backgroundColor: "#FFFFFF",
            paddingHorizontal: 16,
            paddingVertical: 10,
            borderRadius: 8,
          },
        ]}
      >
        <View style={[s.barcodeBars, { height: 60 }]}>
          {segments.map((seg, idx) => (
            <View
              key={idx}
              style={{
                width: seg.width * moduleWidth,
                height: 60,
                backgroundColor: seg.isBar ? "#000000" : "#FFFFFF",
              }}
            />
          ))}
        </View>
        <Text selectable={false} style={[s.barcodeText, { color: "#111827" }]}>
          {cleanValue}
        </Text>
      </View>
    </View>
  );
}

export function OpdBarcodeCard({
  patient,
  doctorName,
  tokenNumber,
  onShiftToIpd,
}: {
  patient: OpdPatientInfo;
  doctorName?: string;
  tokenNumber?: string;
  onShiftToIpd?: () => void;
}) {
  const { colors: c, isDark, theme } = useAppTheme();
  const s = useMemo(() => createBarcodeStyles(c, isDark, theme), [c, isDark, theme]);

  const [copied, setCopied] = React.useState(false);

  async function handleCopy() {
    try {
      await Share.share({ message: patient.uhid || patient.patientId });
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignored
    }
  }

  async function handleShare() {
    try {
      await Share.share({
        message: `SmartCare OPD Patient\nName: ${patient.name}\nUHID: ${patient.uhid}\nAge/Gender: ${patient.age} / ${patient.gender}\nContact: ${patient.contactNumber || "N/A"}\nPayee: ${patient.whoPay}`,
      });
    } catch {
      // Ignored
    }
  }

  return (
    <View style={s.card}>
      {/* Hospital / Clinic Card Header */}
      <View style={s.header}>
        <View style={s.headerLeft}>
          <View style={s.badgeIcon}>
            <Ionicons name="medical" size={16} color={c.white} />
          </View>
          <View>
            <Text style={s.headerTitle}>SMARTCARE HOSPITAL</Text>
            <Text style={s.headerSubtitle}>OPD PATIENT IDENTIFIER</Text>
          </View>
        </View>
        {tokenNumber ? (
          <View style={s.tokenBadge}>
            <Text style={s.tokenLabel}>TOKEN</Text>
            <Text style={s.tokenNumber}>#{tokenNumber}</Text>
          </View>
        ) : null}
      </View>

      {/* Visual Barcode Segment */}
      <View style={s.barcodeWrap}>
        <VisualBarcode value={patient.uhid || patient.patientId} s={s} />
      </View>

      {/* Patient Information Grid */}
      <View style={s.infoGrid}>
        <View style={s.infoRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.fieldLabel}>PATIENT NAME</Text>
            <Text style={s.patientName}>{patient.name}</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={s.fieldLabel}>UHID</Text>
            <Pressable onPress={handleCopy} style={s.uhidButton}>
              <Text style={s.uhidText}>{patient.uhid}</Text>
              <Ionicons
                name={copied ? "checkmark-circle" : "copy-outline"}
                size={14}
                color={copied ? c.success : c.primary}
              />
            </Pressable>
          </View>
        </View>

        <View style={s.divider} />

        <View style={s.multiColRow}>
          <View style={s.col}>
            <Text style={s.fieldLabel}>AGE / GENDER</Text>
            <Text style={s.fieldValue}>
              {patient.age} / {patient.gender}
            </Text>
          </View>
          <View style={s.col}>
            <Text style={s.fieldLabel}>CONTACT</Text>
            <Text style={s.fieldValue}>{patient.contactNumber || "—"}</Text>
          </View>
          <View style={s.col}>
            <Text style={s.fieldLabel}>BLOOD GROUP</Text>
            <Text style={s.fieldValue}>{patient.bloodGroup || "—"}</Text>
          </View>
        </View>

        <View style={s.divider} />

        <View style={s.multiColRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.fieldLabel}>PAYER / SPONSOR</Text>
            <Text style={s.fieldValue}>
              {patient.whoPay}
              {patient.thirdPartyCompanyName ? ` (${patient.thirdPartyCompanyName})` : ""}
            </Text>
          </View>
          {doctorName ? (
            <View style={{ flex: 1, alignItems: "flex-end" }}>
              <Text style={s.fieldLabel}>CONSULTANT</Text>
              <Text style={[s.fieldValue, { color: c.primary, fontFamily: fonts.semibold }]}>
                {doctorName}
              </Text>
            </View>
          ) : null}
        </View>

        {patient.address ? (
          <>
            <View style={s.divider} />
            <View>
              <Text style={s.fieldLabel}>ADDRESS</Text>
              <Text style={s.fieldValue}>{patient.address}</Text>
            </View>
          </>
        ) : null}
      </View>

      {/* Card Actions Footer */}
      <View style={s.footer}>
        <Pressable onPress={handleShare} style={s.actionButton}>
          <Ionicons name="share-social-outline" size={16} color={c.ink} />
          <Text style={s.actionText}>Share Card</Text>
        </Pressable>

        {onShiftToIpd ? (
          <Pressable onPress={onShiftToIpd} style={[s.actionButton, s.shiftButton]}>
            <Ionicons name="bed-outline" size={16} color={c.white} />
            <Text style={[s.actionText, { color: c.white }]}>Shift to IPD</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function createBarcodeStyles(
  c: typeof ThemeColors,
  isDark: boolean,
  _theme: AppThemeName,
) {
  return StyleSheet.create({
  card: {
    backgroundColor: c.white,
    borderRadius: radius.card,
    borderWidth: 1.5,
    borderColor: "#DCE3EE",
    overflow: "hidden",
    marginVertical: 10,
    ...Platform.select({
      ios: {
        shadowColor: "#172458",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.08,
        shadowRadius: 14,
      },
      android: { elevation: 3 },
    }),
  },
  header: {
    backgroundColor: c.primaryDeep,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  badgeIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: c.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: c.white,
    letterSpacing: 0.5,
  },
  headerSubtitle: {
    fontFamily: fonts.medium,
    fontSize: 9,
    color: "#B4C4E0",
    letterSpacing: 0.8,
  },
  tokenBadge: {
    backgroundColor: "rgba(255,255,255,0.15)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    alignItems: "center",
  },
  tokenLabel: {
    fontFamily: fonts.medium,
    fontSize: 8,
    color: "#E2E8F6",
  },
  tokenNumber: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: c.white,
  },
  barcodeWrap: {
    backgroundColor: "#FFFFFF",
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#EDF2F7",
    alignItems: "center",
  },
  barcodeContainer: {
    alignItems: "center",
  },
  barcodeBars: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    height: 48,
  },
  barcodeText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: "#4A5568",
    letterSpacing: 3,
    marginTop: 4,
  },
  infoGrid: {
    padding: 16,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  patientName: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: c.ink,
    marginTop: 2,
  },
  uhidButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: c.soft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginTop: 2,
  },
  uhidText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.primary,
  },
  divider: {
    height: 1,
    backgroundColor: "#EDF2F7",
    marginVertical: 10,
  },
  multiColRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  col: {
    flex: 1,
  },
  fieldLabel: {
    fontFamily: fonts.medium,
    fontSize: 10,
    color: "#7E8DA6",
    letterSpacing: 0.3,
  },
  fieldValue: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.ink,
    marginTop: 2,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#F8FAFC",
    borderTopWidth: 1,
    borderTopColor: "#EDF2F7",
  },
  actionButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: "#D1D9E6",
  },
  shiftButton: {
    backgroundColor: c.accent,
    borderColor: c.accent,
  },
  actionText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.ink,
  },
  });
}

export const OpdPatientCard = OpdBarcodeCard;
