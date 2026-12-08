"""Retrospective browser cutoff audit using saved Experiment 13B/E JSON.
No model forward passes or user data uploads. Confirmation sets were inspected
in prior research; not a new independent validation. No production changes.
Usage: python tools/research/audit_scan_cutoffs.py BLIND.json COHORT.json OUTPUT.json
"""
import argparse,collections,json
import numpy as np
from scipy.stats import spearmanr

def collect(data,name):
    groups=collections.defaultdict(dict)
    for r in data['observations']:
        if r['method']!='robust':continue
        k=(r['split'],r.get('target',0),r['level'],r['rep']);f=r['family']
        if name=='corruption':
            v=groups[k].setdefault(f,{'bad':r['bad']})
            v[str(r['bank'])]=r['cosine']
        else:
            groups[k][f]={'bad':r['bad'],'0':r['bank0']['cosine'],'2':r['bank2']['cosine']}
    for (split,target,level,rep),rows in groups.items():
        v=list(rows.values());x=np.array([a['0'] for a in v]);y=np.array([a['2'] for a in v]);bad=np.array([a['bad'] for a in v]);med=[np.median(x),np.median(y)]
        rho=float(spearmanr(x,y).statistic);stable=np.isfinite(rho) and rho>=.5
        fences=[]
        for q in [x,y]:
            q1,q3=np.quantile(q,[.25,.75]);fences.append(q1-1.5*(q3-q1) if len(q)>=10 and q3-q1>1e-6 else None)
        if stable and all(q is not None for q in fences):
            red=(x<fences[0])&(y<fences[1]);green=(x>=fences[0])&(y>=fences[1])&(x>0)&(y>0)
        else:red=green=np.zeros(len(x),dtype=bool)
        ratio=np.maximum(x/med[0],y/med[1]) if min(med)>1e-6 else np.full(len(x),np.inf)
        yield dict(name=name,split=split,target=target,level=level,rep=rep,bad=bad,stable=stable,red=red,green=green,ratio=ratio)

def metrics(rows,predict):
    flag=np.concatenate([predict(r) for r in rows]);bad=np.concatenate([r['bad'] for r in rows])
    return dict(recall=float(flag[bad].mean()) if bad.any() else None,fpr=float(flag[~bad].mean()),detected=int((flag&bad).sum()),bad_total=int(bad.sum()),fp=int((flag&~bad).sum()),good_total=int((~bad).sum()))

def run(blind,cohort):
    rows=[*collect(blind,'corruption'),*collect(cohort,'cohort')]
    key=lambda r:(r['name'],r['target'],r['level'])
    dev=[r for r in rows if r['split']=='dev' and r['level']<=.2]
    test=[r for r in rows if r['split']=='test']
    groups=sorted({key(r) for r in dev});opts=[]
    for threshold in np.arange(.05,1.01,.05):
        pred=lambda r:(r['ratio']<threshold)&r['stable']
        mm=[metrics([r for r in dev if key(r)==g],pred) for g in groups]
        recall=[v['recall'] for v in mm if v['recall'] is not None];fpr=max(v['fpr'] for v in mm)
        if fpr<=.1:opts.append((min(recall),float(np.mean(recall)),-fpr,float(threshold)))
    if not opts:raise ValueError('No threshold meets development constraint')
    best=max(opts);threshold=best[-1];results=[]
    for g in sorted({key(r) for r in test}):
        rr=[r for r in test if key(r)==g]
        results.append(dict(experiment=g[0],target=g[1],contamination=g[2],mixtures=len(rr),browser=metrics(rr,lambda r:r['red']),alternative=metrics(rr,lambda r:(r['ratio']<threshold)&r['stable']),defective_green=int(sum((r['green']&r['bad']).sum() for r in rr))))
    return dict(schema='retrospective-scan-cutoff-v1',threshold=threshold,dev_worst_recall=best[0],dev_mean_recall=best[1],dev_max_fpr=-best[2],results=results,limitations='Native cached scores, not a new browser inference or independent confirmation; mixtures reuse source families. Do not deploy cutoff without new data.')

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('blind');p.add_argument('cohort');p.add_argument('output');a=p.parse_args()
    with open(a.blind) as f:blind=json.load(f)
    with open(a.cohort) as f:cohort=json.load(f)
    with open(a.output,'w') as f:json.dump(run(blind,cohort),f,indent=2,allow_nan=False)
