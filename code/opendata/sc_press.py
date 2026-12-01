"""Anatomy of a press: SkillCorner open data, A-League 2024/25 (20 matches with tracking and dynamic events).

SkillCorner's definitions (Dynamic Events specification, Feb 2025):
- An on-ball engagement is a defender moving to pressure the player in possession. Inside a
  *pressing chain* it is "pressing"; on its own it is "pressure"; running back towards the ball
  carrier is a "recovery press"; pressure within 3 s of losing the ball is a "counter press".
- A pressing chain is at least two of the opponent's player possessions, within 4 s of each other,
  that each receive a pressing / counter-press / recovery-press engagement, while the opponent is
  in a build-up, direct or create phase. It ends in a *regain*, a *disruption* (ball knocked loose)
  or nothing (the opponent kept the ball).

Dynamic-event coordinates are metres from the centre spot in the acting team's direction of play,
so for an engagement x > 0 means pressing in the opponent's half.
"""
import json
import os
from functools import lru_cache
from pathlib import Path

import pandas as pd

DATA_DIR = Path(os.environ.get("OPEN_DATA_DIR", Path(__file__).resolve().parent.parent / "data"))
SC_DIR = DATA_DIR / "skillcorner" / "opendata-master" / "data"
FPS = 10
THIRD = 105 / 6  # 17.5m: thirds run -52.5..-17.5..17.5..52.5


def match_ids() -> list[int]:
    return [m["id"] for m in json.loads((SC_DIR / "matches.json").read_text(encoding="utf-8"))]


@lru_cache(maxsize=None)
def match_info(match_id: int) -> dict:
    return json.loads((SC_DIR / "matches" / str(match_id) / f"{match_id}_match.json").read_text(encoding="utf-8"))


@lru_cache(maxsize=None)
def events() -> pd.DataFrame:
    return pd.concat([pd.read_csv(SC_DIR / "matches" / str(m) / f"{m}_dynamic_events.csv", low_memory=False)
                      for m in match_ids()], ignore_index=True)


@lru_cache(maxsize=None)
def phases() -> pd.DataFrame:
    return pd.concat([pd.read_csv(SC_DIR / "matches" / str(m) / f"{m}_phases_of_play.csv") for m in match_ids()],
                     ignore_index=True)


def zone(x: float) -> str:
    if x < -THIRD:
        return "Own third"
    if x < 0:
        return "Own half, middle third"
    if x < THIRD:
        return "Opponent half, middle third"
    return "Final third"


def chains() -> pd.DataFrame:
    """One row per pressing chain, from the pressing team's point of view."""
    ev = events()
    obe = ev[(ev["event_type"] == "on_ball_engagement") & (ev["pressing_chain"] == True)].sort_values(["match_id", "frame_start"])
    pp = ev[ev["event_type"] == "player_possession"]
    g = obe.groupby(["match_id", "pressing_chain_index"])
    out = g.agg(team=("team_shortname", "first"), team_id=("team_id", "first"), period=("period", "first"),
                engagements=("event_id", "size"), players=("player_id", "nunique"),
                end=("pressing_chain_end_type", "first"), f0=("frame_start", "min"), f1=("frame_end", "max"),
                x=("x_start", "first"), y=("y_start", "first"), x_max=("x_start", "max"),
                phase=("team_out_of_possession_phase_type", "first"), first_type=("event_subtype", "first"),
                forced_back=("force_backward", "max")).reset_index()
    out["end"] = out["end"].fillna("kept")
    out["regain"] = out["end"] == "regain"
    out["won_back"] = out["end"].isin(["regain", "disruption"])
    out["seconds"] = (out["f1"] - out["f0"]) / FPS
    out["zone"] = out["x"].map(zone)
    # Did the pressing team's possession after a regain lead to a shot? (possession starting within 3 s of the chain's end)
    shot = []
    for r in out.itertuples():
        if not r.regain:
            shot.append(False)
            continue
        nxt = pp[(pp["match_id"] == r.match_id) & (pp["team_id"] == r.team_id) & pp["frame_start"].between(r.f1 - 10, r.f1 + 30)]
        shot.append(bool(nxt["lead_to_shot"].fillna(False).astype(bool).any()))
    out["shot_after"] = shot
    opp = {}
    for m in out["match_id"].unique():
        info = match_info(int(m))
        h, a = info["home_team"], info["away_team"]
        opp[(m, h["id"])], opp[(m, a["id"])] = a["short_name"], h["short_name"]
    out["opponent"] = [opp[(m, t)] for m, t in zip(out["match_id"], out["team_id"])]
    return out


def team_table(ch: pd.DataFrame) -> pd.DataFrame:
    """Per team: pressing chains per 100 opponent build-up/create/direct phases, outcomes and height."""
    ph = phases()
    pressable = ph[ph["team_in_possession_phase_type"].isin(["build_up", "create", "direct"])]
    rows = []
    for team, g in ch.groupby("team"):
        mids = g["match_id"].unique()
        team_id = g["team_id"].iloc[0]
        opp_phases = pressable[pressable["match_id"].isin(mids) & (pressable["team_in_possession_id"] != team_id)]
        rows.append({"team": team, "matches": len(mids), "chains": len(g), "per_match": len(g) / len(mids),
                     "per100": len(g) / len(opp_phases) * 100, "regain": g["regain"].mean(), "won_back": g["won_back"].mean(),
                     "height": g["x"].median(), "players": g["players"].mean(), "high_block": (g["phase"] == "high_block").mean(),
                     "shots": g["shot_after"].sum() / len(mids)})
    return pd.DataFrame(rows).set_index("team")


def breakdown(ch: pd.DataFrame, by: str) -> pd.DataFrame:
    g = ch.groupby(by)
    return pd.DataFrame({"chains": g.size(), "regain": g["regain"].mean(), "won_back": g["won_back"].mean(),
                         "shot_after": g["shot_after"].mean()})


# --------------------------------------------------------------- tracking replay

def tracking_window(match_id: int, f0: int, f1: int) -> list[dict]:
    path = SC_DIR / "matches" / str(match_id) / f"{match_id}_tracking_extrapolated.jsonl"
    out = []
    with path.open(encoding="utf-8") as fh:
        for line in fh:
            fr = json.loads(line)
            if fr["frame"] < f0:
                continue
            if fr["frame"] > f1:
                break
            out.append(fr)
    return out


def replay(match_id: int, chain_index: int, before_s: float = 2.0, after_s: float = 3.0) -> dict:
    """Tracking for one pressing chain, rotated so the pressing team attacks left to right (y up = their left)."""
    ev = events()
    ch = chains()
    c = ch[(ch["match_id"] == match_id) & (ch["pressing_chain_index"] == chain_index)].iloc[0]
    info = match_info(match_id)
    home = info["home_team"]["id"] == c["team_id"]
    home_side = info["home_team_side"][int(c["period"]) - 1]
    side = home_side if home else ("left_to_right" if home_side == "right_to_left" else "right_to_left")
    flip = -1 if side == "right_to_left" else 1
    f0, f1 = int(c["f0"] - before_s * FPS), int(c["f1"] + after_s * FPS)
    frames = tracking_window(match_id, f0, f1)
    players = {p["id"]: p for p in info["players"]}
    ids = sorted({p["player_id"] for fr in frames for p in fr["player_data"]})
    roster = [{"id": int(i), "name": players[i]["short_name"], "number": int(players[i]["number"]),
               "pressing": bool(players[i]["team_id"] == int(c["team_id"])),
               "gk": players[i]["player_role"]["acronym"] == "GK"} for i in ids if i in players]
    index = {p["id"]: k for k, p in enumerate(roster)}
    series = []
    for fr in frames:
        pos = [None] * len(roster)
        for p in fr["player_data"]:
            if p["player_id"] in index:
                pos[index[p["player_id"]]] = [round(flip * p["x"], 2), round(flip * p["y"], 2)]
        b = fr.get("ball_data") or {}
        ball = [round(flip * b["x"], 2), round(flip * b["y"], 2)] if b.get("x") is not None else None
        series.append({"f": fr["frame"], "p": pos, "b": ball})
    obe = ev[(ev["match_id"] == match_id) & (ev["event_type"] == "on_ball_engagement") & (ev["pressing_chain_index"] == chain_index)]
    steps = [{"player": players[int(r.player_id)]["short_name"] if int(r.player_id) in players else r.player_name,
              "pid": int(r.player_id), "type": r.event_subtype, "f0": int(r.frame_start), "f1": int(r.frame_end),
              "target": r.player_in_possession_name} for r in obe.sort_values("frame_start").itertuples()]
    return {"match": f"{info['home_team']['short_name']} {info['home_team_score']}-{info['away_team_score']} {info['away_team']['short_name']}",
            "date": info["date_time"][:10], "team": c["team"], "opponent": c["opponent"], "period": int(c["period"]),
            "minute": int((c["f0"] - info["match_periods"][int(c["period"]) - 1]["start_frame"]) / FPS / 60) + (45 if c["period"] == 2 else 0),
            "end": c["end"], "seconds": float(c["seconds"]), "players_involved": int(c["players"]),
            "pitch": [info["pitch_length"], info["pitch_width"]], "fps": FPS, "roster": roster, "frames": series, "steps": steps}
