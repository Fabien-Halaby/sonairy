// Transforme une réponse HTTP en données JSON ou en erreur lisible pour l’utilisateur.
// Paramètre :
// - response : réponse renvoyée par l’API FastAPI.
// Retour :
// - Les données JSON lorsque la requête réussit.
async function read(response) {
  const data = await response.json().catch(fallback);
  if (!response.ok) {
    throw new Error(data.detail || "Le traitement a échoué.");
  }
  return data;
}

// Fournit un objet vide lorsqu’une réponse d’erreur ne contient pas de JSON valide.
// Retour :
// - Un objet vide permettant de construire un message d’erreur générique.
function fallback() {
  return {};
}

// Vérifie que le backend répond avant d’annoncer l’application comme prête.
// Retour :
// - Le statut JSON renvoyé par la route de santé.
export async function health() {
  return read(await fetch("/api/health"));
}

// Envoie un fichier WAV et les réglages choisis au moteur de réduction de bruit.
// Paramètres :
// - blob : fichier WAV mono préparé par le navigateur.
// - settings : méthode, intensité, taille de trame et stratégie de profil.
// Retour :
// - L’audio nettoyé, les mesures et les données de visualisation.
export async function process(blob, settings) {
  const form = new FormData();
  form.append("file", blob, "source.wav");
  form.append("method", settings.method);
  form.append("strength", String(settings.strength));
  form.append("frame", String(settings.frame));
  form.append("profile", settings.profile);
  return read(await fetch("/api/process", { method: "POST", body: form }));
}

// Demande au backend de générer puis de traiter le signal synthétique de démonstration.
// Paramètre :
// - settings : méthode, intensité, taille de trame et stratégie de profil.
// Retour :
// - Les audios source et nettoyé, les SNR et les données de visualisation.
export async function demo(settings) {
  const form = new FormData();
  form.append("method", settings.method);
  form.append("strength", String(settings.strength));
  form.append("frame", String(settings.frame));
  form.append("profile", settings.profile);
  return read(await fetch("/api/demo", { method: "POST", body: form }));
}
