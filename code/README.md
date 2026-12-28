# Open-data football analysis

The Python behind projects 2–4 on [stuart-reoch.github.io](https://stuart-reoch.github.io). Everything here runs on
free, public data, so you can rebuild every number on those pages yourself. (Project 1 runs on licensed Impect data,
so its pipeline isn't published.)

| Project | Question | Code |
|---|---|---|
| [2. Who finds space between the lines?](https://stuart-reoch.github.io/projects/space-between-the-lines.html) | Which players receive between the opposition's lines, and with how much room? | [`sb_space.py`](opendata/sb_space.py) |
| [3. Leverkusen: passing through the press](https://stuart-reoch.github.io/projects/leverkusen-build-up.html) | Were Leverkusen's passes more incisive, or just more frequent? | [`sb_leverkusen.py`](opendata/sb_leverkusen.py) |
| [4. Anatomy of a press](https://stuart-reoch.github.io/projects/anatomy-of-a-press.html) | What makes a press win the ball back? | [`sc_press.py`](opendata/sc_press.py) |

The homepage opening comes from [`sb_goals.py`](opendata/sb_goals.py), which turns the events before six famous goals into
the ball's path; [`assets/opening.js`](../assets/opening.js) draws it.

Shared pieces: [`statsbomb.py`](opendata/statsbomb.py) loads StatsBomb events, 360 freeze frames and lineups;
[`download.py`](opendata/download.py) fetches the raw data; [`export.py`](opendata/export.py) builds the JSON each
page reads. The charts themselves are D3, in the site's [`assets/`](../assets) folder.

## Run it

From this `code/` folder:

```bash
pip install -r requirements.txt
python -m opendata.download            # StatsBomb (~1.6 GB) and SkillCorner (~120 MB) into ./data
python -m opendata.export out/         # writes goals.json, space_between_lines.json, leverkusen.json, pressing.json
```

Set `OPEN_DATA_DIR` to keep the data somewhere else. The first export builds cached tables under
`data/statsbomb/derived/` (a few minutes); later runs reuse them unless you pass `--refresh`.

## Methods worth knowing about

- **Mirrored freeze frames.** About 6% of StatsBomb 360 frames are stored mirrored relative to their event (the ball
  at one end, the players at the other). `statsbomb.oriented()` detects them from the position of the player on the
  ball and flips them back before anything is measured.
- **Camera visibility.** A 360 frame only contains players the broadcast camera could see, so receptions are only
  judged when at least eight outfield opponents are visible (`sb_space.MIN_VISIBLE`).
- **Between the lines** (`sb_space.between_lines`): at least four visible opponents behind the receiver, three to six
  still goal-side, the receiver inside the width of those goal-side opponents, between his own third and the box.
- **Opponents bypassed** (`sb_leverkusen.match_passes`): visible outfield opponents between the passer and the pass's
  end point in the direction of attack, for completed open-play passes.
- **Pressing chains** (`sc_press.chains`): SkillCorner's own definition (two or more opposition possessions pressed
  within four seconds), summarised by where the chain started, who joined in and how it ended. Team volume is
  normalised by the opponent's build-up, create and direct phases.
- **Something I tried and dropped.** `sb_leverkusen.match_shapes` estimates team shape from freeze frames, corrected
  for how often each pitch cell was on camera. It still overstated crowding far from the ball, so it isn't on the site.

## Data and credit

- [StatsBomb open data](https://github.com/statsbomb/open-data): Euro 2024, World Cup 2022, Bundesliga 2023/24
  (Leverkusen), and the six matches in the homepage opening. Free for research; credit StatsBomb when publishing.
- [SkillCorner open data](https://github.com/SkillCorner/opendata): A-League 2024/25 broadcast tracking and dynamic
  events (MIT licence); credit SkillCorner.

Raw data isn't committed here; `download.py` fetches it from the source.
