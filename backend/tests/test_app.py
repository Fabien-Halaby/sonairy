import os
import re
import tempfile
from pathlib import Path

os.environ["SONAIRY_DATA"] = tempfile.mkdtemp(prefix="sonairy-test-")

import numpy as np
from fastapi.testclient import TestClient

import dsp
import main

client = TestClient(main.app)


# Vérifie que la STFT suivie de l’ISTFT reconstruit le signal sans perte significative.
def test_roundtrip():
    time = np.arange(16000) / 16000
    signal = 0.4 * np.sin(2 * np.pi * 440 * time)
    result = dsp.istft(dsp.stft(signal, 1024, 256), 1024, 256, signal.size)
    assert np.max(np.abs(result - signal)) < 1e-10


# Vérifie que les trois modèles améliorent nettement le SNR de la démo ventilateur.
def test_methods():
    reference, source, rate = dsp.demo()
    before = dsp.snr(reference, source)
    for method in ("hybrid", "wiener", "subtract"):
        data = dsp.clean(source, rate, method)
        assert dsp.snr(reference, data["signal"]) > before + 3


# Vérifie le nettoyage, l’ajout à l’historique, le rechargement et la suppression.
def test_history():
    reference, source, rate = dsp.demo()
    files = {"file": ("source.wav", dsp.encode(source, rate), "audio/wav")}
    response = client.post(
        "/api/clean",
        files=files,
        data={"title": "Test ventilateur", "method": "hybrid"},
    )
    assert response.status_code == 200
    item = response.json()
    assert item["title"] == "Test ventilateur"
    assert item["resultUrl"].endswith("/result")
    history = client.get("/api/history").json()
    assert history[0]["id"] == item["id"]
    detail = client.get(f"/api/history/{item['id']}").json()
    assert detail["waveform"]["result"]
    assert detail["spectrogram"]["result"]
    audio = client.get(item["resultUrl"])
    assert audio.status_code == 200
    exported = client.get(f"/api/audio/{item['id']}/export")
    assert exported.status_code == 200
    assert exported.headers["content-type"].startswith("audio/mpeg")
    assert len(exported.content) > 1000
    deleted = client.delete(f"/api/history/{item['id']}")
    assert deleted.status_code == 200
    assert client.get(f"/api/history/{item['id']}").status_code == 404


# Vérifie que la démonstration renvoie un SNR amélioré et entre dans l’historique.
def test_demo():
    response = client.post("/api/demo", data={"method": "hybrid"})
    assert response.status_code == 200
    item = response.json()
    assert item["metrics"]["afterSnr"] > item["metrics"]["beforeSnr"] + 3
    assert client.get("/api/history").json()[0]["id"] == item["id"]


# Vérifie que le JavaScript ne contient pas deux fonctions portant le même nom.
def test_frontend():
    path = Path(__file__).resolve().parents[2] / "frontend" / "app.js"
    text = path.read_text()
    names = re.findall(r"^(?:async )?function ([A-Za-z]+)", text, re.M)
    assert len(names) == len(set(names))
    assert "if (state.icon !== playing)" in text
    assert "Math.floor(view.width / 5)" in text
