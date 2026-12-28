"""Build the JSON files the interactive project pages read.

    python -m opendata.export OUT_DIR [goals] [space] [leverkusen] [press] [--refresh]

--refresh recomputes the cached StatsBomb tables (receptions take ~3 minutes, Leverkusen ~1).
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from . import sb_goals, sb_leverkusen as lv, sb_space as sp, sc_press as scp, statsbomb as sb


def _r(v, nd=3):
    return None if v is None or (isinstance(v, float) and np.isnan(v)) else round(float(v), nd)


def write(out_dir: Path, name: str, obj) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / name
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{path}: {path.stat().st_size / 1024:.0f} KB")


# ------------------------------------------------------------ the homepage opening: six goals

def export_goals(out_dir: Path) -> None:
    write(out_dir, "goals.json", sb_goals.goals())


# ------------------------------------------------------------ project 2: space between the lines

def export_space(out_dir: Path, refresh: bool = False) -> None:
    r = sp.receptions(refresh=refresh)
    t = sp.player_table(r, sp.player_minutes(), sp.team_possession())
    mine = r[r["role"].isin(sp.ROLES) & r["player_id"].isin(t.index)]
    bl = mine[sp.between_lines(mine)]
    players = [{"id": int(pid), "n": p.player, "t": p.team, "r": p.role, "m": int(round(p.minutes)), "g": int(p.matches),
                "comp": p.competitions, "bl": int(p.bl), "p90": _r(p.bl_p90, 2), "share": _r(p.bl_share),
                "space": _r(p.space_pct), "spaceM": _r(p.space_m, 1), "prog": _r(p.progressed_pct), "poss": _r(p.possession)}
               for pid, p in t.iterrows()]
    recs = {int(pid): [[_r(x, 1), _r(y, 1), _r(d, 1), int(pr)] for x, y, d, pr in zip(g["x"], g["y"], g["nearest_m"], g["progressed"])]
            for pid, g in bl.groupby("player_id")}

    # A worked example for the explainer: a between-the-lines reception in space by one of the best space-finders
    top = t[t["bl"] >= 30].sort_values("space_pct", ascending=False).index[:5]
    cand = bl[bl["player_id"].isin(top) & (bl["n_visible"] >= 10) & (bl["nearest_m"].between(6, 9))
              & (bl["behind"] >= 5) & bl["progressed"]].sort_values("nearest_m", ascending=False)
    ex = cand.iloc[0]
    va, frame = sb.oriented(sb.frames(int(ex["match_id"]))[ex["event_id"]], ex["x"], ex["y"])
    m = sb.matches(ex["competition"]).set_index("match_id").loc[ex["match_id"]]
    example = {"player": t.loc[ex["player_id"], "player"], "team": ex["team"], "minute": int(ex["minute"]),
               "match": f"{m['home_team.home_team_name']} {m['home_score']}-{m['away_score']} {m['away_team.away_team_name']}",
               "competition": ex["competition"], "x": _r(ex["x"], 1), "y": _r(ex["y"], 1), "nearest": _r(ex["nearest_m"], 1),
               "behind": int(ex["behind"]), "ahead": int(ex["ahead"]),
               "visible": [[_r(x, 1), _r(y, 1)] for x, y in va],
               "players": [{"tm": bool(tm), "actor": bool(a), "gk": bool(k), "x": _r(x, 1), "y": _r(y, 1)} for tm, a, k, x, y in frame]}
    summary = {"matches": int(r["match_id"].nunique()), "receptions": int(len(r)), "withFrame": _r(r["has_frame"].mean()),
               "betweenLines": int(sp.between_lines(r).sum()), "players": len(t),
               "possessionCorr": _r(t["bl_p90"].corr(t["possession"]), 2),
               "settings": {"minVisible": sp.MIN_VISIBLE, "minBehind": sp.MIN_BEHIND, "ahead": list(sp.AHEAD),
                            "xRange": list(sp.X_RANGE), "spaceM": sp.SPACE_M, "progressM": sp.PROGRESS_M}}
    write(out_dir, "space_between_lines.json", {"summary": summary, "players": players, "receptions": recs, "example": example})


# ------------------------------------------------------------ project 3: Leverkusen

SLOT = {"Goalkeeper": "GK", "Left Center Back": "LCB", "Center Back": "CB", "Right Center Back": "RCB",
        "Left Wing Back": "LWB", "Right Wing Back": "RWB", "Left Defensive Midfield": "LDM", "Right Defensive Midfield": "RDM",
        "Left Attacking Midfield": "LAM", "Right Attacking Midfield": "RAM", "Center Forward": "CF"}


def export_leverkusen(out_dir: Path, refresh: bool = False) -> None:
    passes, _, _ = lv.season(refresh=refresh)
    f = passes[passes["has_frame"]]
    framed = sorted(f["match_id"].unique())
    n = len(framed)
    lev, opp = f[f["leverkusen"]], f[~f["leverkusen"]]
    stat = lambda g: {"passes": _r(len(g) / n, 0), "bypassed": _r(g["bypassed"].sum() / n, 0),
                      "perPass": _r(g["bypassed"].mean(), 2), "ownHalf": _r(g.loc[g["x"] < lv.OWN_HALF_X, "bypassed"].sum() / n, 0),
                      "threePlus": _r((g["bypassed"] >= 3).sum() / n, 1)}

    # Per match
    ms = sb.matches(lv.COMPETITION).set_index("match_id")
    per_match = []
    for mid in framed:
        m = ms.loc[mid]
        home = m["home_team.home_team_name"] == lv.TEAM
        per_match.append({"date": m["match_date"], "opp": m["away_team.away_team_name"] if home else m["home_team.home_team_name"],
                          "home": bool(home), "score": f"{m['home_score']}-{m['away_score']}",
                          "lev": int(lev.loc[lev["match_id"] == mid, "bypassed"].sum()),
                          "opp_b": int(opp.loc[opp["match_id"] == mid, "bypassed"].sum())})
    per_match.sort(key=lambda d: d["date"])

    # Players (minutes only in matches with 360 frames, so per-90 rates are like for like)
    mins = lv.minutes()
    lm = mins[(mins["team"] == lv.TEAM) & mins["match_id"].isin(framed)].groupby("player_id").agg(
        n=("player", "first"), m=("minutes", "sum"))
    own = lev["x"] < lv.OWN_HALF_X
    pl = pd.DataFrame({"own": lev[own].groupby("player_id")["bypassed"].sum(),
                       "opp": lev[~own].groupby("player_id")["bypassed"].sum(),
                       "passes": lev.groupby("player_id").size()}).fillna(0)
    pl = lm.join(pl, how="inner")
    pl = pl[pl["m"] >= 900]
    players = [{"n": p.n, "m": int(round(p.m)), "own": _r(p.own / p.m * 90, 1), "oppHalf": _r(p.opp / p.m * 90, 1),
                "passes": _r(p.passes / p.m * 90, 1)} for _, p in pl.iterrows()]
    players.sort(key=lambda d: -(d["own"] + d["oppHalf"]))

    # Pass network by position slot (3-4-2-1)
    all_lev = passes[passes["leverkusen"]]
    nodes = []
    pos_minutes = mins[mins["team"] == lv.TEAM].groupby(["position", "player"])["minutes"].sum()
    for pos, short in SLOT.items():
        loc = all_lev.loc[all_lev["position"] == pos, ["x", "y"]]
        if loc.empty:
            continue
        who = pos_minutes.loc[pos].sort_values(ascending=False) if pos in pos_minutes.index.get_level_values(0) else pd.Series()
        share = (who / who.sum()).head(3)
        nodes.append({"id": short, "pos": pos, "x": _r(loc["x"].median(), 1), "y": _r(loc["y"].median(), 1),
                      "passes": _r(len(loc) / len(ms), 1),
                      "players": [{"n": k, "share": _r(v, 2)} for k, v in share.items()]})
    e = all_lev[all_lev["position"].isin(SLOT) & all_lev["recipient_position"].isin(SLOT)].copy()
    e["a"], e["b"] = e["position"].map(SLOT), e["recipient_position"].map(SLOT)
    e = e[e["a"] != e["b"]]
    pair = e.apply(lambda r: tuple(sorted((r["a"], r["b"]))), axis=1)
    edges = []
    for (a, b), g in e.groupby(pair):
        fg = g[g["has_frame"]]
        edges.append({"a": a, "b": b, "passes": _r(len(g) / len(ms), 1),
                      "perPass": _r(fg["bypassed"].mean(), 2) if len(fg) else None})
    edges = sorted(edges, key=lambda d: -d["passes"])

    # Line-breaking passes from their own half (3+ opponents bypassed), for the pass map
    names = [p["n"] for p in players]
    lb = lev[(lev["x"] < lv.OWN_HALF_X) & (lev["bypassed"] >= 3)]
    breaks = [[names.index(lm.loc[pid, "n"]) if pid in lm.index and lm.loc[pid, "n"] in names else -1,
               _r(x, 1), _r(y, 1), _r(ex, 1), _r(ey, 1), int(b)]
              for pid, x, y, ex, ey, b in zip(lb["player_id"], lb["x"], lb["y"], lb["end_x"], lb["end_y"], lb["bypassed"])]
    write(out_dir, "leverkusen.json", {
        "summary": {"matches": len(ms), "framedMatches": n, "leverkusen": stat(lev), "opponents": stat(opp),
                    "outBypassed": int(sum(d["lev"] > d["opp_b"] for d in per_match)), "lineBreaksOwnHalf": len(breaks)},
        "perMatch": per_match, "players": players, "network": {"nodes": nodes, "edges": edges}, "breaks": breaks})


# ------------------------------------------------------------ project 4: anatomy of a press

def export_press(out_dir: Path, replay_match: int = 1925299, replay_chain: int = 71) -> None:
    ch = scp.chains()
    n_matches = ch["match_id"].nunique()
    bands = [("Own third", -52.5, -scp.THIRD), ("Own half, middle third", -scp.THIRD, 0),
             ("Opponent half, middle third", 0, scp.THIRD), ("Final third", scp.THIRD, 52.5)]
    zones = []
    for name, x0, x1 in bands:
        g = ch[ch["zone"] == name]
        zones.append({"zone": name, "x0": round(x0, 2), "x1": round(x1, 2), "chains": len(g),
                      "regain": _r(g["regain"].mean()), "wonBack": _r(g["won_back"].mean())})
    by_players = scp.breakdown(ch.assign(k=ch["players"].clip(upper=5)), "k")
    by_phase = scp.breakdown(ch[ch["phase"].isin(["high_block", "medium_block"])], "phase")
    teams = scp.team_table(ch)
    write(out_dir, "pressing.json", {
        "summary": {"matches": int(n_matches), "chains": len(ch), "perMatch": _r(len(ch) / n_matches, 1),
                    "regain": _r(ch["regain"].mean()), "wonBack": _r(ch["won_back"].mean()),
                    "shotsAfterRegain": int(ch["shot_after"].sum()),
                    "heightCorr": _r(teams["height"].corr(teams["regain"]), 2),
                    "volumeCorr": _r(teams["per100"].corr(teams["regain"]), 2)},
        "zones": zones,
        "starts": [[_r(x, 1), _r(y, 1), int(rg)] for x, y, rg in zip(ch["x"], ch["y"], ch["regain"])],
        "players": [{"k": "5+" if k == 5 else str(int(k)), "chains": int(r.chains), "regain": _r(r.regain)} for k, r in by_players.iterrows()],
        "phase": [{"k": k.replace("_", " ").capitalize(), "chains": int(r.chains), "regain": _r(r.regain)} for k, r in by_phase.iterrows()],
        "teams": [{"t": t, "m": int(r.matches), "c": int(r.chains), "per100": _r(r.per100, 1), "regain": _r(r.regain),
                   "wonBack": _r(r.won_back), "height": _r(r.height, 1), "players": _r(r.players, 2), "high": _r(r.high_block)}
                  for t, r in teams.iterrows()],
        "replay": scp.replay(replay_match, replay_chain),
    })


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not args:
        sys.exit(__doc__)
    out, which, refresh = Path(args[0]), set(args[1:]) or {"goals", "space", "leverkusen", "press"}, "--refresh" in sys.argv
    if "goals" in which:
        export_goals(out)
    if "space" in which:
        export_space(out, refresh)
    if "leverkusen" in which:
        export_leverkusen(out, refresh)
    if "press" in which:
        export_press(out)
