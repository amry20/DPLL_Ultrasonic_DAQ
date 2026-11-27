"""Plot a single waveform capture with a detailed Node B view."""

import csv
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np


DATA_DIR = Path(__file__).resolve().parents[1] / "App" / "data" / "Bode Plot Tools Result"
SOURCE = DATA_DIR / "wave_33690Hz_20261125_162937.csv"
OUTPUT = DATA_DIR / "wave_33690Hz_20261125_162937_plot.png"

with SOURCE.open(encoding="utf-8-sig", newline="") as handle:
    rows = list(csv.DictReader(line for line in handle if not line.startswith("#")))

phase = np.array([float(row["phase_deg"]) for row in rows])
node_a = np.array([float(row["node_A_V"]) for row in rows])
node_b = np.array([float(row["node_B_V"]) for row in rows])

theta = np.deg2rad(phase)
basis = np.column_stack((np.ones_like(theta), np.sin(theta), np.cos(theta)))
offset, sin_coef, cos_coef = np.linalg.lstsq(basis, node_b, rcond=None)[0]
fundamental = sin_coef * np.sin(theta) + cos_coef * np.cos(theta)
fundamental_vpp = 2 * np.hypot(sin_coef, cos_coef)

x = np.concatenate((phase, phase + 360))
a_ac = np.tile(node_a - node_a.mean(), 2)
b_ac = np.tile(node_b - offset, 2)
b_fund = np.tile(fundamental, 2)

fig, (ax_all, ax_b) = plt.subplots(2, 1, figsize=(12, 8), sharex=True,
                                  gridspec_kw={"height_ratios": [1.1, 1]})
ax_all.plot(x, a_ac, color="#2474A6", lw=1.8, label="Node A (DC removed)")
ax_all.plot(x, b_ac, color="#D1495B", lw=2, label="Node B (DC removed)")
ax_all.set_ylim(-1.65, 1.65)
ax_all.set_ylabel("AC voltage (V)")
ax_all.legend(loc="upper right", frameon=True)

ax_b.plot(x, b_ac * 1000, color="#D1495B", lw=1.8, label="Node B waveform")
ax_b.plot(x, b_fund * 1000, color="#263D5A", lw=1.6, ls="--",
          label=f"Fundamental fit ({fundamental_vpp * 1000:.1f} mVpp)")
ax_b.axhline(0, color="#666666", lw=0.7)
ax_b.set_ylabel("Node B AC (mV)")
ax_b.set_xlabel("Phase (degrees, two displayed cycles)")
ax_b.legend(loc="upper right", frameon=True)

for ax in (ax_all, ax_b):
    ax.set_xlim(0, 720)
    ax.set_xticks([0, 90, 180, 270, 360, 450, 540, 630, 720])
    ax.grid(True, color="#B2BEC8", alpha=0.4, lw=0.65)

fig.suptitle("Waveform capture at 33,690 Hz", fontsize=17, fontweight="bold", y=0.98)
fig.text(0.5, 0.935, f"Node B fundamental: {fundamental_vpp * 1000:.1f} mVpp · ADC bias: {offset:.3f} V",
         ha="center", fontsize=11, color="#394650")
fig.text(0.5, 0.02, "One cycle of phase-bin averages is repeated for display; the lower panel uses a zoomed voltage scale.",
         ha="center", fontsize=9, color="#59636D")
fig.tight_layout(rect=(0.04, 0.04, 0.99, 0.92), h_pad=1.8)
fig.savefig(OUTPUT, dpi=180, facecolor="white")
print(OUTPUT)
print(f"Node B fundamental: {fundamental_vpp:.6f} Vpp; DC: {offset:.6f} V")
