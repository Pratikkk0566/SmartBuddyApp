import React from "react";
import { Pressable } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Screen, Heading } from "../../components/ui";
import { AdmissionForm } from "../../features/ipd/admission";
import { colors as c } from "../../theme";

export default function Admit() {
  const { wardId, bedId, patientId, uhid, patientName } = useLocalSearchParams<{
    wardId?: string;
    bedId?: string;
    patientId?: string;
    uhid?: string;
    patientName?: string;
  }>();
  return (
    <Screen contentStyle={{ paddingBottom: 110 }}>
        <Stack.Screen
          options={{
            title: "IPD admission",
            headerLeft: () => (
              <Pressable
                onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/ipd"))}
                hitSlop={10}
                style={{ marginRight: 12, padding: 4 }}
                accessibilityRole="button"
                accessibilityLabel="Go back"
              >
                <Ionicons name="arrow-back" size={22} color={c.ink} />
              </Pressable>
            ),
          }}
        />
        <Heading
          title="New admission"
          subtitle={
            patientName
              ? `Admitting OPD patient ${patientName}${uhid ? ` (${uhid})` : ""}`
              : "Register an admission against an available ward and bed."
          }
        />
        <AdmissionForm
          initialWard={wardId}
          initialBed={bedId}
          initialSearch={uhid || patientId || patientName}
        />
    </Screen>
  );
}
