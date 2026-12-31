import appTexts from "./app-texts.js";

// What only the web version says. The English text is the key, as in the iPad app.
const fr = {
  "Backup": "Sauvegarde",
  "A backup holds your puzzles in progress, results and photos.": "Une sauvegarde contient vos puzzles en cours, vos résultats et vos photos.",
  "Create Backup": "Créer une sauvegarde",
  "Restore Backup": "Restaurer une sauvegarde",
  "Preparing…": "Préparation…",
  "The backup is ready.": "La sauvegarde est prête.",
  "Save Backup": "Enregistrer la sauvegarde",
  "This file is not a usable backup": "Ce fichier n'est pas une sauvegarde utilisable",
  "Add this backup to what is on this device?": "Ajouter cette sauvegarde à ce qui se trouve sur cet appareil ?",
  "%lld puzzles in progress, %lld results, %lld photos": "%lld puzzles en cours, %lld résultats, %lld photos",
  "Restore": "Restaurer",
  "The backup was restored.": "La sauvegarde a été restaurée.",
  "Offline": "Hors ligne",
  "Saving the app for offline use…": "Enregistrement de l'app pour jouer hors ligne…",
  "Saving pictures for offline use: %lld of %lld": "Enregistrement des images pour jouer hors ligne : %lld sur %lld",
  "Ready to play without internet": "Prêt à jouer sans internet",
  "Not all pictures are saved yet. Open the app again when online.": "Toutes les images ne sont pas encore enregistrées. Rouvrez l'app avec une connexion.",
  "Not enough free storage to save all pictures": "Espace libre insuffisant pour enregistrer toutes les images",
  "Offline use is not available here (it needs https)": "Le mode hors ligne n'est pas disponible ici (il faut https)",
  "To install: Share button, then “Add to Home Screen”.": "Pour l'installer : bouton Partager, puis « Sur l'écran d'accueil ».",
  "Install the app first: photos and results are kept separately in Safari.": "Installez d'abord l'app : les photos et résultats de Safari sont conservés à part.",
  "A new version is ready.": "Une nouvelle version est prête.",
  "Restart": "Redémarrer",
  "No ads, no purchases, no tracking. The app only connects to its own server, to load and update itself, and to GitHub, for the pictures; your pictures and results stay on this device.": "Aucune publicité, aucun achat, aucun suivi. L'app ne se connecte qu'à son propre serveur, pour se charger et se mettre à jour, et à GitHub, pour les images ; vos images et vos résultats restent sur cet appareil.",
  "Version %@": "Version %@",
  "Speed Test": "Test de fluidité",
  "Speed test running…": "Test de fluidité en cours…",
  "The speed test was interrupted": "Le test de fluidité a été interrompu",
  "%lld loose pieces": "%lld pièces détachées",
  "Most this device allows now: %lld frames per second": "Maximum permis actuellement par l'appareil : %lld images par seconde",
  "Moving the table: %lld, slow frames %lld ms": "Déplacer la table : %lld, images lentes %lld ms",
  "Moving a piece: %lld, slow frames %lld ms": "Déplacer une pièce : %lld, images lentes %lld ms",
  "Low Power Mode limits this to 30.": "Le mode économie d'énergie limite cette valeur à 30.",
  "This picture is not saved on this device yet. Connect to the internet and try again.": "Cette image n'est pas encore enregistrée sur cet appareil. Connectez-vous à internet et réessayez.",
  "Your data could not be read": "Vos données n'ont pas pu être lues",
  "Picture": "Image",
  "Other": "Autres",
  "Loads when opened": "Se charge à l'ouverture",
  "Hide finished puzzles": "Masquer les puzzles terminés",
  "You have finished all of these.": "Vous les avez tous terminés.",
  "About this picture": "À propos de cette image",
  "Author, source and licence of a picture are shown before its puzzle starts, under “About this picture”.": "L'auteur, la source et la licence d'une image sont indiqués avant de commencer son puzzle, sous « À propos de cette image ».",
  "%lld of %lld pictures are on this device, the others load when you open them.": "%lld images sur %lld sont sur cet appareil, les autres se chargent à l'ouverture.",
  "Zoom": "Zoom",
  "OK": "OK",
};

// The first language of the device that we have, otherwise English.
export const language = (navigator.languages ?? [navigator.language]).map((l) => l.slice(0, 2)).find((l) => appTexts[l]) ?? "en";
const plural = new Intl.PluralRules(language);
const lookup = (key) => (language === "fr" ? fr[key] : undefined) ?? appTexts[language][key] ?? key;

/** Translates a text and fills its placeholders in order. */
export function t(key, ...values) {
  let text = lookup(key), i = 0;
  if (typeof text === "object") text = text[plural.select(values[0])] ?? text.other;
  return text.replace(/%(?:lld|@)/g, () => { const v = values[i++]; return typeof v === "number" ? v.toLocaleString(language) : v; });
}
/** Marks a text that is translated later. */
export const k = (key) => key;
export const webTexts = fr;

/** 4:05 or 1:02:03. */
export function clock(seconds) {
  const s = Math.floor(seconds), two = (n) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}
export const percent = (part) => (Math.floor(part * 100) / 100).toLocaleString(language, { style: "percent" });
export const date = (time, options) => new Intl.DateTimeFormat(language, options).format(time);
