import React, { useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAppTheme } from "../../../core/theme-preferences";
import { Button, Field } from "../../../components/ui";
import { SectionCard, createSectionStyles } from "./opd-section-ui";

const COMPLAINT_PRESETS = [
  "Fever",
  "Cold & Cough",
  "Headache",
  "Sore Throat",
  "Abdominal Pain",
  "Body Ache",
  "Vomiting",
  "Weakness",
  "Dizziness",
];

export interface OpdInlineVitalsState {
  sysBp: string;
  diaBp: string;
  pulse: string;
  spo2: string;
  temperature: string;
  rbs: string;
  height: string;
  weight: string;
  bmi: string;
}

export interface OpdClinicalState {
  complaints: string;
  history: string;
  examination: string;
  diagnosis: string;
  plan: string;
}

export interface OpdAllergyState {
  name: string;
  severity: string;
  reaction: string;
  onset: string;
}

export function OpdClinicalSection({
  inlineVitals,
  onChangeInlineVitals,
  onSaveInlineVitals,
  clinical,
  onChangeClinical,
  onAddComplaintPreset,
  allergy,
  onChangeAllergy,
  clinicianId,
  hasSlot,
  busy,
  onSaveClinicalNote,
  onCompleteConsultation,
  onSaveAllergy,
}: {
  inlineVitals: OpdInlineVitalsState;
  onChangeInlineVitals: (updater: (prev: OpdInlineVitalsState) => OpdInlineVitalsState) => void;
  onSaveInlineVitals: () => void;
  clinical: OpdClinicalState;
  onChangeClinical: (key: keyof OpdClinicalState, value: string) => void;
  onAddComplaintPreset: (tag: string) => void;
  allergy: OpdAllergyState;
  onChangeAllergy: (updater: (prev: OpdAllergyState) => OpdAllergyState) => void;
  clinicianId: string;
  hasSlot: boolean;
  busy: string;
  onSaveClinicalNote: () => void;
  onCompleteConsultation: () => void;
  onSaveAllergy: () => void;
}) {
  const { colors: c, isDark } = useAppTheme();
  const s = useMemo(() => createSectionStyles(c, isDark), [c, isDark]);

  return (
    <>
      <SectionCard icon="pulse-outline" title="Vital Signs & Body Measurement">
        <Text style={s.help}>Enter current vitals. BMI is computed automatically:</Text>
        <View style={s.pair}>
          <View style={{ flex: 1 }}>
            <Field
              label="Systolic BP (mmHg)"
              value={inlineVitals.sysBp}
              keyboardType="number-pad"
              placeholder="e.g. 120"
              onChangeText={(v) => onChangeInlineVitals((x) => ({ ...x, sysBp: v }))}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label="Diastolic BP (mmHg)"
              value={inlineVitals.diaBp}
              keyboardType="number-pad"
              placeholder="e.g. 80"
              onChangeText={(v) => onChangeInlineVitals((x) => ({ ...x, diaBp: v }))}
            />
          </View>
        </View>

        <View style={s.pair}>
          <View style={{ flex: 1 }}>
            <Field
              label="Pulse Rate (bpm)"
              value={inlineVitals.pulse}
              keyboardType="number-pad"
              placeholder="e.g. 72"
              onChangeText={(v) => onChangeInlineVitals((x) => ({ ...x, pulse: v }))}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label="SpO2 Level (%)"
              value={inlineVitals.spo2}
              keyboardType="number-pad"
              placeholder="e.g. 98"
              onChangeText={(v) => onChangeInlineVitals((x) => ({ ...x, spo2: v }))}
            />
          </View>
        </View>

        <View style={s.pair}>
          <View style={{ flex: 1 }}>
            <Field
              label="Temperature (°F)"
              value={inlineVitals.temperature}
              keyboardType="decimal-pad"
              placeholder="e.g. 98.6"
              onChangeText={(v) => onChangeInlineVitals((x) => ({ ...x, temperature: v }))}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label="RBS / Sugar (mg/dL)"
              value={inlineVitals.rbs}
              keyboardType="number-pad"
              placeholder="e.g. 110"
              onChangeText={(v) => onChangeInlineVitals((x) => ({ ...x, rbs: v }))}
            />
          </View>
        </View>

        <View style={s.pair}>
          <View style={{ flex: 1 }}>
            <Field
              label="Height (cm)"
              value={inlineVitals.height}
              keyboardType="decimal-pad"
              placeholder="e.g. 170"
              onChangeText={(v) => onChangeInlineVitals((x) => ({ ...x, height: v }))}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label="Weight (kg)"
              value={inlineVitals.weight}
              keyboardType="decimal-pad"
              placeholder="e.g. 68"
              onChangeText={(v) => onChangeInlineVitals((x) => ({ ...x, weight: v }))}
            />
          </View>
        </View>

        {inlineVitals.bmi ? (
          <View style={s.bmiBox}>
            <Text style={s.bmiLabel}>Calculated BMI:</Text>
            <Text style={s.bmiValue}>{inlineVitals.bmi} kg/m²</Text>
          </View>
        ) : null}

        <Button
          title="Save Vitals"
          secondary
          icon="save-outline"
          busy={busy === "save_vitals"}
          onPress={onSaveInlineVitals}
        />
      </SectionCard>

      <SectionCard icon="clipboard-outline" title="Chief Complaints & Symptoms">
        <Text style={s.help}>Tap common symptoms to add or type detailed complaints:</Text>
        <View style={s.chipsRow}>
          {COMPLAINT_PRESETS.map((tag) => (
            <Pressable key={tag} onPress={() => onAddComplaintPreset(tag)} style={s.chip}>
              <Ionicons name="add" size={13} color={c.primary} />
              <Text style={s.chipText}>{tag}</Text>
            </Pressable>
          ))}
        </View>
        <Field
          label="Chief Complaints"
          placeholder="e.g. Fever for 3 days, dry cough, headache"
          value={clinical.complaints}
          onChangeText={(v) => onChangeClinical("complaints", v)}
          multiline
          required
        />
      </SectionCard>

      <SectionCard icon="document-text-outline" title="History & Examination Findings">
        <Field
          label="History of Present Illness (HPI)"
          placeholder="Onset, duration, progression of symptoms, aggravating/relieving factors..."
          value={clinical.history}
          onChangeText={(v) => onChangeClinical("history", v)}
          multiline
        />
        <Field
          label="General & Systemic Examination"
          placeholder="General appearance, pallor, chest clear, abdomen soft, tenderness..."
          value={clinical.examination}
          onChangeText={(v) => onChangeClinical("examination", v)}
          multiline
        />
        <Field
          label="Diagnosis (Provisional / Final)"
          placeholder="e.g. Acute Upper Respiratory Tract Infection, Enteric Fever"
          value={clinical.diagnosis}
          onChangeText={(v) => onChangeClinical("diagnosis", v)}
          multiline
          required
        />
        <Field
          label="Plan of Management / Doctor's Advice"
          placeholder="Adequate rest, fluid intake, review after 3 days..."
          value={clinical.plan}
          onChangeText={(v) => onChangeClinical("plan", v)}
          multiline
        />

        <Button
          title="Save Clinical Note"
          busy={busy === "clinical"}
          disabled={!clinicianId}
          icon="save-outline"
          onPress={onSaveClinicalNote}
        />

        <Button
          title="Complete Consultation"
          secondary
          busy={busy === "complete"}
          disabled={!hasSlot || !clinicianId}
          icon="checkmark-done-outline"
          onPress={onCompleteConsultation}
        />
      </SectionCard>

      <SectionCard icon="warning-outline" title="Patient Allergies">
        <Field
          label="Allergen Name"
          required
          placeholder="e.g. Penicillin, Sulfa, Dust"
          value={allergy.name}
          onChangeText={(v) => onChangeAllergy((x) => ({ ...x, name: v }))}
        />

        <View style={s.presetWrap}>
          <Text style={s.presetLabel}>Severity:</Text>
          <View style={s.chipsRow}>
            {["Mild", "Moderate", "Severe"].map((sev) => (
              <Pressable
                key={sev}
                onPress={() => onChangeAllergy((x) => ({ ...x, severity: sev }))}
                style={[s.chip, allergy.severity === sev && s.chipActive]}
              >
                <Text style={[s.chipText, allergy.severity === sev && s.chipTextActive]}>{sev}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <Field
          label="Allergic Reaction / Symptoms"
          placeholder="e.g. Urticaria, breathing difficulty, skin rash"
          value={allergy.reaction}
          onChangeText={(v) => onChangeAllergy((x) => ({ ...x, reaction: v }))}
        />
        <Button
          title="Save Allergy Record"
          secondary
          busy={busy === "allergy"}
          disabled={!allergy.name.trim()}
          onPress={onSaveAllergy}
        />
      </SectionCard>
    </>
  );
}
