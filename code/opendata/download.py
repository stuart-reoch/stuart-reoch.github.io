"""Download the open data used by the projects. Files already on disk are skipped, so it can be re-run.

    python -m opendata.download statsbomb      # events, 360 frames, lineups (~1.6 GB)
    python -m opendata.download skillcorner    # SkillCorner repo + tracking for the replayed match (~120 MB)

Data lands in $OPEN_DATA_DIR (default: ./data next to this package).
StatsBomb: https://github.com/statsbomb/open-data (credit StatsBomb when publishing)
SkillCorner: https://github.com/SkillCorner/opendata (MIT; credit SkillCorner)
"""
import io
import json
import sys
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import requests

from .statsbomb import COMPETITIONS, DATA_DIR

SB_RAW = "https://raw.githubusercontent.com/statsbomb/open-data/master/data"
SC_ZIP = "https://github.com/SkillCorner/opendata/archive/refs/heads/master.zip"
SC_LFS = "https://media.githubusercontent.com/media/SkillCorner/opendata/master/data/matches/{m}/{m}_tracking_extrapolated.jsonl"
REPLAY_MATCHES = [1925299]   # tracking (Git LFS, ~97 MB per match) is only needed for the replayed press


def fetch(url: str, path: Path, retries: int = 4) -> int:
    if path.exists():
        return 0
    path.parent.mkdir(parents=True, exist_ok=True)
    for attempt in range(1, retries + 1):
        try:
            r = requests.get(url, timeout=(30, 300))
            r.raise_for_status()
            tmp = path.with_suffix(path.suffix + ".tmp")
            tmp.write_bytes(r.content)
            tmp.replace(path)
            return len(r.content)
        except Exception:
            if attempt == retries:
                raise
            time.sleep(5 * attempt)


def statsbomb() -> None:
    out = DATA_DIR / "statsbomb"
    for name, (comp, season) in COMPETITIONS.items():
        mpath = out / "matches" / f"{comp}_{season}.json"
        fetch(f"{SB_RAW}/matches/{comp}/{season}.json", mpath)
        ids = [m["match_id"] for m in json.loads(mpath.read_text(encoding="utf-8"))]
        jobs = [(f"{SB_RAW}/{kind}/{m}.json", out / kind / f"{m}.json") for kind in ("events", "three-sixty", "lineups") for m in ids]
        with ThreadPoolExecutor(8) as pool:
            futures = [pool.submit(fetch, url, path) for url, path in jobs]
            failed = [f for f in as_completed(futures) if f.exception()]
        print(f"{name}: {len(ids)} matches, {len(jobs) - len(failed)}/{len(jobs)} files ok", flush=True)


def skillcorner() -> None:
    out = DATA_DIR / "skillcorner"
    if not (out / "opendata-master").exists():
        r = requests.get(SC_ZIP, timeout=(30, 600))
        r.raise_for_status()
        zipfile.ZipFile(io.BytesIO(r.content)).extractall(out)
    for m in REPLAY_MATCHES:
        path = out / "opendata-master" / "data" / "matches" / str(m) / f"{m}_tracking_extrapolated.jsonl"
        if path.exists() and path.stat().st_size < 1000:   # the zip only holds a Git LFS pointer
            path.unlink()
        fetch(SC_LFS.format(m=m), path)
    print("SkillCorner open data ready in", out / "opendata-master")


if __name__ == "__main__":
    for what in sys.argv[1:] or ["statsbomb", "skillcorner"]:
        {"statsbomb": statsbomb, "skillcorner": skillcorner}[what]()
