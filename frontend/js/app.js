import * as api from "./api.js";
import { blob, decode, encode, peaks } from "./audio.js";
import { Player } from "./player.js";
import { Recorder } from "./recorder.js";
import { spectrogram } from "./visual.js";

// Récupère le premier élément correspondant à un sélecteur CSS.
// Paramètre :
// - selector : sélecteur CSS de l’élément recherché.
// Retour :
// - L’élément DOM correspondant.
function one(selector) {
  return document.querySelector(selector);
}

// Récupère tous les éléments correspondant à un sélecteur CSS.
// Paramètre :
// - selector : sélecteur CSS des éléments recherchés.
// Retour :
// - Une liste d’éléments DOM.
function all(selector) {
  return document.querySelectorAll(selector);
}

const elements = {
  player: one("#player"),
  audio: one("#audio"),
  play: one("#play"),
  restart: one("#restart"),
  volume: one("#volume"),
  wave: one("#wave"),
  current: one("#current"),
  duration: one("#duration"),
  bars: one("#bars"),
  title: one("#title"),
  subtitle: one("#subtitle"),
  kind: one("#kind"),
  demo: one("#demo"),
  health: one("#health"),
  import: one("#import"),
  record: one("#record"),
  file: one("#file"),
  recording: one("#recording"),
  live: one("#live"),
  timer: one("#timer"),
  stop: one("#stop"),
  strength: one("#strength"),
  value: one("#value"),
  frame: one("#frame"),
  profile: one("#profile"),
  process: one("#process"),
  export: one("#export"),
  status: one("#status"),
  toast: one("#toast"),
  sourceSpectrum: one("#source-spectrum"),
  resultSpectrum: one("#result-spectrum"),
  scoreLabel: one("#score-label"),
};

const state = {
  method: "wiener",
  mode: "source",
  name: "audio",
  source: null,
  result: null,
  sourceUrl: null,
  resultUrl: null,
  sourcePeaks: [],
  resultPeaks: [],
  data: null,
  busy: false,
  timer: null,
  toastTimer: null,
};

const player = new Player({
  root: elements.player,
  audio: elements.audio,
  play: elements.play,
  restart: elements.restart,
  volume: elements.volume,
  wave: elements.wave,
  current: elements.current,
  duration: elements.duration,
  bars: elements.bars,
});

const recorder = new Recorder(elements.live, elements.timer, recorded);

// Lit les réglages actuellement choisis dans le panneau de traitement.
// Retour :
// - Un objet de réglages prêt à être envoyé à l’API.
function settings() {
  return {
    method: state.method,
    strength: Number(elements.strength.value) / 100,
    frame: Number(elements.frame.value),
    profile: elements.profile.value,
  };
}

// Affiche un message d’état dans le panneau de traitement.
// Paramètre :
// - text : message destiné à l’utilisateur.
function status(text) {
  elements.status.textContent = text;
}

// Masque la notification temporaire affichée en bas de l’écran.
function hide() {
  elements.toast.classList.remove("show");
}

// Affiche une notification temporaire sans interrompre l’utilisation du lecteur.
// Paramètre :
// - text : message destiné à l’utilisateur.
function toast(text) {
  elements.toast.textContent = text;
  elements.toast.classList.add("show");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(hide, 4200);
}

// Affiche une erreur dans l’état et dans une notification temporaire.
// Paramètre :
// - error : erreur produite par le navigateur ou par l’API.
function fail(error) {
  const text = error && error.message ? error.message : "Une erreur inattendue est survenue.";
  status(text);
  toast(text);
}

// Active ou désactive les actions pendant un traitement.
// Paramètre :
// - value : vrai lorsque l’application est occupée.
function busy(value) {
  state.busy = value;
  elements.demo.disabled = value;
  elements.import.disabled = value;
  elements.record.disabled = value;
  elements.process.disabled = value || !state.source;
  elements.export.disabled = value || !state.result;
  elements.process.textContent = value ? "Traitement en cours…" : "Nettoyer l’audio";
}

// Met à jour le titre et la description affichés dans le lecteur.
// Paramètres :
// - name : nom de la source audio.
// - kind : libellé de la version actuellement écoutée.
// - subtitle : texte d’accompagnement affiché sous le titre.
function heading(name, kind, subtitle) {
  elements.title.textContent = name;
  elements.kind.textContent = kind;
  elements.subtitle.textContent = subtitle;
}

// Réinitialise les mesures et les spectrogrammes avant un nouveau traitement.
function reset() {
  state.data = null;
  for (const node of all("[data-metric]")) {
    node.textContent = "—";
  }
  elements.scoreLabel.textContent = "Variation du niveau";
  spectrogram(elements.sourceSpectrum, []);
  spectrogram(elements.resultSpectrum, []);
}

// Affiche les mesures renvoyées par le backend dans le panneau Résultat.
// Paramètre :
// - data : réponse complète du traitement.
function metrics(data) {
  const values = data.metrics;
  one('[data-metric="duration"]').textContent = `${values.duration.toFixed(2)} s`;
  one('[data-metric="rate"]').textContent = `${(values.rate / 1000).toFixed(1)} kHz`;
  one('[data-metric="rms"]').textContent = `${values.before.toFixed(3)} → ${values.after.toFixed(3)}`;
  if (values.afterSnr !== null && values.afterSnr !== undefined) {
    elements.scoreLabel.textContent = "SNR avant → après";
    one('[data-metric="score"]').textContent = `${values.beforeSnr.toFixed(2)} → ${values.afterSnr.toFixed(2)} dB`;
  } else {
    elements.scoreLabel.textContent = "Variation du niveau";
    one('[data-metric="score"]').textContent = `${values.change.toFixed(2)} dB`;
  }
}

// Enregistre le résultat du backend et met à jour le lecteur, les mesures et les graphiques.
// Paramètre :
// - data : réponse complète du traitement.
function render(data) {
  state.data = data;
  state.result = blob(data.audio);
  state.resultPeaks = data.waveform.result;
  state.sourcePeaks = data.waveform.source;
  if (state.resultUrl) {
    URL.revokeObjectURL(state.resultUrl);
  }
  state.resultUrl = URL.createObjectURL(state.result);
  metrics(data);
  spectrogram(elements.sourceSpectrum, data.spectrogram.source);
  spectrogram(elements.resultSpectrum, data.spectrogram.result);
  elements.export.disabled = false;
  if (state.mode === "result") {
    player.switch(state.resultUrl, state.resultPeaks);
  } else {
    player.values = state.sourcePeaks;
    player.render();
  }
  status("Traitement terminé. Basculez entre Original et Nettoyé pour comparer.");
}

// Charge une nouvelle source dans le lecteur et lance éventuellement son traitement.
// Paramètres :
// - source : fichier WAV mono prêt pour le backend.
// - name : nom affiché dans le lecteur.
// - values : pics de la forme d’onde de la source.
// - auto : indique si le nettoyage doit commencer immédiatement.
async function load(source, name, values, auto = true) {
  if (state.sourceUrl) {
    URL.revokeObjectURL(state.sourceUrl);
  }
  if (state.resultUrl) {
    URL.revokeObjectURL(state.resultUrl);
  }
  state.source = source;
  state.result = null;
  state.sourceUrl = URL.createObjectURL(source);
  state.resultUrl = null;
  state.sourcePeaks = values || [];
  state.resultPeaks = [];
  state.name = name;
  state.mode = "source";
  for (const button of all("[data-mode]")) {
    button.classList.toggle("active", button.dataset.mode === "source");
  }
  reset();
  heading(name, "Audio original", "Le résultat nettoyé pourra être comparé ici, à la même position de lecture.");
  player.load(state.sourceUrl, state.sourcePeaks);
  elements.process.disabled = false;
  elements.export.disabled = true;
  status("Source chargée. Préparation du traitement…");
  if (auto) {
    await process();
  }
}

// Décode une source importée ou enregistrée, la convertit en WAV mono puis la charge.
// Paramètres :
// - source : fichier audio fourni par l’utilisateur ou par le microphone.
// - name : nom affiché dans le lecteur.
async function prepare(source, name) {
  busy(true);
  status("Décodage et conversion de la source audio…");
  try {
    const buffer = await decode(source);
    await load(encode(buffer), name, peaks(buffer));
  } catch (error) {
    if (source.type === "audio/wav" || name.toLowerCase().endsWith(".wav")) {
      await load(source, name, []);
    } else {
      fail(error);
    }
  } finally {
    busy(false);
  }
}

// Traite le fichier choisi dans le sélecteur d’import.
// Paramètre :
// - event : événement produit par le champ de fichier.
async function imported(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (file) {
    await prepare(file, file.name);
  }
}

// Ouvre le sélecteur de fichier audio.
function pick() {
  elements.file.click();
}

// Empêche le navigateur d’ouvrir le fichier déposé et signale la zone de dépôt.
// Paramètre :
// - event : événement de glisser-déposer.
function drag(event) {
  event.preventDefault();
  elements.player.classList.add("dragging");
}

// Retire le signal visuel lorsque le fichier quitte la zone de dépôt.
function leave() {
  elements.player.classList.remove("dragging");
}

// Charge le premier fichier audio déposé sur le lecteur.
// Paramètre :
// - event : événement de dépôt du fichier.
async function dropped(event) {
  event.preventDefault();
  leave();
  const file = event.dataTransfer.files[0];
  if (file) {
    await prepare(file, file.name);
  }
}

// Reçoit l’enregistrement terminé et lance sa conversion puis son nettoyage.
// Paramètre :
// - source : fichier audio produit par le microphone.
async function recorded(source) {
  elements.recording.hidden = true;
  elements.record.innerHTML = '<span class="record-dot"></span> Enregistrer';
  await prepare(source, "Enregistrement microphone");
}

// Démarre ou arrête l’enregistrement microphone selon son état actuel.
async function record() {
  if (recorder.active()) {
    recorder.stop();
    return;
  }
  try {
    elements.recording.hidden = false;
    elements.record.innerHTML = '<span class="record-dot"></span> Arrêter';
    status("Enregistrement en cours. Parlez normalement, puis arrêtez la capture.");
    await recorder.start();
  } catch (error) {
    elements.recording.hidden = true;
    elements.record.innerHTML = '<span class="record-dot"></span> Enregistrer';
    fail(error);
  }
}

// Arrête l’enregistrement depuis le bouton du panneau en direct.
function stop() {
  recorder.stop();
  status("Finalisation de l’enregistrement…");
}

// Envoie la source actuelle au backend avec les réglages choisis.
async function process() {
  if (!state.source) {
    toast("Importez ou enregistrez d’abord un son.");
    return;
  }
  busy(true);
  status("STFT, estimation du bruit et reconstruction en cours…");
  try {
    render(await api.process(state.source, settings()));
  } catch (error) {
    fail(error);
  } finally {
    busy(false);
  }
}

// Charge le signal synthétique de démonstration et son résultat déjà traité.
async function demo() {
  busy(true);
  status("Génération du signal synthétique et traitement de la démo…");
  try {
    const data = await api.demo(settings());
    await load(blob(data.source), "Démo synthétique", data.waveform.source, false);
    render(data);
    heading("Démo synthétique", "Audio original", "Le signal propre est connu : le SNR avant et après peut donc être mesuré exactement.");
  } catch (error) {
    fail(error);
  } finally {
    busy(false);
  }
}

// Télécharge le résultat nettoyé sous forme de fichier WAV.
function exported() {
  if (!state.resultUrl) {
    toast("Nettoyez d’abord un audio avant de l’exporter.");
    return;
  }
  const base = state.name.replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "-") || "audio";
  const link = document.createElement("a");
  link.href = state.resultUrl;
  link.download = `${base}-nettoye.wav`;
  link.click();
  status("Le fichier WAV nettoyé a été exporté.");
}

// Bascule l’écoute entre la source originale et le résultat nettoyé.
// Paramètre :
// - event : événement produit par le bouton de mode.
function picked(event) {
  const mode = event.currentTarget.dataset.mode;
  if (mode === "result" && !state.resultUrl) {
    toast("Le résultat nettoyé n’est pas encore disponible.");
    return;
  }
  if (!state.sourceUrl) {
    toast("Chargez d’abord une source audio.");
    return;
  }
  state.mode = mode;
  for (const button of all("[data-mode]")) {
    button.classList.toggle("active", button.dataset.mode === mode);
  }
  if (mode === "result") {
    player.switch(state.resultUrl, state.resultPeaks);
    heading(state.name, "Audio nettoyé", "Écoutez la même position dans la version traitée par le modèle.");
  } else {
    player.switch(state.sourceUrl, state.sourcePeaks);
    heading(state.name, "Audio original", "Écoutez la source avant réduction du bruit.");
  }
}

// Change la méthode de réduction choisie dans l’interface.
// Paramètre :
// - event : événement produit par le bouton de méthode.
function method(event) {
  state.method = event.currentTarget.dataset.method;
  for (const button of all("[data-method]")) {
    button.classList.toggle("active", button.dataset.method === state.method);
  }
  changed();
}

// Relance le traitement après une courte pause lorsque les réglages changent.
function schedule() {
  clearTimeout(state.timer);
  if (state.source && !state.busy) {
    state.timer = setTimeout(process, 550);
  }
}

// Met à jour l’affichage de l’intensité et programme un nouveau traitement.
function changed() {
  elements.value.textContent = `${elements.strength.value} %`;
  schedule();
}

// Redessine les visualisations lorsque la taille de la fenêtre change.
function resize() {
  player.render();
  if (state.data) {
    spectrogram(elements.sourceSpectrum, state.data.spectrogram.source);
    spectrogram(elements.resultSpectrum, state.data.spectrogram.result);
  } else {
    spectrogram(elements.sourceSpectrum, []);
    spectrogram(elements.resultSpectrum, []);
  }
}

// Relie tous les contrôles de l’interface à leurs actions.
function bind() {
  elements.import.addEventListener("click", pick);
  elements.file.addEventListener("change", imported);
  elements.record.addEventListener("click", record);
  elements.stop.addEventListener("click", stop);
  elements.demo.addEventListener("click", demo);
  elements.process.addEventListener("click", process);
  elements.export.addEventListener("click", exported);
  elements.strength.addEventListener("input", changed);
  elements.frame.addEventListener("change", changed);
  elements.profile.addEventListener("change", changed);
  elements.player.addEventListener("dragover", drag);
  elements.player.addEventListener("dragleave", leave);
  elements.player.addEventListener("drop", dropped);
  window.addEventListener("resize", resize);
  for (const button of all("[data-mode]")) {
    button.addEventListener("click", picked);
  }
  for (const button of all("[data-method]")) {
    button.addEventListener("click", method);
  }
}

// Initialise l’interface et vérifie la disponibilité du backend.
async function init() {
  bind();
  reset();
  player.render();
  try {
    await api.health();
    elements.health.textContent = "Backend prêt";
    elements.health.parentElement.classList.add("ready");
  } catch (error) {
    elements.health.textContent = "Backend indisponible";
    status("Le backend FastAPI ne répond pas encore.");
  }
}

init();
