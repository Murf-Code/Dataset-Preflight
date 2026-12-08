"""Experiment 13 diagnostic math. Native CPU research only; no browser integration."""
import numpy as np
import torch
import torch.nn.functional as F

def stats(e,h):
    """Residual E [P,C], frozen output input H [P,F]. Accumulate in FP64."""
    e,h=e.double(),h.double()
    return 2*e.T@h/e.numel(),h.T@h/e.numel()

def gain(e,h,d):
    e,h,d=e.double(),h.double(),d.double()
    dy=h@d.T
    return -(2*e*dy+dy.square()).mean()

def compressed_gain(g,q,d):
    g,q,d=g.double(),q.double(),d.double()
    return -(g*d).sum()-((d@q)*d).sum()

def select(method,fs,i,rng=None):
    """No labels or candidate self-reference. Caller excludes related source families."""
    pool=[j for j in range(len(fs)) if j!=i]
    if len(pool)<3: raise ValueError("Need at least three reference candidates")
    sim=fs@fs.T;k=max(3,len(pool)//2)
    if method=='loo': return pool
    if method=='robust':
        return sorted(pool,key=lambda j:np.median([sim[j,l] for l in pool if l!=j]),reverse=True)[:max(3,int(np.ceil(.75*len(pool))))]
    if method=='local': return sorted(pool,key=lambda j:sim[i,j],reverse=True)[:k]
    if method=='random':
        if rng is None: raise ValueError("Explicit RNG required")
        return rng.choice(pool,k,replace=False).tolist()
    if method=='balanced':
        chosen=[max(pool,key=lambda j:np.mean([sim[j,l] for l in pool if l!=j]))]
        while len(chosen)<k:chosen.append(min([j for j in pool if j not in chosen],key=lambda j:max(sim[j,l] for l in chosen)))
        return chosen
    raise ValueError(method)

def pair_stats(records):
    """Four disjoint banks: candidate/ref pairs (0,1) and (2,3)."""
    pairs={}
    for b,c in [(0,1),(2,3)]:
        gt=torch.stack([r['banks'][b]['g'] for r in records]).double()
        rt=torch.stack([r['banks'][c]['g'] for r in records]).double()
        g,ref=gt.mean(1),rt.mean(1)
        q=torch.stack([r['banks'][c]['q'] for r in records]).double()
        norms=g.flatten(1).norm(dim=1)
        d=-g/norms[:,None,None].clamp_min(1e-20)
        lin=-d.flatten(1)@ref.flatten(1).T
        cur=(d.transpose(1,2)@d).flatten(1)@q.flatten(1).T
        if cur.min() < -1e-12: raise ValueError('negative curvature')
        gram=ref.flatten(1)@ref.flatten(1).T
        fs=torch.stack([r['banks'][b]['f'] for r in records]).double()
        fs=F.normalize(fs,dim=1)
        same=torch.stack([F.normalize(gt[:,t].flatten(1),dim=1)@F.normalize(rt[:,t].flatten(1),dim=1).T for t in range(gt.shape[1])])
        pairs[b]=tuple(x.numpy() for x in [lin,cur,gram,fs,norms,same])
    return pairs

def score(pairs,ids,i,refs,b,etas=(.0001,.001,.01,.1)):
    if not refs or i in refs: raise ValueError("Empty or self-containing reference")
    lin,cur,gram,fs,norms,same=pairs[b];ii=ids[i];jj=[ids[j] for j in refs]
    l=float(lin[ii,jj].mean());q=float(cur[ii,jj].mean());n=float(np.sqrt(max(0,gram[np.ix_(jj,jj)].mean())))
    result={'cosine':l/max(n,1e-20),'neighbor':float(np.median(fs[ii]@fs[jj].T)),
            'same_timestep_cosine':same[:,ii,jj].mean(1).tolist(),'curvature':q}
    for eta in etas: result['gain_'+str(eta)]=eta*l-eta*eta*q
    eta=.001*norms[ii];result['natural_gain']=eta*l-eta*eta*q
    return result

def auc(good,bad):
    good=np.asarray(good);bad=np.asarray(bad)
    return float(np.mean((good[:,None]>bad)+.5*(good[:,None]==bad))) if len(good) and len(bad) else None
