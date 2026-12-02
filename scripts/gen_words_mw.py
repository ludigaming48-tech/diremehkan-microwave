#!/usr/bin/env python3
"""Regenerasi src/videos/microwave/words.ts dari ../audio/words.json (VO v2).

Metode Slinky/Big Ben/Penisilin: timing Whisper dipertahankan apa adanya; teks tampil =
naskah kanonik persis (HURUF BESAR, tanpa tanda baca; angka dieja -> digit per AUDIO-README).
Gabung microwave (5 merge):
  'seribu sembilan ratus empat puluh lima' (6 token) -> '1945'
  'delapan' -> '8'; 'dua' -> '2' (2x); 'tiga ratus empat puluh' (4 token) -> '340'
  'lima ribu' (2 token) -> '5000'
Total entri: 173 - 5 - 3 - 1 = 164.
"""
import json, os

_PROJ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.path.join(_PROJ, "..", "audio", "words.json")
SCRIPT = os.path.join(_PROJ, "..", "script-v2-vo.txt")
OUT = os.path.join(_PROJ, "src", "videos", "microwave", "words.ts")

def disp(w: str) -> str:
    w = w.strip(".,?!;:\"“”‘’()[]")
    return w.upper()

def main():
    words = json.load(open(BASE, encoding="utf-8"))
    script = open(SCRIPT, encoding="utf-8").read()
    tokens = script.split()
    assert len(words) == len(tokens) == 173, (len(words), len(tokens))

    entries = []
    i = 0
    while i < len(words):
        seq = [w["w"].strip(".,?!").lower() for w in words[i:i+6]]
        if seq[:6] == ["seribu", "sembilan", "ratus", "empat", "puluh", "lima"]:
            entries.append({"s": words[i]["start"], "e": words[i+5]["end"], "d": "1945", "n": 6})
            i += 6
            continue
        if seq[:4] == ["tiga", "ratus", "empat", "puluh"]:
            entries.append({"s": words[i]["start"], "e": words[i+3]["end"], "d": "340", "n": 4})
            i += 4
            continue
        if seq[:2] == ["lima", "ribu"]:
            entries.append({"s": words[i]["start"], "e": words[i+1]["end"], "d": "5000", "n": 2})
            i += 2
            continue
        d = disp(words[i]["w"])
        if d == "DELAPAN":
            d = "8"
        elif d == "DUA":
            d = "2"
        entries.append({"s": words[i]["start"], "e": words[i]["end"], "d": d, "n": 1})
        i += 1

    # --- verifikasi ---
    assert len(entries) == 164, len(entries)
    for a, b in zip(entries, entries[1:]):
        assert a["e"] <= b["s"] + 1e-9 and a["s"] < b["s"], (a, b)
    assert abs(entries[-1]["e"] - 63.50) < 1e-9, entries[-1]
    ds = [e["d"] for e in entries]
    for need in ("1945", "8", "OKTOBER", "2", "340", "5000", "RADARANGE", "PERCY", "SPENCER", "MAGNETRON", "POPCORN", "DUNIA"):
        assert need in ds, need
    expanded = []
    for e in entries:
        d, n = e["d"], e["n"]
        if d == "1945" and n == 6:
            expanded += ["SERIBU", "SEMBILAN", "RATUS", "EMPAT", "PULUH", "LIMA"]
        elif d == "8":
            expanded.append("DELAPAN")
        elif d == "2":
            expanded.append("DUA")
        elif d == "340":
            expanded += ["TIGA", "RATUS", "EMPAT", "PULUH"]
        elif d == "5000":
            expanded += ["LIMA", "RIBU"]
        else:
            expanded.append(d)
    expect = [disp(t) for t in tokens]
    assert expanded == expect, [(a, b) for a, b in zip(expanded, expect) if a != b]

    body = ", ".join(
        '{"s": %s, "e": %s, "d": "%s"}' % (e["s"], e["e"], e["d"]) for e in entries)
    out = (
        "// Kinetic words for MicrowaveShort: timing from audio/words.json (VO v2, Edge TTS\n"
        "// id-ID-ArdiNeural, faster-whisper SMALL, id), text = script-v2-vo.txt kanonik (173 kata).\n"
        "// words.json sudah kanonik (make_words_mw.py) — di sini timing dipertahankan apa adanya,\n"
        "// teks tampil HURUF BESAR tanpa tanda baca; angka dieja -> digit per AUDIO-README\n"
        "// ('seribu sembilan ratus empat puluh lima' -> '1945', 'tiga ratus empat puluh' -> '340',\n"
        "// 'lima ribu' -> '5000', 'delapan' -> '8', 'dua' -> '2').\n"
        "// 164 entri (173 token - 9 gabungan). Kata terakhir berakhir 63.50 dtk (mix 63.61 dtk).\n"
        "// The year word displays as the big \"1945\" year card (pattern Kentang: \"1780\" card);\n"
        "// \"5000\" (harga Radarange) juga kartu besar — lihat Bridge.tsx.\n"
        "export const WORDS: {s:number;e:number;d:string}[] = [%s];\n"
        "export const wordAt = (t: number): string | null => { for (const w of WORDS) if (t >= w.s - 0.03 && t < w.e + 0.12) return w.d; return null; };\n"
        % body)
    open(OUT, "w", encoding="utf-8").write(out)
    print(f"OK: {len(entries)} entries -> {OUT}; last e={entries[-1]['e']}; "
          f"1945={[e for e in entries if e['d']=='1945']} 340={[e for e in entries if e['d']=='340']} "
          f"5000={[e for e in entries if e['d']=='5000']}")

if __name__ == "__main__":
    main()
