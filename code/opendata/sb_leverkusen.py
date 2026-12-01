"""How Leverkusen built through the press, 2023/24 (StatsBomb open data, all 34 Bundesliga matches).

- Opponents bypassed: for a completed pass with a 360 freeze frame, the visible outfield opponents
  standing between the passer and the receiver in the direction of attack (passer x < opponent x
  < pass end x). Computed for both teams in every match, so Leverkusen can be compared with the
  sides they played.
- Team shape (explored, not published): positions of the team in possession (anonymous in 360 data)
  in every freeze frame, grouped by where the ball is, divided by how often each pitch cell was on
  camera. Even corrected, the camera following the ball overstated crowding far from it, so the
  published page uses only the pass-based views. The code is kept here to show the check.
"""
import numpy as np
import pandas as pd

from . import statsbomb as sb

TEAM = "Bayer Leverkusen"
COMPETITION = "Bundesliga 2023/24"
OWN_HALF_X = 60
THIRDS = {"Build-up (ball in own third)": (0, 40), "Middle third": (40, 80), "Final third": (80, 120)}


def match_passes(match_id: int) -> pd.DataFrame:
    ev = sb.events(match_id)
    fr = sb.frames(match_id)
    p = ev[(ev["type"] == "Pass") & ev["pass_outcome"].isna() & ev["end_x"].notna()
           & ~ev["pass_type"].isin(["Kick Off", "Throw-in", "Corner", "Free Kick", "Goal Kick"])].copy()
    bypassed, has_frame = [], []
    for eid, x0, y0, x1 in zip(p["id"], p["x"], p["y"], p["end_x"]):
        f = fr.get(eid)
        if f is None:
            bypassed.append(np.nan)
            has_frame.append(False)
            continue
        f = sb.oriented(f, x0, y0)
        xs = np.array([x for tm, actor, keeper, x, y in f[1] if not tm and not keeper])
        bypassed.append(int(((xs > x0) & (xs < x1)).sum()) if x1 > x0 else 0)
        has_frame.append(True)
    p["bypassed"] = bypassed
    p["has_frame"] = has_frame
    p["leverkusen"] = p["team"] == TEAM
    # The receiver's position slot, from his ball-receipt event
    receipts = ev[ev["type"] == "Ball Receipt*"]
    slot = {rel: pos for rels, pos in zip(receipts["related"], receipts["position"]) for rel in rels}
    p["recipient_position"] = p["id"].map(slot)
    return p.drop(columns=["related"])


CELL = 4  # yards: shape heatmap cells
_XE, _YE = np.arange(0, 121, CELL), np.arange(0, 81, CELL)
_CENTRES = np.array([(x + CELL / 2, y + CELL / 2) for x in _XE[:-1] for y in _YE[:-1]])


def phase_of(ball_x: float) -> str | None:
    return next((name for name, (a, b) in THIRDS.items() if a <= ball_x < b), None)


def match_shapes(match_id: int, team: str = TEAM):
    """Positions of `team` in possession (its own attacking direction) in each freeze frame, plus how often each
    heatmap cell was on camera in those frames (the 360 frame only shows the broadcast's visible area)."""
    from matplotlib.path import Path as MplPath
    ev = sb.events(match_id).set_index("id")
    rows = []
    coverage = {name: np.zeros(len(_CENTRES)) for name in THIRDS}
    for eid, (va, players) in sb.frames(match_id).items():
        if eid not in ev.index:
            continue
        e = ev.loc[eid]
        if e["team"] != team or e["team"] != e["possession_team"] or e["type"] not in {"Pass", "Ball Receipt*", "Carry"}:
            continue
        phase = phase_of(e["x"])
        if phase is None or len(va) < 3:
            continue
        va, players = sb.oriented((va, players), e["x"], e["y"])
        area = MplPath(va)
        coverage[phase] += area.contains_points(_CENTRES)
        # Count only players inside the visible area, so counts and coverage describe the same frames
        mates = [(x, y, actor) for tm, actor, keeper, x, y in players if tm and not keeper]
        if not mates:
            continue
        seen = area.contains_points(np.array([(x, y) for x, y, _ in mates]), radius=0.5)
        for (x, y, actor), ok in zip(mates, seen):
            if ok:
                rows.append((match_id, e["team"], e["x"], phase, x, y, actor))
    return pd.DataFrame(rows, columns=["match_id", "team", "ball_x", "phase", "x", "y", "actor"]), coverage


def season(refresh: bool = False):
    cache_p, cache_s = sb.DERIVED / "leverkusen_passes.parquet", sb.DERIVED / "leverkusen_shapes.parquet"
    cache_c = sb.DERIVED / "leverkusen_coverage.npz"
    if cache_p.exists() and cache_s.exists() and cache_c.exists() and not refresh:
        cov = np.load(cache_c)
        return pd.read_parquet(cache_p), pd.read_parquet(cache_s), {k: cov[k] for k in cov.files}
    mids = [int(m) for m in sb.matches(COMPETITION)["match_id"]]
    passes = pd.concat([match_passes(m) for m in mids], ignore_index=True)
    parts = [match_shapes(m) for m in mids]
    shapes = pd.concat([p for p, _ in parts], ignore_index=True)
    coverage = {name: sum(c[name] for _, c in parts) for name in THIRDS}
    sb.DERIVED.mkdir(parents=True, exist_ok=True)
    passes.to_parquet(cache_p, index=False)
    shapes.to_parquet(cache_s, index=False)
    np.savez(cache_c, **coverage)
    return passes, shapes, coverage


def shape_grid(shapes: pd.DataFrame, coverage: dict, phase: str, min_frames: int = 500) -> np.ndarray:
    """Average number of Leverkusen outfield players per cell per frame, among frames where the cell was visible.
    Cells seen in fewer than `min_frames` frames are NaN. Shape: (x cells, y cells)."""
    s = shapes[shapes["phase"] == phase]
    counts, _, _ = np.histogram2d(s["x"].clip(0, 119.9), s["y"].clip(0, 79.9), bins=[_XE, _YE])
    cov = coverage[phase].reshape(counts.shape)
    return np.where(cov >= min_frames, counts / np.maximum(cov, 1), np.nan)


def minutes() -> pd.DataFrame:
    return pd.concat([sb.minutes(int(m)) for m in sb.matches(COMPETITION)["match_id"]])
