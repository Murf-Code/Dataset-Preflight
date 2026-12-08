"""Replay the 913-image adaptive report and archived controlled score sweeps.

python tools/research/audit_adaptive_evidence.py SCAN.json [13B.zip 13E.zip 13G.zip]
No model execution. Repeated controlled mixtures reuse source images.
"""
import collections as c
import json
from pathlib import Path
import sys
from zipfile import ZipFile

import numpy as np
from scipy.stats import spearmanr


def distribution(values):
    return np.quantile(values, [0, .025, .05, .1, .25, .5, .75, 1]).round(5).tolist()


def check_scan(report):
    rows = report['records']
    refs = report['reference_summary']
    caption = np.array([r['bank_scores'] for r in rows])
    medians = np.median(caption, axis=0)
    assert len({r['sha256'] for r in rows}) == len(rows)
    assert np.allclose(medians, refs['caption_medians'])
    assert abs(spearmanr(*caption.T).statistic - refs['bank_spearman']) < 1e-12
    target_rows = [i for i, r in enumerate(rows) if r['visual_bank_scores'] is not None]
    visual = np.full_like(caption, np.nan)
    visual[target_rows] = [rows[i]['visual_bank_scores'] for i in target_rows]
    cv = np.array(refs['visual_medians'])
    local = np.array([r['evidence'] == 'compatible-peers' for r in rows])
    eligible = (~local) & np.array([r['caption_reference_agreement'] >= .75
                                   and not r['manual_keep'] and r['caption_tokens'] > 0 for r in rows])
    draws = {i: r['visual_extra'] for i, r in enumerate(rows) if r['visual_extra'] is not None}
    caption_ratio = caption / medians
    visual_ratio = visual / cv
    ratio_retry = visual_ratio.copy()
    for i, entry in draws.items():
        b = entry['pair']
        if entry['score'] is not None:
            ratio_retry[i, b] = min(ratio_retry[i, b], entry['score'] / cv[b])
    counts = c.Counter(r['evidence'] for r in rows)
    original = (caption_ratio < .5).all(axis=1) & (ratio_retry < .5).all(axis=1)
    assert int((original & eligible).sum()) == counts['repeated-low']
    print('scan',len(rows),report['wall_ms'],report['calls'],report['backend'],report['fallback'])
    print('measured',len(target_rows),'redraws',len(draws),'statuses',dict(c.Counter(r['status'] for r in rows)),'evidence',dict(counts))
    print('negative caption/visual any, both',[(int((v<0).any(axis=1).sum()),int((v<0).all(axis=1).sum())) for v in [caption,visual]])
    print('caption quantiles',*[distribution(x) for x in caption.T], 'visual selected only',*[distribution(x) for x in visual[target_rows].T])
    print('visual rank agreement on selected only',spearmanr(*visual[target_rows].T).statistic)
    print('rank caption vs visual on selected only',spearmanr(caption_ratio[target_rows].max(axis=1),visual_ratio[target_rows].max(axis=1)).statistic)
    print('redraws below original .5 median',sum(r['score'] is not None and r['score'] < .5*cv[r['pair']] for r in draws.values()))
    print('known weak before redraw', int(((caption_ratio < .5).all(axis=1)&(visual_ratio < .5).all(axis=1)&eligible).sum()))
    for threshold in [.25,.35,.4,.5,.55,.6,.7]:
        ca = (caption_ratio < threshold).all(axis=1)
        vi = (visual_ratio < threshold).all(axis=1)
        re = (ratio_retry < threshold).all(axis=1)
        print('ratio',threshold,'caption only',int(ca.sum()),'both first',int((ca&vi&eligible).sum()),
              'both with redraw',int((ca&re&eligible).sum()),'also peer-explained',int((ca&re&local).sum()),
              'caption weak but visual unmeasured',int((ca&~np.isfinite(visual[:,0])).sum()))
    mad = np.median(abs(caption-medians), axis=0)*1.4826
    print('caption scaled MAD',mad.tolist())
    for k in [1.5,2,2.5,3]:
        cutoff = medians-k*mad
        flag = (caption<cutoff).all(axis=1)
        print('MAD',k,cutoff.round(6).tolist(),int(flag.sum()),'also current repeated',int((flag&original&eligible).sum()))
    lo,hi = np.quantile(caption,[.25,.75],axis=0)
    print('both legacy Tukey fences',int((caption<lo-1.5*(hi-lo)).all(axis=1).sum()))
    membership = np.zeros((2,len(rows)),dtype=int)
    selected_sets = [[set(indices) for indices in row['reference_indices']] for row in rows]
    for banks in selected_sets:
        for b,indices in enumerate(banks):
            membership[b,list(indices)] += 1
    print('reference counts pair', rows[0]['reference_counts'],'overlap',distribution([r['caption_reference_agreement'] for r in rows]))
    print('reference frequency',*[distribution(x/len(rows)) for x in membership])
    print('both stable core',int((membership>=len(rows)/2).all(axis=0).sum()),
          'neither ever selected',int((membership==0).all(axis=0).sum()))
    for label in ['repeated-low','compatible-peers','mixed','no-signal']:
        ids = [i for i,r in enumerate(rows) if r['evidence']==label]
        print(label,'reference hits per bank mean',(membership[:,ids].mean(axis=1)/len(rows)).round(5).tolist(),
              'at least one reference use',int((membership[:,ids]>0).any(axis=0).sum()))
    print('visual panel shortlist overlap',len(set(target_rows)&set(refs['visual_references'])),
          len(set(target_rows)&set(refs['visual_controls'])))
    print('actual call ledger',8*len(rows),4*(len(set(refs['visual_controls'])|set(target_rows))+len(refs['visual_references'])),2*len(draws))


def archive(path, member):
    with ZipFile(path) as f:
        return json.loads(f.read(member))


def controls(blind, cohorts, matched):
    # The fixed half-median cut is a candidate rule under audit. It was not fitted here.
    for data, name, methods in [(blind,'corruption',('robust','local','balanced')),
                                (cohorts,'cohort',('robust','local','loo'))]:
        grouped = c.defaultdict(dict)
        for r in data['observations']:
            if r['split'] != 'test' or r['method'] not in methods:
                continue
            k=(r['method'],r.get('target',0),r['level'],r['rep'])
            v=grouped[k].setdefault(r['family'],{'variant':r.get('variant','foreign' if r['bad'] else 'valid')})
            if name=='corruption':
                v[str(r['bank'])]=r['cosine']
            else:
                v.update({'0':r['bank0']['cosine'],'2':r['bank2']['cosine']})
        out=c.defaultdict(lambda:np.zeros(4,dtype=int))
        for (method,target,level,_), rows in grouped.items():
            x=np.array([[r['0'],r['2']] for r in rows.values()])
            m=np.median(x,axis=0)
            for i,r in enumerate(rows.values()):
                v=out[method,target,level,r['variant']]
                v += [1,int((x[i]<0).all()),int((m>0).all() and (x[i]<.5*m).all()),int((m>0).all() and (x[i]<.7*m).all())]
        for (method,target,level,variant),v in sorted(out.items()):
            if level in ([0,.1,.2,.4,.5] if name=='corruption' and method=='robust' else [.2,.4,.5]):
                print(name,method,target,level,variant,'n negative .5 .7',v.tolist())
    for r in matched['blind_summary']:
        if r['split']=='test' and r['metric']=='cosine' and r['method'] in ['robust','local','loo']:
            print('matched minority',r['target'],r['method'],r['recall'],r['fpr'],r['minority_fpr'])


if __name__=='__main__':
    args=sys.argv[1:]
    if len(args) not in [1,4]:
        raise SystemExit(__doc__)
    check_scan(json.loads(Path(args[0]).read_text(encoding='utf-8')))
    if len(args)==4:
        controls(archive(args[1],'experiment-13-blind-influence.json'),
                 archive(args[2],'experiment-13e-evaluation.json'),
                 archive(args[3],'results.json'))
