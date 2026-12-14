import io
import wave

import numpy as np


# Construit une fenêtre de Hann périodique directement depuis sa formule.
# Paramètre :
# - frame : nombre d’échantillons dans une trame.
# Retour :
# - Les coefficients de la fenêtre, compris entre 0 et 1.
def window(frame):
    index = np.arange(frame)
    return 0.5 - 0.5 * np.cos(2 * np.pi * index / frame)


# Transforme un signal temporel en spectre temps-fréquence par STFT.
# Paramètres :
# - signal : échantillons audio mono normalisés.
# - frame : taille de chaque trame.
# - hop : distance entre deux trames successives.
# Retour :
# - Une matrice complexe de forme (trames, fréquences).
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
    return np.fft.rfft(padded[index] * window(frame), axis=1)


# Reconstruit le signal temporel depuis une STFT par overlap-add normalisé.
# Paramètres :
# - spectrum : matrice complexe à reconstruire.
# - frame : taille de chaque trame.
# - hop : distance entre deux trames successives.
# - length : nombre exact d’échantillons attendu.
# Retour :
# - Le signal temporel reconstruit.
def istft(spectrum, frame, hop, length):
    taper = window(frame)
    frames = np.fft.irfft(spectrum, n=frame, axis=1) * taper
    total = (frames.shape[0] - 1) * hop + frame
    signal = np.zeros(total)
    weight = np.zeros(total)
    for index, values in enumerate(frames):
        start = index * hop
        signal[start:start + frame] += values
        weight[start:start + frame] += taper ** 2
    valid = weight > 1e-10
    signal[valid] /= weight[valid]
    start = frame // 2
    return signal[start:start + length]


# Lisse un profil ou un gain pour éviter les variations brutales et les artefacts.
# Paramètre :
# - values : tableau à une ou deux dimensions.
# Retour :
# - Le tableau lissé, avec la même forme que l’entrée.
def smooth(values):
    result = np.asarray(values, dtype=np.float64)
    if result.ndim == 1:
        if result.size < 5:
            return result.copy()
        padded = np.pad(result, (2, 2), mode="edge")
        return np.convolve(padded, np.ones(5) / 5, mode="valid")
    kernel = np.array([0.25, 0.5, 0.25])
    for axis in (0, 1):
        pad = [(0, 0), (0, 0)]
        pad[axis] = (1, 1)
        padded = np.pad(result, pad, mode="edge")
        if axis == 0:
            result = kernel[0] * padded[:-2] + kernel[1] * padded[1:-1] + kernel[2] * padded[2:]
        else:
            result = kernel[0] * padded[:, :-2] + kernel[1] * padded[:, 1:-1] + kernel[2] * padded[:, 2:]
    return result


# Estime le souffle ou le bruit de ventilateur depuis les trames les plus faibles.
# Paramètre :
# - magnitude : magnitudes de la STFT.
# Retour :
# - Un profil de bruit lissé, avec une valeur par fréquence.
def profile(magnitude):
    energy = np.mean(magnitude ** 2, axis=1)
    count = max(3, int(np.ceil(magnitude.shape[0] * 0.25)))
    quiet = np.argsort(energy)[:count]
    median = np.median(magnitude[quiet], axis=0)
    percentile = np.percentile(magnitude, 15, axis=0)
    estimate = np.maximum(median * 0.92, percentile * 0.88)
    return np.maximum(smooth(estimate), 1e-10)


# Estime la présence de voix dans chaque trame afin de la protéger pendant le nettoyage.
# Paramètres :
# - magnitude : magnitudes du signal bruité.
# - noise : profil spectral du bruit.
# Retour :
# - Un masque temporel compris entre 0 pour le silence et 1 pour la voix probable.
def voice(magnitude, noise):
    power = np.sum(magnitude ** 2, axis=1)
    floor = np.sum(noise ** 2)
    ratio = np.maximum(power - floor, 0.0) / max(floor, 1e-12)
    level = 10 * np.log10(np.maximum(ratio, 1e-8))
    mask = np.clip((level - 1.0) / 11.0, 0.0, 1.0)
    if mask.size >= 5:
        padded = np.pad(mask, (2, 2), mode="edge")
        mask = np.convolve(padded, np.array([0.1, 0.2, 0.4, 0.2, 0.1]), mode="valid")
    return np.clip(mask, 0.0, 1.0)


# Calcule le gain spectral de la méthode choisie en protégeant les zones de voix.
# Paramètres :
# - magnitude : magnitudes du signal bruité.
# - noise : profil spectral du bruit.
# - mask : probabilité de voix pour chaque trame.
# - method : modèle choisi, hybride, Wiener ou soustraction spectrale.
# Retour :
# - Une matrice de gains lissée comprise entre 0 et 1.
def gain(magnitude, noise, mask, method):
    power = magnitude ** 2
    floor = noise[None, :] ** 2
    wiener = np.maximum(power - floor, 0.0) / np.maximum(power, 1e-12)
    subtract = np.maximum(magnitude - 1.18 * noise[None, :], 0.0)
    subtract = subtract / np.maximum(magnitude, 1e-10)
    if method == "wiener":
        result = wiener
        base = 0.07
    elif method == "subtract":
        result = subtract
        base = 0.025
    else:
        result = np.sqrt(np.clip(wiener, 0.0, 1.0) * np.clip(subtract, 0.0, 1.0))
        result = result ** 1.12
        base = 0.04
    limit = base + mask[:, None] * (0.14 - base)
    result = np.maximum(np.clip(result, 0.0, 1.0), limit)
    return np.clip(smooth(result), 0.0, 1.0)


# Applique une seconde passe douce uniquement dans les silences pour retirer le souffle restant.
# Paramètres :
# - spectrum : spectre obtenu après la première passe.
# - mask : probabilité de voix pour chaque trame.
# Retour :
# - Le spectre après suppression douce du bruit résiduel dans les silences.
def polish(spectrum, mask):
    magnitude = np.abs(spectrum)
    noise = profile(magnitude)
    power = magnitude ** 2
    residual = np.maximum(power - noise[None, :] ** 2, 0.0)
    residual = residual / np.maximum(power, 1e-12)
    silence = 1.0 - mask[:, None]
    result = 1.0 - silence * 0.72 * (1.0 - np.clip(residual, 0.0, 1.0))
    return spectrum * np.clip(smooth(result), 0.03, 1.0)


# Calcule la valeur efficace d’un signal.
# Paramètre :
# - signal : échantillons audio normalisés.
# Retour :
# - La racine carrée de la moyenne des carrés.
def rms(signal):
    signal = np.asarray(signal, dtype=np.float64)
    return float(np.sqrt(np.mean(signal ** 2))) if signal.size else 0.0


# Calcule l’amplitude absolue maximale d’un signal.
# Paramètre :
# - signal : échantillons audio normalisés.
# Retour :
# - Le pic maximal du signal.
def peak(signal):
    signal = np.asarray(signal, dtype=np.float64)
    return float(np.max(np.abs(signal))) if signal.size else 0.0


# Restaure un niveau d’écoute proche de la source sans provoquer d’écrêtage.
# Paramètres :
# - source : signal original.
# - result : signal nettoyé.
# Retour :
# - Le signal nettoyé avec un niveau corrigé prudemment.
def level(source, result):
    before = np.percentile(np.abs(source), 95)
    after = np.percentile(np.abs(result), 95)
    scale = np.clip(before / max(after, 1e-12), 0.9, 1.18)
    result = result * scale
    maximum = peak(result)
    if maximum > 0.99:
        result = result * (0.99 / maximum)
    return result


# Nettoie un signal contenant principalement un souffle ou un bruit de ventilateur.
# Paramètres :
# - signal : échantillons mono normalisés.
# - rate : fréquence d’échantillonnage en hertz.
# - method : modèle choisi, hybride, Wiener ou soustraction spectrale.
# Retour :
# - Un dictionnaire contenant le résultat, les mesures et les visualisations.
def clean(signal, rate, method):
    signal = np.asarray(signal, dtype=np.float64).reshape(-1)
    frame = 2048 if rate >= 32000 else 1024
    hop = frame // 4
    spectrum = stft(signal, frame, hop)
    magnitude = np.abs(spectrum)
    noise = profile(magnitude)
    mask = voice(magnitude, noise)
    cleaned = spectrum * gain(magnitude, noise, mask, method)
    cleaned = polish(cleaned, mask)
    result = level(signal, istft(cleaned, frame, hop, signal.size))
    return {
        "signal": result,
        "metrics": summary(signal, result, rate),
        "waveform": {
            "source": waveform(signal),
            "result": waveform(result),
        },
        "spectrogram": {
            "source": spectrogram(magnitude),
            "result": spectrogram(np.abs(cleaned)),
        },
    }


# Résume les mesures principales avant et après nettoyage.
# Paramètres :
# - source : signal original.
# - result : signal nettoyé.
# - rate : fréquence d’échantillonnage en hertz.
# Retour :
# - Un dictionnaire prêt pour l’interface et l’historique.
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


# Réduit un signal à une suite de pics pour afficher sa forme d’onde.
# Paramètres :
# - signal : échantillons audio normalisés.
# - points : nombre maximal de pics.
# Retour :
# - Une liste de valeurs comprises entre 0 et 1.
def waveform(signal, points=240):
    signal = np.abs(np.asarray(signal, dtype=np.float64).reshape(-1))
    if signal.size == 0:
        return []
    edges = np.linspace(0, signal.size, min(points, signal.size) + 1).astype(int)
    values = []
    for index in range(len(edges) - 1):
        chunk = signal[edges[index]:max(edges[index] + 1, edges[index + 1])]
        values.append(round(float(np.max(chunk)), 4))
    return values


# Convertit des magnitudes STFT en spectrogramme normalisé pour l’interface.
# Paramètre :
# - magnitude : magnitudes de forme (trames, fréquences).
# Retour :
# - Une matrice de valeurs comprises entre 0 et 1.
def spectrogram(magnitude):
    values = np.log1p(np.maximum(magnitude, 0.0)).T
    rows = np.linspace(0, values.shape[0] - 1, min(96, values.shape[0])).astype(int)
    cols = np.linspace(0, values.shape[1] - 1, min(160, values.shape[1])).astype(int)
    values = values[rows][:, cols]
    low, high = np.percentile(values, [5, 99])
    values = np.clip((values - low) / max(high - low, 1e-12), 0.0, 1.0)
    return np.round(values[::-1], 3).tolist()


# Calcule le SNR lorsque le signal propre de référence est connu.
# Paramètres :
# - reference : signal propre de référence.
# - signal : signal bruité ou estimé.
# Retour :
# - Le rapport signal sur bruit en décibels.
def snr(reference, signal):
    reference = np.asarray(reference, dtype=np.float64)
    error = np.asarray(signal, dtype=np.float64)[:reference.size] - reference
    return float(10 * np.log10(np.mean(reference ** 2) / max(np.mean(error ** 2), 1e-12)))


# Crée une démonstration de voix synthétique avec souffle et ronronnement de ventilateur.
# Retour :
# - Un triplet contenant le signal propre, le signal bruité et la fréquence d’échantillonnage.
def demo():
    rate = 16000
    time = np.arange(rate * 4) / rate
    gate = ((time > 0.55) & (time < 1.65)) | ((time > 2.05) & (time < 3.45))
    envelope = np.convolve(gate.astype(np.float64), np.ones(801) / 801, mode="same")
    envelope = np.clip(envelope * 1.35, 0.0, 1.0)
    pitch = 145 + 28 * np.sin(2 * np.pi * 0.7 * time)
    phase = 2 * np.pi * np.cumsum(pitch) / rate
    reference = envelope * (0.42 * np.sin(phase) + 0.20 * np.sin(2 * phase) + 0.09 * np.sin(3 * phase))
    rng = np.random.default_rng(42)
    raw = rng.standard_normal(time.size)
    fan = np.convolve(raw, np.ones(13) / 13, mode="same")
    fan = fan / np.std(fan) * 0.075
    hum = 0.018 * np.sin(2 * np.pi * 100 * time) + 0.010 * np.sin(2 * np.pi * 200 * time)
    source = reference + fan + hum
    scale = 0.9 / np.max(np.abs(source))
    return reference * scale, source * scale, rate


# Décode un fichier WAV PCM en signal mono normalisé.
# Paramètre :
# - data : contenu binaire du fichier WAV.
# Retour :
# - Les échantillons normalisés et la fréquence d’échantillonnage.
def decode(data):
    with wave.open(io.BytesIO(data), "rb") as source:
        channels = source.getnchannels()
        width = source.getsampwidth()
        rate = source.getframerate()
        frames = source.readframes(source.getnframes())
        if source.getcomptype() != "NONE":
            raise ValueError("Seuls les fichiers WAV PCM sont acceptés.")
    if width == 1:
        signal = (np.frombuffer(frames, dtype=np.uint8).astype(np.float64) - 128) / 128
    elif width == 2:
        signal = np.frombuffer(frames, dtype="<i2").astype(np.float64) / 32768
    elif width == 3:
        raw = np.frombuffer(frames, dtype=np.uint8).reshape(-1, 3).astype(np.int32)
        values = raw[:, 0] | (raw[:, 1] << 8) | (raw[:, 2] << 16)
        values = np.where(values >= 8388608, values - 16777216, values)
        signal = values.astype(np.float64) / 8388608
    elif width == 4:
        signal = np.frombuffer(frames, dtype="<i4").astype(np.float64) / 2147483648
    else:
        raise ValueError("Profondeur WAV non prise en charge.")
    if channels > 1:
        signal = signal.reshape(-1, channels).mean(axis=1)
    return np.clip(signal, -1.0, 1.0), int(rate)


# Encode un signal mono normalisé en fichier WAV PCM 16 bits.
# Paramètres :
# - signal : échantillons audio normalisés.
# - rate : fréquence d’échantillonnage en hertz.
# Retour :
# - Le contenu binaire du fichier WAV.
def encode(signal, rate):
    values = np.clip(np.asarray(signal, dtype=np.float64), -1.0, 1.0)
    frames = np.round(values * 32767).astype("<i2").tobytes()
    output = io.BytesIO()
    with wave.open(output, "wb") as target:
        target.setnchannels(1)
        target.setsampwidth(2)
        target.setframerate(int(rate))
        target.writeframes(frames)
    return output.getvalue()
