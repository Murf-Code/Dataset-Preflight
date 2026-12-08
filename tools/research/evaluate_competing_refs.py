"""Reference-guided cohort proxy; dev anchors only, disjoint test candidates."""
import argparse,json,time
import numpy as np,torch
from scipy.stats import spearmanr
from pathlib import Path
import frozen_influence as m

def run(records):
    pairs=m.pair_stats(records);ids=list(range(len(records)));metrics=['cosine','neighbor','gain_0.0001','gain_0.001','gain_0.01','gain_0.1','natural_gain'];obs=[]
    for i,r in enumerate(records):
        anchors=[[j for j,x in enumerate(records) if x['split']=='dev' and x['cohort']==k and i!=j] for k in [0,1]]
        banks=[]
        for b in [0,2]:
            a,c=[m.score(pairs,ids,i,ref,b) for ref in anchors];banks.append({v:a[v]-c[v] for v in metrics})
        obs.append({'family':r['family'],'split':r['split'],'cohort':r['cohort'],'bank0':banks[0],'bank2':banks[1],**{v:float(np.mean([b[v] for b in banks])) for v in metrics}})
    summary=[]
    for metric in metrics:
        for target in [0,1]:
            sign=1 if target==0 else -1;dev=[sign*r[metric] for r in obs if r['split']=='dev' and r['cohort']==target];threshold=float(np.quantile(dev,.1));test=[r for r in obs if r['split']=='test'];good=[sign*r[metric] for r in test if r['cohort']==target];bad=[sign*r[metric] for r in test if r['cohort']!=target];summary.append({'target':target,'metric':metric,'auc':m.auc(good,bad),'recall':float(np.mean(np.array(bad)<threshold)),'fpr':float(np.mean(np.array(good)<threshold)),'threshold':threshold,'zero_margin_accuracy':float(np.mean([(r[metric]>0)==(r['cohort']==0) for r in test])),'bank_spearman':float(spearmanr([r['bank0'][metric] for r in test],[r['bank2'][metric] for r in test]).statistic)})
    return {'schema':'experiment-13e-competing-reference-v1','complete':True,'summary':summary,'observations':obs,'limitations':'Known cohort labels used to choose development anchors. Test candidates disjoint. Cohort labels do not establish true training utility.'}
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('stats');p.add_argument('output');a=p.parse_args();torch.set_num_threads(4);json.dump(run(torch.load(a.stats,weights_only=True)),open(a.output,'w'),indent=2,allow_nan=False)
