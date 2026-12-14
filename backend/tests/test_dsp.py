import numpy as np

from app.audio import wav
from app.dsp import metrics
from app.dsp.stft import istft, stft
from app.services import demo, processor


# Vérifie que la STFT suivie de l’ISTFT reconstruit le signal sans perte significative.
def test_roundtrip():
    time = np.arange(16000) / 16000
    signal = 0.4 * np.sin(2 * np.pi * 440 * time)
    spectrum = stft(signal, 1024, 256)
    result = istft(spectrum, 1024, 256, signal.size)
    assert result.shape == signal.shape
    assert np.max(np.abs(result - signal)) < 1e-10


# Vérifie que les deux méthodes améliorent le SNR du signal synthétique de démonstration.
def test_methods():
    clean, source, rate = demo.create()
    before = metrics.snr(clean, source)
    for method in ("subtract", "wiener"):
        data = processor.process(source, rate, method, 0.85, 1024, "auto")
        assert metrics.snr(clean, data["signal"]) > before + 2


# Vérifie que l’encodage puis le décodage WAV conservent le signal et sa fréquence.
def test_wav():
    signal = np.linspace(-0.8, 0.8, 8000)
    decoded, rate = wav.decode(wav.encode(signal, 16000))
    assert rate == 16000
    assert decoded.shape == signal.shape
    assert np.max(np.abs(decoded - signal)) < 0.0001
