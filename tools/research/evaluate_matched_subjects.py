"""Matched subject/cohort diagnostic. No labels reach automatic reference selection.
Development and confirmation are disjoint; repeated mixtures are not independent images.
"""
import argparse,itertools,json,torch,numpy as np
from scipy.stats import spearmanr
from frozen_influence import pair_stats,score,select,auc

def evaluate(records):
 pairs=pair_stats(records);ids=list(range(len(records)));metrics=['cosine','gain_0.001','neighbor','negative_raw_loss'];obs=[];guided=[]
 def val(i,refs,b,metric):
  if metric=='negative_raw_loss':return -float(np.mean(records[i]['banks'][b]['loss']))
  return score(pairs,ids,i,refs,b)[metric]
 def pool(split,cohort,sub):return [i for i,r in enumerate(records) if r['split']==split and r['cohort']==cohort and r['subject']==sub]
 if len(records)!=24 or any(len(pool(s,c,t))!=3 for s,c,t in itertools.product(['dev','test'],[0,1],['wolf','fox'])):raise ValueError('Expected 3 sources per split/cohort/subject cell')
 if len({r['family'] for r in records})!=24:raise ValueError('Duplicate source family')
 for i,r in enumerate(records):
  if r['split']!='test':continue
  other='fox' if r['subject']=='wolf' else 'wolf'
  for anchor_subject in [r['subject'],other]:
   refs=[pool('dev',c,anchor_subject) for c in [0,1]]
   for metric in metrics[:-1]:
    bank=[val(i,refs[0],b,metric)-val(i,refs[1],b,metric) for b in [0,2]]
    guided.append(dict(i=i,cohort=r['cohort'],subject=r['subject'],anchor_subject=anchor_subject,opposite=anchor_subject==other,metric=metric,margin=float(np.mean(bank)),bank=bank))
 anchor_results=[]
 for c in [0,1]:
  for sub in ['wolf','fox']:
   other='fox' if sub=='wolf' else 'wolf';refs=pool('dev',c,sub)
   good=pool('test',c,other);bad=pool('test',1-c,sub)
   for metric in metrics:
    a=[np.mean([val(i,refs,b,metric) for b in [0,2]]) for i in good];z=[np.mean([val(i,refs,b,metric) for b in [0,2]]) for i in bad]
    anchor_results.append(dict(target=c,anchor_subject=sub,metric=metric,valid_other_subject_scores=[float(x) for x in a],foreign_same_subject_scores=[float(x) for x in z],auc=auc(a,z)))
 for split in ['dev','test']:
  for c in [0,1]:
   for majority in ['wolf','fox']:
    minority='fox' if majority=='wolf' else 'wolf'
    ma=pool(split,c,majority);mi=pool(split,c,minority);foreign=pool(split,1-c,majority)
    for small,bad in itertools.product(mi,foreign):
     mixture=ma+[small,bad];np.random.default_rng(130700+small*101+bad*17+c).shuffle(mixture)
     for j,i in enumerate(mixture):
      for method in ['robust','loo','local','oracle']:
       per=[]
       for b in [0,2]:
        refs=[k for k,v in enumerate(mixture) if k!=j and v!=bad] if method=='oracle' else select(method,pairs[b][3][mixture],j)
        refids=[mixture[k] for k in refs];v=score(pairs,ids,i,refids,b);v['negative_raw_loss']=-float(np.mean(records[i]['banks'][b]['loss']));per.append(v)
       obs.append(dict(split=split,target=c,majority=majority,minority=minority,candidate=i,role='foreign' if i==bad else 'valid_minority' if i==small else 'valid_majority',mixture=mixture,method=method,**{m:float(np.mean([p[m] for p in per])) for m in metrics}))
 summary=[]
 for c in [0,1]:
  for method in ['robust','loo','local','oracle']:
   for metric in metrics:
    dev=[r[metric] for r in obs if r['split']=='dev' and r['target']==c and r['method']==method and r['role']!='foreign'];threshold=float(np.quantile(dev,.1))
    for split in ['dev','test']:
     rows=[r for r in obs if r['split']==split and r['target']==c and r['method']==method];a=[r[metric] for r in rows if r['role']=='valid_majority'];m=[r[metric] for r in rows if r['role']=='valid_minority'];z=[r[metric] for r in rows if r['role']=='foreign'];summary.append(dict(target=c,method=method,metric=metric,split=split,threshold=threshold,auc=auc(a+m,z),minority_auc=auc(m,z),recall=float(np.mean(np.array(z)<threshold)),fpr=float(np.mean(np.array(a+m)<threshold)),minority_fpr=float(np.mean(np.array(m)<threshold)),majority_fpr=float(np.mean(np.array(a)<threshold)),counts=dict(majority=len(a),minority=len(m),foreign=len(z))))
 gs=[]
 for metric in metrics[:-1]:
  for opp in [False,True]:
   q=[r for r in guided if r['metric']==metric and r['opposite']==opp];gs.append(dict(metric=metric,opposite_subject_anchors=opp,accuracy=float(np.mean([(r['margin']>0)==(r['cohort']==0) for r in q])),both_banks_accuracy=float(np.mean([all((v>0)==(r['cohort']==0) for v in r['bank']) for r in q])),auc=auc([r['margin'] for r in q if r['cohort']==0],[r['margin'] for r in q if r['cohort']==1]),bank_spearman=float(spearmanr([r['bank'][0] for r in q],[r['bank'][1] for r in q]).statistic),count=len(q)))
 return dict(schema='experiment-13g-matched-subject-v1',complete=True,independent_sources=len(records),protocol='24 matched-tag images, 2 cohorts x 2 subjects x 2 splits x 3 sources. Learned null context; four banks at t .5/.7; blind mixtures: 3 valid majority, 1 valid minority, 1 foreign same as majority. Threshold 10th percentile valid dev per target. Labels used only to build mixtures, oracle and evaluation. Cohorts are proxies for style, not established artist attribution or utility.',blind_summary=summary,anchor_contrast=anchor_results,guided_summary=gs,guided_observations=guided,blind_observations=obs)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('stats');p.add_argument('output');a=p.parse_args();torch.set_num_threads(4);r=evaluate(torch.load(a.stats,weights_only=True));json.dump(r,open(a.output,'w'),indent=2,allow_nan=False)
 for x in r['blind_summary']:
  if x['split']=='test' and x['metric']=='cosine':print(x)
 print('GUIDED',r['guided_summary']);print('ANCHOR',[(x['target'],x['anchor_subject'],x['auc']) for x in r['anchor_contrast'] if x['metric']=='cosine'])
