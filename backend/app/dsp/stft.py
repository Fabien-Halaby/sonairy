import numpy as np


# Construit une fenêtre de Hann périodique codée directement depuis sa formule.
# Paramètre :
# - frame : nombre d’échantillons contenus dans une trame.
# Retour :
# - Un tableau de coefficients compris entre 0 et 1.
def window(frame):
    index = np.arange(frame)
    return 0.5 - 0.5 * np.cos(2 * np.pi * index / frame)


# Transforme un signal temporel en spectre temps-fréquence avec la STFT.
# Paramètres :
# - signal : échantillons audio mono normalisés.
# - frame : taille de chaque trame en échantillons.
# - hop : distance entre le début de deux trames successives.
# Retour :
# - Une matrice complexe dont les lignes sont les trames et les colonnes les fréquences.
def stft(signal, frame, hop):
    signal = np.asarray(signal, dtype=np.float64).reshape(-1)
    if signal.size == 0:
        raise ValueError("Le signal est vide.")
    pad = frame // 2
    mode = "reflect" if signal.size > 1 else "constant"
    padded = np.pad(signal, (pad, pad), mode=mode)
    target = int(np.ceil(signal.size / hop) * hop + frame)
    if padded.size < target:
        padded = np.pad(padded, (0, target - padded.size))
    starts = np.arange(0, padded.size - frame + 1, hop)
    index = starts[:, None] + np.arange(frame)[None, :]
    frames = padded[index] * window(frame)
    return np.fft.rfft(frames, axis=1)


# Reconstruit un signal temporel depuis une matrice STFT par overlap-add.
# Paramètres :
# - spectrum : matrice complexe produite par la STFT ou modifiée par un gain.
# - frame : taille de chaque trame en échantillons.
# - hop : distance entre le début de deux trames successives.
# - length : nombre exact d’échantillons attendu dans le signal reconstruit.
# Retour :
# - Le signal temporel reconstruit, sans le remplissage ajouté par la STFT.
def istft(spectrum, frame, hop, length):
    taper = window(frame)
    frames = np.fft.irfft(spectrum, n=frame, axis=1) * taper
    total = (frames.shape[0] - 1) * hop + frame
    signal = np.zeros(total, dtype=np.float64)
    weight = np.zeros(total, dtype=np.float64)
    for index, values in enumerate(frames):
        start = index * hop
        signal[start:start + frame] += values
        weight[start:start + frame] += taper ** 2
    valid = weight > 1e-10
    signal[valid] /= weight[valid]
    start = frame // 2
    return signal[start:start + length]
