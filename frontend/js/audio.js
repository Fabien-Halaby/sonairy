// Décode un fichier audio du navigateur en tampon PCM exploitable par l’interface.
// Paramètre :
// - blob : fichier importé ou enregistrement produit par le microphone.
// Retour :
// - Un AudioBuffer contenant les échantillons décodés.
export async function decode(blob) {
  const context = new AudioContext();
  try {
    return await context.decodeAudioData(await blob.arrayBuffer());
  } finally {
    await context.close();
  }
}

// Écrit une chaîne ASCII dans la vue binaire d’un en-tête WAV.
// Paramètres :
// - view : vue binaire du fichier en cours de construction.
// - offset : position d’écriture dans le fichier.
// - text : chaîne ASCII à écrire.
function write(view, offset, text) {
  for (let index = 0; index < text.length; index += 1) {
    view.setUint8(offset + index, text.charCodeAt(index));
  }
}

// Convertit un AudioBuffer en fichier WAV PCM 16 bits mono.
// Paramètre :
// - buffer : échantillons audio décodés par le navigateur.
// Retour :
// - Un Blob WAV prêt à être envoyé au backend ou téléchargé.
export function encode(buffer) {
  const length = buffer.length;
  const rate = buffer.sampleRate;
  const bytes = 44 + length * 2;
  const data = new ArrayBuffer(bytes);
  const view = new DataView(data);
  write(view, 0, "RIFF");
  view.setUint32(4, bytes - 8, true);
  write(view, 8, "WAVE");
  write(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(view, 36, "data");
  view.setUint32(40, length * 2, true);
  const channels = [];
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    channels.push(buffer.getChannelData(channel));
  }
  for (let index = 0; index < length; index += 1) {
    let value = 0;
    for (const channel of channels) {
      value += channel[index] / channels.length;
    }
    const sample = Math.max(-1, Math.min(1, value));
    view.setInt16(44 + index * 2, Math.round(sample * 32767), true);
  }
  return new Blob([data], { type: "audio/wav" });
}

// Réduit un AudioBuffer à une suite de pics destinée à la forme d’onde du lecteur.
// Paramètres :
// - buffer : échantillons audio décodés.
// - points : nombre maximal de pics à produire.
// Retour :
// - Un tableau de valeurs comprises entre 0 et 1.
export function peaks(buffer, points = 260) {
  const count = Math.min(points, buffer.length);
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

// Convertit une chaîne base64 renvoyée par l’API en fichier audio du navigateur.
// Paramètre :
// - text : contenu WAV encodé en base64.
// Retour :
// - Un Blob audio de type WAV.
export function blob(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: "audio/wav" });
}
