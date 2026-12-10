import React, { useMemo } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAppTheme } from "../../../core/theme-preferences";
import { Button, Field } from "../../../components/ui";
import { TaskSelect } from "../../../components/form-controls";
import { SectionCard, createSectionStyles } from "./opd-section-ui";

export interface AddedOpdChargeItem {
  id: string;
  chargeId: string;
  chargeName: string;
  chargeTypeId: string;
  chargeTypeName: string;
  unitPrice: number;
  quantity: number;
  discount: number;
  total: number;
}

const PAYMENT_MODES = ["Cash", "UPI", "Card", "Credit"];

export function OpdChargeSection({
  chargeTypeId,
  onChangeChargeTypeId,
  typeOptions,
  loadingChargeMasters,
  chargeMasterId,
  onSelectChargeMaster,
  masterOptions,
  chargeUnitPrice,
  onChangeChargeUnitPrice,
  chargeQty,
  onChangeChargeQty,
  chargeDiscount,
  onChangeChargeDiscount,
  paymentMode,
  onChangePaymentMode,
  onAddChargeItem,
  chargesList,
  onRemoveCharge,
  saving,
  onSaveCharges,
}: {
  chargeTypeId: string;
  onChangeChargeTypeId: (v: string) => void;
  typeOptions: { value: string; label: string }[];
  loadingChargeMasters: boolean;
  chargeMasterId: string;
  onSelectChargeMaster: (v: string) => void;
  masterOptions: { value: string; label: string }[];
  chargeUnitPrice: string;
  onChangeChargeUnitPrice: (v: string) => void;
  chargeQty: string;
  onChangeChargeQty: (v: string) => void;
  chargeDiscount: string;
  onChangeChargeDiscount: (v: string) => void;
  paymentMode: string;
  onChangePaymentMode: (v: string) => void;
  onAddChargeItem: () => void;
  chargesList: AddedOpdChargeItem[];
  onRemoveCharge: (id: string) => void;
  saving: boolean;
  onSaveCharges: () => void;
}) {
  const { colors: c, isDark } = useAppTheme();
  const s = useMemo(() => createSectionStyles(c, isDark), [c, isDark]);

  return (
    <>
      <SectionCard icon="receipt-outline" title="Add OPD Charge / Billing Item">
        <TaskSelect
          label="Charge Type"
          value={chargeTypeId}
          onChange={onChangeChargeTypeId}
          options={typeOptions}
          hint="Select charge group (e.g. Consultation, Procedure, Nursing)"
        />

        {loadingChargeMasters ? (
          <View style={{ padding: 12, alignItems: "center" }}>
            <ActivityIndicator size="small" color={c.primary} />
            <Text style={s.help}>Loading services...</Text>
          </View>
        ) : (
          <TaskSelect
            label="Service / Charge Master"
            value={chargeMasterId}
            onChange={onSelectChargeMaster}
            options={masterOptions}
            hint="Select specific billing service"
          />
        )}

        <View style={s.pair}>
          <View style={{ flex: 1 }}>
            <Field
              label="Unit Price (₹)"
              value={chargeUnitPrice}
              keyboardType="decimal-pad"
              onChangeText={onChangeChargeUnitPrice}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label="Quantity"
              value={chargeQty}
              keyboardType="number-pad"
              onChangeText={onChangeChargeQty}
            />
          </View>
        </View>

        <Field
          label="Discount (%)"
          value={chargeDiscount}
          keyboardType="decimal-pad"
          onChangeText={onChangeChargeDiscount}
        />

        <View style={s.presetWrap}>
          <Text style={s.presetLabel}>Payment Mode:</Text>
          <View style={s.chipsRow}>
            {PAYMENT_MODES.map((pm) => (
              <Pressable
                key={pm}
                onPress={() => onChangePaymentMode(pm)}
                style={[s.chip, paymentMode === pm && s.chipActive]}
              >
                <Text style={[s.chipText, paymentMode === pm && s.chipTextActive]}>{pm}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <Button
          title="+ Add to Charge List"
          icon="add-circle-outline"
          disabled={!chargeMasterId}
          onPress={onAddChargeItem}
        />
      </SectionCard>

      <SectionCard icon="list-outline" title="Invoice Charge Items" badge={chargesList.length}>
        {chargesList.length === 0 ? (
          <Text style={s.help}>No charges added to this bill yet.</Text>
        ) : (
          <>
            {chargesList.map((chg, idx) => (
              <View key={chg.id} style={s.itemRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.itemTitle}>
                    {idx + 1}. {chg.chargeName}
                  </Text>
                  <Text style={s.itemSub}>
                    ₹{chg.unitPrice} × {chg.quantity}
                    {chg.discount > 0 ? ` (Disc ${chg.discount}%)` : ""} = ₹{chg.total}
                  </Text>
                </View>
                <Pressable onPress={() => onRemoveCharge(chg.id)} style={s.deleteBtn}>
                  <Ionicons name="trash-outline" size={18} color={c.error} />
                </Pressable>
              </View>
            ))}

            <View style={s.totalRow}>
              <Text style={s.totalLabel}>Total Bill Amount:</Text>
              <Text style={s.totalAmount}>
                ₹{chargesList.reduce((sum, item) => sum + item.total, 0).toFixed(2)}
              </Text>
            </View>

            <Button
              title={`Create Charge & Record ${paymentMode}`}
              icon="checkmark-done"
              busy={saving}
              onPress={onSaveCharges}
            />
          </>
        )}
      </SectionCard>
    </>
  );
}
