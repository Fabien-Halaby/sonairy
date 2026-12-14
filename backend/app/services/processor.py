import numpy as np

from app.dsp import methods, metrics, noise
from app.dsp.stft import istft, stft


# Exécute la chaîne complète de réduction de bruit et prépare les données d’analyse.
# Paramètres :
# - signal : échantillons mono normalisés du signal original.
# - rate : fréquence d’échantillonnage en hertz.
# - method : méthode de calcul du gain, soustraction spectrale ou Wiener.
# - strength : intensité de réduction comprise entre 0 et 1.
# - frame : taille des trames STFT en échantillons.
# - profile : stratégie d’estimation du bruit.
# Retour :
# - Un dictionnaire contenant le signal nettoyé, les mesures et les visualisations.
def process(signal, rate, method, strength, frame, profile):
    signal = np.asarray(signal, dtype=np.float64).reshape(-1)
    hop = frame // 4
    spectrum = stft(signal, frame, hop)
    magnitude = np.abs(spectrum)
    count = max(1, int(rate * 0.5 / hop))
    estimate = noise.estimate(magnitude, profile, count)
    gain = methods.apply(magnitude, estimate, method, strength)
    cleaned = gain * spectrum
    result = istft(cleaned, frame, hop, signal.size)
    level = metrics.peak(result)
    if level > 0.99:
        result = result * (0.99 / level)
    return {
        "signal": result,
        "metrics": metrics.summary(signal, result, rate),
        "waveform": {
            "source": metrics.waveform(signal),
            "result": metrics.waveform(result),
        },
        "spectrogram": {
            "source": metrics.spectrogram(magnitude),
            "result": metrics.spectrogram(np.abs(cleaned)),
        },
    }
