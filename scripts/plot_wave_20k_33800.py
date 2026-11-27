"""Compare the captured 20 kHz waveform with 33.8 or 33.69 kHz."""

import csv
import re
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np


DATA_DIR = Path(__file__).resolve().parents[1] / "App" / "data" / "Bode Plot Tools Result"
SECOND = sys.argv[1] if len(sys.argv) > 1 else "33800"
SECOND_CAPTURES = {
    "33800": ("33.8 kHz", "wave_33800Hz_20261125_162424.csv"),
    "33690": ("33.69 kHz", "wave_33690Hz_20261125_162937.csv"),
}
if SECOND not in SECOND_CAPTURES:
    raise SystemExit("Choose 33800 or 33690 Hz")
second_label, second_filename = SECOND_CAPTURES[SECOND]
CAPTURES = [
    ("20.0 kHz", DATA_DIR / "wave_20000Hz_20261125_155220.csv"),
    (second_label, DATA_DIR / second_filename),
]
OUTPUT = DATA_DIR / f"wave_20kHz_vs_{SECOND}Hz.png"


def read_capture(path):
    lines = path.read_text(encoding="utf-8-sig").splitlines()
    header = "\n".join(line for line in lines if line.startswith("#"))
    rows = list(csv.DictReader(line for line in lines if not line.startswith("#")))
    phase = np.array([float(row["phase_deg"]) for row in rows])
    node_a = np.array([float(row["node_A_V"]) for row in rows])
    node_b = np.array([float(row["node_B_V"]) for row in rows])
    match = re.search(r"Vpp_A_V = ([\d.]+); Vpp_B_V = ([\d.]+)", header)
    if not match:
        raise ValueError("Fundamental Vpp metadata missing in " + str(path))
    return phase, node_a, node_b, float(match.group(1)), float(match.group(2))


fig, axes = plt.subplots(2, 2, figsize=(14, 8.4), sharex="col",
                         gridspec_kw={"height_ratios": [1.1, 1]})
data = [read_capture(path) for _, path in CAPTURES]
ratio = data[0][4] / data[1][4]

for col, ((label, _), (phase, node_a, node_b, vpp_a, vpp_b)) in enumerate(zip(CAPTURES, data)):
    # Phase bins are averages of one cycle; repeat only to aid visual comparison.
    x = np.concatenate((phase, phase + 360))
    a = np.tile(node_a - node_a.mean(), 2)
    b = np.tile(node_b - node_b.mean(), 2)

    ax = axes[0, col]
    ax.plot(x, a, color="#2474A6", lw=1.7, label="Node A")
    ax.plot(x, b, color="#D1495B", lw=1.9, label="Node B")
    ax.set_title(f"{label}   Node A: {vpp_a:.3f} Vpp   Node B: {vpp_b:.4f} Vpp",
                 fontsize=12, fontweight="bold")
    ax.set_ylim(-1.65, 1.65)
    ax.set_ylabel("AC voltage (V)" if col == 0 else "")
    ax.legend(loc="upper right", frameon=True, fontsize=9)

    zoom = axes[1, col]
    zoom.plot(x, b * 1000, color="#D1495B", lw=1.75, label="Node B, DC removed")
    zoom.axhline(0, color="#666666", lw=0.75)
    zoom.set_title("Node B detail", fontsize=11)
    zoom.set_ylabel("Node B AC (mV)" if col == 0 else "")
    zoom.set_xlabel("Phase (degrees, two displayed cycles)")
    zoom.set_ylim(-650, 650) if col == 0 else zoom.set_ylim(-115, 115)
    zoom.text(0.02, 0.92, "Zoomed vertical scale" if col == 1 else "Vertical scale differs by column",
              transform=zoom.transAxes, va="top", fontsize=9, color="#59636D")

    for current in (ax, zoom):
        current.set_xlim(0, 720)
        current.set_xticks([0, 90, 180, 270, 360, 450, 540, 630, 720])
        current.grid(True, color="#B2BEC8", alpha=0.4, lw=0.65)

fig.suptitle("Measured waveform comparison", fontsize=17, fontweight="bold", y=0.98)
fig.text(0.5, 0.935, f"Node B fundamental at {second_label} is {ratio:.1f}× smaller than at 20 kHz",
         ha="center", fontsize=11, color="#394650")
fig.text(0.5, 0.015,
         "Waveforms are phase-bin averages. Reported Vpp values are fundamental amplitudes, not raw peak-to-peak ranges.",
         ha="center", fontsize=9, color="#59636D")
fig.tight_layout(rect=(0.035, 0.038, 0.99, 0.92), h_pad=2.2)
fig.savefig(OUTPUT, dpi=180, facecolor="white")
print(OUTPUT)
print(f"Node B fundamental Vpp: {data[0][4]:.5f} V vs {data[1][4]:.5f} V; ratio={ratio:.2f}x")
