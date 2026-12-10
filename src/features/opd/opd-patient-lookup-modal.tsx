import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { fonts, type AppThemeName, type colors as ThemeColors } from "../../theme";
import { useAppTheme } from "../../core/theme-preferences";
import { searchOpdPatients } from "../../services/opd";
import type { OpdPatientInfo } from "./types";

interface OpdPatientLookupModalProps {
  visible: boolean;
  onClose: () => void;
  onSelectPatient: (patient: OpdPatientInfo) => void;
}

export function OpdPatientLookupModal({
  visible,
  onClose,
  onSelectPatient,
}: OpdPatientLookupModalProps) {
  const { colors: c, isDark, theme } = useAppTheme();
  const s = useMemo(() => createLookupStyles(c, isDark, theme), [c, isDark, theme]);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<OpdPatientInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [hasSearched, setHasSearched] = useState(false);

  async function handleSearch() {
    const q = query.trim();
    if (!q) return;

    setLoading(true);
    setError("");
    setHasSearched(true);

    try {
      const data = await searchOpdPatients(q);
      setResults(data);
      if (data.length === 0) {
        setError(`No patients found matching "${q}". Please check the spelling, UHID, or mobile number.`);
      }
    } catch {
      setError("Failed to search patients. Please check your network connection.");
    } finally {
      setLoading(false);
    }
  }

  function handleClear() {
    setQuery("");
    setResults([]);
    setError("");
    setHasSearched(false);
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={s.overlay}
      >
        <View style={s.sheet}>
          {/* Header */}
          <View style={s.header}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={s.iconWrap}>
                <Ionicons name="people" size={22} color={c.primary} />
              </View>
              <View>
                <Text style={s.title}>OPD Patient Directory</Text>
                <Text style={s.subtitle}>Lookup registered patients across the hospital</Text>
              </View>
            </View>
            <Pressable onPress={onClose} style={s.closeBtn} accessibilityLabel="Close lookup">
              <Ionicons name="close" size={20} color="#64748B" />
            </Pressable>
          </View>

          {/* Search Box */}
          <View style={s.searchSection}>
            <View style={s.searchBar}>
              <Ionicons name="search" size={18} color="#94A3B8" />
              <TextInput
                style={s.input}
                placeholder="Enter UHID (e.g. 1024), Name, or Mobile..."
                placeholderTextColor="#94A3B8"
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={handleSearch}
                returnKeyType="search"
                autoFocus
              />
              {query ? (
                <Pressable onPress={handleClear} style={{ padding: 4 }}>
                  <Ionicons name="close-circle" size={18} color="#94A3B8" />
                </Pressable>
              ) : null}
              <Pressable
                onPress={handleSearch}
                disabled={loading || !query.trim()}
                style={[s.searchBtn, (!query.trim() || loading) && { opacity: 0.6 }]}
              >
                {loading ? (
                  <ActivityIndicator size="small" color={c.white} />
                ) : (
                  <Text style={s.searchBtnText}>Search</Text>
                )}
              </Pressable>
            </View>

            {/* Quick helper pills */}
            <View style={s.helperPillsRow}>
              <Text style={s.helperPillText}>Tips: You can search by </Text>
              <View style={s.helperBadge}>
                <Text style={s.helperBadgeText}>UHID</Text>
              </View>
              <View style={s.helperBadge}>
                <Text style={s.helperBadgeText}>10-Digit Mobile</Text>
              </View>
              <View style={s.helperBadge}>
                <Text style={s.helperBadgeText}>Full Name</Text>
              </View>
            </View>
          </View>

          {/* Error Notice */}
          {error ? (
            <View style={s.errorBox}>
              <Ionicons name="alert-circle-outline" size={18} color={c.error} />
              <Text style={s.errorText}>{error}</Text>
            </View>
          ) : null}

          {/* Results Count Banner */}
          {results.length > 0 ? (
            <View style={s.countBanner}>
              <Text style={s.countBannerText}>
                Found <Text style={{ fontFamily: fonts.bold }}>{results.length}</Text> patient records
              </Text>
            </View>
          ) : null}

          {/* Results List */}
          <FlatList
            data={results}
            keyExtractor={(item, index) =>
              item?.patientId
                ? `pat-${item.patientId}`
                : item?.uhid
                ? `uhid-${item.uhid}`
                : `lookup-res-${index}`
            }
            contentContainerStyle={s.listContent}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              !loading && hasSearched && !error ? (
                <View style={s.emptyState}>
                  <Ionicons name="person-outline" size={44} color="#CBD5E1" />
                  <Text style={s.emptyTitle}>No matching patients found</Text>
                  <Text style={s.emptySubtitle}>
                    Double-check the patient&apos;s UHID or enter their 10-digit mobile number.
                  </Text>
                </View>
              ) : !hasSearched ? (
                <View style={s.hintState}>
                  <View style={s.hintIconBox}>
                    <Ionicons name="search-outline" size={32} color={c.primary} />
                  </View>
                  <Text style={s.hintTitle}>Search Hospital Database</Text>
                  <Text style={s.hintSubtitle}>
                    Search across all registered SmartCare patients to view their OPD consultation profile, record vitals, or book a consultation.
                  </Text>
                </View>
              ) : undefined
            }
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  onSelectPatient(item);
                  onClose();
                }}
                style={({ pressed }) => [
                  s.patientCard,
                  pressed && { backgroundColor: "#EEF2FF", borderColor: c.primary },
                ]}
              >
                <View style={s.avatar}>
                  <Text style={s.avatarText}>{item.name.charAt(0).toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={s.patientName}>{item.name}</Text>
                  <Text style={s.patientSub}>
                    UHID: <Text style={{ fontFamily: fonts.bold, color: c.ink }}>{item.uhid}</Text> • {item.age} / {item.gender}
                  </Text>
                  <View style={s.metaRow}>
                    {item.contactNumber ? (
                      <View style={s.chip}>
                        <Ionicons name="call-outline" size={11} color="#475569" />
                        <Text style={s.chipText}>{item.contactNumber}</Text>
                      </View>
                    ) : null}
                    <View style={s.chip}>
                      <Ionicons name="wallet-outline" size={11} color="#475569" />
                      <Text style={s.chipText}>{item.whoPay || "Self"}</Text>
                    </View>
                  </View>
                </View>
                <View style={s.selectBtn}>
                  <Text style={s.selectBtnText}>Select</Text>
                  <Ionicons name="chevron-forward" size={14} color={c.primary} />
                </View>
              </Pressable>
            )}
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function createLookupStyles(
  c: typeof ThemeColors,
  isDark: boolean,
  _theme: AppThemeName,
) {
  return StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.65)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: c.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    height: "88%",
    paddingTop: 16,
    ...Platform.select({
      ios: { shadowColor: "#000", shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.15, shadowRadius: 16 },
      android: { elevation: 16 },
    }),
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: c.ink,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: "#64748B",
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  searchSection: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 10,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F8FAFC",
    borderWidth: 1.5,
    borderColor: c.line,
    borderRadius: 14,
    paddingHorizontal: 12,
    gap: 8,
  },
  input: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 14,
    color: c.ink,
    paddingVertical: 11,
  },
  searchBtn: {
    backgroundColor: c.primary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
  },
  searchBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.white,
  },
  helperPillsRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 8,
  },
  helperPillText: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: "#64748B",
  },
  helperBadge: {
    backgroundColor: "#F1F5F9",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  helperBadgeText: {
    fontFamily: fonts.medium,
    fontSize: 10,
    color: "#475569",
  },
  countBanner: {
    paddingHorizontal: 20,
    paddingVertical: 6,
    backgroundColor: "#F8FAFC",
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  countBannerText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: "#475569",
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 12,
    marginHorizontal: 20,
    marginBottom: 10,
    padding: 12,
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.error,
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 30,
  },
  patientCard: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: "#F8FAFC",
    borderWidth: 1.5,
    borderColor: c.line,
    marginBottom: 10,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: c.primary,
  },
  patientName: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: c.ink,
  },
  patientSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: "#64748B",
    marginTop: 2,
  },
  metaRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 6,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#EDF2F7",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  chipText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: "#475569",
  },
  selectBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    backgroundColor: c.soft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  selectBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: c.primary,
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 50,
    gap: 8,
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: c.ink,
    marginTop: 8,
  },
  emptySubtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: "#64748B",
    textAlign: "center",
    paddingHorizontal: 20,
  },
  hintState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
    gap: 8,
  },
  hintIconBox: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  hintTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: c.ink,
    marginTop: 8,
  },
  hintSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: "#64748B",
    textAlign: "center",
    paddingHorizontal: 24,
    lineHeight: 18,
  },
  });
}
