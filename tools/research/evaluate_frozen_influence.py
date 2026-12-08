"""Experiments 13B/E. Evaluate cached statistics without inference or training.
Labels determine benchmark mixtures, oracle and metrics, not blind reference selection.
Use only trusted local tensor caches. Cohort labels are not proven harm labels.
"""
import argparse,json,time,itertools
from collections import defaultdict
import numpy as np,torch
from scipy.stats import spearmanr
from frozen_influence import select,pair_stats,score,auc

def evaluate(records,mode,reps=None):
    pairs=pair_stats(records);rows=[]
    cohort=mode=='cohort';reps=reps or (30 if cohort else 12)
    methods=['oracle','loo','robust','local'] if cohort else ['oracle','loo','robust','local','balanced','random']
    metrics=['cosine','neighbor','gain_0.0001','gain_0.001','gain_0.01','gain_0.1','natural_gain','negative_raw_loss']
    if not cohort:metrics.append('spatial_coherence')
    lookup={(r['family'],r['variant']):i for i,r in enumerate(records)} if not cohort else {}
    for split in ['dev','test']:
        for target in ([0,1] if cohort else [0]):
            if cohort:
                good=[i for i,r in enumerate(records) if r['split']==split and r['cohort']==target];bad=[i for i,r in enumerate(records) if r['split']==split and r['cohort']!=target]
                if min(len(good),len(bad))<10:raise ValueError('Need 10 independent sources per cohort and split')
            else:offset=0 if split=='dev' else 10
            for level in ([.1,.2,.4,.5] if cohort else [0,.1,.2,.4,.5]):
                for rep in range(reps):
                    if cohort:
                        rng=np.random.default_rng(13900+int(level*100)*10+rep+1000*target+(2000 if split=='test' else 0));nb=round(10*level);ids=rng.permutation([*rng.choice(good,10-nb,replace=False),*rng.choice(bad,nb,replace=False)]).tolist();labels=[records[i]['cohort']!=target for i in ids]
                    else:
                        rng=np.random.default_rng(1300+offset*100+int(level*100)*100+rep);badset=set(rng.choice(10,round(level*10),replace=False).tolist());ids=[];labels=[]
                        for j in range(10):
                            f=offset+j;v=('blur' if f%2==0 else 'noise') if j in badset else ('brightness' if (f,'brightness') in lookup and rep%2==0 else 'original');ids.append(lookup[f,v]);labels.append(j in badset)
                        order=rng.permutation(10);ids=[ids[j] for j in order];labels=[labels[j] for j in order]
                    for i,ii in enumerate(ids):
                        for method in methods:
                            values=[];cont=[]
                            for b in [0,2]:
                                fs=pairs[b][3][ids];refs=[j for j in range(10) if j!=i and not labels[j]] if method=='oracle' else select(method,fs,i,rng)
                                v=score(pairs,ids,i,refs,b);v['negative_raw_loss']=-float(np.mean(records[ii]['banks'][b]['loss']))
                                if not cohort:v['spatial_coherence']=records[ii]['banks'][b]['spatial']
                                values.append(v);cont.append(np.mean([labels[j] for j in refs]))
                            rows.append({'split':split,'target':target,'level':level,'rep':rep,'family':records[ii]['family'],'bad':labels[i],'method':method,'ref_contamination':float(np.mean(cont)),'bank0':values[0],'bank2':values[1],**{m:float(np.mean([v[m] for v in values])) for m in metrics}})
    summary=[]
    for target in ([0,1] if cohort else [0]):
        for method in methods:
            for metric in metrics:
                dev=[r[metric] for r in rows if r['split']=='dev' and r['target']==target and r['level']==.2 and r['method']==method and not r['bad']];threshold=float(np.quantile(dev,.1))
                for split in ['dev','test']:
                    for level in ([.1,.2,.4,.5] if cohort else [0,.1,.2,.4,.5]):
                        rr=[r for r in rows if r['split']==split and r['target']==target and r['level']==level and r['method']==method];good=[r[metric] for r in rr if not r['bad']];bad=[r[metric] for r in rr if r['bad']]
                        rho=float(spearmanr([r['bank0'][metric] for r in rr],[r['bank2'][metric] for r in rr]).statistic)
                        summary.append({'target':target,'method':method,'metric':metric,'split':split,'level':level,'auc':auc(good,bad),'recall':float(np.mean(np.array(bad)<threshold)) if bad else None,'fpr':float(np.mean(np.array(good)<threshold)),'threshold':threshold,'bank_spearman':rho if np.isfinite(rho) else None,'mean_reference_contamination':float(np.mean([r['ref_contamination'] for r in rr]))})
    return {'schema':'frozen-influence-benchmark-v1','complete':True,'mode':mode,'independent_sources':len(set(r['family'] for r in records)),'repeated_mixtures':reps,'summary':summary,'observations':rows,'limitations':'Repeated mixtures are not independent sources; cohort membership is not a verified training-harm label. No causal LoRA outcome.'}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('stats');p.add_argument('output');p.add_argument('--mode',choices=['corruption','cohort'],required=True);p.add_argument('--reps',type=int);a=p.parse_args();torch.set_num_threads(4);start=time.perf_counter();r=evaluate(torch.load(a.stats,weights_only=True),a.mode,a.reps);r['eval_s']=time.perf_counter()-start;json.dump(r,open(a.output,'w'),indent=2,allow_nan=False);print('complete',r['eval_s'])
