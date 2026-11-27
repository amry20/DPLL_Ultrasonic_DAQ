"""Fit an extended BVD piezo model and simulate the agreed matching network.

The ideal network treats both CT primary windings as shorts. Its predictions are
compared with, but not fitted to, the complete-network measurement.
"""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from scipy.optimize import least_squares
from scipy.signal import find_peaks


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "App/data"
OUT = DATA / "Bode Plot Analyze Transducer and Matching Network"
PIEZO_CSV = OUT / "bode_20261126_141038_Transducer_only_In_Air_Trial_II.csv"
NETWORK_CSV = DATA / "Bode Plot Tools Result/bode_Transducer_MatchingImpedance_BufferedDAC.csv"
DUMMY_CSV = OUT / "bode_20261126_144057_Dummy_C2_8nF.csv"

L1_H = 2.0e-3
C1_F = 6.952e-9
C2_F = 1.33e-9


def read_bode(path):
    data = pd.read_csv(path, comment="#")
    data["Z_complex"] = data.Re_ohm.to_numpy() + 1j * data.Im_ohm.to_numpy()
    return data


def bvd_admittance(freq_hz, parameters):
    """C0 || Rloss || (Rm + Lm + Cm). Parameters use fit-friendly units."""
    c0_nf, cm_pf, fs_hz, rm_ohm, gloss_us = parameters
    c0 = c0_nf * 1e-9
    cm = cm_pf * 1e-12
    gloss = gloss_us * 1e-6
    lm = 1.0 / ((2 * np.pi * fs_hz) ** 2 * cm)
    s = 1j * 2 * np.pi * np.asarray(freq_hz)
    return gloss + s * c0 + 1.0 / (rm_ohm + s * lm + 1.0 / (s * cm))


def extrema(freq, magnitude, lower, upper, minimum=True):
    region = (freq >= lower) & (freq <= upper)
    local_freq = freq[region]
    local_mag = magnitude[region]
    index = np.argmin(local_mag) if minimum else np.argmax(local_mag)
    return float(local_freq[index]), float(local_mag[index])


def main():
    piezo = read_bode(PIEZO_CSV)
    network = read_bode(NETWORK_CSV)
    dummy = read_bode(DUMMY_CSV)
    fit_data = piezo[piezo.f_Hz.between(28000, 36000)]
    fit_freq = fit_data.f_Hz.to_numpy()
    fit_z = fit_data.Z_complex.to_numpy()

    def residual(parameters):
        predicted = 1.0 / bvd_admittance(fit_freq, parameters)
        difference = (predicted - fit_z) / np.maximum(np.abs(fit_z), 80.0)
        return np.r_[difference.real, difference.imag]

    fit = least_squares(
        residual,
        x0=[4.03, 25.0, 33113.4, 97.0, 45.0],
        bounds=([2, 1, 33000, 1, 0], [6, 100, 33200, 500, 200]),
        loss="soft_l1",
        f_scale=0.2,
        max_nfev=5000,
    )
    if not fit.success:
        raise RuntimeError(f"BVD fit failed: {fit.message}")

    frequency = np.arange(20000.0, 40000.1, 2.0)
    s = 1j * 2 * np.pi * frequency
    y_piezo = bvd_admittance(frequency, fit.x)
    z_piezo = 1.0 / y_piezo
    y_shunt = s * (C1_F + C2_F) + y_piezo
    z_shunt = 1.0 / y_shunt
    z_input = s * L1_H + z_shunt
    h_piezo_voltage = z_shunt / z_input
    h_piezo_current = y_piezo / (1.0 + s * L1_H * y_shunt)
    h_current_fraction = y_piezo / y_shunt
    cm = fit.x[1] * 1e-12
    lm = 1.0 / ((2 * np.pi * fit.x[2]) ** 2 * cm)
    y_motional = 1.0 / (fit.x[3] + s * lm + 1.0 / (s * cm))
    h_motional_fraction = y_motional / y_shunt

    simulation = pd.DataFrame(
        {
            "frequency_Hz": frequency,
            "piezo_BVD_Zmag_ohm": np.abs(z_piezo),
            "piezo_BVD_phase_deg": np.angle(z_piezo, deg=True),
            "network_Zmag_ohm": np.abs(z_input),
            "network_phase_deg": np.angle(z_input, deg=True),
            "network_Re_ohm": z_input.real,
            "network_Im_ohm": z_input.imag,
            "Vpiezo_over_Vin_mag": np.abs(h_piezo_voltage),
            "Ipiezo_over_Vin_A_per_V": np.abs(h_piezo_current),
            "Ipiezo_over_Iin_mag": np.abs(h_current_fraction),
            "Imotional_over_Iin_mag": np.abs(h_motional_fraction),
        }
    )
    csv_path = OUT / "bvd_matching_network_simulation_20261126.csv"
    simulation.to_csv(csv_path, index=False, float_format="%.9g")

    coarse = network[network.sweep == "coarse"]
    measured_freq = coarse.f_Hz.to_numpy()
    measured_mag = coarse.Zmag_ohm.to_numpy()
    simulated_mag = np.abs(z_input)
    regions = [(31000, 32600, True), (32800, 33300, False), (33300, 34300, True)]
    measured_points = [extrema(measured_freq, measured_mag, *r) for r in regions]
    simulated_points = [extrema(frequency, simulated_mag, *r) for r in regions]
    dummy_coarse = dummy[dummy.sweep == "coarse"]
    dummy_point = extrema(
        dummy_coarse.f_Hz.to_numpy(), dummy_coarse.Zmag_ohm.to_numpy(), 31000, 33500
    )
    dummy_ideal_hz = 1.0 / (2 * np.pi * np.sqrt(L1_H * (C1_F + C2_F + 2.8e-9)))

    fig, axes = plt.subplots(2, 2, figsize=(15, 9), constrained_layout=True)
    ax = axes[0, 0]
    piezo_zoom = piezo[piezo.sweep == "zoom"].sort_values("f_Hz")
    ax.plot(piezo_zoom.f_Hz, np.abs(piezo_zoom.Z_complex), color="#288c9a", lw=1.1,
            label="Piezo measured")
    ax.plot(frequency, np.abs(z_piezo), color="#e4981d", lw=1.5, ls="--", label="BVD fit")
    ax.set_xlim(32800, 33500)
    ax.set_yscale("log")
    ax.set_ylabel("|Z piezo| (ohm)")
    ax.set_title("1. BVD fit to piezo-only measurement")
    ax.legend(loc="upper left")

    ax = axes[0, 1]
    ax.plot(measured_freq, measured_mag, color="#1676a4", lw=1.25, label="Network measured")
    ax.plot(frequency, simulated_mag, color="#e4981d", lw=1.5, ls="--", label="BVD + ideal L1/C1/C2")
    for index, ((fm, _), (fs, _)) in enumerate(zip(measured_points, simulated_points)):
        if index == 1:
            continue
        ax.axvline(fm, color="#1676a4", alpha=0.3, lw=0.9)
        ax.axvline(fs, color="#e4981d", alpha=0.4, lw=0.9, ls="--")
    ax.set_xlim(31000, 34300)
    ax.set_ylim(1, 10000)
    ax.set_yscale("log")
    ax.set_ylabel("|Z input| (ohm)")
    ax.set_title("2. Whole-network input impedance")
    ax.legend(loc="upper left")

    ax = axes[1, 0]
    ax.plot(measured_freq, coarse.phase_deg, color="#1676a4", lw=1.2, label="Measured phase")
    ax.plot(frequency, np.angle(z_input, deg=True), color="#e4981d", lw=1.4, ls="--", label="Simulated phase")
    ax.axhline(0, color="black", lw=0.7)
    ax.set_xlim(31000, 34300)
    ax.set_ylim(-95, 95)
    ax.set_ylabel("Input impedance phase (deg)")
    ax.set_title("3. Capacitive / inductive sign changes")
    ax.legend(loc="upper left")

    ax = axes[1, 1]
    ax.plot(frequency, np.abs(h_piezo_voltage), color="#9058af", lw=1.3,
            label="|V piezo / V in|")
    ax.plot(frequency, np.abs(h_current_fraction), color="#4f9a5a", lw=1.3,
            label="|I piezo / I input|")
    ax.plot(frequency, np.abs(h_motional_fraction), color="#cc6660", lw=1.2,
            label="|I motional / I input|")
    ax.axhline(1, color="black", lw=0.7, alpha=0.5)
    ax.set_xlim(31000, 34300)
    ax.set_yscale("log")
    ax.set_ylabel("Magnitude (ratio)")
    ax.set_title("4. Ideal transfer functions (not measured)")
    ax.legend(loc="upper right")

    for ax in axes.flat:
        ax.set_xlabel("Frequency (Hz)")
        ax.grid(True, which="both", alpha=0.23)
    fig.suptitle("Piezo BVD + matching network in air | L1=2 mH, C1=6.952 nF, C2=1.33 nF\n"
                 "Ideal CT approximation; measured network is shown for validation", fontsize=13)
    png_path = OUT / "bvd_matching_network_simulation_20261126.png"
    fig.savefig(png_path, dpi=170)
    plt.close(fig)

    c0_nf, cm_pf, fs_hz, rm_ohm, gloss_us = fit.x
    lm_h = 1.0 / ((2 * np.pi * fs_hz) ** 2 * cm_pf * 1e-12)
    lines = [
        "Extended BVD fit: C0 || Rloss || (Rm + Lm + Cm)",
        f"C0 = {c0_nf:.5f} nF",
        f"Cm = {cm_pf:.5f} pF",
        f"Lm = {lm_h:.6f} H",
        f"Rm = {rm_ohm:.3f} ohm",
        f"Rloss_effective = {1e6 / gloss_us:.2f} ohm",
        f"BVD series frequency = {fs_hz:.2f} Hz",
        f"Normalized fit RMS = {np.sqrt(np.mean(residual(fit.x) ** 2)):.5f}",
        "Full network assumptions: L1=2 mH; C1=6.952 nF (early air test, user confirmed); C2=1.33 nF; ideal CT primary.",
        "Frequency points below are measured coarse sweep vs simulation:",
    ]
    for label, measured, predicted in zip(
        ["lower minimum", "central maximum", "upper minimum"],
        measured_points,
        simulated_points,
    ):
        lines.append(
            f"{label}: measured {measured[0]:.1f} Hz / {measured[1]:.2f} ohm; "
            f"simulated {predicted[0]:.1f} Hz / {predicted[1]:.2f} ohm"
        )
    lines.extend(
        [
            f"Dummy 2.8 nF measured minimum = {dummy_point[0]:.1f} Hz / {dummy_point[1]:.2f} ohm",
            f"Dummy 2.8 nF ideal LC frequency = {dummy_ideal_hz:.1f} Hz (if C1 remained 6.952 nF for that run)",
            "Effective Rloss captures all parallel loss in piezo-only data; it is not an isolated dielectric-resistance measurement.",
            "Transfer functions are illustrative; CT winding behavior and actual component tolerances were not fitted.",
        ]
    )
    report_path = OUT / "bvd_matching_network_simulation_20261126.txt"
    report_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))
    print(f"PNG: {png_path}")
    print(f"CSV: {csv_path}")
    print(f"Report: {report_path}")


if __name__ == "__main__":
    main()
