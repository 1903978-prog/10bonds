import { footerLang, type FooterLang } from "./footerNote";

// Header, footer and heat-map words that were left in English on the Italian, French and German pages (audit, 19 Dec 2026).
// The language follows the page address (/it, /fr, /de), like the rest of the header and the footer.
export type NavText = {
  isinSearch: string; isinTitle: string; signIn: string; signUp: string; signUpFree: string; about: string; contact: string;
  heatLoss: string; heatBest: string;
};

export const NAV_TEXT: Record<FooterLang, NavText> = {
  en: { isinSearch: "Search by ISIN", isinTitle: "ISIN search, Plus", signIn: "Sign in", signUp: "Sign up", signUpFree: "Sign up free", about: "About", contact: "Contact", heatLoss: "Expected loss %", heatBest: "lowest risk for that return (best years)" },
  it: { isinSearch: "Cerca per ISIN", isinTitle: "Ricerca ISIN, Plus", signIn: "Accedi", signUp: "Registrati", signUpFree: "Registrati gratis", about: "Chi siamo", contact: "Contatti", heatLoss: "Perdita attesa %", heatBest: "rischio più basso per quel rendimento (anni migliori)" },
  fr: { isinSearch: "Recherche par ISIN", isinTitle: "Recherche ISIN, Plus", signIn: "Connexion", signUp: "S'inscrire", signUpFree: "Inscription gratuite", about: "À propos", contact: "Contact", heatLoss: "Perte attendue %", heatBest: "risque le plus bas pour ce rendement (meilleures années)" },
  de: { isinSearch: "Suche nach ISIN", isinTitle: "ISIN-Suche, Plus", signIn: "Anmelden", signUp: "Registrieren", signUpFree: "Kostenlos registrieren", about: "Über uns", contact: "Kontakt", heatLoss: "Erwarteter Verlust %", heatBest: "geringstes Risiko für diese Rendite (beste Jahre)" },
};

export const navText = (pathname: string | null): NavText => NAV_TEXT[footerLang(pathname)];
