import { format } from "./player.js";
import { level } from "./visual.js";

// Gère l’enregistrement microphone, son minuteur et son retour visuel en direct.
export class Recorder {
  // Initialise l’enregistreur avec ses éléments d’interface et son rappel de fin.
  // Paramètres :
  // - canvas : canvas affichant le niveau du microphone.
  // - timer : élément affichant la durée d’enregistrement.
  // - done : fonction appelée avec le fichier audio lorsque l’enregistrement se termine.
  constructor(canvas, timer, done) {
    this.canvas = canvas;
    this.timer = timer;
    this.done = done;
    this.stream = null;
    this.media = null;
    this.chunks = [];
    this.context = null;
    this.analyser = null;
    this.started = 0;
    this.interval = null;
    this.frame = null;
    this.data = this.data.bind(this);
    this.finish = this.finish.bind(this);
    this.tick = this.tick.bind(this);
    this.draw = this.draw.bind(this);
  }

  // Indique si un enregistrement est actuellement en cours.
  // Retour :
  // - Vrai lorsque le microphone capture du son.
  active() {
    return Boolean(this.media && this.media.state === "recording");
  }

  // Choisit le premier format d’enregistrement pris en charge par le navigateur.
  // Retour :
  // - Le type MIME choisi, ou une chaîne vide pour laisser le navigateur décider.
  type() {
    const types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
    for (const type of types) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported(type)) {
        return type;
      }
    }
    return "";
  }

  // Demande l’accès au microphone et démarre la capture ainsi que l’animation en direct.
  async start() {
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      throw new Error("L’enregistrement microphone n’est pas pris en charge par ce navigateur.");
    }
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    const type = this.type();
    this.media = new MediaRecorder(this.stream, type ? { mimeType: type } : undefined);
    this.chunks = [];
    this.media.addEventListener("dataavailable", this.data);
    this.media.addEventListener("stop", this.finish);
    this.context = new AudioContext();
    const source = this.context.createMediaStreamSource(this.stream);
    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = 2048;
    source.connect(this.analyser);
    this.started = Date.now();
    this.timer.textContent = "0:00";
    this.media.start(250);
    this.interval = setInterval(this.tick, 250);
    this.frame = requestAnimationFrame(this.draw);
  }

  // Conserve chaque morceau audio produit pendant l’enregistrement.
  // Paramètre :
  // - event : événement contenant le morceau audio capturé.
  data(event) {
    if (event.data.size > 0) {
      this.chunks.push(event.data);
    }
  }

  // Arrête la capture du microphone.
  stop() {
    if (this.active()) {
      this.media.stop();
    }
  }

  // Assemble l’enregistrement final, libère le microphone et transmet le fichier.
  finish() {
    const type = this.media.mimeType || "audio/webm";
    const blob = new Blob(this.chunks, { type });
    this.cleanup();
    this.done(blob);
  }

  // Libère le microphone, le contexte audio et les animations de l’enregistreur.
  cleanup() {
    clearInterval(this.interval);
    cancelAnimationFrame(this.frame);
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
    }
    if (this.context) {
      this.context.close();
    }
    this.stream = null;
    this.media = null;
    this.context = null;
    this.analyser = null;
  }

  // Met à jour le minuteur pendant l’enregistrement.
  tick() {
    this.timer.textContent = format((Date.now() - this.started) / 1000);
  }

  // Dessine en continu la forme du signal capté par le microphone.
  draw() {
    if (!this.analyser) {
      return;
    }
    const values = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(values);
    level(this.canvas, values);
    this.frame = requestAnimationFrame(this.draw);
  }
}
