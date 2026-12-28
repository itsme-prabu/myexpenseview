import type { ThemeId, ThemePalette } from "@/types/finance";

export const DEFAULT_THEME: ThemeId = "lavender-blue";

export const THEMES: ThemePalette[] = [
  {
    id: "lavender-blue",
    name: "Lavender Blue",
    description: "Deep navy sidebar with airy lavender surfaces and vibrant coral accents.",
    isDark: false,
    preview: {
      sidebar: "#132660",
      background: "#eef1fb",
      card: "#ffffff",
      accent: "#5b6be8",
      cta: "#f25f62",
    },
    charts: {
      income: "#10b981",
      expense: "#f25f62",
      balance: "#5b6be8",
      savings: "#7c63f5",
      budget: "#f59e0b",
      series: ["#f25f62", "#14b89a", "#7c63f5", "#f59e0b", "#fbbf24", "#3b82f6"],
    },
  },
  {
    id: "ocean-blue",
    name: "Ocean Blue",
    description: "Crisp coastal blues and aqua highlights for calm financial clarity.",
    isDark: false,
    preview: {
      sidebar: "#0c3552",
      background: "#ebf5fc",
      card: "#ffffff",
      accent: "#0284c7",
      cta: "#0891b2",
    },
    charts: {
      income: "#0d9488",
      expense: "#f43f5e",
      balance: "#0284c7",
      savings: "#6366f1",
      budget: "#f59e0b",
      series: ["#06b6d4", "#0284c7", "#f43f5e", "#14b8a6", "#6366f1", "#f59e0b"],
    },
  },
  {
    id: "mint-fresh",
    name: "Mint Fresh",
    description: "Botanical teal and mint greens crafted for crisp budget visibility.",
    isDark: false,
    preview: {
      sidebar: "#0f3f37",
      background: "#ebf7f3",
      card: "#ffffff",
      accent: "#0d9488",
      cta: "#059669",
    },
    charts: {
      income: "#10b981",
      expense: "#ef6468",
      balance: "#0d9488",
      savings: "#7c3aed",
      budget: "#f59e0b",
      series: ["#10b981", "#14b8a6", "#f4686b", "#f59e0b", "#0ea5e9", "#8b5cf6"],
    },
  },
  {
    id: "sunset",
    name: "Sunset",
    description: "Warm amber, sunset orange, and berry pink over soft cream cards.",
    isDark: false,
    preview: {
      sidebar: "#4a2234",
      background: "#fdf2ea",
      card: "#ffffff",
      accent: "#ea580c",
      cta: "#f43f5e",
    },
    charts: {
      income: "#14b8a6",
      expense: "#f43f5e",
      balance: "#f97316",
      savings: "#a855f7",
      budget: "#eab308",
      series: ["#f97316", "#ec4899", "#eab308", "#14b8a6", "#a855f7", "#ef4444"],
    },
  },
  {
    id: "midnight",
    name: "Midnight",
    description: "Dark navy surfaces with electric violet and cyan chart contrasts.",
    isDark: true,
    preview: {
      sidebar: "#0b1124",
      background: "#0f172a",
      card: "#19233d",
      accent: "#8b5cf6",
      cta: "#ec4899",
    },
    charts: {
      income: "#34d399",
      expense: "#fb7185",
      balance: "#60a5fa",
      savings: "#a78bfa",
      budget: "#fbbf24",
      series: ["#fb7185", "#22d3ee", "#a78bfa", "#fbbf24", "#34d399", "#60a5fa"],
    },
  },
  {
    id: "rose-gold",
    name: "Rose Gold",
    description: "Muted rose pink and warm bronze tones set against soft cream.",
    isDark: false,
    preview: {
      sidebar: "#4c2c33",
      background: "#faf1ee",
      card: "#fffdfb",
      accent: "#c95d75",
      cta: "#c95d75",
    },
    charts: {
      income: "#3b9a84",
      expense: "#d95f76",
      balance: "#b87c5d",
      savings: "#9b6b9e",
      budget: "#d49b4b",
      series: ["#e06c88", "#c48a69", "#5ea88d", "#d4a259", "#9b6b9e", "#d97757"],
    },
  },
];

export function getThemeById(id: ThemeId): ThemePalette {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}
