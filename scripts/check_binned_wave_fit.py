"""Compare equal-weight phase-bin fundamentals with recorded firmware fits."""

import csv
import re
from pathlib import Path

import numpy as np


data_dir = Path(__file__).resolve().parents[1] / "App" / "data" / "Bode Plot Tools Result"
for path in sorted(data_dir.glob("wave_*Hz_*.csv")):
    lines = path.read_text(encoding="utf-8-sig").splitlines()
    header = "\n".join(line for line in lines if line.startswith("#"))
    match = re.search(r"Vpp_B_V = ([\d.]+)", header)
    if match is None:
        continue
    reported = float(match.group(1))
    rows = list(csv.DictReader(line for line in lines if not line.startswith("#")))
    b = np.array([float(row["node_B_V"]) for row in rows])
    a = np.array([float(row["node_A_V"]) for row in rows])
    balanced = 4 * abs(np.fft.rfft(b)[1]) / len(b)
    error = abs(balanced / reported - 1)
    frequency = float(re.search(r"frequency_Hz = ([\d.]+)", header).group(1))
    reported_z = float(re.search(r"Zmag_ohm = ([\d.]+)", header).group(1))
    reported_phase = float(re.search(r"phase_deg = ([-\d.]+)", header).group(1))
    a1 = 2 * np.fft.rfft(a)[1] / len(a)
    b1 = 2 * np.fft.rfft(b)[1] / len(b)
    w = 2 * np.pi * frequency
    shunt = 1 / (1000 - 1j / (w * 1e-9))
    z = 1 / ((a1 - b1) / (1000 * b1) - shunt)
    phase_error = (np.angle(z, deg=True) - reported_phase + 180) % 360 - 180
    print(f"{path.name}: reported={reported * 1000:.2f} mVpp, "
          f"balanced={balanced * 1000:.2f} mVpp, difference={error * 100:.2f}%, "
          f"|Z| error={abs(abs(z) / reported_z - 1) * 100:.2f}%, "
          f"phase error={phase_error:.2f}°")
    if error > 0.05 or abs(phase_error) > 5:
        raise SystemExit("Phase-bin fit differs substantially from recorded fit")
