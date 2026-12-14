import { waveform } from "./visual.js";

const playIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
const pauseIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';

// Formate une durée en secondes sous la forme minutes et secondes.
// Paramètre :
// - seconds : durée à afficher.
// Retour :
// - Une chaîne lisible, par exemple 1:05.
export function format(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }
  const total = Math.floor(seconds);
  const minute = Math.floor(total / 60);
  const second = String(total % 60).padStart(2, "0");
  return `${minute}:${second}`;
}

// Pilote le lecteur musical, sa forme d’onde, son disque et son égaliseur animé.
export class Player {
  // Initialise le lecteur avec les éléments de son interface.
  // Paramètre :
  // - elements : références DOM du lecteur, de l’audio et des contrôles.
  constructor(elements) {
    this.root = elements.root;
    this.audio = elements.audio;
    this.button = elements.play;
    this.restartButton = elements.restart;
    this.volumeInput = elements.volume;
    this.wave = elements.wave;
    this.current = elements.current;
    this.duration = elements.duration;
    this.bars = elements.bars;
    this.values = [];
    this.frame = null;
    this.pending = null;
    this.context = null;
    this.analyser = null;
    this.toggle = this.toggle.bind(this);
    this.restart = this.restart.bind(this);
    this.seek = this.seek.bind(this);
    this.volume = this.volume.bind(this);
    this.metadata = this.metadata.bind(this);
    this.ended = this.ended.bind(this);
    this.tick = this.tick.bind(this);
    this.build();
    this.bind();
    this.render();
  }

  // Crée les barres de l’égaliseur visuel du lecteur.
  build() {
    for (let index = 0; index < 28; index += 1) {
      const bar = document.createElement("span");
      bar.style.height = `${10 + Math.round(Math.abs(Math.sin(index * 0.7)) * 22)}px`;
      this.bars.append(bar);
    }
  }

  // Relie les contrôles du lecteur à leurs actions.
  bind() {
    this.button.addEventListener("click", this.toggle);
    this.restartButton.addEventListener("click", this.restart);
    this.volumeInput.addEventListener("input", this.volume);
    this.wave.addEventListener("click", this.seek);
    this.audio.addEventListener("loadedmetadata", this.metadata);
    this.audio.addEventListener("ended", this.ended);
    this.audio.addEventListener("pause", this.render.bind(this));
    this.audio.addEventListener("play", this.render.bind(this));
  }

  // Charge une nouvelle source audio et sa forme d’onde dans le lecteur.
  // Paramètres :
  // - url : adresse temporaire du fichier audio.
  // - values : pics normalisés de la forme d’onde.
  load(url, values) {
    this.pause();
    this.values = values || [];
    this.pending = { time: 0, playing: false };
    this.audio.src = url;
    this.audio.load();
    this.render();
  }

  // Bascule entre l’original et le résultat sans perdre la position de lecture.
  // Paramètres :
  // - url : adresse temporaire de la version à écouter.
  // - values : pics normalisés de la version à afficher.
  switch(url, values) {
    const playing = !this.audio.paused;
    const time = this.audio.currentTime || 0;
    this.values = values || [];
    this.pending = { time, playing };
    this.audio.src = url;
    this.audio.load();
    this.render();
  }

  // Démarre ou met en pause la lecture selon l’état actuel.
  async toggle() {
    if (!this.audio.src) {
      return;
    }
    if (this.audio.paused) {
      await this.play();
    } else {
      this.pause();
    }
  }

  // Prépare l’analyseur Web Audio utilisé pour animer l’égaliseur.
  prepare() {
    if (this.context) {
      return;
    }
    this.context = new AudioContext();
    const source = this.context.createMediaElementSource(this.audio);
    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = 256;
    source.connect(this.analyser);
    this.analyser.connect(this.context.destination);
  }

  // Lance la lecture et l’animation synchronisée du lecteur.
  async play() {
    this.prepare();
    await this.context.resume();
    await this.audio.play();
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(this.tick);
    this.render();
  }

  // Met la lecture et les animations en pause.
  pause() {
    this.audio.pause();
    cancelAnimationFrame(this.frame);
    this.render();
  }

  // Replace la lecture au début du fichier.
  restart() {
    this.audio.currentTime = 0;
    this.render();
  }

  // Déplace la lecture à l’endroit cliqué sur la forme d’onde.
  // Paramètre :
  // - event : événement de clic sur le canvas.
  seek(event) {
    if (!Number.isFinite(this.audio.duration) || this.audio.duration <= 0) {
      return;
    }
    const rect = this.wave.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    this.audio.currentTime = ratio * this.audio.duration;
    this.render();
  }

  // Applique le volume choisi dans l’interface.
  // Paramètre :
  // - event : événement produit par le curseur de volume.
  volume(event) {
    this.audio.volume = Number(event.target.value);
  }

  // Restaure la position et l’état de lecture après le chargement des métadonnées.
  metadata() {
    if (this.pending) {
      const limit = Number.isFinite(this.audio.duration) ? this.audio.duration : this.pending.time;
      this.audio.currentTime = Math.min(this.pending.time, Math.max(0, limit - 0.05));
      if (this.pending.playing) {
        this.play();
      }
      this.pending = null;
    }
    this.render();
  }

  // Remet l’interface dans son état initial à la fin de la lecture.
  ended() {
    cancelAnimationFrame(this.frame);
    this.audio.currentTime = 0;
    this.render();
  }

  // Met à jour la progression et l’égaliseur pendant la lecture.
  tick() {
    this.render();
    if (!this.audio.paused) {
      this.frame = requestAnimationFrame(this.tick);
    }
  }

  // Anime les barres de l’égaliseur à partir des fréquences réellement jouées.
  animate() {
    const bars = this.bars.children;
    if (!this.analyser || this.audio.paused) {
      for (let index = 0; index < bars.length; index += 1) {
        bars[index].style.height = `${10 + Math.round(Math.abs(Math.sin(index * 0.7)) * 18)}px`;
      }
      return;
    }
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(data);
    for (let index = 0; index < bars.length; index += 1) {
      const position = Math.floor(index / bars.length * data.length * 0.72);
      const height = 8 + Math.round(data[position] / 255 * 44);
      bars[index].style.height = `${height}px`;
    }
  }

  // Rafraîchit l’icône, les temps, la forme d’onde et l’état visuel du lecteur.
  render() {
    const playing = !this.audio.paused && !this.audio.ended;
    const duration = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
    const progress = duration > 0 ? this.audio.currentTime / duration : 0;
    this.root.classList.toggle("playing", playing);
    this.button.innerHTML = playing ? pauseIcon : playIcon;
    this.button.setAttribute("aria-label", playing ? "Pause" : "Lecture");
    this.current.textContent = format(this.audio.currentTime);
    this.duration.textContent = format(duration);
    waveform(this.wave, this.values, progress);
    this.animate();
  }
}
