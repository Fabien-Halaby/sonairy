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
// - La liste des éléments DOM correspondants.
function all(selector) {
  return document.querySelectorAll(selector);
}

const elements = {
  player: one("#player"),
  audio: one("#audio"),
  play: one("#play"),
  wave: one("#wave"),
  current: one("#current"),
  duration: one("#duration"),
  state: one("#state"),
  kind: one("#kind"),
  title: one("#title"),
  subtitle: one("#subtitle"),
  demo: one("#demo"),
  import: one("#import"),
  record: one("#record"),
  clean: one("#clean"),
  export: one("#export"),
  file: one("#file"),
  model: one("#model"),
  modelName: one("#model-name"),
  menu: one("#menu"),
  status: one("#status"),
  list: one("#list"),
  empty: one("#empty"),
  count: one("#count"),
  toast: one("#toast"),
  sourceSpectrum: one("#source-spectrum"),
  resultSpectrum: one("#result-spectrum"),
  scoreLabel: one("#score-label"),
  frame: one("#frame"),
  overlap: one("#overlap"),
  profileMode: one("#profile-mode"),
  strength: one("#strength"),
  strengthValue: one("#strength-value"),
  delta: one("#delta"),
  recalc: one("#recalc"),
  overlay: one("#overlay"),
  profileChart: one("#profile-chart"),
  gainChart: one("#gain-chart"),
  voiceChart: one("#voice-chart"),
  windowChart: one("#window-chart"),
  error: one("#error"),
  compareBody: one("#compare-body"),
  methodFormula: one("#method-formula"),
  formulaTitle: one("#formula-title"),
  formulaCode: one("#formula-code"),
  formulaText: one("#formula-text"),
};

const labels = {
  hybrid: "Hybride",
  wiener: "Wiener",
  subtract: "Soustraction",
};

const state = {
  method: "hybrid",
  mode: "source",
  title: "Audio",
  source: null,
  sourceUrl: null,
  resultUrl: null,
  objectUrl: null,
  sourcePeaks: [],
  resultPeaks: [],
  item: null,
  data: null,
  busy: false,
  pending: null,
  frame: null,
  toastTimer: null,
  stream: null,
  media: null,
  chunks: [],
  context: null,
  analyser: null,
  started: 0,
  timer: null,
  audioContext: null,
  audioAnalyser: null,
  audioNode: null,
  level: 0,
  exportUrl: null,
  icon: null,
  rate: 16000,
};

// Formate une durée en secondes sous la forme minutes et secondes.
// Paramètre :
// - seconds : durée à afficher.
// Retour :
// - Une chaîne lisible, par exemple 1:05.
function format(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

// Formate la date d’un élément d’historique pour l’affichage.
// Paramètre :
// - value : date ISO renvoyée par le backend.
// Retour :
// - Une date courte en français avec l’heure.
function date(value) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

// Affiche un message simple sous les boutons d’action.
// Paramètre :
// - text : message destiné à l’utilisateur.
function status(text) {
  elements.status.textContent = text;
}

// Masque la notification temporaire.
function hide() {
  elements.toast.classList.remove("show");
}

// Affiche une notification temporaire sans bloquer le lecteur.
// Paramètre :
// - text : message destiné à l’utilisateur.
function toast(text) {
  elements.toast.textContent = text;
  elements.toast.classList.add("show");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(hide, 4200);
}

// Affiche une erreur dans le statut et dans une notification.
// Paramètre :
// - error : erreur produite par le navigateur ou par l’API.
function fail(error) {
  const text = error && error.message ? error.message : "Une erreur inattendue est survenue.";
  status(text);
  toast(text);
}

// Envoie une requête à l’API et transforme les erreurs en messages lisibles.
// Paramètres :
// - url : adresse de la route API.
// - options : options de la requête fetch.
// Retour :
// - Les données JSON renvoyées par le backend.
async function request(url, options) {
  const response = await fetch(url, options);
  const data = await response.json().catch(empty);
  if (!response.ok) {
    throw new Error(data.detail || "La requête a échoué.");
  }
  return data;
}

// Fournit un objet vide lorsqu’une réponse ne contient pas de JSON valide.
// Retour :
// - Un objet vide pour construire un message d’erreur générique.
function empty() {
  return {};
}

// Active ou désactive les actions selon l’état du parcours utilisateur.
// Paramètre :
// - value : vrai pendant un traitement ou un chargement.
function busy(value) {
  state.busy = value;
  elements.demo.disabled = value;
  elements.import.disabled = value;
  elements.record.disabled = value;
  elements.clean.disabled = value || !state.source;
  elements.export.disabled = value || !state.resultUrl;
  elements.play.disabled = value || !(state.sourceUrl || state.resultUrl);
  elements.clean.textContent = value ? "Nettoyage…" : "Nettoyer";
  elements.recalc.disabled = value || !state.source;
  elements.recalc.textContent = value ? "Calcul…" : "Recalculer";
}

// Prépare un canvas à la résolution réelle de l’écran.
// Paramètre :
// - canvas : élément canvas à dimensionner.
// Retour :
// - Le contexte de dessin et les dimensions CSS du canvas.
function screen(canvas) {
  const rect = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const context = canvas.getContext("2d");
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { context, width, height };
}

// Dessine le signal du lecteur et anime les barres proches de la tête de lecture.
// Paramètres :
// - values : pics normalisés de la forme d’onde.
// - progress : progression de lecture comprise entre 0 et 1.
// - level : niveau sonore instantané compris entre 0 et 1.
function draw(values, progress = 0, level = 0) {
  const view = screen(elements.wave);
  const context = view.context;
  const source = values.length ? values : new Array(72).fill(0.04);
  const gap = 2;
  const count = Math.min(source.length, Math.max(48, Math.floor(view.width / 5)));
  const data = [];
  for (let index = 0; index < count; index += 1) {
    const start = Math.floor(index * source.length / count);
    const end = Math.max(start + 1, Math.floor((index + 1) * source.length / count));
    data.push(Math.max(...source.slice(start, end)));
  }
  const width = Math.max(2, (view.width - (data.length - 1) * gap) / data.length);
  const middle = view.height / 2;
  context.clearRect(0, 0, view.width, view.height);
  context.fillStyle = "rgba(255,255,255,0.16)";
  context.fillRect(0, middle, view.width, 1);
  for (let index = 0; index < data.length; index += 1) {
    const position = index / data.length;
    const distance = Math.abs(position - progress);
    const influence = Math.exp(-(distance * distance) / 0.0018);
    const pulse = 1 + level * 0.72 * influence;
    const height = Math.min(view.height - 6, Math.max(4, data[index] * (view.height - 16) * pulse));
    if (distance < 0.004 && !elements.audio.paused) {
      context.fillStyle = "#ffffff";
    } else {
      context.fillStyle = position <= progress ? "#d9ff4a" : "rgba(255,255,255,0.34)";
    }
    context.beginPath();
    context.roundRect(index * (width + gap), middle - height / 2, width, height, width / 2);
    context.fill();
  }
}

// Dessine le niveau du microphone en direct dans le lecteur.
// Paramètre :
// - values : échantillons temporels fournis par l’analyseur Web Audio.
function live(values) {
  const view = screen(elements.wave);
  const context = view.context;
  context.clearRect(0, 0, view.width, view.height);
  context.strokeStyle = "#d9ff4a";
  context.lineWidth = 2;
  context.beginPath();
  for (let index = 0; index < values.length; index += 1) {
    const x = index / Math.max(1, values.length - 1) * view.width;
    const y = view.height / 2 + values[index] * view.height * 0.42;
    if (index === 0) {
      context.moveTo(x, y);
    } else {
      context.lineTo(x, y);
    }
  }
  context.stroke();
}

// Convertit une intensité spectrale en couleur adaptée au spectrogramme noir.
// Paramètre :
// - value : intensité comprise entre 0 et 1.
// Retour :
// - Une couleur CSS monochrome rehaussée d’accent pour les fortes énergies.
function color(value) {
  if (value > 0.82) {
    const mix = (value - 0.82) / 0.18;
    return `rgb(${Math.round(245 - 28 * mix)},${Math.round(242 + 13 * mix)},${Math.round(232 - 158 * mix)})`;
  }
  const level = Math.round(18 + value * 218);
  return `rgb(${level},${Math.round(level * 0.97)},${Math.round(level * 0.9)})`;
}

// Dessine les axes et les étiquettes d’un graphique scientifique.
// Paramètres :
// - context : contexte de dessin du canvas.
// - view : dimensions CSS du canvas.
// - xlabel : étiquette de l’axe horizontal.
// - ylabel : étiquette de l’axe vertical.
// Retour :
// - La zone utile du graphique, marges exclues.
function axes(context, view, xlabel, ylabel) {
  const box = { left: 48, top: 12, width: view.width - 62, height: view.height - 42 };
  context.strokeStyle = "rgba(255,255,255,0.22)";
  context.fillStyle = "rgba(255,255,255,0.62)";
  context.font = "11px Inter, sans-serif";
  context.beginPath();
  context.moveTo(box.left, box.top);
  context.lineTo(box.left, box.top + box.height);
  context.lineTo(box.left + box.width, box.top + box.height);
  context.stroke();
  context.fillText(ylabel, 6, box.top + 10);
  context.fillText(xlabel, box.left + box.width - context.measureText(xlabel).width, view.height - 8);
  return box;
}

// Dessine une matrice temps-fréquence avec axes temps et fréquence.
// Paramètres :
// - canvas : canvas de destination.
// - matrix : matrice normalisée entre 0 et 1.
// - duration : durée totale en secondes.
// - rate : fréquence d’échantillonnage en hertz.
function heat(canvas, matrix, duration, rate) {
  const view = screen(canvas);
  const context = view.context;
  context.fillStyle = "#11100e";
  context.fillRect(0, 0, view.width, view.height);
  const box = axes(context, view, `${duration.toFixed(1)} s`, `${(rate / 2000).toFixed(1)} kHz`);
  if (!matrix || !matrix.length || !matrix[0].length) {
    return;
  }
  const width = box.width / matrix[0].length;
  const height = box.height / matrix.length;
  for (let row = 0; row < matrix.length; row += 1) {
    for (let col = 0; col < matrix[0].length; col += 1) {
      context.fillStyle = color(matrix[row][col]);
      context.fillRect(box.left + col * width, box.top + row * height, Math.ceil(width), Math.ceil(height));
    }
  }
}

// Dessine un spectrogramme sur l’échelle dB commune calculée par le backend.
// Paramètres :
// - canvas : canvas de destination.
// - matrix : matrice normalisée entre -80 dB et 0 dB relatifs.
function spectrogram(canvas, matrix) {
  const duration = state.data ? state.data.metrics.duration : 0;
  const rate = state.data ? state.data.metrics.rate : state.rate;
  heat(canvas, matrix, duration, rate);
}

// Dessine une courbe scientifique avec grille et axes étiquetés.
// Paramètres :
// - canvas : canvas de destination.
// - values : valeurs de la courbe.
// - xlabel : étiquette de l’axe horizontal.
// - ylabel : étiquette de l’axe vertical.
// - minimum : valeur minimale de l’axe vertical.
// - maximum : valeur maximale de l’axe vertical.
function line(canvas, values, xlabel, ylabel, minimum, maximum) {
  const view = screen(canvas);
  const context = view.context;
  context.fillStyle = "#11100e";
  context.fillRect(0, 0, view.width, view.height);
  const box = axes(context, view, xlabel, ylabel);
  context.strokeStyle = "rgba(255,255,255,0.1)";
  for (let index = 1; index < 4; index += 1) {
    const y = box.top + box.height * index / 4;
    context.beginPath();
    context.moveTo(box.left, y);
    context.lineTo(box.left + box.width, y);
    context.stroke();
  }
  if (!values || !values.length) {
    return;
  }
  context.strokeStyle = "#d9ff4a";
  context.lineWidth = 2;
  context.beginPath();
  for (let index = 0; index < values.length; index += 1) {
    const x = box.left + index / Math.max(1, values.length - 1) * box.width;
    const ratio = (values[index] - minimum) / Math.max(maximum - minimum, 1e-12);
    const y = box.top + (1 - Math.max(0, Math.min(1, ratio))) * box.height;
    if (index === 0) {
      context.moveTo(x, y);
    } else {
      context.lineTo(x, y);
    }
  }
  context.stroke();
}

// Dessine le profil de bruit estimé en fonction de la fréquence logarithmique.
// Paramètre :
// - profile : fréquences et valeurs relatives en décibels.
function profileChart(profile) {
  const view = screen(elements.profileChart);
  const context = view.context;
  context.fillStyle = "#11100e";
  context.fillRect(0, 0, view.width, view.height);
  const box = axes(context, view, "Fréquence (Hz, log)", "dB relatif");
  if (!profile || !profile.frequency.length) {
    return;
  }
  const frequencies = profile.frequency;
  const minimum = Math.log10(Math.max(20, frequencies[0]));
  const maximum = Math.log10(Math.max(21, frequencies[frequencies.length - 1]));
  context.strokeStyle = "#d9ff4a";
  context.lineWidth = 2;
  context.beginPath();
  for (let index = 0; index < frequencies.length; index += 1) {
    const x = box.left + (Math.log10(Math.max(20, frequencies[index])) - minimum) / (maximum - minimum) * box.width;
    const y = box.top + (1 - Math.max(0, Math.min(1, (profile.value[index] + 80) / 80))) * box.height;
    if (index === 0) {
      context.moveTo(x, y);
    } else {
      context.lineTo(x, y);
    }
  }
  context.stroke();
}

// Dessine les formes d’onde originale, nettoyée et résiduelle superposées.
// Paramètre :
// - progress : progression de lecture comprise entre 0 et 1.
function overlay(progress = 0) {
  const view = screen(elements.overlay);
  const context = view.context;
  context.fillStyle = "#11100e";
  context.fillRect(0, 0, view.width, view.height);
  const duration = state.data ? state.data.metrics.duration : 0;
  const box = axes(context, view, `${duration.toFixed(1)} s`, "Amplitude");
  if (!state.data) {
    return;
  }
  const series = [
    [state.data.waveform.source, "rgba(180,174,160,0.75)"],
    [state.data.waveform.result, "#d9ff4a"],
    [state.data.waveform.residual || [], "#ff4d2e"],
  ];
  for (const item of series) {
    const values = item[0];
    context.strokeStyle = item[1];
    context.lineWidth = 1.6;
    context.beginPath();
    for (let index = 0; index < values.length; index += 1) {
      const x = box.left + index / Math.max(1, values.length - 1) * box.width;
      const y = box.top + box.height / 2 - values[index] * box.height * 0.46;
      if (index === 0) {
        context.moveTo(x, y);
      } else {
        context.lineTo(x, y);
      }
    }
    context.stroke();
  }
  context.strokeStyle = "#ffffff";
  context.beginPath();
  context.moveTo(box.left + progress * box.width, box.top);
  context.lineTo(box.left + progress * box.width, box.top + box.height);
  context.stroke();
}

// Affiche la comparaison numérique des trois modèles.
// Paramètre :
// - rows : mesures calculées par le backend pour chaque modèle.
function compare(rows) {
  elements.compareBody.replaceChildren();
  if (!rows || !rows.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 4;
    cell.textContent = "Nettoyez un audio pour comparer les modèles.";
    row.append(cell);
    elements.compareBody.append(row);
    return;
  }
  for (const data of rows) {
    const row = document.createElement("tr");
    const values = [
      labels[data.method] || data.method,
      data.rms.toFixed(4),
      data.residual.toFixed(4),
      data.snr === null ? "—" : `${data.snr.toFixed(2)} dB`,
    ];
    for (const value of values) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }
    elements.compareBody.append(row);
  }
}

// Affiche toutes les visualisations du laboratoire d’analyse.
// Paramètre :
// - data : élément complet renvoyé par le backend.
function analysis(data) {
  const values = data.analysis || {};
  if (values.params) {
    elements.frame.value = String(values.params.frame);
    elements.overlap.value = String(values.params.overlap);
    elements.profileMode.value = values.params.profile;
    elements.strength.value = String(Math.round(values.params.strength * 100));
    elements.strengthValue.textContent = `${elements.strength.value} %`;
  }
  overlay(0);
  profileChart(values.profile);
  heat(elements.gainChart, values.gain || [], data.metrics.duration, data.metrics.rate);
  line(elements.voiceChart, values.voice || [], "Temps", "V[m]", 0, 1);
  line(elements.windowChart, values.window || [], "Échantillons", "w[n]", 0, 1);
  compare(values.compare || []);
  if (values.error) {
    elements.error.textContent = `Erreur STFT → ISTFT : max ${values.error.max.toExponential(2)} · RMS ${values.error.rms.toExponential(2)}`;
  } else {
    elements.error.textContent = "Erreur STFT → ISTFT : recalculez cet ancien audio pour l’obtenir.";
  }
  updateDelta();
}

// Met à jour les résolutions temporelle et fréquentielle affichées.
function updateDelta() {
  const selected = Number(elements.frame.value);
  const frame = selected || (state.rate >= 32000 ? 2048 : 1024);
  const deltaTime = frame / state.rate * 1000;
  const deltaFrequency = state.rate / frame;
  elements.delta.textContent = `Δt = ${deltaTime.toFixed(1).replace(".", ",")} ms · Δf = ${deltaFrequency.toFixed(1).replace(".", ",")} Hz`;
}

// Ajoute les paramètres du laboratoire à une requête de nettoyage.
// Paramètre :
// - form : formulaire multipart envoyé au backend.
function appendParams(form) {
  form.append("frame", elements.frame.value);
  form.append("overlap", elements.overlap.value);
  form.append("strength", String(Number(elements.strength.value) / 100));
  form.append("profile", elements.profileMode.value);
}

// Réagit à un changement de paramètre du laboratoire.
function changedParams() {
  elements.strengthValue.textContent = `${elements.strength.value} %`;
  updateDelta();
  if (state.data) {
    status("Paramètres modifiés. Cliquez sur Recalculer pour appliquer la nouvelle analyse.");
  }
}

// Affiche la formule correspondant à une étape de la chaîne de traitement.
// Paramètre :
// - event : événement produit par le bouton de l’étape choisie.
function stepPick(event) {
  const steps = {
    signal: ["Signal observé", "x[n] = s[n] + b[n]", "Le microphone enregistre la somme de la voix propre et du bruit de ventilateur."],
    frames: ["Découpage en trames", "x_m[n] = x[mH + n],  n = 0…N−1", "Le signal est découpé en trames de N échantillons, avancées de H échantillons à chaque pas. Le recouvrement évite de perdre l’information aux frontières."],
    window: ["Fenêtre de Hann", "w[n] = 0,5 − 0,5 cos(2πn/(N−1))", "La fenêtre atténue les bords de chaque trame et réduit les discontinuités qui créeraient de fausses fréquences."],
    stft: ["Transformée de Fourier à court terme", "X[m,k] = Σ_n x[mH+n] w[n] e^(−2iπkn/N)", "Chaque trame devient un spectre complexe : m désigne le temps, k la fréquence. La phase est conservée pour la reconstruction."],
    profile: ["Profil du bruit", "|B̂[k]| estimé depuis les trames faibles", "Les trames où la voix est absente ou faible donnent une estimation du souffle et du ronronnement par fréquence."],
    gain: ["Gain spectral", "Ŝ[m,k] = G[m,k] · X[m,k],  0 ≤ G ≤ 1", "Le gain conserve les zones temps-fréquence dominées par la voix et atténue celles dominées par le ventilateur."],
    istft: ["Reconstruction", "ŝ[n] = overlap-add(ISTFT(Ŝ[m,k]))", "La transformée inverse reconstruit chaque trame, puis les trames recouvrantes sont additionnées et normalisées."],
    result: ["Signal estimé", "résidu = x[n] − ŝ[n]", "Le résidu montre principalement ce qui a été retiré. S’il contient beaucoup de voix, le nettoyage est trop agressif."],
  };
  const step = event.currentTarget.dataset.step;
  const values = steps[step];
  if (!values) {
    return;
  }
  for (const button of all("[data-step]")) {
    button.classList.toggle("active", button.dataset.step === step);
  }
  elements.formulaTitle.textContent = values[0];
  elements.formulaCode.textContent = values[1];
  elements.formulaText.textContent = values[2];
}

// Réinitialise les mesures et les visualisations du laboratoire d’analyse.
function resetDetails() {
  state.data = null;
  for (const node of all("[data-metric]")) {
    node.textContent = "—";
  }
  elements.scoreLabel.textContent = "Variation du niveau";
  spectrogram(elements.sourceSpectrum, []);
  spectrogram(elements.resultSpectrum, []);
  overlay(0);
  profileChart(null);
  heat(elements.gainChart, [], 0, state.rate);
  line(elements.voiceChart, [], "Temps", "V[m]", 0, 1);
  line(elements.windowChart, [], "Échantillons", "w[n]", 0, 1);
  compare([]);
  elements.error.textContent = "Erreur STFT → ISTFT : —";
  updateDelta();
}

// Affiche les mesures et les spectrogrammes d’un résultat nettoyé.
// Paramètre :
// - data : élément complet renvoyé par le backend.
function details(data) {
  state.data = data;
  state.rate = data.metrics.rate;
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
  spectrogram(elements.sourceSpectrum, data.spectrogram.source);
  spectrogram(elements.resultSpectrum, data.spectrogram.result);
  analysis(data);
}

// Met à jour le titre, le sous-titre et l’état affiché dans le lecteur.
// Paramètres :
// - title : titre de l’audio.
// - kind : version ou état actuellement affiché.
// - subtitle : texte d’accompagnement.
function heading(title, kind, subtitle) {
  elements.title.textContent = title;
  elements.kind.textContent = kind;
  elements.subtitle.textContent = subtitle;
}

// Rafraîchit l’icône, les temps, le signal et l’état visuel du lecteur.
function render() {
  const playing = !elements.audio.paused && !elements.audio.ended;
  const duration = Number.isFinite(elements.audio.duration) ? elements.audio.duration : 0;
  const progress = duration > 0 ? elements.audio.currentTime / duration : 0;
  elements.player.classList.toggle("playing", playing);
  if (state.icon !== playing) {
    state.icon = playing;
    elements.play.innerHTML = playing
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
    elements.play.setAttribute("aria-label", playing ? "Pause" : "Écouter");
  }
  elements.current.textContent = format(elements.audio.currentTime);
  elements.duration.textContent = format(duration);
  if (!state.media) {
    draw(state.mode === "result" ? state.resultPeaks : state.sourcePeaks, progress, state.level);
  }
  if (state.data) {
    overlay(progress);
  }
}

// Met à jour le lecteur pendant la lecture ou l’enregistrement.
function tick() {
  if (state.media && state.analyser) {
    const values = new Float32Array(state.analyser.fftSize);
    state.analyser.getFloatTimeDomainData(values);
    live(values);
    elements.current.textContent = format((Date.now() - state.started) / 1000);
    state.frame = requestAnimationFrame(tick);
    return;
  }
  if (state.audioAnalyser && !elements.audio.paused) {
    const values = new Float32Array(state.audioAnalyser.fftSize);
    state.audioAnalyser.getFloatTimeDomainData(values);
    let peak = 0;
    for (const value of values) {
      peak = Math.max(peak, Math.abs(value));
    }
    state.level = Math.max(Math.min(1, peak), state.level * 0.8);
  } else {
    state.level *= 0.82;
  }
  render();
  if (!elements.audio.paused) {
    state.frame = requestAnimationFrame(tick);
  }
}

// Restaure la position de lecture après un changement de version ou de source.
async function metadata() {
  if (state.pending) {
    const duration = Number.isFinite(elements.audio.duration) ? elements.audio.duration : state.pending.time;
    elements.audio.currentTime = Math.min(state.pending.time, Math.max(0, duration - 0.05));
    if (state.pending.playing) {
      await play();
    }
    state.pending = null;
  }
  render();
}

// Remet le lecteur au début lorsque la lecture se termine.
function ended() {
  cancelAnimationFrame(state.frame);
  state.level = 0;
  elements.audio.currentTime = 0;
  elements.state.textContent = "Terminé";
  render();
}

// Prépare l’analyseur Web Audio qui synchronise le signal avec le son réellement joué.
async function prepareAudio() {
  if (!state.audioContext) {
    state.audioContext = new AudioContext();
    state.audioNode = state.audioContext.createMediaElementSource(elements.audio);
    state.audioAnalyser = state.audioContext.createAnalyser();
    state.audioAnalyser.fftSize = 2048;
    state.audioAnalyser.smoothingTimeConstant = 0.72;
    state.audioNode.connect(state.audioAnalyser);
    state.audioAnalyser.connect(state.audioContext.destination);
  }
  if (state.audioContext.state === "suspended") {
    await state.audioContext.resume();
  }
}

// Démarre ou met en pause l’écoute de la version sélectionnée.
async function play() {
  if (!elements.audio.src) {
    return;
  }
  try {
    if (elements.audio.paused) {
      await prepareAudio();
      await elements.audio.play();
      elements.state.textContent = state.mode === "result" ? "Nettoyé" : "Original";
      cancelAnimationFrame(state.frame);
      state.frame = requestAnimationFrame(tick);
    } else {
      elements.audio.pause();
      cancelAnimationFrame(state.frame);
      state.level = 0;
      elements.state.textContent = "Pause";
    }
  } catch (error) {
    fail(error);
  }
  render();
}

// Déplace la lecture à l’endroit cliqué sur le signal.
// Paramètre :
// - event : événement de clic sur le canvas.
function seek(event) {
  if (!Number.isFinite(elements.audio.duration) || elements.audio.duration <= 0) {
    return;
  }
  const rect = elements.wave.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  elements.audio.currentTime = ratio * elements.audio.duration;
  render();
}

// Bascule entre l’original et le nettoyé sans perdre la position de lecture.
// Paramètre :
// - mode : version demandée, source ou résultat.
function switchMode(mode) {
  if (mode === "result" && !state.resultUrl) {
    toast("Nettoyez d’abord l’audio pour écouter le résultat.");
    return;
  }
  if (!state.sourceUrl) {
    return;
  }
  state.mode = mode;
  for (const button of all("[data-mode]")) {
    button.classList.toggle("active", button.dataset.mode === mode);
    if (button.dataset.mode === "result") {
      button.disabled = !state.resultUrl;
    }
  }
  state.pending = {
    time: elements.audio.currentTime || 0,
    playing: !elements.audio.paused,
  };
  elements.audio.src = mode === "result" ? state.resultUrl : state.sourceUrl;
  elements.audio.load();
  elements.kind.textContent = mode === "result" ? "Audio nettoyé" : "Audio original";
  elements.state.textContent = mode === "result" ? "Nettoyé" : "Original";
  render();
}

// Réagit au clic sur un bouton de comparaison Original ou Nettoyé.
// Paramètre :
// - event : événement produit par le bouton.
function picked(event) {
  switchMode(event.currentTarget.dataset.mode);
}

// Décode un fichier audio importé ou enregistré en tampon PCM.
// Paramètre :
// - blob : fichier audio fourni par l’utilisateur ou le microphone.
// Retour :
// - Un AudioBuffer contenant les échantillons décodés.
async function decode(blob) {
  const context = new AudioContext();
  try {
    return await context.decodeAudioData(await blob.arrayBuffer());
  } finally {
    await context.close();
  }
}

// Écrit une chaîne ASCII dans l’en-tête d’un fichier WAV.
// Paramètres :
// - view : vue binaire du fichier en construction.
// - offset : position d’écriture.
// - text : chaîne ASCII à écrire.
function write(view, offset, text) {
  for (let index = 0; index < text.length; index += 1) {
    view.setUint8(offset + index, text.charCodeAt(index));
  }
}

// Convertit un AudioBuffer en fichier WAV PCM 16 bits mono.
// Paramètre :
// - buffer : échantillons audio décodés.
// Retour :
// - Un Blob WAV prêt pour le backend.
function encode(buffer) {
  const bytes = 44 + buffer.length * 2;
  const data = new ArrayBuffer(bytes);
  const view = new DataView(data);
  write(view, 0, "RIFF");
  view.setUint32(4, bytes - 8, true);
  write(view, 8, "WAVE");
  write(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(view, 36, "data");
  view.setUint32(40, buffer.length * 2, true);
  const channels = [];
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    channels.push(buffer.getChannelData(channel));
  }
  for (let index = 0; index < buffer.length; index += 1) {
    let value = 0;
    for (const channel of channels) {
      value += channel[index] / channels.length;
    }
    view.setInt16(44 + index * 2, Math.round(Math.max(-1, Math.min(1, value)) * 32767), true);
  }
  return new Blob([data], { type: "audio/wav" });
}

// Réduit un AudioBuffer à une suite de pics pour le signal du lecteur.
// Paramètre :
// - buffer : échantillons audio décodés.
// Retour :
// - Un tableau de valeurs comprises entre 0 et 1.
function peaks(buffer) {
  const count = Math.min(240, buffer.length);
  const values = [];
  const channels = [];
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    channels.push(buffer.getChannelData(channel));
  }
  for (let point = 0; point < count; point += 1) {
    const start = Math.floor(point * buffer.length / count);
    const end = Math.max(start + 1, Math.floor((point + 1) * buffer.length / count));
    let peak = 0;
    for (let index = start; index < end; index += 1) {
      for (const channel of channels) {
        peak = Math.max(peak, Math.abs(channel[index]));
      }
    }
    values.push(Math.min(1, peak));
  }
  return values;
}

// Charge une nouvelle source dans le lecteur et active le bouton Nettoyer.
// Paramètres :
// - blob : fichier WAV mono prêt pour le backend.
// - title : titre affiché dans le lecteur et l’historique.
// - values : pics de la forme d’onde.
// - rate : fréquence d’échantillonnage de la source, si elle est connue.
function load(blob, title, values, rate) {
  if (state.objectUrl) {
    URL.revokeObjectURL(state.objectUrl);
  }
  elements.audio.pause();
  state.source = blob;
  state.objectUrl = URL.createObjectURL(blob);
  state.sourceUrl = state.objectUrl;
  state.resultUrl = null;
  state.sourcePeaks = values || [];
  state.resultPeaks = [];
  state.title = title;
  state.item = null;
  if (rate) {
    state.rate = rate;
  }
  resetDetails();
  heading(title, "Audio original", "Écoutez la source ou lancez le nettoyage avec le modèle choisi.");
  elements.state.textContent = "Prêt";
  switchMode("source");
  busy(false);
  status("Source chargée. Le bouton Nettoyer est maintenant actif.");
  renderHistoryActive();
}

// Décode une source, la convertit en WAV mono puis la charge dans le lecteur.
// Paramètres :
// - blob : fichier importé ou enregistrement microphone.
// - title : titre affiché dans le lecteur.
async function prepare(blob, title) {
  busy(true);
  status("Préparation de la source audio…");
  try {
    const buffer = await decode(blob);
    load(encode(buffer), title, peaks(buffer), buffer.sampleRate);
  } catch (error) {
    if (blob.type === "audio/wav" || title.toLowerCase().endsWith(".wav")) {
      load(blob, title, []);
    } else {
      fail(error);
    }
  } finally {
    busy(false);
  }
}

// Ouvre le sélecteur de fichier audio.
function pick() {
  elements.file.click();
}

// Charge le fichier choisi dans le sélecteur d’import.
// Paramètre :
// - event : événement produit par le champ de fichier.
async function imported(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (file) {
    await prepare(file, file.name);
  }
}

// Signale visuellement la zone de dépôt pendant un glisser-déposer.
// Paramètre :
// - event : événement de glisser-déposer.
function drag(event) {
  event.preventDefault();
  elements.player.classList.add("dragging");
}

// Retire le signal visuel de la zone de dépôt.
function leave() {
  elements.player.classList.remove("dragging");
}

// Charge le fichier audio déposé sur le lecteur.
// Paramètre :
// - event : événement de dépôt.
async function dropped(event) {
  event.preventDefault();
  leave();
  const file = event.dataTransfer.files[0];
  if (file) {
    await prepare(file, file.name);
  }
}

// Affiche un résultat nettoyé dans le lecteur et active la comparaison.
// Paramètre :
// - data : élément complet renvoyé par le backend.
function show(data) {
  state.item = data.id;
  state.title = data.title;
  state.sourceUrl = data.sourceUrl;
  state.resultUrl = data.resultUrl;
  state.sourcePeaks = data.waveform.source;
  state.resultPeaks = data.waveform.result;
  selectMethod(data.method);
  details(data);
  heading(data.title, "Audio nettoyé", "Comparez avec l’original à la même position de lecture.");
  switchMode("result");
  busy(false);
  renderHistoryActive();
}

// Envoie la source actuelle au backend avec le modèle sélectionné.
async function clean() {
  if (!state.source) {
    toast("Importez ou enregistrez d’abord un audio.");
    return;
  }
  busy(true);
  status(`Nettoyage avec le modèle ${labels[state.method]}…`);
  try {
    const form = new FormData();
    form.append("file", state.source, "source.wav");
    form.append("title", state.title);
    form.append("method", state.method);
    appendParams(form);
    const data = await request("/api/clean", { method: "POST", body: form });
    const source = state.source;
    show(data);
    state.source = source;
    await history();
    status("Nettoyage terminé et ajouté à l’historique.");
  } catch (error) {
    fail(error);
  } finally {
    busy(false);
  }
}

// Lance la démonstration souffle et ventilateur avec le modèle sélectionné.
async function demo() {
  busy(true);
  status("Génération et nettoyage de la démonstration…");
  try {
    const form = new FormData();
    form.append("method", state.method);
    appendParams(form);
    const data = await request("/api/demo", { method: "POST", body: form });
    const response = await fetch(data.sourceUrl);
    state.source = await response.blob();
    show(data);
    await history();
    status("Démo terminée. Comparez l’original et le nettoyé.");
  } catch (error) {
    fail(error);
  } finally {
    busy(false);
  }
}

// Libère l’adresse temporaire créée pour un export MP3.
function revokeExport() {
  if (state.exportUrl) {
    URL.revokeObjectURL(state.exportUrl);
    state.exportUrl = null;
  }
}

// Télécharge la version nettoyée en gardant le nom original suivi de _cleaned.
async function exported() {
  if (!state.resultUrl) {
    toast("Nettoyez d’abord un audio avant de l’exporter.");
    return;
  }
  const match = state.title.match(/\.([^.]+)$/);
  const extension = match ? match[1].toLowerCase() : "wav";
  const base = state.title.replace(/\.[^.]+$/, "") || "audio";
  const link = document.createElement("a");
  try {
    if (extension === "mp3" && state.item) {
      busy(true);
      status("Préparation du fichier MP3 nettoyé…");
      const response = await fetch(`/api/audio/${state.item}/export`);
      if (!response.ok) {
        const data = await response.json().catch(empty);
        throw new Error(data.detail || "L’export MP3 a échoué.");
      }
      revokeExport();
      state.exportUrl = URL.createObjectURL(await response.blob());
      link.href = state.exportUrl;
      link.download = `${base}_cleaned.mp3`;
    } else {
      link.href = state.resultUrl;
      link.download = `${base}_cleaned.wav`;
    }
    link.click();
    status(`Fichier exporté : ${link.download}`);
    if (state.exportUrl) {
      setTimeout(revokeExport, 1000);
    }
  } catch (error) {
    fail(error);
  } finally {
    busy(false);
  }
}

// Met en évidence l’élément d’historique actuellement chargé.
function renderHistoryActive() {
  for (const node of all(".item")) {
    node.classList.toggle("active", Number(node.dataset.id) === state.item);
  }
}

// Crée la carte visuelle d’un élément d’historique.
// Paramètre :
// - data : informations principales de l’audio nettoyé.
// Retour :
// - L’élément DOM de la carte.
function card(data) {
  const node = document.createElement("article");
  node.className = "item";
  node.dataset.id = data.id;
  const open = document.createElement("button");
  open.className = "open";
  open.type = "button";
  open.dataset.id = data.id;
  const title = document.createElement("strong");
  title.textContent = data.title;
  const meta = document.createElement("span");
  meta.textContent = `${format(data.duration)} · ${date(data.created)}`;
  const method = document.createElement("small");
  method.textContent = labels[data.method] || data.method;
  open.append(title, meta, method);
  open.addEventListener("click", openItem);
  const remove = document.createElement("button");
  remove.className = "delete";
  remove.type = "button";
  remove.dataset.id = data.id;
  remove.setAttribute("aria-label", `Supprimer ${data.title}`);
  remove.textContent = "×";
  remove.addEventListener("click", removeItem);
  node.append(open, remove);
  return node;
}

// Recharge la liste des audios nettoyés depuis SQLite.
async function history() {
  const items = await request("/api/history");
  elements.list.replaceChildren();
  for (const data of items) {
    elements.list.append(card(data));
  }
  elements.count.textContent = items.length;
  elements.empty.hidden = items.length > 0;
  renderHistoryActive();
}

// Recharge un audio de l’historique avec son original et sa version nettoyée.
// Paramètre :
// - event : événement produit par la carte d’historique.
async function openItem(event) {
  const id = event.currentTarget.dataset.id;
  busy(true);
  status("Chargement depuis l’historique…");
  try {
    const data = await request(`/api/history/${id}`);
    const response = await fetch(data.sourceUrl);
    state.source = await response.blob();
    show(data);
    status("Audio rechargé. Vous pouvez comparer, réécouter ou nettoyer à nouveau.");
  } catch (error) {
    fail(error);
  } finally {
    busy(false);
  }
}

// Réinitialise le lecteur après la suppression de l’audio actuellement chargé.
function resetPlayer() {
  elements.audio.pause();
  elements.audio.removeAttribute("src");
  elements.audio.load();
  state.source = null;
  state.sourceUrl = null;
  state.resultUrl = null;
  state.sourcePeaks = [];
  state.resultPeaks = [];
  state.item = null;
  state.mode = "source";
  resetDetails();
  heading("Importez ou enregistrez un audio", "Prêt", "Le bouton Nettoyer s’activera dès qu’une source sera chargée.");
  elements.state.textContent = "En attente";
  for (const button of all("[data-mode]")) {
    button.classList.toggle("active", button.dataset.mode === "source");
    if (button.dataset.mode === "result") {
      button.disabled = true;
    }
  }
  busy(false);
  render();
}

// Supprime un élément de l’historique après confirmation de l’utilisateur.
// Paramètre :
// - event : événement produit par le bouton de suppression.
async function removeItem(event) {
  const id = Number(event.currentTarget.dataset.id);
  if (!window.confirm("Supprimer cet audio de l’historique ?")) {
    return;
  }
  try {
    await request(`/api/history/${id}`, { method: "DELETE" });
    if (state.item === id) {
      resetPlayer();
    }
    await history();
    status("Audio supprimé de l’historique.");
  } catch (error) {
    fail(error);
  }
}

// Ouvre ou ferme le menu de sélection du modèle.
function toggleMenu() {
  const open = elements.menu.hidden;
  elements.menu.hidden = !open;
  elements.model.setAttribute("aria-expanded", String(open));
}

// Ferme le menu du modèle lorsqu’un clic a lieu à l’extérieur.
// Paramètre :
// - event : événement de clic dans le document.
function closeMenu(event) {
  if (!event.target.closest(".model")) {
    elements.menu.hidden = true;
    elements.model.setAttribute("aria-expanded", "false");
  }
}

// Applique le modèle choisi et met à jour son affichage.
// Paramètre :
// - method : identifiant du modèle sélectionné.
function selectMethod(method) {
  state.method = method;
  elements.modelName.textContent = labels[method];
  for (const button of all("[data-method]")) {
    button.querySelector("b").textContent = button.dataset.method === method ? "✓" : "";
  }
  const formulas = {
    hybrid: "Hybride : G = sqrt(G_Wiener · G_soustraction), avec masque de voix et seconde passe dans les silences.",
    wiener: "Wiener : G = P_voix / (P_voix + P_bruit), où les puissances sont estimées par fréquence.",
    subtract: "Soustraction spectrale : |Ŝ|² = max(|X|² − |B̂|², plancher), phase de X conservée.",
  };
  elements.methodFormula.textContent = formulas[method] || "";
}

// Réagit au choix d’un modèle dans le menu.
// Paramètre :
// - event : événement produit par l’option choisie.
function select(event) {
  selectMethod(event.currentTarget.dataset.method);
  elements.menu.hidden = true;
  elements.model.setAttribute("aria-expanded", "false");
  status(`Modèle ${labels[state.method]} sélectionné.`);
}

// Choisit le premier format d’enregistrement pris en charge par le navigateur.
// Retour :
// - Le type MIME choisi, ou une chaîne vide.
function recordType() {
  const types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  for (const type of types) {
    if (window.MediaRecorder && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return "";
}

// Conserve chaque morceau produit pendant l’enregistrement microphone.
// Paramètre :
// - event : événement contenant le morceau audio capturé.
function recordData(event) {
  if (event.data.size > 0) {
    state.chunks.push(event.data);
  }
}

// Assemble l’enregistrement terminé puis le prépare pour le nettoyage.
// Paramètre :
// - blob : fichier audio produit par le microphone.
async function recorded(blob) {
  elements.record.classList.remove("recording");
  elements.record.innerHTML = '<span class="dot"></span> Enregistrer';
  elements.state.textContent = "Prêt";
  await prepare(blob, "Enregistrement microphone");
}

// Libère le microphone et assemble le fichier lorsque l’enregistrement s’arrête.
function recordStop() {
  const blob = new Blob(state.chunks, { type: state.media.mimeType || "audio/webm" });
  cancelAnimationFrame(state.frame);
  for (const track of state.stream.getTracks()) {
    track.stop();
  }
  state.context.close();
  state.stream = null;
  state.media = null;
  state.context = null;
  state.analyser = null;
  recorded(blob);
}

// Démarre ou arrête l’enregistrement microphone en temps réel.
async function record() {
  if (state.media) {
    state.media.stop();
    status("Finalisation de l’enregistrement…");
    return;
  }
  if (!navigator.mediaDevices || !window.MediaRecorder) {
    fail(new Error("L’enregistrement microphone n’est pas pris en charge par ce navigateur."));
    return;
  }
  try {
    elements.audio.pause();
    state.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    const type = recordType();
    state.media = new MediaRecorder(state.stream, type ? { mimeType: type } : undefined);
    state.chunks = [];
    state.media.addEventListener("dataavailable", recordData);
    state.media.addEventListener("stop", recordStop);
    state.context = new AudioContext();
    const source = state.context.createMediaStreamSource(state.stream);
    state.analyser = state.context.createAnalyser();
    state.analyser.fftSize = 2048;
    source.connect(state.analyser);
    state.started = Date.now();
    heading("Enregistrement en direct", "Microphone", "Parlez normalement avec le souffle ou le ventilateur en fond.");
    elements.state.textContent = "Enregistrement";
    elements.record.classList.add("recording");
    elements.record.innerHTML = '<span class="dot"></span> Arrêter';
    status("Enregistrement en cours. Cliquez sur Arrêter lorsque vous avez terminé.");
    state.media.start(250);
    state.frame = requestAnimationFrame(tick);
  } catch (error) {
    fail(error);
  }
}

// Redessine les visualisations lorsque la fenêtre change de taille.
function resize() {
  render();
  if (state.data) {
    details(state.data);
  } else {
    resetDetails();
  }
}

// Relie les contrôles de l’interface à leurs actions.
function bind() {
  elements.import.addEventListener("click", pick);
  elements.file.addEventListener("change", imported);
  elements.record.addEventListener("click", record);
  elements.clean.addEventListener("click", clean);
  elements.demo.addEventListener("click", demo);
  elements.export.addEventListener("click", exported);
  elements.play.addEventListener("click", play);
  elements.wave.addEventListener("click", seek);
  elements.model.addEventListener("click", toggleMenu);
  elements.audio.addEventListener("loadedmetadata", metadata);
  elements.audio.addEventListener("ended", ended);
  elements.audio.addEventListener("pause", render);
  elements.audio.addEventListener("play", render);
  elements.player.addEventListener("dragover", drag);
  elements.player.addEventListener("dragleave", leave);
  elements.player.addEventListener("drop", dropped);
  document.addEventListener("click", closeMenu);
  window.addEventListener("resize", resize);
  for (const button of all("[data-mode]")) {
    button.addEventListener("click", picked);
  }
  for (const button of all("[data-method]")) {
    button.addEventListener("click", select);
  }
  for (const button of all("[data-step]")) {
    button.addEventListener("click", stepPick);
  }
  elements.frame.addEventListener("change", changedParams);
  elements.overlap.addEventListener("change", changedParams);
  elements.profileMode.addEventListener("change", changedParams);
  elements.strength.addEventListener("input", changedParams);
  elements.recalc.addEventListener("click", clean);
}

// Initialise l’interface, vérifie le backend et charge l’historique SQLite.
async function init() {
  bind();
  resetDetails();
  render();
  try {
    await request("/api/health");
    await history();
  } catch (error) {
    fail(error);
  }
}

init();
