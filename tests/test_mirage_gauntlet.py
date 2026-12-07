import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from PIL import Image, ImageDraw
from experiments import mirage_gauntlet as g


class FakeMirage:
    def describe(self, image, **options):
        return {"objects":[{"name":"person","score":.8,"bbox":[100,100,900,900],
                            "mask":[[[100,100],[900,100],[900,900],[100,900]]],
                            "description":{"color":"blue"}}],
                "regions":[],"text":[{"string":"abc","score":.5}],"scene":{"setting":"outside"},
                "relations":[],"events":[]}

    def extract(self, image, form, **options):
        key, rule = next(iter(form.items()))
        choice = "person" if "person" in rule["enum"] else rule["enum"][0]
        return {"form":{key:{"value":choice,"probabilities":{choice:.8,"-":.2}}}}


class Tests(unittest.TestCase):
    def test_abstention(self):
        a=g.form_answer({"form":{"x":{"value":None,"probabilities":{"-":.7,"person":.3}}}},"x")
        self.assertTrue(a["abstained"])
        self.assertIsNone(a["selected_probability"])
        self.assertEqual(a["abstain_probability"],.7)
        self.assertIsNone(g.comparison(a,a)["same_label"])

    def test_geometry_and_metrics(self):
        a=Image.new("RGB",(128,128),"gray")
        b=a.copy()
        ImageDraw.Draw(b).rectangle((32,32,96,96),fill="white")
        self.assertGreater(g.pixel_metrics(b)["laplacian_variance"],g.pixel_metrics(a)["laplacian_variance"])
        obj=FakeMirage().describe(b)["objects"][0]
        self.assertAlmostEqual(g.mask_metrics(obj)["coverage"],.64,delta=.02)
        self.assertEqual(g.mask_metrics({"mask":[]})["coverage"],None)

    def test_full_pipeline_and_no_mutation(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t); folder=root/"images"; folder.mkdir()
            for i in range(10):
                p=folder/f"{i}.png"
                Image.new("RGB",(48,48),"blue").save(p)
                if i:
                    p.with_suffix(".txt").write_text("person blue outside")
            before={p.name:p.read_bytes() for p in folder.iterdir()}
            with contextlib.redirect_stdout(io.StringIO()):
                rows=g.run(folder,root/"report",FakeMirage())
            self.assertEqual(len(rows),120)
            self.assertEqual([r["stage"] for r in rows[:12]],list(g.STAGES))
            self.assertEqual(rows[9]["status"],"unavailable")
            self.assertEqual(rows[10]["summary"]["agreement"],1)
            self.assertEqual(len(rows[10]["summary"]["variants"]),8)
            self.assertEqual(len((root/"report"/"stages.jsonl").read_text().splitlines()),120)
            self.assertTrue(json.loads((root/"report"/"report.json").read_text())["metadata"]["complete"])
            self.assertEqual(before,{p.name:p.read_bytes() for p in folder.iterdir()})

    def test_failure_does_not_abort(self):
        class Broken(FakeMirage):
            def extract(self,*args,**kwargs):
                raise RuntimeError("test")
        im=Image.new("RGB",(48,48))
        r=g.Gauntlet(Broken())
        ctx={}
        self.assertEqual(r.run_stage("subject_recognition",im,ctx)["status"],"error")
        self.assertEqual(r.run_stage("scene_comprehension",im,ctx)["status"],"measured")
        self.assertEqual(r.run_stage("caption_agreement",im,ctx)["status"],"unavailable")

    def test_selection(self):
        with tempfile.TemporaryDirectory() as t:
            p=Path(t)
            for i in range(15):
                (p/f"{i}.jpg").touch()
            self.assertEqual(g.sample(p,42),g.sample(p,42))
            self.assertEqual(len(set(g.sample(p,42))),10)
            self.assertNotEqual(g.sample(p,42),g.sample(p,43))


if __name__=="__main__":
    unittest.main()
