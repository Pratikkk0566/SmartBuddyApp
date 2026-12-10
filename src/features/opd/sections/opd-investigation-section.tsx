import React, { useMemo } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAppTheme } from "../../../core/theme-preferences";
import { Button, Field } from "../../../components/ui";
import { TaskSelect } from "../../../components/form-controls";
import { SectionCard, createSectionStyles } from "./opd-section-ui";
import type { OpdInvestigationDraft } from "../types";

const PRIORITY_PRESETS = ["Routine", "Urgent", "Stat / Emergency"];

export function OpdInvestigationSection({
  selectedInvTypeId,
  onChangeInvTypeId,
  invTypeOptions,
  searchingInvTests,
  selectedTestId,
  onChangeSelectedTestId,
  invTestSelectOptions,
  invPriority,
  onChangeInvPriority,
  invIndication,
  onChangeInvIndication,
  onAddInvestigation,
  requestedInvList,
  onRemoveInvestigation,
  saving,
  onSaveInvestigations,
}: {
  selectedInvTypeId: string;
  onChangeInvTypeId: (v: string) => void;
  invTypeOptions: { value: string; label: string }[];
  searchingInvTests: boolean;
  selectedTestId: string;
  onChangeSelectedTestId: (v: string) => void;
  invTestSelectOptions: { value: string; label: string }[];
  invPriority: string;
  onChangeInvPriority: (v: string) => void;
  invIndication: string;
  onChangeInvIndication: (v: string) => void;
  onAddInvestigation: () => void;
  requestedInvList: OpdInvestigationDraft[];
  onRemoveInvestigation: (idx: number) => void;
  saving: boolean;
  onSaveInvestigations: () => void;
}) {
  const { colors: c, isDark } = useAppTheme();
  const s = useMemo(() => createSectionStyles(c, isDark), [c, isDark]);

  return (
    <>
      <SectionCard icon="flask-outline" title="Request Investigation">
        <TaskSelect
          label="Investigation Category / Type"
          value={selectedInvTypeId}
          onChange={onChangeInvTypeId}
          options={invTypeOptions}
        />

        {searchingInvTests ? (
          <View style={{ padding: 12, alignItems: "center" }}>
            <ActivityIndicator size="small" color={c.primary} />
            <Text style={s.help}>Loading available tests...</Text>
          </View>
        ) : (
          <TaskSelect
            label="Investigation / Test Name"
            value={selectedTestId}
            onChange={onChangeSelectedTestId}
            options={invTestSelectOptions}
            hint="Choose diagnostic test from catalog"
          />
        )}

        <View style={s.presetWrap}>
          <Text style={s.presetLabel}>Urgency / Priority:</Text>
          <View style={s.chipsRow}>
            {PRIORITY_PRESETS.map((p) => {
              const val = p.split(" ")[0];
              const active = invPriority === val || invPriority === p;
              return (
                <Pressable
                  key={p}
                  onPress={() => onChangeInvPriority(val)}
                  style={[s.chip, active && s.chipActive]}
                >
                  <Text style={[s.chipText, active && s.chipTextActive]}>{p}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Field
          label="Clinical Indication / Reason"
          placeholder="e.g. Suspected viral infection, routine checkup"
          value={invIndication}
          onChangeText={onChangeInvIndication}
        />

        <Button
          title="+ Add Test Request"
          icon="add-circle-outline"
          disabled={!selectedTestId}
          onPress={onAddInvestigation}
        />
      </SectionCard>

      <SectionCard icon="list-outline" title="Requested Tests" badge={requestedInvList.length}>
        {requestedInvList.length === 0 ? (
          <Text style={s.help}>No investigation tests added yet.</Text>
        ) : (
          requestedInvList.map((t, idx) => (
            <View key={`${t.testId}-${idx}`} style={s.itemRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.itemTitle}>
                  {idx + 1}. {t.testName}
                </Text>
                <Text style={s.itemSub}>
                  Category: {t.typeName} • Priority: {t.priority}
                </Text>
                {t.indication ? <Text style={s.itemSub}>Reason: {t.indication}</Text> : null}
              </View>
              <Pressable onPress={() => onRemoveInvestigation(idx)} style={s.deleteBtn}>
                <Ionicons name="trash-outline" size={18} color={c.error} />
              </Pressable>
            </View>
          ))
        )}

        {requestedInvList.length > 0 ? (
          <Button
            title="Save Investigation Request"
            icon="save-outline"
            busy={saving}
            onPress={onSaveInvestigations}
          />
        ) : null}
      </SectionCard>
    </>
  );
}
