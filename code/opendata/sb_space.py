"""Who finds space between the lines: receptions measured with StatsBomb 360 freeze frames.

For every completed reception with a freeze frame:
- opponents behind / ahead: visible outfield opponents nearer the receiver's own goal / nearer the
  goal he attacks. A reception *between the lines* has the opponent's front line and midfield
  behind him and their defensive line still ahead (see `between_lines`).
- space: distance to the nearest visible opponent (metres).
- progressed: in the same spell on the ball he carried or completed a pass 10m+ towards goal, or shot.

Only players visible on the broadcast appear in a freeze frame, so frames where fewer than
MIN_VISIBLE outfield opponents can be seen are not judged.
"""
import numpy as np
import pandas as pd

from . import statsbomb as sb

MIN_VISIBLE = 8          # outfield opponents visible, to trust the behind/ahead counts
MIN_BEHIND = 4           # opponents taken out: front line + at least some of midfield
AHEAD = (3, 6)           # a defensive line (plus perhaps a screening midfielder) still ahead
X_RANGE = (40, 102)      # yards: beyond his own third, outside the opponent's box
SPACE_M = 5.0            # metres to the nearest opponent counts as "in space"
PROGRESS_M = 10.0
ON_BALL = {"Carry", "Pass", "Shot", "Dribble", "Ball Receipt*", "Miscontrol", "Dispossessed"}


def _next_actions(ev: pd.DataFrame, i: int, n: int):
    """The receiver's own events right after reception i (same possession, until a teammate acts)."""
    pid, poss, team = ev.at[i, "player_id"], ev.at[i, "possession"], ev.at[i, "team"]
    out = []
    for j in range(i + 1, min(i + 25, n)):
        if ev.at[j, "possession"] != poss:
            break
        if ev.at[j, "team"] == team and ev.at[j, "type"] in ON_BALL and ev.at[j, "player_id"] != pid:
            break
        if ev.at[j, "player_id"] == pid:
            out.append(j)
    return out


def match_receptions(match_id: int, competition: str) -> pd.DataFrame:
    ev = sb.events(match_id).sort_values("index").reset_index(drop=True)
    fr = sb.frames(match_id)
    n = len(ev)
    rows = []
    for i in ev.index[(ev["type"] == "Ball Receipt*") & ev["receipt_outcome"].isna() & ev["player_id"].notna()]:
        rx, ry = ev.at[i, "x"], ev.at[i, "y"]
        row = {"match_id": match_id, "competition": competition, "event_id": ev.at[i, "id"], "team": ev.at[i, "team"],
               "player_id": int(ev.at[i, "player_id"]), "position": ev.at[i, "position"], "x": rx, "y": ry,
               "minute": ev.at[i, "minute"], "under_pressure": ev.at[i, "under_pressure"]}
        f = fr.get(ev.at[i, "id"])
        row["has_frame"] = f is not None
        if f is not None:
            f = sb.oriented(f, rx, ry)
            opp = np.array([(x, y) for tm, actor, keeper, x, y in f[1] if not tm and not keeper]).reshape(-1, 2)
            all_opp = np.array([(x, y) for tm, actor, keeper, x, y in f[1] if not tm]).reshape(-1, 2)
            row["n_visible"] = len(opp)
            row["behind"] = int((opp[:, 0] < rx).sum())
            ahead = opp[opp[:, 0] > rx]
            row["ahead"] = len(ahead)
            # inside the width of the opponents still ahead of him (not out on the touchline)
            row["inside_shape"] = bool(len(ahead) >= 2 and ahead[:, 1].min() <= ry <= ahead[:, 1].max())
            d = np.hypot(all_opp[:, 0] - rx, all_opp[:, 1] - ry) * sb.YARD if len(all_opp) else np.array([np.nan])
            row["nearest_m"] = float(d.min())
            row["opp_within_5m"] = int((d < 5).sum())
        # What he did with it
        best, shot = 0.0, False
        for j in _next_actions(ev, i, n):
            t = ev.at[j, "type"]
            if t == "Shot":
                shot = True
            elif t == "Carry" or (t == "Pass" and pd.isna(ev.at[j, "pass_outcome"])):
                if pd.notna(ev.at[j, "end_x"]):
                    best = max(best, (ev.at[j, "end_x"] - rx) * sb.YARD)
        row["forward_m"] = best
        row["shot"] = shot
        row["progressed"] = shot or best >= PROGRESS_M
        rows.append(row)
    return pd.DataFrame(rows)


def between_lines(r: pd.DataFrame) -> pd.Series:
    return (r["has_frame"] & (r["n_visible"] >= MIN_VISIBLE) & r["x"].between(*X_RANGE)
            & (r["behind"] >= MIN_BEHIND) & r["ahead"].between(*AHEAD) & r["inside_shape"].fillna(False).astype(bool))


ROLES = ["Midfielder", "Attacking mid / winger", "Forward"]


def team_possession(competitions=("Euro 2024", "World Cup 2022")) -> pd.DataFrame:
    """Each team's share of completed passes in each match (a standard possession proxy)."""
    rows = []
    for comp in competitions:
        for mid in sb.matches(comp)["match_id"]:
            ev = sb.events(int(mid))
            done = ev[(ev["type"] == "Pass") & ev["pass_outcome"].isna()]
            share = done["team"].value_counts(normalize=True)
            rows += [{"match_id": int(mid), "team": t, "possession": s} for t, s in share.items()]
    return pd.DataFrame(rows)


def player_table(r: pd.DataFrame, mins: pd.DataFrame, poss: pd.DataFrame, min_minutes: float = 270) -> pd.DataFrame:
    """Per player (minutes in midfield/attacking roles): between-lines receptions per 90 and what they look like."""
    m = mins[mins["role"].isin(ROLES)]
    m = m.merge(poss, on=["match_id", "team"], how="left")
    by = m.groupby("player_id")
    role_minutes = m.groupby(["player_id", "role"])["minutes"].sum().unstack(fill_value=0)
    out = pd.DataFrame({
        "player": by["player"].first(),
        "team": by["team"].agg(lambda s: s.value_counts().index[0]),
        "minutes": by["minutes"].sum(),
        "matches": by["match_id"].nunique(),
        "role": role_minutes.idxmax(axis=1),
        "possession": by.apply(lambda g: (g["possession"] * g["minutes"]).sum() / g["minutes"].sum(), include_groups=False),
        "competitions": m.merge(r[["match_id", "competition"]].drop_duplicates(), on="match_id")
                         .groupby("player_id")["competition"].agg(lambda s: " · ".join(sorted(s.unique()))),
    })
    mine = r[r["role"].isin(ROLES)]
    bl = mine[between_lines(mine)]
    g = bl.groupby("player_id")
    out["bl"] = g.size().reindex(out.index).fillna(0)
    out["receptions"] = mine.groupby("player_id").size().reindex(out.index).fillna(0)
    out["bl_p90"] = out["bl"] / out["minutes"] * 90
    out["bl_p90_padj"] = out["bl_p90"] * 0.5 / out["possession"]
    out["bl_share"] = out["bl"] / out["receptions"]
    out["space_pct"] = g["nearest_m"].apply(lambda s: (s >= SPACE_M).mean()).reindex(out.index)
    out["space_m"] = g["nearest_m"].median().reindex(out.index)
    out["progressed_pct"] = g["progressed"].mean().reindex(out.index)
    return out[out["minutes"] >= min_minutes].sort_values("bl_p90", ascending=False)


def receptions(competitions=("Euro 2024", "World Cup 2022"), refresh: bool = False) -> pd.DataFrame:
    cache = sb.DERIVED / f"receptions_{'_'.join(c.split()[0].lower() + c.split()[-1][-2:] for c in competitions)}.parquet"
    if cache.exists() and not refresh:
        return pd.read_parquet(cache)
    parts = [match_receptions(int(mid), comp) for comp in competitions for mid in sb.matches(comp)["match_id"]]
    out = pd.concat(parts, ignore_index=True)
    out["role"] = out["position"].map(sb.ROLE)
    cache.parent.mkdir(parents=True, exist_ok=True)
    out.to_parquet(cache, index=False)
    return out


def player_minutes(competitions=("Euro 2024", "World Cup 2022")) -> pd.DataFrame:
    m = pd.concat([sb.minutes(int(mid)) for comp in competitions for mid in sb.matches(comp)["match_id"]])
    m["role"] = m["position"].map(sb.ROLE)
    return m
