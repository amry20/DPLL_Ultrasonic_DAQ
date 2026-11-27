"""Compare C1=7.15 nF Bode sweeps in air and under vial/liquid preload."""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "App/data/Bode Plot Analyze Transducer and Matching Network"
FILES = {
    "Piezo in free air": DATA / "bode_20261126_163337_C1_7.15nF.csv",
    "Vial + water, 800 g preload": DATA
    / "bode_20261126_163651_Taransducer_MatchingNetwork_VialLiquidWater_Preload800gr_C1_7.15nF.csv",
}
COLORS = ["#2b70ac", "#d2732b"]
SWEEPS = {name: pd.read_csv(path, comment="#").sort_values("f_Hz") for name, path in FILES.items()}

fig, axes = plt.subplots(2, 2, figsize=(15, 9), constrained_layout=True)

for (name, data), color in zip(SWEEPS.items(), COLORS):
    f = data.f_Hz
    z = data.Zmag_ohm
    axes[0, 0].plot(f, z, color=color, lw=1.35, label=name)
    axes[0, 1].plot(f, z, color=color, lw=1.5, label=name)
    axes[1, 0].plot(f, data.phase_deg, color=color, lw=1.4, label=name)
    axes[1, 1].plot(f, data.Re_ohm, color=color, lw=1.4, label=name)

points = {
    "Piezo in free air": [(31640, "lower"), (33140, "peak"), (33540, "upper")],
    "Vial + water, 800 g preload": [(31680, "lower"), (33120, "peak"), (33700, "upper")],
}
for (name, data), color in zip(SWEEPS.items(), COLORS):
    for f_target, label in points[name]:
        row = data.iloc[(data.f_Hz - f_target).abs().argmin()]
        axes[0, 1].scatter(row.f_Hz, row.Zmag_ohm, color=color, s=35, zorder=5)

axes[0, 0].set(title="Full sweep", ylabel="|Z input| (Ω)", xlim=(20000, 40000), yscale="log")
axes[0, 1].set(title="Two-valley region", ylabel="|Z input| (Ω)", xlim=(31000, 34500), yscale="log")
axes[1, 0].set(title="Input impedance phase", ylabel="Phase (°)", xlim=(31000, 34500), ylim=(-95, 95))
axes[1, 0].axhline(0, color="#444", lw=0.8)
axes[1, 1].set(title="Resistive component of input impedance", ylabel="Re(Z input) (Ω)", xlim=(31000, 34500))
axes[1, 1].set_yscale("log")
for ax in axes.flat:
    ax.set_xlabel("Frequency (Hz)")
    ax.grid(True, which="both", alpha=0.25)
axes[0, 0].legend(loc="lower left", fontsize=9)
fig.suptitle("C1 = 7.15 nF: matching network + piezo in free air versus vial + water + 800 g preload",
             fontsize=14)

target = DATA / "c1_7p15_air_vs_vial_water_800g_20261126.png"
fig.savefig(target, dpi=175)
plt.close(fig)
print(target)
