"""Draw the agreed push-pull matching network with a fitted BVD piezo model."""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.patches import Arc, Circle, FancyBboxPatch


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "App/data/Bode Plot Analyze Transducer and Matching Network"
OUT.mkdir(parents=True, exist_ok=True)

WIRE = "#1662a3"
PART = "#253247"
BVD = "#763e9b"
NOTE = "#516173"
ACCENT = "#ad5b19"

fig, ax = plt.subplots(figsize=(21, 11))
fig.patch.set_facecolor("white")
ax.set_xlim(0, 21)
ax.set_ylim(0, 11)
ax.axis("off")


def wire(*points, color=WIRE, width=2.4, z=3):
    xx, yy = zip(*points)
    ax.plot(xx, yy, color=color, lw=width, solid_capstyle="round", zorder=z)


def dot(x, y):
    ax.add_patch(Circle((x, y), 0.065, color=WIRE, zorder=8))


def txt(x, y, value, size=10, color=PART, weight="normal", ha="center", va="center"):
    ax.text(x, y, value, fontsize=size, color=color, weight=weight, ha=ha, va=va,
            family="DejaVu Sans", zorder=10)


def tag(x, y, value, align="left"):
    txt(x, y, value, size=8.3, color="#07558e", weight="bold", ha=align)


def coil_v(x, bottom, top, turns=4, color=PART):
    yy = np.linspace(bottom, top, 200)
    xx = x + 0.12 * np.sin(turns * 2 * np.pi * (yy - bottom) / (top - bottom))
    wire(*zip(xx, yy), color=color, width=2.1, z=5)


def coil_h(left, right, y, turns=4, color=PART):
    xx = np.linspace(left, right, 200)
    yy = y + 0.13 * np.sin(turns * 2 * np.pi * (xx - left) / (right - left))
    wire(*zip(xx, yy), color=color, width=2.1, z=5)


def cap_v(x, top, bottom, name, value, label_x=None, color=PART):
    middle = (top + bottom) / 2
    gap = 0.21
    wire((x, top), (x, middle + gap))
    wire((x, middle - gap), (x, bottom))
    wire((x - 0.30, middle + gap), (x + 0.30, middle + gap), color=color, width=2.5, z=5)
    wire((x - 0.30, middle - gap), (x + 0.30, middle - gap), color=color, width=2.5, z=5)
    lx = x + 0.43 if label_x is None else label_x
    txt(lx, middle + 0.15, name, 10, color, "bold", ha="left")
    txt(lx, middle - 0.18, value, 9, color, ha="left")


def resistor_v(x, top, bottom, name, value, label_x=None, color=PART):
    mid = (top + bottom) / 2
    hi, lo = mid + 0.55, mid - 0.55
    wire((x, top), (x, hi))
    wire((x, lo), (x, bottom))
    yy = np.linspace(hi, lo, 10)
    xx = [x] + [x + (0.16 if index % 2 else -0.16) for index in range(1, 9)] + [x]
    wire(*zip(xx, yy), color=color, width=2.0, z=5)
    lx = x + 0.29 if label_x is None else label_x
    txt(lx, mid + 0.14, name, 10, color, "bold", ha="left")
    txt(lx, mid - 0.20, value, 9, color, ha="left")


def resistor_h(left, right, y, name, value, color=BVD):
    xs = np.linspace(left, right, 10)
    ys = [y] + [y + (0.13 if index % 2 else -0.13) for index in range(1, 9)] + [y]
    wire(*zip(xs, ys), color=color, width=2.0, z=5)
    txt((left + right) / 2, y + 0.41, name, 9.5, color, "bold")
    txt((left + right) / 2, y - 0.43, value, 8.7, color)


def cap_h(left, right, y, name, value, color=BVD):
    mid = (left + right) / 2
    wire((left, y), (mid - 0.19, y))
    wire((mid + 0.19, y), (right, y))
    wire((mid - 0.19, y - 0.29), (mid - 0.19, y + 0.29), color=color, width=2.5, z=5)
    wire((mid + 0.19, y - 0.29), (mid + 0.19, y + 0.29), color=color, width=2.5, z=5)
    txt(mid, y + 0.45, name, 9.5, color, "bold")
    txt(mid, y - 0.45, value, 8.7, color)


txt(0.45, 10.6, "BVD piezo model inside the agreed matching network", 16,
    weight="bold", ha="left")
txt(0.45, 10.20, "Free-air BVD fit  |  Secondary-input impedance measurement  |  CT primary wiring retained",
    10, NOTE, ha="left")

# Push-pull main transformer. Primary center tap belongs to the driver DC feed.
coil_v(1.86, 4.75, 7.95, 5)
wire((1.86, 7.95), (1.86, 8.40), (2.70, 8.40))
wire((1.86, 4.75), (1.86, 4.40), (16.40, 4.40))
wire((1.47, 4.95), (1.47, 7.75), color=PART, width=1.5)
wire((1.55, 4.95), (1.55, 7.75), color=PART, width=1.5)
coil_v(1.14, 7.02, 7.95, 3)
coil_v(1.14, 4.75, 5.68, 3)
wire((1.14, 7.95), (1.14, 8.16), (0.47, 8.16))
wire((1.14, 7.02), (1.14, 6.36), (0.47, 6.36))
wire((1.14, 5.68), (1.14, 6.36))
wire((1.14, 4.75), (1.14, 4.52), (0.47, 4.52))
dot(1.14, 6.36)
txt(1.86, 8.95, "T1 main transformer", 10, weight="bold")
tag(0.05, 8.38, "PUSH_PULL_A")
tag(0.05, 6.64, "PRIMARY_CT / DC")
tag(0.05, 4.23, "PUSH_PULL_B")
tag(2.02, 4.09, "SEC_RET")

# L1 and the common high node.
coil_h(2.70, 3.88, 8.40, 4)
txt(3.29, 8.91, "L1  2 mH", 10.5, weight="bold")
wire((3.88, 8.40), (15.76, 8.40))
tag(4.02, 8.83, "MATCH_H / PIEZO+")

# C1 direct return and C2 return through the second CT primary winding.
cap_v(5.00, 8.40, 4.40, "C1", "6.952 nF")
dot(5.00, 8.40)
dot(5.00, 4.40)
cap_v(6.65, 8.40, 5.00, "C2", "1.33 nF")
wire((6.65, 5.00), (6.65, 4.62))
ax.add_patch(Arc((6.65, 4.40), 0.44, 0.44, theta1=-90, theta2=90,
                 color=WIRE, lw=2.4, zorder=7))
wire((6.65, 4.18), (6.65, 3.20), (16.40, 3.20))
dot(6.65, 8.40)
txt(7.13, 4.62, "no connection", 8, ACCENT, ha="left")
tag(7.0, 2.91, "C2_RETURN")

# Piezo, expanded into the BVD equivalent network. Rloss is an effective fit.
ax.add_patch(FancyBboxPatch((8.10, 4.98), 7.90, 4.16,
                            boxstyle="round,pad=0.12", fc="#fbf7fd",
                            ec=BVD, lw=1.35, ls="--", zorder=0))
txt(8.38, 8.88, "Piezo BVD equivalent", 11, BVD, "bold", ha="left")
wire((8.68, 5.30), (15.76, 5.30))
cap_v(8.75, 8.40, 5.30, "C0", "4.136 nF", label_x=9.08, color=BVD)
resistor_v(10.30, 8.40, 5.30, "Rloss*", "15.50 kOhm", label_x=10.57, color=BVD)
wire((11.79, 8.40), (11.79, 6.83), (12.01, 6.83))
resistor_h(12.01, 12.72, 6.83, "Rm", "100.18 Ohm")
wire((12.72, 6.83), (13.01, 6.83))
coil_h(13.01, 13.92, 6.83, 3, color=BVD)
txt(13.46, 7.25, "Lm", 9.5, BVD, "bold")
txt(13.46, 6.38, "0.880 H", 8.7, BVD)
wire((13.92, 6.83), (14.22, 6.83))
cap_h(14.22, 15.12, 6.83, "Cm", "26.25 pF")
wire((15.12, 6.83), (15.76, 6.83), (15.76, 5.30), (16.40, 5.30))
for x in (8.75, 10.30, 11.79):
    dot(x, 8.40)
for x in (8.75, 10.30, 15.76):
    dot(x, 5.30)
tag(13.98, 5.00, "PIEZO_RET / PIEZO-")
txt(10.65, 5.02, "*Effective loss fitted from measurement", 8.3, NOTE, ha="left")

# Differential center-tapped current transformer primary.
wire((16.40, 5.30), (16.40, 5.15))
coil_v(16.40, 4.62, 5.15, 2)
wire((16.40, 4.62), (16.40, 4.40))
wire((16.40, 4.40), (16.40, 4.18))
coil_v(16.40, 3.53, 4.18, 2)
wire((16.40, 3.53), (16.40, 3.20))
dot(16.40, 4.40)
wire((16.75, 3.30), (16.75, 5.34), color=PART, width=1.5)
wire((16.82, 3.30), (16.82, 5.34), color=PART, width=1.5)
txt(16.50, 5.77, "CT1", 10, weight="bold")
txt(15.65, 4.88, "P1", 8.8, ha="right")
txt(15.65, 3.87, "P2 (reversed)", 8.8, ha="right")

# CT secondary, burden, and sense output.
coil_v(17.24, 3.47, 5.15, 4)
wire((17.24, 5.15), (17.24, 5.56), (20.24, 5.56))
wire((17.24, 3.47), (17.24, 2.94), (20.24, 2.94))
tag(18.0, 5.89, "V_CT")
tag(17.8, 2.65, "SENSE_GND")
resistor_v(18.75, 5.56, 2.94, "R1", "100 Ohm", label_x=19.03)
cap_v(20.24, 5.56, 2.94, "C3", "6.8 nF", label_x=20.48)
for x in (18.75, 20.24):
    dot(x, 5.56)
    dot(x, 2.94)
txt(18.79, 7.73, "CT secondary burden", 9, NOTE)

# Net and model notes.
ax.add_patch(FancyBboxPatch((0.52, 0.55), 19.95, 1.48,
                            boxstyle="round,pad=0.08", fc="#f3f7fb",
                            ec="#c7d7e8", lw=1, zorder=0))
txt(0.77, 1.73, "Connection check", 10.5, weight="bold", ha="left")
txt(0.77, 1.34,
    "MATCH_H -> C1 top, C2 top, BVD top   |   SEC_RET -> C1 bottom, CT1 primary center tap, T1 secondary return",
    9.0, ha="left")
txt(0.77, 0.99,
    "PIEZO_RET -> CT1 P1 outer end   |   C2_RETURN -> CT1 P2 outer end   |   SENSE_GND is separate from SEC_RET",
    9.0, ha="left")
txt(0.77, 0.64,
    "C1 = 6.952 nF for the early-air test. BVD values fit piezo-only data in air; Rloss is effective loss, not a discrete part.",
    8.4, NOTE, ha="left")

fig.subplots_adjust(left=0.015, right=0.985, top=0.985, bottom=0.015)
for suffix in ("svg", "png"):
    target = OUT / f"bvd_matching_network_schematic_20261126.{suffix}"
    fig.savefig(target, dpi=190, facecolor="white")
    print(target)
plt.close(fig)
