#!/usr/bin/env python3
"""Genera audio con Edge TTS y los tiempos de cada palabra (WordBoundary).

La CLI `edge-tts` solo escribe subtítulos por frase; la biblioteca permite boundary="WordBoundary".
Códigos de salida: 2 = edge_tts no instalado, 3 = versión sin soporte de WordBoundary.
"""
import argparse
import asyncio
import json
import sys


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", required=True)
    ap.add_argument("--voice", required=True)
    ap.add_argument("--rate", default="+0%")
    ap.add_argument("--pitch", default="+0Hz")
    ap.add_argument("--write-media", required=True)
    ap.add_argument("--write-words", required=True)
    a = ap.parse_args()
    try:
        import edge_tts
    except ImportError:
        sys.exit(2)
    with open(a.file, encoding="utf-8") as f:
        text = f.read()
    try:
        comm = edge_tts.Communicate(text, a.voice, rate=a.rate, pitch=a.pitch, boundary="WordBoundary")
    except TypeError:
        sys.exit(3)

    async def run() -> None:
        words = []
        with open(a.write_media, "wb") as out:
            async for ch in comm.stream():
                kind = ch.get("type")
                if kind == "audio":
                    out.write(ch["data"])
                elif kind == "WordBoundary":
                    start = ch["offset"] / 10_000_000  # ticks de 100 ns
                    words.append({"start": start, "end": start + ch["duration"] / 10_000_000, "text": ch["text"]})
        with open(a.write_words, "w", encoding="utf-8") as f:
            json.dump(words, f, ensure_ascii=False)

    asyncio.run(run())


if __name__ == "__main__":
    main()
