import base64
from typing import Literal

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from app.api.schemas import Result
from app.audio import wav
from app.services import demo, processor

router = APIRouter(prefix="/api", tags=["audio"])
Method = Literal["subtract", "wiener"]
Profile = Literal["auto", "start"]


# Vérifie que la taille de trame demandée appartient aux valeurs prises en charge.
# Paramètre :
# - frame : taille de trame transmise par le front-end.
# Retour :
# - La taille validée, ou une erreur HTTP 422 si elle est invalide.
def validate(frame):
    if frame not in (512, 1024, 2048):
        raise HTTPException(status_code=422, detail="La taille de trame doit valoir 512, 1024 ou 2048.")
    return frame


# Convertit le résultat interne du traitement en réponse JSON pour le navigateur.
# Paramètres :
# - data : résultat produit par le service de traitement.
# - rate : fréquence d’échantillonnage du signal.
# - method : méthode utilisée pour calculer le gain.
# - strength : intensité de réduction utilisée.
# - frame : taille de trame utilisée.
# - profile : stratégie d’estimation du bruit utilisée.
# Retour :
# - Un dictionnaire contenant l’audio encodé, les mesures et les visualisations.
def payload(data, rate, method, strength, frame, profile):
    result = {
        "audio": base64.b64encode(wav.encode(data["signal"], rate)).decode("ascii"),
        "metrics": data["metrics"],
        "waveform": data["waveform"],
        "spectrogram": data["spectrogram"],
        "method": method,
        "strength": strength,
        "frame": frame,
        "profile": profile,
    }
    if "source" in data:
        result["source"] = base64.b64encode(wav.encode(data["source"], rate)).decode("ascii")
    return result


# Indique si le service backend est disponible.
# Retour :
# - Un statut simple utilisé par les vérifications de fonctionnement.
@router.get("/health")
def health():
    return {"status": "ok"}


# Reçoit un fichier WAV, applique la réduction de bruit et renvoie le résultat complet.
# Paramètres :
# - file : fichier WAV PCM envoyé par le navigateur.
# - method : méthode de calcul du gain.
# - strength : intensité de réduction comprise entre 0 et 1.
# - frame : taille des trames STFT.
# - profile : stratégie d’estimation du bruit.
# Retour :
# - L’audio nettoyé encodé en base64, accompagné des mesures et visualisations.
@router.post("/process", response_model=Result)
async def process(
    file: UploadFile = File(...),
    method: Method = Form("wiener"),
    strength: float = Form(0.85, ge=0.0, le=1.0),
    frame: int = Form(1024),
    profile: Profile = Form("auto"),
):
    data = await file.read()
    if len(data) > 25 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Le fichier dépasse la limite de 25 Mo.")
    try:
        signal, rate = wav.decode(data)
    except Exception as error:
        raise HTTPException(status_code=422, detail="Le fichier WAV est illisible ou non pris en charge.") from error
    if signal.size == 0 or signal.size / rate > 300:
        raise HTTPException(status_code=422, detail="La durée doit être comprise entre 0 et 5 minutes.")
    result = processor.process(signal, rate, method, strength, validate(frame), profile)
    return payload(result, rate, method, strength, frame, profile)


# Génère et traite le signal synthétique de démonstration avec les réglages demandés.
# Paramètres :
# - method : méthode de calcul du gain.
# - strength : intensité de réduction comprise entre 0 et 1.
# - frame : taille des trames STFT.
# - profile : stratégie d’estimation du bruit.
# Retour :
# - Les audios source et nettoyé, accompagnés des SNR et des visualisations.
@router.post("/demo", response_model=Result)
def sample(
    method: Method = Form("wiener"),
    strength: float = Form(0.85, ge=0.0, le=1.0),
    frame: int = Form(1024),
    profile: Profile = Form("auto"),
):
    result = demo.run(method, strength, validate(frame), profile)
    return payload(result, result["rate"], method, strength, frame, profile)
