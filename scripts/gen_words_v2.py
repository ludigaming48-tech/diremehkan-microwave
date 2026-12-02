#!/usr/bin/env python3
"""Regenerasi src/videos/microwave/words.ts dari ../audio/words.json (VO v2).

Metode Slinky/Big Ben: timing Whisper dipertahankan apa adanya; teks tampil =
naskah kanonik persis (HURUF BESAR, tanpa tanda baca; angka dieja -> digit
per AUDIO-README.md: 'dua ratus'->'200' (gabung 2 entri), 'sepuluh'->'10').
Tanda hubung dalam kata dipertahankan (D-DAY, preseden v1 CAWAN-CAWAN),
apostrof dipertahankan (MARY'S, preseden v1).

Verifikasi: jumlah entri == token naskah - 1 (gabung dua+ratus); monotonik;
entri terakhir e ~= durasi mix; '1928' + '200' + '10' + 'PENICILLIUM' ada.
"""
import json, re, sys, os

_PROJ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.path.join(_PROJ, "..", "audio", "words.json")
SCRIPT = os.path.join(_PROJ, "..", "..", "research", "01-microwave", "script-v2.txt")
OUT = os.path.join(_PROJ, "src", "videos", "microwave", "words.ts")

def disp(w: str) -> str:
    # buang tanda baca di ujung saja; pertahankan - dan ' di dalam kata
    w = w.strip(".,?!;:\"“”‘’()[]")
    return w.upper()

def main():
    words = json.load(open(BASE, encoding="utf-8"))
    script = open(SCRIPT, encoding="utf-8").read()
    tokens = script.split()
    assert len(words) == len(tokens) == 165, (len(words), len(tokens))

    entries = []
    i = 0
    while i < len(words):
        w = words[i]
        if w["w"].strip(".,?!").lower() == "dua" and i + 1 < len(words) \
                and words[i + 1]["w"].strip(".,?!").lower() == "ratus":
            entries.append({"s": w["start"], "e": words[i + 1]["end"], "d": "200"})
            i += 2
            continue
        d = disp(w["w"])
        if d == "SEPULUH":
            d = "10"
        entries.append({"s": w["start"], "e": w["end"], "d": d})
        i += 1

    # --- verifikasi ---
    assert len(entries) == 164, len(entries)
    for a, b in zip(entries, entries[1:]):
        assert a["e"] <= b["s"] + 1e-9 and a["s"] < b["s"], (a, b)
    assert abs(entries[-1]["e"] - 60.18) < 1e-9, entries[-1]
    ds = [e["d"] for e in entries]
    for need in ("1928", "200", "10", "PENICILLIUM", "D-DAY", "MARY'S"):
        assert need in ds, need
    # teks tampil (200 dibuka lagi jadi DUA+RATUS, 10 jadi SEPULUH) == token naskah
    expanded = []
    for d in ds:
        if d == "200":
            expanded += ["DUA", "RATUS"]
        elif d == "10":
            expanded.append("SEPULUH")
        else:
            expanded.append(d)
    expect = [disp(t) for t in tokens]
    assert expanded == expect, [(a, b) for a, b in zip(expanded, expect) if a != b]

    body = ", ".join(
        '{"s": %s, "e": %s, "d": "%s"}' % (e["s"], e["e"], e["d"]) for e in entries)
    out = (
        "// Kinetic words for MicrowaveShort: timing from audio/words.json (VO v2, Edge TTS\n"
        "// id-ID-ArdiNeural, faster-whisper SMALL, id), text = script-v2.txt kanonik (165 kata).\n"
        "// Whisper small menulis nama asing/respell secara fonetis (penisilium, flory, lisol);\n"
        "// words.json sudah dipetakan kembali ke kata kanonik (make_words.py) — di sini timing\n"
        "// dipertahankan apa adanya, teks tampil HURUF BESAR tanpa tanda baca; angka dieja -> digit\n"
        "// per AUDIO-README ('dua ratus' -> '200' gabung 2 entri, 'sepuluh' -> '10').\n"
        "// 164 entri (165 token - 1 gabungan). Kata terakhir berakhir 60.18 dtk (mix 60.366 dtk).\n"
        "// The year word displays as the big \"1928\" year card (pattern Kentang: \"1780\" card).\n"
        "export const WORDS: {s:number;e:number;d:string}[] = [%s];\n"
        "export const wordAt = (t: number): string | null => { for (const w of WORDS) if (t >= w.s - 0.03 && t < w.e + 0.12) return w.d; return null; };\n"
        % body)
    open(OUT, "w", encoding="utf-8").write(out)
    print(f"OK: {len(entries)} entries -> {OUT}; last e={entries[-1]['e']}; "
          f"first={entries[0]['d']} Penicillium={[e for e in entries if e['d']=='PENICILLIUM']} "
          f"200={[e for e in entries if e['d']=='200']}")

if __name__ == "__main__":
    main()
