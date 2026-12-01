"""StatsBomb open data: events, 360 freeze frames and lineups (downloaded by `python -m opendata.download statsbomb`).

Coordinates are StatsBomb's 120 x 80 pitch with the acting team attacking towards x = 120.
360 freeze frames use the same frame as their event, so for a ball receipt the receiver's
team attacks left to right. Freeze frames only contain players visible on the broadcast, and
about 6% of them are stored mirrored relative to their event: see `oriented`.

Data: StatsBomb open data. Credit StatsBomb when publishing.
"""
import json
import os
from functools import lru_cache
from pathlib import Path

import numpy as np
import pandas as pd

DATA_DIR = Path(os.environ.get("OPEN_DATA_DIR", Path(__file__).resolve().parent.parent / "data"))
SB_DIR = DATA_DIR / "statsbomb"
DERIVED = SB_DIR / "derived"
YARD = 0.9144  # StatsBomb units are yards on a normalised 120 x 80 pitch

COMPETITIONS = {"Euro 2024": (55, 282), "World Cup 2022": (43, 106), "Bundesliga 2023/24": (9, 281)}
PERIOD_START = {1: 0, 2: 45, 3: 90, 4: 105}

ROLE = {  # StatsBomb position -> role group
    "Goalkeeper": "GK",
    **{p: "Defender" for p in ["Right Back", "Left Back", "Right Center Back", "Left Center Back", "Center Back",
                               "Right Wing Back", "Left Wing Back"]},
    **{p: "Midfielder" for p in ["Right Defensive Midfield", "Left Defensive Midfield", "Center Defensive Midfield",
                                 "Right Center Midfield", "Left Center Midfield", "Center Midfield"]},
    **{p: "Attacking mid / winger" for p in ["Right Midfield", "Left Midfield", "Right Wing", "Left Wing",
                                            "Center Attacking Midfield", "Right Attacking Midfield",
                                            "Left Attacking Midfield"]},
    **{p: "Forward" for p in ["Center Forward", "Right Center Forward", "Left Center Forward", "Secondary Striker"]},
}


def _read(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def matches(competition: str) -> pd.DataFrame:
    comp, season = COMPETITIONS[competition]
    m = pd.json_normalize(_read(SB_DIR / "matches" / f"{comp}_{season}.json"))
    return m.assign(competition=competition)


def events(match_id: int) -> pd.DataFrame:
    """One row per event, with the fields the analyses use flattened."""
    rows = []
    for e in _read(SB_DIR / "events" / f"{match_id}.json"):
        loc = e.get("location") or [None, None]
        p, c = e.get("pass", {}), e.get("carry", {})
        end = p.get("end_location") or c.get("end_location") or e.get("shot", {}).get("end_location") or [None, None]
        rows.append({
            "id": e["id"], "index": e["index"], "period": e["period"], "minute": e["minute"], "second": e["second"],
            "type": e["type"]["name"], "possession": e["possession"], "possession_team": e["possession_team"]["name"],
            "team": e["team"]["name"], "team_id": e["team"]["id"],
            "player_id": e.get("player", {}).get("id"), "player": e.get("player", {}).get("name"),
            "position": e.get("position", {}).get("name"),
            "x": loc[0], "y": loc[1], "end_x": end[0], "end_y": end[1],
            "under_pressure": bool(e.get("under_pressure", False)),
            "pass_outcome": p.get("outcome", {}).get("name") if p else None,
            "pass_recipient_id": p.get("recipient", {}).get("id") if p else None,
            "pass_type": p.get("type", {}).get("name") if p else None,
            "receipt_outcome": e.get("ball_receipt", {}).get("outcome", {}).get("name"),
            "play_pattern": e["play_pattern"]["name"],
            "related": e.get("related_events", []),
        })
    return pd.DataFrame(rows).assign(match_id=match_id)


def frames(match_id: int) -> dict:
    """event id -> (visible_area as [(x, y), ...], [(teammate, actor, keeper, x, y), ...])."""
    path = SB_DIR / "three-sixty" / f"{match_id}.json"
    if not path.exists():
        return {}
    out = {}
    for f in _read(path):
        va = f.get("visible_area") or []
        out[f["event_uuid"]] = (list(zip(va[0::2], va[1::2])),
                                [(p["teammate"], p["actor"], p["keeper"], p["location"][0], p["location"][1])
                                 for p in f["freeze_frame"]])
    return out


def oriented(frame, x: float, y: float):
    """A freeze frame in its event's frame of reference. Some 360 frames come mirrored relative to their
    event (ball at x=112, players and visible area around x=8); detect that from the actor's position,
    or failing that from whether the event location lies in the visible area, and flip it back."""
    va, players = frame
    actor = next(((px, py) for tm, a, k, px, py in players if a), None)
    if actor is not None:
        flip = np.hypot(120 - actor[0] - x, 80 - actor[1] - y) < np.hypot(actor[0] - x, actor[1] - y)
    elif len(va) >= 3:
        from matplotlib.path import Path as MplPath
        flip = (not MplPath(va).contains_point((x, y))
                and MplPath([(120 - a, 80 - b) for a, b in va]).contains_point((x, y)))
    else:
        flip = False
    if not flip:
        return frame
    return ([(120 - a, 80 - b) for a, b in va], [(tm, a, k, 120 - px, 80 - py) for tm, a, k, px, py in players])


def _clock(text: str) -> float:
    m, s = text.split(":")
    return int(m) + int(s) / 60


def minutes(match_id: int, ev: pd.DataFrame | None = None) -> pd.DataFrame:
    """Minutes per player per position, period-aware (stoppage time in each half counts)."""
    ev = events(match_id) if ev is None else ev
    clock = ev["minute"] + ev["second"] / 60
    period_end = clock.groupby(ev["period"]).max().to_dict()
    rows = []
    for team in _read(SB_DIR / "lineups" / f"{match_id}.json"):
        for pl in team["lineup"]:
            for pos in pl["positions"]:
                p0 = pos["from_period"]
                p1 = pos["to_period"] or max(k for k in period_end if k <= 4)
                t0 = _clock(pos["from"])
                t1 = _clock(pos["to"]) if pos["to"] else period_end[p1]
                if p0 == p1:
                    mins = t1 - t0
                else:
                    mins = period_end[p0] - t0 + (t1 - PERIOD_START[p1])
                    mins += sum(period_end[k] - PERIOD_START[k] for k in range(p0 + 1, p1) if k in period_end)
                rows.append({"match_id": match_id, "team": team["team_name"], "player_id": pl["player_id"],
                             "player": pl.get("player_nickname") or pl["player_name"], "full_name": pl["player_name"],
                             "position": pos["position"], "minutes": max(mins, 0)})
    return pd.DataFrame(rows)


@lru_cache(maxsize=None)
def player_names(competition: str) -> dict:
    """player_id -> short display name (nickname where StatsBomb has one)."""
    names = {}
    for mid in matches(competition)["match_id"]:
        for team in _read(SB_DIR / "lineups" / f"{mid}.json"):
            for pl in team["lineup"]:
                names[pl["player_id"]] = pl.get("player_nickname") or pl["player_name"]
    return names
