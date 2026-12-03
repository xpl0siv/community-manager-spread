"""Sustituto mínimo de la biblioteca edge_tts para pruebas (sin red). Imita el formato real de stream()."""
import os


class Communicate:
    def __init__(self, text, voice="x", *, boundary="SentenceBoundary", **kwargs):
        if os.environ.get("FAKE_EDGE_TTS_OLD") == "1" and boundary == "WordBoundary":
            raise TypeError("boundary no soportado")
        self.text, self.boundary = text, boundary

    async def stream(self):
        yield {"type": "audio", "data": b"ID3FAKE"}
        t = 0.0
        for w in self.text.split():
            yield {"type": "WordBoundary", "offset": int(t * 1e7), "duration": int(0.3 * 1e7), "text": w.strip(".,")}
            t += 0.35
