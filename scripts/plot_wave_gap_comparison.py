"""Compare a prior NaN-gap frequency with reference waveform captures."""

import csv
import re
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np


DATA_DIR = Path(__file__).resolve().parents[1] / "App" / "data" / "Bode Plot Tools Result"
CAPTURES = [
    ("20,000 Hz", "wave_20000Hz_20261125_155220.csv"),
    ("33,620 Hz", "wave_33620Hz_20261125_163451.csv"),
    ("33,690 Hz", "wave_33690Hz_20261125_162937.csv"),
]
OUTPUT = DATA_DIR / "wave_20000_33620_33690_comparison.png"


def load(filename):
    lines = (DATA_DIR / filename).read_text(encoding="utf-8-sig").splitlines()
    header = "\n".join(line for line in lines if line.startswith("#"))
    rows = list(csv.DictReader(line for line in lines if not line.startswith("#")))
    phase = np.array([float(row["phase_deg"]) for row in rows])
    a = np.array([float(row["node_A_V"]) for row in rows])
    b = np.array([float(row["node_B_V"]) for row in rows])
    reported_vpp = float(re.search(r"Vpp_B_V = ([\d.]+)", header).group(1))
    z = float(re.search(r"Zmag_ohm = ([\d.]+)", header).group(1))
    theta = np.deg2rad(phase)
    basis = np.column_stack((np.ones_like(theta), np.sin(theta), np.cos(theta)))
    dc, s, c = np.linalg.lstsq(basis, b, rcond=None)[0]
    fundamental = s * np.sin(theta) + c * np.cos(theta)
    return phase, a - a.mean(), b - dc, fundamental, reported_vpp, z


data = [load(filename) for _, filename in CAPTURES]
fig, axes = plt.subplots(2, 3, figsize=(17.5, 8.4), sharex="col",
                         gridspec_kw={"height_ratios": [1.1, 1]})

for col, ((label, _), (phase, a, b, fundamental, vpp, z)) in enumerate(zip(CAPTURES, data)):
    x = np.concatenate((phase, phase + 360))
    a2, b2, f2 = (np.tile(values, 2) for values in (a, b, fundamental))

    top = axes[0, col]
    top.plot(x, a2, color="#2474A6", lw=1.6, label="Node A")
    top.plot(x, b2, color="#D1495B", lw=1.9, label="Node B")
    top.set_title(f"{label}\nNode B fundamental: {vpp * 1000:.1f} mVpp",
                  fontsize=11, fontweight="bold")
    top.set_ylim(-1.65, 1.65)
    if col == 0:
        top.set_ylabel("AC voltage (V)")
        top.legend(loc="upper right", fontsize=9)

    bottom = axes[1, col]
    bottom.plot(x, b2 * 1000, color="#D1495B", lw=1.7, label="Node B waveform")
    bottom.plot(x, f2 * 1000, color="#263D5A", lw=1.45, ls="--", label="Fundamental fit")
    bottom.axhline(0, color="#666666", lw=0.7)
    bottom.set_ylim(-650, 650) if col == 0 else bottom.set_ylim(-125, 125)
    bottom.set_title(f"Node B detail · capture |Z| = {z:.1f} Ω", fontsize=10)
    bottom.set_xlabel("Phase (degrees)")
    if col == 0:
        bottom.set_ylabel("Node B AC (mV)")
        bottom.legend(loc="upper right", fontsize=9)

    for ax in (top, bottom):
        ax.set_xlim(0, 720)
        ax.set_xticks([0, 180, 360, 540, 720])
        ax.grid(True, color="#B2BEC8", alpha=0.4, lw=0.65)

fig.suptitle("Waveforms at 20 kHz and around the previous sweep gap", fontsize=17,
             fontweight="bold", y=0.985)
fig.text(0.5, 0.925,
         "The earlier sweep recorded NaN at 33,620 Hz; the later waveform capture produced a valid reading.",
         ha="center", fontsize=10, color="#394650")
fig.text(0.5, 0.015,
         "Top panels use the same voltage scale. Lower Node B panels use separate zoomed scales. One cycle is repeated for display.",
         ha="center", fontsize=9, color="#59636D")
fig.tight_layout(rect=(0.025, 0.04, 0.995, 0.895), w_pad=2)
fig.savefig(OUTPUT, dpi=180, facecolor="white")
print(OUTPUT)
print("Node B reported fundamental Vpp:", [(label, round(item[4], 5)) for (label, _), item in zip(CAPTURES, data)])
