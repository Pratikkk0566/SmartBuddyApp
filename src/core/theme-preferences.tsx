import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { useColorScheme } from "react-native";
import {
  applyTheme,
  colors,
  type AppThemeName,
  type ThemeMode,
} from "../theme";
import { readSecure, writeSecure } from "./storage";

const themeStorageKey = "smartbuddy_theme";
const modeStorageKey = "smartbuddy_theme_mode";

type ThemeContext = {
  theme: AppThemeName;
  mode: ThemeMode;
  isDark: boolean;
  colors: typeof colors;
  setTheme: (theme: AppThemeName) => Promise<void>;
  setMode: (mode: ThemeMode) => Promise<void>;
};

const Context = createContext<ThemeContext>({
  theme: "indigo",
  mode: "system",
  isDark: false,
  colors,
  setTheme: async () => {},
  setMode: async () => {},
});

function validTheme(value: string | null): value is AppThemeName {
  return (
    value === "indigo" ||
    value === "ocean" ||
    value === "plum" ||
    value === "emerald" ||
    value === "rose" ||
    value === "slate"
  );
}

function validMode(value: string | null): value is ThemeMode {
  return value === "system" || value === "light" || value === "dark";
}

export function ThemeProvider({ children }: React.PropsWithChildren) {
  const systemScheme = useColorScheme();
  const [theme, updateTheme] = useState<AppThemeName>("indigo");
  const [mode, updateMode] = useState<ThemeMode>("system");

  const isDark =
    mode === "dark" || (mode === "system" && systemScheme === "dark");

  useEffect(() => {
    let active = true;
    void Promise.all([
      readSecure(themeStorageKey),
      readSecure(modeStorageKey),
    ]).then(([savedTheme, savedMode]) => {
      if (!active) return;
      const initialTheme = validTheme(savedTheme) ? savedTheme : "indigo";
      const initialMode = validMode(savedMode) ? savedMode : "system";
      const initialIsDark =
        initialMode === "dark" ||
        (initialMode === "system" && systemScheme === "dark");

      applyTheme(initialTheme, initialIsDark);
      updateTheme(initialTheme);
      updateMode(initialMode);
    });
    return () => {
      active = false;
    };
  }, [systemScheme]);

  const setTheme = useCallback(
    async (next: AppThemeName) => {
      applyTheme(next, isDark);
      updateTheme(next);
      await writeSecure(themeStorageKey, next);
    },
    [isDark],
  );

  const setMode = useCallback(
    async (next: ThemeMode) => {
      const nextIsDark =
        next === "dark" || (next === "system" && systemScheme === "dark");
      applyTheme(theme, nextIsDark);
      updateMode(next);
      await writeSecure(modeStorageKey, next);
    },
    [theme, systemScheme],
  );

  return (
    <Context.Provider
      value={{ theme, mode, isDark, colors, setTheme, setMode }}
    >
      {children}
    </Context.Provider>
  );
}

export const useAppTheme = () => useContext(Context);
