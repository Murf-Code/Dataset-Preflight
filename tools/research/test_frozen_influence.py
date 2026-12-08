"""Run with python -m unittest discover -s tools/research -p 'test_*.py'."""
import unittest
import torch
import numpy as np
from frozen_influence import stats,gain,compressed_gain,select,pair_stats,score,auc
class InfluenceTest(unittest.TestCase):
    def test_exact_math(self):
        gen=torch.Generator().manual_seed(13)
        h=torch.randn(256,512,generator=gen,dtype=torch.float64)
        e=torch.randn(256,128,generator=gen,dtype=torch.float64)
        g,q=stats(e,h);u=torch.zeros_like(g);u[1,2]=1e-4
        fd=-(gain(e,h,u)-gain(e,h,-u))/(2e-4)
        self.assertLess(float(abs(fd-g[1,2])),1e-10)
        for eta in [.0001,.001,.01,.1]:
            d=-g/g.norm()*eta
            direct=gain(e,h,d);compressed=compressed_gain(g,q,d)
            self.assertLess(float(abs(direct-compressed)),1e-12)
            self.assertLessEqual(float(compressed),float(-(g*d).sum())+1e-12)
    def test_blind_selection(self):
        fs=np.array([[1.,0.]]*8+[[0.,1.]]*2)
        for i in range(10):
            refs=select('robust',fs,i)
            self.assertNotIn(i,refs)
            self.assertTrue(all(j<8 for j in refs))
    def test_pair_statistics(self):
        gen=torch.Generator().manual_seed(27);records=[]
        for i in range(6):
            banks=[]
            for b in range(4):
                hs=[torch.randn(8,4,generator=gen,dtype=torch.float64) for _ in range(2)]
                es=[torch.randn(8,3,generator=gen,dtype=torch.float64) for _ in range(2)]
                s=[stats(e,h) for e,h in zip(es,hs)]
                banks.append({'g':torch.stack([g for g,q in s]),'q':torch.stack([q for g,q in s]).mean(0),'f':torch.ones(4)})
            records.append({'banks':banks})
        pairs=pair_stats(records);v=score(pairs,list(range(6)),0,[1,2,3],0)
        g=records[0]['banks'][0]['g'].mean(0);d=-g/g.norm()*.001
        expected=torch.stack([compressed_gain(records[j]['banks'][1]['g'].mean(0),records[j]['banks'][1]['q'],d) for j in [1,2,3]]).mean()
        self.assertAlmostEqual(v['gain_0.001'],float(expected),places=12)
        self.assertEqual(auc([2,3],[0,1]),1)
        self.assertEqual(auc([1],[1]),.5)
if __name__=='__main__':unittest.main()
