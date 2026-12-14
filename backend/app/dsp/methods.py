import numpy as np


# Lisse un gain temps-fréquence pour limiter le bruit musical et les artefacts.
# Paramètre :
# - gain : matrice de gains comprise entre 0 et 1.
# Retour :
# - Une matrice de gains lissée dans le temps puis dans les fréquences.
def smooth(gain):
    kernel = np.array([0.25, 0.5, 0.25], dtype=np.float64)
    result = np.asarray(gain, dtype=np.float64)
    for axis in (0, 1):
        pad = [(0, 0), (0, 0)]
        pad[axis] = (1, 1)
        padded = np.pad(result, pad, mode="edge")
        if axis == 0:
            result = kernel[0] * padded[:-2] + kernel[1] * padded[1:-1] + kernel[2] * padded[2:]
        else:
            result = kernel[0] * padded[:, :-2] + kernel[1] * padded[:, 1:-1] + kernel[2] * padded[:, 2:]
    return result


# Calcule le gain de soustraction spectrale pour chaque trame et chaque fréquence.
# Paramètres :
# - magnitude : magnitudes du signal bruité.
# - profile : estimation du bruit pour chaque fréquence.
# Retour :
# - Une matrice de gains comprise entre 0 et 1.
def subtract(magnitude, profile):
    floor = 0.02 * profile[None, :]
    clean = np.maximum(magnitude - profile[None, :], floor)
    gain = clean / np.maximum(magnitude, 1e-10)
    return np.clip(gain, 0.0, 1.0)


# Calcule le gain de Wiener à partir des puissances estimées du signal et du bruit.
# Paramètres :
# - magnitude : magnitudes du signal bruité.
# - profile : estimation du bruit pour chaque fréquence.
# Retour :
# - Une matrice de gains lissée comprise entre 0 et 1.
def wiener(magnitude, profile):
    power = magnitude ** 2
    noise = profile[None, :] ** 2
    gain = np.maximum(power - noise, 0.0) / np.maximum(power, 1e-12)
    return np.clip(smooth(gain), 0.0, 1.0)


# Applique la méthode choisie puis mélange le gain avec le signal original selon l’intensité.
# Paramètres :
# - magnitude : magnitudes du signal bruité.
# - profile : estimation du bruit pour chaque fréquence.
# - method : nom de la méthode, soustraction spectrale ou Wiener.
# - strength : intensité de réduction comprise entre 0 et 1.
# Retour :
# - La matrice finale de gains à appliquer au spectre complexe.
def apply(magnitude, profile, method, strength):
    if method == "wiener":
        gain = wiener(magnitude, profile)
    else:
        gain = subtract(magnitude, profile)
    return np.clip((1.0 - strength) + strength * gain, 0.0, 1.0)
