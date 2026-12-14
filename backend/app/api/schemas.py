from typing import Optional

from pydantic import BaseModel


# Décrit les mesures audio renvoyées au front-end après un traitement.
class Metrics(BaseModel):
    duration: float
    rate: int
    before: float
    after: float
    peak: float
    change: float
    beforeSnr: Optional[float] = None
    afterSnr: Optional[float] = None


# Décrit une paire de séries permettant de comparer la source et le résultat.
class Pair(BaseModel):
    source: list[float]
    result: list[float]


# Décrit les spectrogrammes normalisés de la source et du résultat.
class Spectra(BaseModel):
    source: list[list[float]]
    result: list[list[float]]


# Décrit la réponse complète d’un traitement audio.
class Result(BaseModel):
    audio: str
    source: Optional[str] = None
    metrics: Metrics
    waveform: Pair
    spectrogram: Spectra
    method: str
    strength: float
    frame: int
    profile: str
