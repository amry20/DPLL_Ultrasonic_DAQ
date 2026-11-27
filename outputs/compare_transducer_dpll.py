"""Read-only comparison of impedance-analyzer and DPLL Bode CSVs."""
from pathlib import Path
import csv
import json
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

ROOT=Path(__file__).resolve().parents[1]
analyzer=ROOT/'App/data/Bode Plot Tools Result/bode_Transducer_Only.csv'
dpll=[ROOT/'App/data/bode_phase_response_2026-11-19T09-09-53.csv']+sorted((ROOT/'App/data/Capacitor Tuning').glob('*.csv'))

def read(path):
    lines=path.read_text(encoding='utf-8-sig').splitlines()
    comments=[s for s in lines if s.startswith('#')]
    data=list(csv.DictReader(s for s in lines if s and not s.startswith('#')))
    return comments,data

_,a=read(analyzer)
af=np.array([float(r['f_Hz']) for r in a]); az=np.array([float(r['Zmag_ohm']) for r in a]); ap=np.array([float(r['phase_deg']) for r in a])
mask=(af>=32000)&(af<=35000)
print('Analyzer',len(a),'points; near-band',mask.sum())
print('Analyzer min Z near band', af[mask][az[mask].argmin()],az[mask].min(),'phase',ap[mask][az[mask].argmin()])
print('Analyzer max Z near band', af[mask][az[mask].argmax()],az[mask].max(),'phase',ap[mask][az[mask].argmax()])
for f in [33000,33099.9,33120,33129.9,33170,33270,33280,33400,33480,33540,34000]:
    i=abs(af-f).argmin();print('A',f,'nearest',af[i],az[i],ap[i])

fig,axs=plt.subplots(3,1,figsize=(13,11),sharex=True,layout='constrained')
axs[0].plot(af[mask],az[mask],color='#3838ac',lw=1.4,label='Piezo in free air |Z| (analyzer)')
axs[0].set_yscale('log');axs[0].set_ylabel('Piezo |Z| (Ω)')
axs[1].plot(af[mask],ap[mask],color='#8835b4',lw=1.2,label='Piezo in free air V–I phase (analyzer)')
axs[1].set_ylabel('Piezo V–I phase (°)')
axs[1].set_ylim(-130,130)
axs[2].set_ylabel('DPLL with vial + water: CT current peak (mA)')
axs[2].set_xlabel('Frequency (Hz)')
axs[2].set_xlim(32500,34000)
colors=plt.cm.tab10(np.linspace(0,1,len(dpll)))
for path,color in zip(dpll,colors):
    comments,rows=read(path)
    rows=[r for r in rows if r.get('Valid')=='1']
    f=np.array([float(r['Target_Frequency_Hz']) for r in rows]);i=np.array([float(r['Current_Peak_mA']) for r in rows]);p=np.array([float(r['Phase_Degrees']) for r in rows])
    peak=i.argmax(); label=path.stem.replace('bode_phase_response_','')
    meta=next((x for x in comments if x.startswith('# Capacitor identification metadata: ')),None)
    cap=json.loads(meta.split(': ',1)[1]).get('capacitanceNf') if meta and json.loads(meta.split(': ',1)[1]) else None
    print('DPLL',label,'rows',len(rows),'range',f.min(),f.max(),'peak',f[peak],i[peak],'phase_at_peak',p[peak],'phase_min',f[p.argmin()],p.min(),'metadata_cap',cap)
    axs[2].plot(f,i,lw=1.4,label=label,color=color)
    if label.startswith('2026-11-19'):
        axp=axs[1].twinx();axp.plot(f,p,lw=1.0,alpha=.6,color='#d2801d',label='DPLL PWM–CT phase, older run');axp.set_ylabel('DPLL PWM–CT phase (°)',color='#b46908')
for ax in axs:
    ax.axvline(33121.2,color='#0b8050',ls='--',lw=1,label='analyzer fs 33121 Hz')
    ax.axvline(33277.1,color='#a63145',ls=':',lw=1,label='analyzer fp 33277 Hz')
    ax.grid(alpha=.2)
axs[0].legend(loc='upper left',fontsize=8)
axs[1].legend(loc='upper left',fontsize=8)
axs[2].legend(loc='upper right',fontsize=7,ncol=2)
fig.suptitle('Piezo in free air (25 Nov) vs. DPLL with vial + water (19 Nov)\nDifferent acoustic load, drive and phase references: displacement here is not an isolated matching-network effect',fontsize=12)
fig.savefig(ROOT/'outputs/transducer_air_vs_dpll_vial_water.png',dpi=180)

# Standalone, shareable plots keep the two measurement definitions separate.
fig_air,axes=plt.subplots(2,2,figsize=(14,9),layout='constrained')
for col,(low,high) in enumerate(((20000,40000),(32800,33600))):
    m=(af>=low)&(af<=high)
    axes[0,col].plot(af[m],az[m],color='#3344aa',lw=1.3)
    axes[0,col].set_yscale('log')
    axes[0,col].set_ylabel('|Z| (Ω)')
    axes[0,col].set_title('20–40 kHz' if col==0 else 'Zoom: 32.8–33.6 kHz')
    axes[1,col].plot(af[m],ap[m],color='#8b36ad',lw=1.2)
    axes[1,col].set_ylabel('Phase Vpiezo − Ipiezo (°)')
    axes[1,col].set_xlabel('Frequency (Hz)')
    axes[1,col].axhline(0,color='#667788',lw=.8)
    for row in range(2):
        axes[row,col].grid(alpha=.23)
        axes[row,col].set_xlim(low,high)
        if col==1:
            axes[row,col].axvline(33121.2,color='#0b8050',ls='--',lw=1,label='fs from CSV: 33,121 Hz')
            axes[row,col].axvline(33277.1,color='#a63145',ls=':',lw=1,label='fp from CSV: 33,277 Hz')
axes[0,1].legend(loc='upper right',fontsize=8)
fig_air.suptitle('Piezo only — impedance analyzer, free air, 25 Nov 2026\n10 Hz coarse steps; isolated negative-Re points near the dip indicate measurement error',fontsize=12)
fig_air.savefig(ROOT/'outputs/bode_transducer_only_air.png',dpi=180)
plt.close(fig_air)

fig_dpll,axes=plt.subplots(2,1,figsize=(14,9),sharex=True,layout='constrained')
for path,color in zip(dpll,colors):
    comments,rows=read(path)
    rows=[r for r in rows if r.get('Valid')=='1']
    f=np.array([float(r['Target_Frequency_Hz']) for r in rows])
    i=np.array([float(r['Current_Peak_mA']) for r in rows])
    p=np.array([float(r['Phase_Degrees']) for r in rows])
    label=path.stem.replace('bode_phase_response_','')
    if label.startswith('2026-11-19'):label='Earlier DPLL sweep'
    axes[0].plot(f,i,color=color,lw=1.5,label=label)
    axes[1].plot(f,p,color=color,lw=1.3,label=label)
for ax in axes:
    ax.grid(alpha=.23)
    ax.set_xlim(32000,35000)
    ax.axvline(33121.2,color='#0b8050',ls='--',lw=1,label='Air fs (reference only)')
    ax.axvline(33277.1,color='#a63145',ls=':',lw=1,label='Air fp (reference only)')
axes[0].set_ylabel('CT current, fundamental peak (mA)')
axes[1].set_ylabel('PWM − CT phase (°)')
axes[1].set_xlabel('Frequency (Hz)')
axes[0].legend(loc='upper right',fontsize=8,ncol=2)
fig_dpll.suptitle('DPLL complete system — vial with water, 19 Nov 2026\nCurves are labeled by filenames; all five tuning CSVs incorrectly embed the same 8.26 nF metadata',fontsize=12)
fig_dpll.savefig(ROOT/'outputs/bode_dpll_vial_water.png',dpi=180)
plt.close(fig_dpll)
