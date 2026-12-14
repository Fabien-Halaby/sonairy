// Prépare un canvas à la résolution réelle de l’écran pour obtenir un dessin net.
// Paramètre :
// - canvas : élément canvas à dimensionner.
// Retour :
// - Un objet contenant le contexte, la largeur et la hauteur CSS du canvas.
function prepare(canvas) {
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

// Dessine une forme d’onde en barres et colore la partie déjà lue.
// Paramètres :
// - canvas : canvas du lecteur.
// - values : pics normalisés de la forme d’onde.
// - progress : progression de lecture comprise entre 0 et 1.
export function waveform(canvas, values, progress = 0) {
  const view = prepare(canvas);
  const context = view.context;
  context.clearRect(0, 0, view.width, view.height);
  const data = values.length ? values : new Array(72).fill(0.04);
  const gap = 3;
  const width = Math.max(2, view.width / data.length - gap);
  const middle = view.height / 2;
  context.fillStyle = "rgba(255,255,255,0.16)";
  context.fillRect(0, middle, view.width, 1);
  for (let index = 0; index < data.length; index += 1) {
    const height = Math.max(4, data[index] * (view.height - 18));
    const x = index * (width + gap);
    context.fillStyle = index / data.length <= progress ? "#d9ff4a" : "rgba(255,255,255,0.34)";
    context.beginPath();
    context.roundRect(x, middle - height / 2, width, height, width / 2);
    context.fill();
  }
}

// Convertit une intensité spectrale normalisée en couleur monochrome rehaussée d’accent.
// Paramètre :
// - value : intensité comprise entre 0 et 1.
// Retour :
// - Une couleur CSS adaptée au fond noir du spectrogramme.
function color(value) {
  if (value > 0.82) {
    const mix = (value - 0.82) / 0.18;
    const red = Math.round(245 - 28 * mix);
    const green = Math.round(242 + 13 * mix);
    const blue = Math.round(232 - 158 * mix);
    return `rgb(${red},${green},${blue})`;
  }
  const level = Math.round(18 + value * 218);
  return `rgb(${level},${Math.round(level * 0.97)},${Math.round(level * 0.9)})`;
}

// Dessine un spectrogramme normalisé ou un fond vide élégant avant le premier traitement.
// Paramètres :
// - canvas : canvas destiné au spectrogramme.
// - matrix : matrice de valeurs comprises entre 0 et 1.
export function spectrogram(canvas, matrix) {
  const view = prepare(canvas);
  const context = view.context;
  context.fillStyle = "#11100e";
  context.fillRect(0, 0, view.width, view.height);
  if (!matrix || !matrix.length || !matrix[0].length) {
    context.strokeStyle = "rgba(255,255,255,0.12)";
    for (let index = 1; index < 6; index += 1) {
      const y = view.height * index / 6;
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(view.width, y);
      context.stroke();
    }
    return;
  }
  const rows = matrix.length;
  const cols = matrix[0].length;
  const width = view.width / cols;
  const height = view.height / rows;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      context.fillStyle = color(matrix[row][col]);
      context.fillRect(col * width, row * height, Math.ceil(width), Math.ceil(height));
    }
  }
}

// Dessine le niveau instantané du microphone pendant un enregistrement.
// Paramètres :
// - canvas : canvas de retour visuel en direct.
// - values : échantillons temporels fournis par l’analyseur Web Audio.
export function level(canvas, values) {
  const view = prepare(canvas);
  const context = view.context;
  context.fillStyle = "#15130f";
  context.fillRect(0, 0, view.width, view.height);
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
