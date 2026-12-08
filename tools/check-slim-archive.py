"""Measure a real deflated ZIP of the distributable directory, never the offline build."""
from pathlib import Path
import zipfile, tempfile
root=Path("dist")
with tempfile.TemporaryDirectory() as tmp:
    target=Path(tmp)/"app.zip"
    with zipfile.ZipFile(target,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
        for path in sorted(root.rglob("*")):
            if path.is_file():
                assert path.stat().st_size<=10_000_000,path
                z.write(path,path.relative_to(root).as_posix())
    size=target.stat().st_size
    encoded=(size+2)//3*4
    print(f"Measured slim ZIP: {size} bytes; base64: {encoded} bytes",flush=True)
    assert size<=7_000_000 and encoded<9_500_000,"Slim ZIP exceeds safe host budget"
