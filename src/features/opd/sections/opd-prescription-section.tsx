import React, { useMemo } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAppTheme } from "../../../core/theme-preferences";
import type { RecordData } from "../../../core/contracts";
import { Button, Field } from "../../../components/ui";
import { TaskSelect } from "../../../components/form-controls";
import { SectionCard, createSectionStyles } from "./opd-section-ui";

export interface PrescribedMedicineItem {
  id: string;
  medicine: RecordData;
  medicineName: string;
  dosage: string;
  days: string;
  quantity: string;
  frequency: string;
  route: string;
  instructions: string;
}

const DOSAGE_PRESETS = ["1-0-1", "1-1-1", "1-0-0", "0-0-1", "0-1-0", "1-0-0-1", "SOS", "Stat"];
const ROUTE_PRESETS = ["Oral", "IV", "IM", "Sublingual", "Topical", "Inhalation", "Eye Drops", "Ear Drops"];
const DURATION_PRESETS = ["3", "5", "7", "10", "15", "30"];
const FREQUENCY_PRESETS = ["After Meals", "Before Meals", "Empty Stomach", "At Bedtime", "With Warm Water"];

export function OpdPrescriptionSection({
  medicineQuery,
  onChangeMedicineQuery,
  searchingMed,
  onSearchMedicines,
  medicineOptions,
  medicineSelectOptions,
  selectedMedId,
  onChangeSelectedMedId,
  dosage,
  onChangeDosage,
  days,
  onChangeDays,
  quantity,
  onChangeQuantity,
  route,
  onChangeRoute,
  frequency,
  onChangeFrequency,
  instructions,
  onChangeInstructions,
  onAddMedicine,
  prescribedList,
  onRemoveMedicine,
  saving,
  onSavePrescriptions,
}: {
  medicineQuery: string;
  onChangeMedicineQuery: (v: string) => void;
  searchingMed: boolean;
  onSearchMedicines: () => void;
  medicineOptions: RecordData[];
  medicineSelectOptions: { value: string; label: string }[];
  selectedMedId: string;
  onChangeSelectedMedId: (v: string) => void;
  dosage: string;
  onChangeDosage: (v: string) => void;
  days: string;
  onChangeDays: (v: string) => void;
  quantity: string;
  onChangeQuantity: (v: string) => void;
  route: string;
  onChangeRoute: (v: string) => void;
  frequency: string;
  onChangeFrequency: (v: string) => void;
  instructions: string;
  onChangeInstructions: (v: string) => void;
  onAddMedicine: () => void;
  prescribedList: PrescribedMedicineItem[];
  onRemoveMedicine: (id: string) => void;
  saving: boolean;
  onSavePrescriptions: (andPrint: boolean) => void;
}) {
  const { colors: c, isDark } = useAppTheme();
  const s = useMemo(() => createSectionStyles(c, isDark), [c, isDark]);

  return (
    <>
      <SectionCard icon="medkit-outline" title="Add Medicine to Prescription">
        <Field
          label="Search Medicine Master"
          placeholder="Type at least 2 characters (e.g. Para, Amox, Pant)..."
          value={medicineQuery}
          onChangeText={onChangeMedicineQuery}
        />
        <Button
          title="Search Pharmacy Master"
          secondary
          busy={searchingMed}
          disabled={medicineQuery.trim().length < 2}
          onPress={onSearchMedicines}
        />

        {medicineOptions.length > 0 ? (
          <TaskSelect
            label="Select Medicine"
            value={selectedMedId}
            onChange={onChangeSelectedMedId}
            options={medicineSelectOptions}
            hint="Select matched drug from pharmacy master"
          />
        ) : null}

        <View style={s.presetWrap}>
          <Text style={s.presetLabel}>Dosage Presets:</Text>
          <View style={s.chipsRow}>
            {DOSAGE_PRESETS.map((d) => (
              <Pressable
                key={d}
                onPress={() => onChangeDosage(d)}
                style={[s.chip, dosage === d && s.chipActive]}
              >
                <Text style={[s.chipText, dosage === d && s.chipTextActive]}>{d}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={s.pair}>
          <View style={{ flex: 1 }}>
            <Field label="Dosage" value={dosage} placeholder="1-0-1" onChangeText={onChangeDosage} />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label="Duration (Days)"
              value={days}
              keyboardType="number-pad"
              onChangeText={onChangeDays}
            />
          </View>
        </View>

        <View style={s.presetWrap}>
          <Text style={s.presetLabel}>Quick Days:</Text>
          <View style={s.chipsRow}>
            {DURATION_PRESETS.map((dy) => (
              <Pressable
                key={dy}
                onPress={() => onChangeDays(dy)}
                style={[s.chip, days === dy && s.chipActive]}
              >
                <Text style={[s.chipText, days === dy && s.chipTextActive]}>{dy} Days</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={s.pair}>
          <View style={{ flex: 1 }}>
            <Field
              label="Quantity"
              value={quantity}
              keyboardType="decimal-pad"
              onChangeText={onChangeQuantity}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Route" value={route} placeholder="Oral" onChangeText={onChangeRoute} />
          </View>
        </View>

        <View style={s.presetWrap}>
          <Text style={s.presetLabel}>Route Presets:</Text>
          <View style={s.chipsRow}>
            {ROUTE_PRESETS.map((r) => (
              <Pressable
                key={r}
                onPress={() => onChangeRoute(r)}
                style={[s.chip, route === r && s.chipActive]}
              >
                <Text style={[s.chipText, route === r && s.chipTextActive]}>{r}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={s.presetWrap}>
          <Text style={s.presetLabel}>Frequency Presets:</Text>
          <View style={s.chipsRow}>
            {FREQUENCY_PRESETS.map((f) => (
              <Pressable
                key={f}
                onPress={() => onChangeFrequency(f)}
                style={[s.chip, frequency === f && s.chipActive]}
              >
                <Text style={[s.chipText, frequency === f && s.chipTextActive]}>{f}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <Field
          label="Instructions / Directions"
          value={instructions}
          placeholder="e.g. Take with warm water, avoid milk"
          onChangeText={onChangeInstructions}
        />

        <Button
          title="+ Add to Prescription List"
          icon="add-circle-outline"
          disabled={!selectedMedId}
          onPress={onAddMedicine}
        />
      </SectionCard>

      <SectionCard icon="list-outline" title="Prescription Items" badge={prescribedList.length}>
        {prescribedList.length === 0 ? (
          <Text style={s.help}>No medicines added yet. Use form above to add medicines.</Text>
        ) : (
          prescribedList.map((m, idx) => (
            <View key={m.id} style={s.itemRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.itemTitle}>
                  {idx + 1}. {m.medicineName}
                </Text>
                <Text style={s.itemSub}>
                  {m.dosage} • {m.days} Days • Qty: {m.quantity} • {m.route}
                </Text>
                <Text style={s.itemSub}>
                  {m.frequency} {m.instructions ? `• ${m.instructions}` : ""}
                </Text>
              </View>
              <Pressable onPress={() => onRemoveMedicine(m.id)} style={s.deleteBtn}>
                <Ionicons name="trash-outline" size={18} color={c.error} />
              </Pressable>
            </View>
          ))
        )}

        {prescribedList.length > 0 ? (
          <View style={s.btnRow}>
            <Pressable
              onPress={() => onSavePrescriptions(false)}
              disabled={saving}
              style={[s.btnPill, { backgroundColor: c.primary, flex: 1 }]}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="save-outline" size={16} color="#FFFFFF" />
                  <Text style={s.btnPillTextWhite}>Save Prescription</Text>
                </>
              )}
            </Pressable>
            <Pressable
              onPress={() => onSavePrescriptions(true)}
              disabled={saving}
              style={[s.btnPill, { backgroundColor: "#059669", flex: 1 }]}
            >
              <Ionicons name="print-outline" size={16} color="#FFFFFF" />
              <Text style={s.btnPillTextWhite}>Save & Print</Text>
            </Pressable>
          </View>
        ) : null}
      </SectionCard>
    </>
  );
}
