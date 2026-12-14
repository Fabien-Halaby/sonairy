import numpy as np


# Lisse un profil spectral sur les fréquences voisines pour éviter les variations brutales.
# Paramètres :
# - values : valeurs du profil, une par fréquence.
# - width : largeur impaire de la moyenne mobile.
# Retour :
# - Le profil lissé, avec la même taille que le profil initial.
def smooth(values, width=5):
    values = np.asarray(values, dtype=np.float64)
    if values.size < width:
        return values.copy()
    pad = width // 2
    padded = np.pad(values, (pad, pad), mode="edge")
    kernel = np.ones(width, dtype=np.float64) / width
    return np.convolve(padded, kernel, mode="valid")


# Estime le niveau de bruit associé à chaque fréquence.
# Paramètres :
# - magnitude : magnitudes de la STFT, de forme (trames, fréquences).
# - mode : stratégie d’estimation, automatique ou depuis le début de l’audio.
# - count : nombre de trames initiales utilisées par la stratégie de début.
# Retour :
# - Un profil de bruit lissé contenant une valeur par fréquence.
def estimate(magnitude, mode, count):
    if mode == "start":
        selected = magnitude[:max(1, min(count, magnitude.shape[0]))]
        profile = np.median(selected, axis=0)
    else:
        profile = np.percentile(magnitude, 20, axis=0)
    return np.maximum(smooth(profile), 1e-10)
