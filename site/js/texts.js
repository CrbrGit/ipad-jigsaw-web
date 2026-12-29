const texts = {
  en: {
    title: "Jigsaw", picture: "Hallstatt in Autumn", credit: "Photo: Joss Woodhead, CC0",
    continue: "Continue ({0}%)", start: "{0} pieces", restart: "Start over? Your current puzzle will be replaced.",
    cutting: "Cutting the pieces…", back: "Back", fit: "Fit to screen", edges: "Edges only", test: "Speed test",
    testing: "Speed test running…", stopped: "The speed test was interrupted. Please try again.",
    result: "{0} pieces on the table\n\nMoving the table: {1} frames per second, slow frames {2} ms\nMoving a piece: {3} frames per second, slow frames {4} ms",
    done: "Beautifully done!", time: "Finished in {0}", ok: "OK",
    offlineWait: "Saving for offline use…", offlineReady: "Ready to play without internet",
    offlineNo: "Offline use is not available here (it needs https)", saveFailed: "Your progress could not be saved on this device.",
    install: "To install: Share button, then “Add to Home Screen”.", failed: "The puzzle could not be opened.",
  },
  fr: {
    title: "Puzzle", picture: "Hallstatt en automne", credit: "Photo : Joss Woodhead, CC0",
    continue: "Continuer ({0} %)", start: "{0} pièces", restart: "Recommencer ? Votre puzzle en cours sera remplacé.",
    cutting: "Découpe des pièces…", back: "Retour", fit: "Tout afficher", edges: "Bords seulement", test: "Test de fluidité",
    testing: "Test de fluidité en cours…", stopped: "Le test de fluidité a été interrompu. Veuillez réessayer.",
    result: "{0} pièces sur la table\n\nDéplacer la table : {1} images par seconde, images lentes {2} ms\nDéplacer une pièce : {3} images par seconde, images lentes {4} ms",
    done: "Magnifique !", time: "Terminé en {0}", ok: "OK",
    offlineWait: "Enregistrement pour jouer hors ligne…", offlineReady: "Prêt à jouer sans internet",
    offlineNo: "Le mode hors ligne n’est pas disponible ici (il faut https)", saveFailed: "Votre progression n’a pas pu être enregistrée sur cet appareil.",
    install: "Pour l’installer : bouton Partager, puis « Sur l’écran d’accueil ».", failed: "Le puzzle n’a pas pu être ouvert.",
  },
};
// The first language of the device that we have, otherwise English.
export const language = (navigator.languages ?? [navigator.language]).map((l) => l.slice(0, 2)).find((l) => texts[l]) ?? "en";
export const t = (key, ...values) => texts[language][key].replace(/\{(\d)\}/g, (_, i) => values[i]);
export const allTexts = texts;
