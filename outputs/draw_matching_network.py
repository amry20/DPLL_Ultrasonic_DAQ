"""Redraw the supplied matching-network sketch with explicit electrical nets."""
from pathlib import Path
import numpy as np
import matplotlib.pyplot as plt
from matplotlib.patches import Circle, FancyBboxPatch, Rectangle, Arc

OUT = Path(__file__).resolve().parent
fig, ax = plt.subplots(figsize=(18, 12))
fig.patch.set_facecolor('#ffffff')
ax.set_xlim(0, 18)
ax.set_ylim(-1.5, 11)
ax.axis('off')

WIRE = '#1461a9'
COMP = '#182331'
ACCENT = '#b45417'
FONT = '#182331'

def line(points, color=WIRE, width=2.5, z=2):
    xs, ys = zip(*points)
    ax.plot(xs, ys, color=color, lw=width, solid_capstyle='round', zorder=z)

def dot(x, y):
    ax.add_patch(Circle((x, y), .07, fc=WIRE, ec='none', zorder=6))

def label(x, y, s, size=10, color=FONT, weight='normal', ha='center', va='center'):
    ax.text(x, y, s, fontsize=size, color=color, weight=weight, ha=ha, va=va,
            family='DejaVu Sans', zorder=10)

def tag(x, y, s):
    ax.text(x, y, s, fontsize=8.8, color='#07558e', weight='bold', ha='left', va='center',
            bbox=dict(boxstyle='round,pad=.22', fc='#eaf5ff', ec='#aacfe7', lw=.75), zorder=11)

def coil_vertical(x, y0, y1, turns=4):
    yy=np.linspace(y0,y1,180)
    xx=x+.13*np.sin(turns*2*np.pi*(yy-y0)/(y1-y0))
    ax.plot(xx,yy,color=COMP,lw=2.2,zorder=4)

def coil_horizontal(x0,x1,y,turns=4):
    xx=np.linspace(x0,x1,180)
    yy=y+.14*np.sin(turns*2*np.pi*(xx-x0)/(x1-x0))
    ax.plot(xx,yy,color=COMP,lw=2.2,zorder=4)

def capacitor_vertical(x, y_top, y_bottom, ref, value):
    mid=(y_top+y_bottom)/2
    gap=.28
    line([(x,y_top),(x,mid+gap)])
    line([(x,mid-gap),(x,y_bottom)])
    line([(x-.33,mid+gap),(x+.33,mid+gap)],COMP,2.4,4)
    line([(x-.33,mid-gap),(x+.33,mid-gap)],COMP,2.4,4)
    label(x+.47,mid+.15,ref,11,weight='bold',ha='left')
    label(x+.47,mid-.19,value,10,ha='left')

def resistor_vertical(x, y0, y1):
    line([(x,y1),(x,y1-.22)])
    line([(x,y0+.22),(x,y0)])
    ys=np.linspace(y0+.22,y1-.22,9)
    xs=[x]+[x+(.17 if i%2 else -.17) for i in range(1,8)]+[x]
    line(list(zip(xs,ys)),COMP,2.2,4)

label(.45,10.55,'MATCHING NETWORK — redraw of supplied sketch',15,weight='bold',ha='left')
label(.45,10.13,'Main transformer has a push-pull primary center tap • L1 = 2 mH • C1 variable • C2 fixed',10,ha='left',color='#526274')

# Main transformer, secondary and series path.
coil_vertical(1.75,5.25,8.3,5)
line([(1.75,8.3),(1.75,8.75),(2.65,8.75)])
line([(1.75,5.25),(1.75,4.8),(12.85,4.8)])
line([(1.32,5.5),(1.32,8.0)],COMP,1.7,4)
line([(1.42,5.5),(1.42,8.0)],COMP,1.7,4)
coil_vertical(.95,7.02,8.0,3)
coil_vertical(.95,5.5,6.48,3)
line([(.95,8),(.95,8.35),(.48,8.35)])
line([(.95,7.02),(.95,6.75),(.22,6.75)])
line([(.95,6.48),(.95,6.75)])
line([(.95,5.5),(.95,5.15),(.48,5.15)])
dot(.95,6.75)
label(.25,8.66,'T1_PRI_A',8,ha='left',color=ACCENT,weight='bold')
label(.18,7.04,'T1_PRI_CT',8,ha='left',color=ACCENT,weight='bold')
label(.25,4.86,'T1_PRI_B',8,ha='left',color=ACCENT,weight='bold')
label(1.52,9.25,'Main transformer',11,weight='bold')
tag(1.95,8.27,'SEC_H')
tag(2.03,4.49,'SEC_RET')

coil_horizontal(2.65,3.7,8.75,4)
label(3.18,9.20,'L1  2 mH',11,weight='bold')
line([(3.7,8.75),(12.85,8.75)])
tag(4.05,9.15,'MATCH_H')

# C1 straight return to the secondary return / CT center tap.
capacitor_vertical(5.15,8.75,4.8,'C1','7.062 nF shown')
dot(5.15,8.75);dot(5.15,4.8)
label(5.15,3.99,'C1 changes in capacitor tuning',9,color=ACCENT)

# C2 crosses SEC_RET with an explicit no-connect bridge.
capacitor_vertical(7.55,8.75,5.08,'C2','1.33 nF fixed')
line([(7.55,5.08),(7.55,4.98)])
ax.add_patch(Arc((7.55,4.8),.36,.36,theta1=-90,theta2=90,
                 color=WIRE,lw=2.5,zorder=7))
line([(7.55,4.62),(7.55,3.45),(12.85,3.45)])
dot(7.55,8.75)
label(8.48,4.39,'NO CONNECT',8,color=ACCENT,weight='bold')
tag(8.0,3.08,'C2_RETURN')

# Piezo terminals and transducer-only current path.
ax.add_patch(FancyBboxPatch((10.7,8.15),1.62,1.2,boxstyle='round,pad=.08',
                            fc='#fff8ed',ec=COMP,lw=1.7,zorder=3))
line([(10.7,8.75),(10.92,8.75)],COMP,1.7,4)
line([(12.1,8.75),(12.32,8.75)],COMP,1.7,4)
line([(11.12,8.49),(11.12,9.01)],COMP,2.3,4)
line([(11.88,8.49),(11.88,9.01)],COMP,2.3,4)
label(11.51,9.05,'Piezo',11,weight='bold')
label(10.80,7.99,'+',10,ACCENT,weight='bold')
label(12.20,7.99,'−',10,ACCENT,weight='bold')
line([(12.32,8.75),(12.85,8.75),(12.85,6.55)])
tag(12.18,7.35,'PIEZO_RET')

# CT differential primary P1 (piezo) and P2 (C2). Center tap is SEC_RET.
coil_vertical(12.85,5.58,6.30,3)
line([(12.85,6.55),(12.85,6.30)])
line([(12.85,5.58),(12.85,4.8)])
coil_vertical(12.85,3.65,4.37,3)
line([(12.85,4.8),(12.85,4.37)])
line([(12.85,3.65),(12.85,3.45)])
dot(12.85,4.8)
line([(13.27,3.28),(13.27,6.72)],COMP,1.6,4)
line([(13.37,3.28),(13.37,6.72)],COMP,1.6,4)
label(13.0,7.04,'CT1',11,weight='bold')
label(12.10,6.06,'P1: Ipiezo',9,ha='right')
label(12.10,4.00,'P2: IC2',9,ha='right')
label(12.15,5.04,'center tap',8,ha='right',color='#526274')

# CT secondary, burden R1 and C3. This ground is the sensing ground only.
coil_vertical(13.78,3.7,6.25,5)
line([(13.78,6.25),(13.78,6.7),(16.9,6.7)])
line([(13.78,3.7),(13.78,3.05),(16.9,3.05)])
tag(14.1,7.08,'V_CT')
tag(14.1,2.65,'SENSE_GND')
resistor_vertical(15.25,3.05,6.7)
label(15.25,5.36,'R1',10,weight='bold')
label(15.25,4.91,'100 Ω',9)
capacitor_vertical(16.9,6.7,3.05,'C3','6.8 nF')
dot(15.25,6.7);dot(15.25,3.05);dot(16.9,6.7);dot(16.9,3.05)
line([(16.9,3.05),(16.9,2.71)],WIRE)
line([(16.62,2.71),(17.18,2.71)],COMP,1.8)
line([(16.70,2.61),(17.10,2.61)],COMP,1.8)
line([(16.79,2.51),(17.01,2.51)],COMP,1.8)

# Exact net membership, with distinct power and sense returns.
ax.add_patch(Rectangle((.35,-1.18),17.3,3.60,fc='#f5f8fb',ec='#c6d5e3',lw=1,zorder=0))
label(.60,2.10,'NET CONNECTIONS',10,weight='bold',ha='left')
left=[('T1_PRI_A','main primary upper end ↔ push-pull switch A'),
      ('T1_PRI_CT','main primary center tap ↔ DC feed'),
      ('T1_PRI_B','main primary lower end ↔ push-pull switch B'),
      ('SEC_H','main transformer secondary high ↔ L1 input'),
      ('MATCH_H','L1 output ↔ C1 top ↔ C2 top ↔ piezo +'),
      ('SEC_RET','secondary return ↔ C1 bottom ↔ CT1 primary center tap')]
right=[('PIEZO_RET','piezo − ↔ CT1 primary P1 outer end'),
       ('C2_RETURN','C2 bottom ↔ CT1 primary P2 outer end'),
       ('V_CT','CT1 secondary upper ↔ R1 top ↔ C3 top ↔ V_CT output'),
       ('SENSE_GND','CT1 secondary lower ↔ R1 bottom ↔ C3 bottom')]
for idx,(name,description) in enumerate(left):
    yy=1.73-.48*idx
    label(.63,yy,name,9,color='#07558e',weight='bold',ha='left')
    label(2.26,yy,description,8.6,ha='left')
for idx,(name,description) in enumerate(right):
    yy=1.80-.43*idx
    label(9.4,yy,name,9,color='#07558e',weight='bold',ha='left')
    label(11.55,yy,description,8.6,ha='left')
label(17.6,-1.03,'Main-transformer primary CT and CT1 primary CT are separate nets. CT1 P1/P2 polarity follows the supplied note.',7.6,
      color='#526274',ha='right')

fig.subplots_adjust(left=.015,right=.985,top=.99,bottom=.02)
for suffix in ('svg','png'):
    fig.savefig(OUT / f'matching_network_center_tap.{suffix}',dpi=220,facecolor='white')
plt.close(fig)
