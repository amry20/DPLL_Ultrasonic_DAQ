"""Diagnose the small-signal matching-network impedance CSV without editing it."""
from pathlib import Path
import csv
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

root=Path(__file__).resolve().parents[1]
base=root/'App/data/Bode Plot Tools Result'
def read(name):
    with (base/name).open(encoding='utf-8-sig') as stream:
        return list(csv.DictReader(line for line in stream if not line.startswith('#')))

a=read('bode_MatchingNetwork_Transducer_Air.csv')
b=read('bode_Transducer_Only.csv')
f=np.array([float(row['f_Hz']) for row in a])
z=np.array([complex(float(row['Re_ohm']),float(row['Im_ohm'])) for row in a])
fb=np.array([float(row['f_Hz']) for row in b])
zb=np.array([complex(float(row['Re_ohm']),float(row['Im_ohm'])) for row in b])
phase=np.array([float(row['phase_deg']) for row in a])
inconsistent=np.abs(np.abs(z)-np.array([float(row['Zmag_ohm']) for row in a]))>0.05
negative=z.real<0
negative_base=zb.real<0
print('network_rows',len(a),'negative_real',negative.sum(),f'{100*negative.mean():.1f}%','mag_inconsistent',inconsistent.sum())
print('piezo_only_rows',len(b),'negative_real',negative_base.sum(),f'{100*negative_base.mean():.1f}%')
for lo,hi in [(20000,28000),(28000,32000),(32000,34000),(34000,40001)]:
    m=(f>=lo)&(f<hi)
    print('band',lo,hi,'negative_real_pct',round(100*negative[m].mean(),1),'median_abs_z',round(float(np.median(abs(z[m]))),2))

fig,axs=plt.subplots(2,2,figsize=(14,9),layout='constrained')
axs[0,0].plot(fb,abs(zb),lw=1,color='#6363bc',label='Piezo only, air')
axs[0,0].plot(f,abs(z),lw=1,color='#17649a',label='Matching network + piezo, air')
axs[0,0].set_yscale('log');axs[0,0].set_ylabel('|Z| (Ω)');axs[0,0].legend(fontsize=8)
axs[0,1].plot(f,phase,lw=.8,color='#af6d18')
axs[0,1].set_ylim(-185,185);axs[0,1].set_ylabel('Measured input phase (°)')
axs[0,1].axhline(0,color='#555',lw=.7)
axs[1,0].plot(f,z.real,lw=.7,color='#167953',label='Re(Z)')
axs[1,0].scatter(f[negative],z.real[negative],s=3,color='#c52e35',alpha=.5,label='Negative Re')
axs[1,0].set_ylabel('Real input impedance (Ω)');axs[1,0].set_ylim(-500,500);axs[1,0].legend(fontsize=8)
omega=2*np.pi*f
lc_imag=omega*.002-1/(omega*11.7e-9)
axs[1,1].plot(f,z.imag,lw=.7,color='#324eae',label='Measured Im(Z)')
axs[1,1].plot(f,lc_imag,lw=1.5,ls='--',color='#b45618',label='Illustrative L=2 mH, C=11.7 nF')
axs[1,1].set_ylabel('Imaginary input impedance (Ω)');axs[1,1].set_ylim(-650,650);axs[1,1].legend(fontsize=8)
for ax in axs.flat:
    ax.set_xlabel('Frequency (Hz)');ax.grid(alpha=.2);ax.set_xlim(20000,40000)
fig.suptitle('Matching network + piezo in free air — measurement diagnostics\nRS=1 kΩ; Re(Z)<0 on 47% of network points and 44% of piezo-only points',fontsize=12)
fig.savefig(root/'outputs/bode_matching_network_air_diagnostics_v2.png',dpi=180)
plt.close(fig)
