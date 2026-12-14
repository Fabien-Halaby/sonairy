import numpy as np

from app.dsp import metrics
from app.services import processor


# Crée un signal de démonstration dont le signal propre et le bruit sont connus séparément.
# Retour :
# - Un triplet contenant le signal propre, le signal bruité et la fréquence d’échantillonnage.
def create():
    rate = 16000
    time = np.arange(rate * 4) / rate
    gate = ((time > 0.55) & (time < 1.65)) | ((time > 2.05) & (time < 3.45))
    kernel = np.ones(801) / 801
    envelope = np.convolve(gate.astype(np.float64), kernel, mode="same")
    envelope = np.clip(envelope * 1.35, 0.0, 1.0)
    pitch = 145 + 28 * np.sin(2 * np.pi * 0.7 * time)
    phase = 2 * np.pi * np.cumsum(pitch) / rate
    clean = envelope * (
        0.42 * np.sin(phase)
        + 0.20 * np.sin(2 * phase)
        + 0.09 * np.sin(3 * phase)
    )
    rng = np.random.default_rng(42)
    raw = rng.standard_normal(time.size)
    noise = np.convolve(raw, np.ones(9) / 9, mode="same")
    noise = noise / np.std(noise) * 0.085
    source = clean + noise
    level = np.max(np.abs(source))
    return clean / level * 0.9, source / level * 0.9, rate


# Traite le signal de démonstration et ajoute les SNR avant et après réduction.
# Paramètres :
# - method : méthode de calcul du gain, soustraction spectrale ou Wiener.
# - strength : intensité de réduction comprise entre 0 et 1.
# - frame : taille des trames STFT en échantillons.
# - profile : stratégie d’estimation du bruit.
# Retour :
# - Les données du traitement, enrichies du signal source et des mesures de SNR.
def run(method, strength, frame, profile):
    clean, source, rate = create()
    data = processor.process(source, rate, method, strength, frame, profile)
    data["source"] = source
    data["rate"] = rate
    data["metrics"]["beforeSnr"] = round(metrics.snr(clean, source), 2)
    data["metrics"]["afterSnr"] = round(metrics.snr(clean, data["signal"]), 2)
    return data
