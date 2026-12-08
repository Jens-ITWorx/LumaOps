import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

type Language = "nl" | "en";

const messages = {
  nl: {
    overview: "Overzicht",
    devices: "Apparaten",
    spaces: "Kamers & groepen",
    scenes: "Scènes",
    automations: "Automations",
    network: "Netwerkapparaten",
    connectors: "Connectoren",
    discovery: "Discovery",
    activity: "Activiteit",
    audit: "Auditlog",
    diagnostics: "Diagnostiek",
    backups: "Back-up & herstel",
    settings: "Instellingen",
    about: "Over LumaOps",
    online: "Online",
    offline: "Offline",
    healthy: "Gezond",
    degraded: "Beperkt",
    unhealthy: "Ongezond",
    unknown: "Onbekend",
    loading: "Laden…",
    retry: "Opnieuw proberen",
    apply: "Toepassen",
    cancel: "Annuleren",
    save: "Opslaan",
    create: "Aanmaken",
    search: "Zoeken",
    noResults: "Geen resultaten gevonden",
    allOff: "Alles uit",
    emergency: "Noodstop",
    rescan: "Opnieuw scannen",
    mockWarning: "Testmodus actief — opdrachten bereiken geen echte hardware.",
    openMenu: "Navigatie openen",
    closeMenu: "Navigatie sluiten",
  },
  en: {
    overview: "Overview",
    devices: "Devices",
    spaces: "Rooms & groups",
    scenes: "Scenes",
    automations: "Automations",
    network: "Network devices",
    connectors: "Connectors",
    discovery: "Discovery",
    activity: "Activity",
    audit: "Audit log",
    diagnostics: "Diagnostics",
    backups: "Backup & restore",
    settings: "Settings",
    about: "About LumaOps",
    online: "Online",
    offline: "Offline",
    healthy: "Healthy",
    degraded: "Degraded",
    unhealthy: "Unhealthy",
    unknown: "Unknown",
    loading: "Loading…",
    retry: "Try again",
    apply: "Apply",
    cancel: "Cancel",
    save: "Save",
    create: "Create",
    search: "Search",
    noResults: "No results found",
    allOff: "All off",
    emergency: "Emergency stop",
    rescan: "Rescan",
    mockWarning: "Test mode is active — commands do not reach real hardware.",
    openMenu: "Open navigation",
    closeMenu: "Close navigation",
  },
} as const;

type MessageKey = keyof (typeof messages)["nl"];

interface I18nValue {
  language: Language;
  setLanguage: (language: Language) => void;
  t: (key: MessageKey) => string;
  text: (dutch: string, english: string) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(() => {
    const saved = localStorage.getItem("lumaops.language");
    return saved === "en" ? "en" : "nl";
  });
  const value = useMemo<I18nValue>(
    () => ({
      language,
      setLanguage: (next) => {
        localStorage.setItem("lumaops.language", next);
        document.documentElement.lang = next;
        setLanguageState(next);
      },
      t: (key) => messages[language][key],
      text: (dutch, english) => (language === "nl" ? dutch : english),
    }),
    [language],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n moet binnen I18nProvider gebruikt worden");
  return value;
}
