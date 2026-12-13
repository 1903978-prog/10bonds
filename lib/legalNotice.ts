/** The Legal notice page (/legal-notice), in the four site languages. Company facts come from COMPANY (lib/legal.ts). */
import { COMPANY } from "./legal";

export type LegalNoticeLang = "en" | "it" | "fr" | "de";
export const LEGAL_NOTICE_LANGS: LegalNoticeLang[] = ["en", "it", "fr", "de"];

export function legalNoticeLang(v: string | string[] | undefined): LegalNoticeLang {
  const s = Array.isArray(v) ? v[0] : v;
  return LEGAL_NOTICE_LANGS.includes(s as LegalNoticeLang) ? (s as LegalNoticeLang) : "en";
}

type Text = {
  title: string; intro: string; operator: string; form: string; formValue: string; office: string; registry: string; vat: string;
  capital: string; email: string; authority: string; infoTitle: string; info: string; privacy: string; terms: string; disclaimer: string;
};

export const LEGAL_NOTICE: Record<LegalNoticeLang, Text> = {
  en: {
    title: "Legal notice", intro: "The website 10bonds.com (10BONDS) is operated by:",
    operator: "Operator", form: "Legal form", formValue: "Private limited company (osaühing, OÜ) under Estonian law",
    office: "Registered office", registry: `Registry code (${COMPANY.register})`, vat: "VAT number (KMKR)", capital: "Share capital",
    email: "E-mail", authority: "Supervisory authority for data protection",
    infoTitle: "Information only",
    info: "10BONDS publishes general information about bonds. It is not investment advice, not an offer and not a recommendation, and Square One OÜ is not a bank, broker, investment firm or credit rating agency.",
    privacy: "Privacy policy", terms: "Terms of use", disclaimer: "Disclaimer",
  },
  it: {
    title: "Note legali", intro: "Il sito 10bonds.com (10BONDS) è gestito da:",
    operator: "Gestore", form: "Forma giuridica", formValue: "Società a responsabilità limitata di diritto estone (osaühing, OÜ)",
    office: "Sede legale", registry: `Codice di registro (${COMPANY.register})`, vat: "Partita IVA (KMKR)", capital: "Capitale sociale",
    email: "E-mail", authority: "Autorità di controllo per la protezione dei dati",
    infoTitle: "Solo informazione",
    info: "10BONDS pubblica informazioni generali sulle obbligazioni. Non è consulenza sugli investimenti, né un'offerta né una raccomandazione, e Square One OÜ non è una banca, un intermediario, un'impresa di investimento né un'agenzia di rating.",
    privacy: "Informativa privacy", terms: "Termini d'uso", disclaimer: "Avvertenze",
  },
  fr: {
    title: "Mentions légales", intro: "Le site 10bonds.com (10BONDS) est exploité par :",
    operator: "Exploitant", form: "Forme juridique", formValue: "Société à responsabilité limitée de droit estonien (osaühing, OÜ)",
    office: "Siège social", registry: `Numéro d'immatriculation (${COMPANY.register})`, vat: "Numéro de TVA (KMKR)", capital: "Capital social",
    email: "E-mail", authority: "Autorité de contrôle pour la protection des données",
    infoTitle: "Information uniquement",
    info: "10BONDS publie des informations générales sur les obligations. Ce n'est ni un conseil en investissement, ni une offre, ni une recommandation, et Square One OÜ n'est ni une banque, ni un courtier, ni une entreprise d'investissement, ni une agence de notation.",
    privacy: "Politique de confidentialité", terms: "Conditions d'utilisation", disclaimer: "Avertissement",
  },
  de: {
    title: "Impressum", intro: "Die Website 10bonds.com (10BONDS) wird betrieben von:",
    operator: "Betreiber", form: "Rechtsform", formValue: "Gesellschaft mit beschränkter Haftung nach estnischem Recht (osaühing, OÜ)",
    office: "Sitz", registry: `Registernummer (${COMPANY.register})`, vat: "USt-IdNr. (KMKR)", capital: "Stammkapital",
    email: "E-Mail", authority: "Aufsichtsbehörde für den Datenschutz",
    infoTitle: "Nur Information",
    info: "10BONDS veröffentlicht allgemeine Informationen über Anleihen. Dies ist keine Anlageberatung, kein Angebot und keine Empfehlung, und Square One OÜ ist weder Bank, Broker, Wertpapierfirma noch Ratingagentur.",
    privacy: "Datenschutzerklärung", terms: "Nutzungsbedingungen", disclaimer: "Haftungsausschluss",
  },
};
