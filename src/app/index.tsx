import React from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, IconBadge } from "../components/ui";
import { Brand } from "../components/auth-shell";
import { MotionView } from "../components/motion";
import { colors as c, fonts } from "../theme";
export default function Welcome() {
  return (
    <SafeAreaView style={s.screen}>
      <View style={s.container}>
        <Brand />
        <MotionView delay={70} style={s.center}>
          <View style={s.art}>
            <View style={s.ring}>
              <Image
                source={require("../../assets/images/welcomesm.png")}
                style={{ width: 130, height: 130 }}
                resizeMode="contain"
              />
            </View>
          </View>
          <Text style={s.eyebrow}>YOUR WORKDAY, CONNECTED</Text>
          <Text style={s.title}>
            A little more care.{"\n"}A lot more connected.
          </Text>
          <Text style={s.body}>
            A thoughtful space for your patients, your people and everything in
            between.
          </Text>
          <View style={s.features}>
            {[
              ["heart-outline", "Patient care"],
              ["people-outline", "My HR"],
              ["checkbox-outline", "Daily tasks"],
            ].map(([icon, label]) => (
              <View key={label} style={{ alignItems: "center", gap: 10 }}>
                <IconBadge
                  name={
                    icon as
                      "heart-outline" | "people-outline" | "checkbox-outline"
                  }
                  tone={label === "My HR" ? "teal" : "indigo"}
                />
                <Text style={s.featureText}>{label}</Text>
              </View>
            ))}
          </View>
        </MotionView>
        <MotionView delay={180}>
          <Button
            title="Get started"
            icon="arrow-forward"
            onPress={() => router.push("/login")}
          />
          <Text style={s.footer}>SmartBuddy by SmartCare</Text>
        </MotionView>
      </View>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.background },
  container: {
    flex: 1,
    padding: 25,
    maxWidth: 520,
    width: "100%",
    alignSelf: "center",
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 26,
  },
  art: {
    borderRadius: 110,
    padding: 18,
    borderWidth: 1,
    borderColor: "#E0E6F6",
    marginBottom: 28,
  },
  ring: {
    width: 180,
    height: 180,
    backgroundColor: c.soft,
    borderRadius: 100,
    alignItems: "center",
    justifyContent: "center",
  },
  eyebrow: {
    fontSize: 9,
    letterSpacing: 2,
    fontFamily: fonts.semibold,
    color: c.accent,
  },
  title: {
    fontFamily: fonts.semibold,
    fontSize: 30,
    lineHeight: 43,
    letterSpacing: -0.8,
    color: c.ink,
    textAlign: "center",
    marginTop: 12,
  },
  body: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 24,
    color: c.muted,
    textAlign: "center",
    maxWidth: 315,
    marginTop: 16,
  },
  features: {
    flexDirection: "row",
    justifyContent: "space-around",
    gap: 32,
    marginTop: 32,
  },
  featureText: { color: c.muted, fontFamily: fonts.medium, fontSize: 10 },
  footer: {
    textAlign: "center",
    color: c.muted,
    fontFamily: fonts.regular,
    fontSize: 10,
    marginTop: 14,
    marginBottom: 6,
  },
});
