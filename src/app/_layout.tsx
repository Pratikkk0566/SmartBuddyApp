import { MotionProvider, useReducedMotion } from "../components/motion";
import { SwalContainer } from "../components/swal";
import { Poppins_400Regular } from "@expo-google-fonts/poppins/400Regular";
import { Poppins_500Medium } from "@expo-google-fonts/poppins/500Medium";
import { Poppins_700Bold } from "@expo-google-fonts/poppins/700Bold";
import React from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import { Poppins_600SemiBold } from "@expo-google-fonts/poppins/600SemiBold";
import { AuthProvider, useAuth } from "../core/auth";
import { ThemeProvider, useAppTheme } from "../core/theme-preferences";
import {
  Button,
  ErrorNotice,
  Heading,
  Screen,
  Loading,
} from "../components/ui";
import { colors } from "../theme";
function Routes() {
  const { ready, session, error, retry, logout } = useAuth();
  const reducedMotion = useReducedMotion();
  const { theme, mode, isDark } = useAppTheme();
  if (!ready) return <Loading />;
  if (error)
    return (
      <Screen>
        <Heading
          title="Reconnect to continue"
          subtitle="Your saved sign-in is kept while the server is unavailable."
        />
        <ErrorNotice message={error} />
        <Button
          title="Retry connection"
          onPress={() => {
            void retry();
          }}
        />
        <Button
          title="Sign out"
          secondary
          onPress={() => {
            void logout().catch(() => {});
          }}
        />
      </Screen>
    );
  return (
    <Stack
      key={`root-stack-${theme}-${mode}-${isDark ? "dark" : "light"}`}
      screenOptions={{
        headerTintColor: colors.ink,
        headerStyle: { backgroundColor: colors.white },
        contentStyle: { backgroundColor: colors.background },
        headerBackTitle: "Back",
        headerShadowVisible: false,
        headerTitleStyle: {
          fontFamily: "Poppins_600SemiBold",
          fontSize: 17,
          color: colors.ink,
        },
        animation: reducedMotion ? "none" : "slide_from_right",
      }}
    >
      <Stack.Protected guard={!session?.verified} redirectTo="/(tabs)">
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="otp" options={{ title: "Verify your account" }} />
        <Stack.Screen
          name="forgot-password"
          options={{ title: "Reset password" }}
        />
      </Stack.Protected>
      <Stack.Protected guard={!!session?.verified} redirectTo="/login">
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="patient/[id]"
          options={{ title: "Patient records" }}
        />
        <Stack.Screen name="hr/[section]" options={{ title: "My HR" }} />
        <Stack.Screen name="profile" options={{ title: "My profile" }} />
        <Stack.Screen name="settings" options={{ title: "Settings" }} />
        <Stack.Screen name="events" options={{ title: "Events" }} />
        <Stack.Screen
          name="support"
          options={{ title: "Help & Support", headerShown: false }}
        />
        <Stack.Screen
          name="opd/index"
          options={{ title: "OPD Consultations & Queue" }}
        />
        <Stack.Screen
          name="ipd/admit"
          options={{ title: "New IPD admission" }}
        />
        <Stack.Screen
          name="ipd/discharge"
          options={{ title: "Discharge Dashboard", headerShown: false }}
        />
        <Stack.Screen
          name="inventory/indent"
          options={{ title: "Indent Dashboard" }}
        />
        <Stack.Screen name="task/create" options={{ title: "New task" }} />
        <Stack.Screen name="task/edit" options={{ title: "Edit task" }} />
        <Stack.Screen name="task/[id]" options={{ title: "Task details" }} />
      </Stack.Protected>
    </Stack>
  );
}
function AppShell() {
  const { isDark } = useAppTheme();
  return (
    <MotionProvider>
      <AuthProvider>
        <StatusBar style={isDark ? "light" : "dark"} />
        <Routes />
        <SwalContainer />
      </AuthProvider>
    </MotionProvider>
  );
}
export default function RootLayout() {
  const [loaded, error] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
  });
  if (!loaded && !error) return <Loading />;
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppShell />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
