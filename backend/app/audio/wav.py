import io
import wave

import numpy as np


# Décode un fichier WAV PCM et le convertit en signal mono normalisé.
# Paramètre :
# - data : contenu binaire complet du fichier WAV.
# Retour :
# - Un couple contenant les échantillons normalisés et la fréquence d’échantillonnage.
def decode(data):
    with wave.open(io.BytesIO(data), "rb") as source:
        channels = source.getnchannels()
        width = source.getsampwidth()
        rate = source.getframerate()
        frames = source.readframes(source.getnframes())
        if source.getcomptype() != "NONE":
            raise ValueError("Seuls les fichiers WAV PCM non compressés sont acceptés.")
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
        raise ValueError("La profondeur d’échantillon WAV n’est pas prise en charge.")
    if channels > 1:
        signal = signal.reshape(-1, channels).mean(axis=1)
    return np.clip(signal, -1.0, 1.0), int(rate)


# Encode un signal mono normalisé dans un fichier WAV PCM 16 bits.
# Paramètres :
# - signal : échantillons audio normalisés.
# - rate : fréquence d’échantillonnage en hertz.
# Retour :
# - Le contenu binaire du fichier WAV prêt à être téléchargé ou lu.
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
