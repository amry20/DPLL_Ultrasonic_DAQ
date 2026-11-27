"""Compare air and vial/water/preload Bode sweeps at two measured C1 settings."""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd


ROOT = Path(__file__).resolve().parents[1]
ANALYSIS = ROOT / "App/data/Bode Plot Analyze Transducer and Matching Network"
OTHER = ROOT / "App/data/Bode Plot Tools Result"

PAIRS = [
    (
        "C1 = 6.952 nF",
        OTHER / "bode_Transducer_MatchingImpedance_BufferedDAC.csv",
        ANALYSIS / "bode_20261126_164957_Transducer_MatchingNetwork_VialLiquidWater_Prelaod800gr_C1_SameAsEarlyTest(6.952nF).csv",
    ),
    (
        "C1 = 7.15 nF",
        ANALYSIS / "bode_20261126_163337_C1_7.15nF.csv",
        ANALYSIS / "bode_20261126_163651_Taransducer_MatchingNetwork_VialLiquidWater_Preload800gr_C1_7.15nF.csv",
    ),
]

fig, axes = plt.subplots(2, 2, figsize=(15, 9), constrained_layout=True)
for row, (setting, air_path, loaded_path) in enumerate(PAIRS):
    air = pd.read_csv(air_path, comment="#").sort_values("f_Hz")
    loaded = pd.read_csv(loaded_path, comment="#").sort_values("f_Hz")
    for frame, label, color in [
        (air, "Free air", "#286eb0"),
        (loaded, "Vial + water + 800 g preload", "#d87828"),
    ]:
        axes[row, 0].plot(frame.f_Hz, frame.Zmag_ohm, color=color, lw=1.55, label=label)
        axes[row, 1].plot(frame.f_Hz, frame.phase_deg, color=color, lw=1.55, label=label)
    axes[row, 0].set(xlim=(31000, 34500), yscale="log", ylabel="|Z input| (Ω)", title=f"{setting}: impedance")
    axes[row, 1].set(xlim=(31000, 34500), ylim=(-95, 95), ylabel="Input phase (°)", title=f"{setting}: phase")
    axes[row, 1].axhline(0, color="#444", lw=0.8)
    axes[row, 0].legend(loc="lower right", fontsize=8.5)
    for ax in axes[row]:
        ax.grid(True, which="both", alpha=0.24)
        ax.set_xlabel("Frequency (Hz)")

fig.suptitle("Matching network + piezo: free air vs vial / water / 800 g preload\n"
             "Paired by the same C1 value; the 6.952 nF air sweep was recorded earlier", fontsize=14)
target = ANALYSIS / "matching_network_two_c1_air_loaded_comparison_20261126.png"
fig.savefig(target, dpi=175)
plt.close(fig)
print(target)
