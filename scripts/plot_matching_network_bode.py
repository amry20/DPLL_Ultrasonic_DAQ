"""Plot the measured matching-network Bode CSV without interpolating invalid data."""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np


ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "App" / "data" / "Bode Plot Tools Result"
SOURCE = DATA_DIR / "bode_Transdcuer_and_MAtching_Network_FwFix.csv"
OUTPUT = DATA_DIR / "bode_Transdcuer_and_MAtching_Network_FwFix_plot.png"

data = np.genfromtxt(SOURCE, delimiter=",", names=True, comments="#", skip_header=15,
                     encoding="utf-8", dtype=None)
frequency = data["f_Hz"] / 1000.0
impedance = data["Zmag_ohm"].astype(float)
phase = data["phase_deg"].astype(float)
valid = np.isfinite(impedance) & np.isfinite(phase)

fig, (ax_z, ax_phase) = plt.subplots(
    2, 1, figsize=(14, 8), sharex=True, gridspec_kw={"height_ratios": [1.15, 1]}
)
fig.patch.set_facecolor("white")

ax_z.plot(frequency, impedance, color="#2474A6", lw=1.35, label="Measured |Z|")
ax_z.set_yscale("log")
ax_z.set_ylabel("Impedance |Z| (Ω)")
ax_z.set_ylim(5, 3000)
ax_z.legend(loc="upper right", frameon=False)

ax_phase.plot(frequency, phase, color="#A64B9D", lw=1.25, label="Measured phase")
ax_phase.set_ylim(-105, 105)
ax_phase.set_yticks([-90, -45, 0, 45, 90])
ax_phase.axhline(0, color="#666666", lw=0.8)
ax_phase.set_ylabel("Phase (°)")
ax_phase.set_xlabel("Frequency (kHz)")
ax_phase.legend(loc="lower right", frameon=False)

for ax in (ax_z, ax_phase):
    ax.grid(True, which="major", color="#B0BBC5", alpha=0.45, lw=0.7)
    ax.grid(True, which="minor", color="#B0BBC5", alpha=0.18, lw=0.4)
    ax.set_xlim(20, 40)
    ax.tick_params(labelsize=10)
    # Mark missing samples while retaining true gaps in both plotted lines.
    ax.plot(frequency[~valid], np.zeros(np.count_nonzero(~valid)), "|", color="#D9534F",
            markersize=8, markeredgewidth=1.1, transform=ax.get_xaxis_transform(),
            clip_on=False, label="NaN" if ax is ax_z else None)

fig.suptitle("Transducer + matching network in air", fontsize=17, fontweight="bold", y=0.98)
fig.text(0.5, 0.935, "Sweep: 20–40 kHz · 10 Hz per point · 46 NaN points marked in red",
         ha="center", fontsize=10, color="#4D5963")
fig.text(0.5, 0.015, "Lines are not interpolated across NaN values.",
         ha="center", fontsize=9, color="#65717B")
fig.tight_layout(rect=(0.035, 0.035, 0.99, 0.92))
fig.savefig(OUTPUT, dpi=180, facecolor="white")
print(OUTPUT)
print(f"rows={len(frequency)}, nan={np.count_nonzero(~valid)}")
