export const colors = {
  primary: "#2934A3",
  primaryDeep: "#192369",
  accent: "#087F8C",
  background: "#F4F6FB",
  white: "#FFFFFF",
  ink: "#192342",
  muted: "#64718A",
  line: "#E5EAF3",
  error: "#B42338",
  success: "#157452",
  soft: "#EDF0FF",
  tealSoft: "#E6F5F3",
  amber: "#98620F",
  amberSoft: "#FFF4DF",
};

export type AppThemeName =
  | "indigo"
  | "ocean"
  | "plum"
  | "emerald"
  | "rose"
  | "slate";

export type ThemeMode = "system" | "light" | "dark";

const baseColors = { ...colors };

export const themeOptions: {
  value: AppThemeName;
  label: string;
  detail: string;
  primaryColor: string;
  accentColor: string;
}[] = [
  {
    value: "indigo",
    label: "SmartCare Indigo",
    detail: "Clinical & inpatient standard",
    primaryColor: "#2934A3",
    accentColor: "#087F8C",
  },
  {
    value: "ocean",
    label: "Ocean Teal",
    detail: "Calming sea-green accents",
    primaryColor: "#087F8C",
    accentColor: "#2364A8",
  },
  {
    value: "plum",
    label: "Royal Plum",
    detail: "Deep violet & lavender focus",
    primaryColor: "#6B3C91",
    accentColor: "#A45B22",
  },
  {
    value: "emerald",
    label: "Forest Emerald",
    detail: "Growth, health & vitality",
    primaryColor: "#059669",
    accentColor: "#10B981",
  },
  {
    value: "rose",
    label: "Crimson Rose",
    detail: "High priority & emergency care",
    primaryColor: "#BE185D",
    accentColor: "#F43F5E",
  },
  {
    value: "slate",
    label: "Midnight Slate",
    detail: "Clean executive minimalist",
    primaryColor: "#334155",
    accentColor: "#0284C7",
  },
];

export function applyTheme(name: AppThemeName = "indigo", isDark = false) {
  Object.assign(colors, baseColors);

  // Apply Theme Accent Colors
  if (name === "ocean") {
    Object.assign(colors, {
      primary: isDark ? "#14B8A6" : "#087F8C",
      primaryDeep: isDark ? "#042F2E" : "#075A64",
      accent: isDark ? "#38BDF8" : "#2364A8",
      soft: isDark ? "#0D2E36" : "#E6F5F3",
      tealSoft: isDark ? "#0D2E36" : "#E6F5F3",
    });
  } else if (name === "plum") {
    Object.assign(colors, {
      primary: isDark ? "#A855F7" : "#6B3C91",
      primaryDeep: isDark ? "#2E1065" : "#44245F",
      accent: isDark ? "#FBBF24" : "#A45B22",
      soft: isDark ? "#2A143D" : "#F4EBFB",
      tealSoft: isDark ? "#2A143D" : "#F4EBFB",
    });
  } else if (name === "emerald") {
    Object.assign(colors, {
      primary: isDark ? "#10B981" : "#059669",
      primaryDeep: isDark ? "#022C22" : "#064E3B",
      accent: isDark ? "#34D399" : "#10B981",
      soft: isDark ? "#063D2E" : "#ECFDF5",
      tealSoft: isDark ? "#063D2E" : "#ECFDF5",
    });
  } else if (name === "rose") {
    Object.assign(colors, {
      primary: isDark ? "#F43F5E" : "#BE185D",
      primaryDeep: isDark ? "#4C0519" : "#831843",
      accent: isDark ? "#FB7185" : "#F43F5E",
      soft: isDark ? "#3F0D23" : "#FDF2F8",
      tealSoft: isDark ? "#3F0D23" : "#FDF2F8",
    });
  } else if (name === "slate") {
    Object.assign(colors, {
      primary: isDark ? "#94A3B8" : "#334155",
      primaryDeep: isDark ? "#020617" : "#0F172A",
      accent: isDark ? "#38BDF8" : "#0284C7",
      soft: isDark ? "#1E293B" : "#F1F5F9",
      tealSoft: isDark ? "#1E293B" : "#F1F5F9",
    });
  } else {
    // Default indigo
    if (isDark) {
      Object.assign(colors, {
        primary: "#818CF8",
        primaryDeep: "#1E1B4B",
        accent: "#38BDF8",
        soft: "#1E2448",
        tealSoft: "#1E2448",
      });
    }
  }

  // Apply Dark Mode Overrides for structural surfaces & typography
  if (isDark) {
    Object.assign(colors, {
      background: "#0B0F19",
      white: "#162032",
      ink: "#F8FAFC",
      muted: "#94A3B8",
      line: "#26354A",
      error: "#F87171",
      success: "#34D399",
      amber: "#FBBF24",
      amberSoft: "#451A03",
    });
  }
}

export const fonts = {
  regular: "Poppins_400Regular",
  medium: "Poppins_500Medium",
  semibold: "Poppins_600SemiBold",
  bold: "Poppins_700Bold",
};

export const radius = { control: 15, card: 22, large: 30 };

export const elevation = {
  shadowColor: "#172458",
  shadowOffset: { width: 0, height: 5 },
  shadowOpacity: 0.045,
  shadowRadius: 16,
  elevation: 2,
};
