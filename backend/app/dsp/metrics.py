import numpy as np


# Calcule la valeur efficace d’un signal, utile pour comparer son niveau moyen.
# Paramètre :
# - signal : échantillons audio normalisés.
# Retour :
# - La racine carrée de la moyenne des carrés des échantillons.
def rms(signal):
    signal = np.asarray(signal, dtype=np.float64)
    return float(np.sqrt(np.mean(signal ** 2))) if signal.size else 0.0


# Calcule l’amplitude absolue maximale d’un signal.
# Paramètre :
# - signal : échantillons audio normalisés.
# Retour :
# - Le pic maximal, utilisé notamment pour détecter un risque d’écrêtage.
def peak(signal):
    signal = np.asarray(signal, dtype=np.float64)
    return float(np.max(np.abs(signal))) if signal.size else 0.0


# Calcule le rapport signal sur bruit lorsque le signal propre de référence est connu.
# Paramètres :
# - clean : signal propre de référence.
# - signal : signal bruité ou signal estimé à évaluer.
# Retour :
# - Le SNR en décibels, calculé à partir de l’erreur entre les deux signaux.
def snr(clean, signal):
    clean = np.asarray(clean, dtype=np.float64)
    signal = np.asarray(signal, dtype=np.float64)
    error = signal[:clean.size] - clean
    power = np.mean(clean ** 2)
    noise = np.mean(error ** 2)
    return float(10 * np.log10(power / max(noise, 1e-12)))


# Résume les mesures principales avant et après traitement.
# Paramètres :
# - source : signal original.
# - result : signal nettoyé.
# - rate : fréquence d’échantillonnage en hertz.
# Retour :
# - Un dictionnaire prêt à être envoyé au front-end.
def summary(source, result, rate):
    before = rms(source)
    after = rms(result)
    change = 20 * np.log10(max(after, 1e-12) / max(before, 1e-12))
    return {
        "duration": round(len(source) / rate, 3),
        "rate": int(rate),
        "before": round(before, 5),
        "after": round(after, 5),
        "peak": round(peak(result), 5),
        "change": round(float(change), 2),
    }


# Réduit un signal à une suite de pics destinée à l’affichage de sa forme d’onde.
# Paramètres :
# - signal : échantillons audio normalisés.
# - points : nombre maximal de pics à produire.
# Retour :
# - Une liste de valeurs comprises entre 0 et 1.
def waveform(signal, points=260):
    signal = np.abs(np.asarray(signal, dtype=np.float64).reshape(-1))
    if signal.size == 0:
        return []
    edges = np.linspace(0, signal.size, min(points, signal.size) + 1).astype(int)
    values = []
    for index in range(len(edges) - 1):
        chunk = signal[edges[index]:max(edges[index] + 1, edges[index + 1])]
        values.append(round(float(np.max(chunk)), 4))
    return values


# Redimensionne une matrice par sélection régulière de ses lignes et de ses colonnes.
# Paramètres :
# - matrix : matrice numérique à réduire.
# - rows : nombre de lignes souhaité.
# - cols : nombre de colonnes souhaité.
# Retour :
# - Une matrice réduite adaptée à un affichage léger dans le navigateur.
def resize(matrix, rows, cols):
    row = np.linspace(0, matrix.shape[0] - 1, min(rows, matrix.shape[0])).astype(int)
    col = np.linspace(0, matrix.shape[1] - 1, min(cols, matrix.shape[1])).astype(int)
    return matrix[row][:, col]


# Convertit des magnitudes STFT en spectrogramme normalisé pour le front-end.
# Paramètres :
# - magnitude : magnitudes de forme (trames, fréquences).
# - rows : nombre de bandes de fréquences affichées.
# - cols : nombre d’instants affichés.
# Retour :
# - Une matrice de valeurs comprises entre 0 et 1, fréquences élevées en premier.
def spectrogram(magnitude, rows=96, cols=160):
    values = np.log1p(np.maximum(magnitude, 0.0)).T
    values = resize(values, rows, cols)
    low, high = np.percentile(values, [5, 99])
    values = np.clip((values - low) / max(high - low, 1e-12), 0.0, 1.0)
    return np.round(values[::-1], 3).tolist()
