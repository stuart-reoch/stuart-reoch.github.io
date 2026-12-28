"""The homepage's opening: the ball's path through six famous goals, from StatsBomb open data events.

Each goal is a list of nodes the ball passes through, in metres from the centre spot with the scoring team attacking
towards x = +52.5 and y = +34 on its left. A node is a touch by a team-mate ("t"), a point where a carry ends ("c") or
an opponent who was dribbled past ("o"). The page draws the ribbon between them.

Data: StatsBomb open data. Credit StatsBomb when publishing.
"""
import json
import math

from .download import SB_RAW, fetch
from .statsbomb import SB_DIR

MERGE_M = 3.5      # a player's touches closer together than this are drawn as one

# goal minute and second identify the shot; since = (period timestamp) where the move starts, if not the whole possession
GOALS = [
    {"id": "carlos-alberto", "match": 3888702, "team": "Brazil", "at": (86, 28), "scorer": "Carlos Alberto",
     "game": "Brazil 4–1 Italy", "where": "World Cup final", "year": 1970},
    {"id": "neeskens", "match": 3888720, "team": "Netherlands", "at": (1, 28), "scorer": "Neeskens", "possessions": (2, 3),
     "game": "Netherlands 1–2 West Germany", "where": "World Cup final", "year": 1974},
    {"id": "maradona", "match": 3750191, "team": "Argentina", "at": (54, 18), "scorer": "Maradona",
     "game": "Argentina 2–1 England", "where": "World Cup quarter-final", "year": 1986},
    {"id": "vieira", "match": 3749068, "team": "Arsenal", "at": (2, 40), "scorer": "Vieira",
     "game": "Tottenham 2–2 Arsenal", "where": "Premier League", "year": 2004},
    {"id": "toone", "match": 3847567, "team": "England Women's", "at": (61, 32), "scorer": "Toone",
     "game": "England 2–1 Germany", "where": "Women's Euro final", "year": 2022},
    {"id": "di-maria", "match": 3869685, "team": "Argentina", "at": (35, 22), "scorer": "Di María",
     "game": "Argentina 3–3 France", "where": "World Cup final", "year": 2022},
]

# the name on the back of the shirt, where StatsBomb's nickname isn't the one people use
KNOWN_AS = {
    "Édson Arantes do Nascimento": "Pelé", "Eduardo Gonçalves de Andrade": "Tostão", "Wilson da Silva Piazza": "Piazza",
    "Clodoaldo Tavares de Santana": "Clodoaldo", "Gérson de Oliveira Nunes": "Gérson", "Roberto Rivelino": "Rivellino",
    "Jair Ventura Filho": "Jairzinho", "Carlos Alberto Torres": "Carlos Alberto", "Willem van Hanegem": "Van Hanegem",
    "Diego Armando Maradona": "Maradona", "Héctor Adolfo Enrique": "Enrique", "José Luis Cuciuffo": "Cuciuffo",
    "Lionel Andrés Messi Cuccittini": "Messi", "Ángel Fabián Di María Hernández": "Di María", "Alexis Mac Allister": "Mac Allister",
    "Nahuel Molina Lucero": "Molina", "Julián Álvarez": "Álvarez",
}


def _load(kind: str, match: int):
    path = SB_DIR / kind / f"{match}.json"
    fetch(f"{SB_RAW}/{kind}/{match}.json", path)
    return json.loads(path.read_text(encoding="utf-8"))


def _xy(p) -> tuple[float, float]:
    return p[0] * 0.875 - 52.5, 34 - p[1] * 0.85


def _clock(e) -> float:
    h, m, s = e["timestamp"].split(":")
    return int(h) * 3600 + int(m) * 60 + float(s)


def goal(g: dict) -> dict:
    ev = _load("events", g["match"])
    shirts = {p["player_id"]: p["jersey_number"] for t in _load("lineups", g["match"]) for p in t["lineup"]}
    name = lambda pl: KNOWN_AS.get(pl["name"], pl["name"].split()[-1])
    by_id = {e["id"]: e for e in ev}
    shot = next(e for e in ev if e["type"]["name"] == "Shot" and (e["minute"], e["second"]) == g["at"]
                and e["shot"]["outcome"]["name"] == "Goal")
    poss = g.get("possessions", (shot["possession"],))
    acts = [e for e in ev if e["possession"] in poss and e["index"] <= shot["index"] and e["team"]["name"] == g["team"]
            and e["type"]["name"] in ("Pass", "Carry", "Dribble", "Shot")]
    t0 = _clock(acts[0])
    metres = lambda a, b: math.dist(_xy(a), _xy(b))

    nodes = []       # x, y, kind, shirt, name, how the ball got here, seconds
    how = None
    def add(loc, kind, player, t):
        nonlocal how
        x, y = _xy(loc)
        last = nodes[-1] if nodes else None
        if last and kind != "o" and last["k"] != "o" and last["n"] == name(player) and math.hypot(x - last["x"], y - last["y"]) < MERGE_M:
            last["t1"], how = t, None
            return
        nodes.append({"x": x, "y": y, "k": kind, "no": shirts.get(player["id"]), "n": name(player), "via": how, "t": t, "t1": t})
        how = None

    for e in acts:
        kind, t, p = e["type"]["name"], _clock(e) - t0, e["player"]
        if kind == "Dribble":
            beaten = [by_id[r] for r in e.get("related_events", []) if r in by_id and by_id[r]["team"]["name"] != g["team"]]
            if beaten:
                if nodes and nodes[-1]["k"] == "c":     # the carry ended at the man he beat
                    nodes.pop()
                    how = "carry"
                add(e["location"], "o", beaten[0]["player"], t)
                how = "carry"
            continue
        new_touch = not nodes or nodes[-1]["n"] != name(p)
        if not (nodes and nodes[-1]["k"] == "o"):
            add(e["location"], "t" if new_touch else "c", p, t)
        if kind == "Carry":
            how = "carry"
            if nodes[-1]["k"] == "o" and metres(e["location"], e["carry"]["end_location"]) < MERGE_M:
                continue                                # a nudge past the man, not a carry
            add(e["carry"]["end_location"], "c", p, t + e["duration"])
        elif kind == "Pass":
            how = {"High Pass": "high", "Low Pass": "low"}.get(e["pass"]["height"]["name"], "ground")
    end = shot["shot"]["end_location"]
    passes = [e for e in acts if e["type"]["name"] == "Pass"]
    carried = {}
    for e in acts:
        if e["type"]["name"] == "Carry":
            carried[name(e["player"])] = carried.get(name(e["player"]), 0) + metres(e["location"], e["carry"]["end_location"])
    secs = _clock(shot) + shot["duration"] - t0
    print(f"{g['id']}: {len(nodes)} nodes, {len(passes)} passes, {len({e['player']['id'] for e in acts})} players, {secs:.1f}s, "
          f"beaten {[n['n'] for n in nodes if n['k'] == 'o']}, longest carry {max(carried.items(), key=lambda c: c[1])}, "
          f"passes forward {sum(e['pass']['end_location'][0] > e['location'][0] for e in passes)}")
    return {**{k: g[k] for k in ("id", "scorer", "game", "where", "year")}, "minute": shot["minute"] + 1,
            "passes": len(passes), "players": len({e["player"]["id"] for e in acts}), "seconds": round(secs),
            "nodes": [[round(n["x"], 1), round(n["y"], 1), n["k"], n["no"], n["n"], n["via"], round(n["t"], 1), round(n["t1"], 1)] for n in nodes],
            "end": [round(34 - end[1] * 0.85, 1), round((end[2] if len(end) > 2 else 0.5) * 0.9144, 1), round(secs, 1)]}


def goals() -> list[dict]:
    return [goal(g) for g in GOALS]
