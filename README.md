# Pico Park AI — Single Player

> **Documentation status:** Documented by GPT-5.6.

A single-player, browser-based platformer inspired by Pico Park, paired with a
Gymnasium-compatible Python environment and a NEAT training workflow. The same
deterministic JavaScript game engine powers human play, headless training, and
browser-visible model playback.

## Video

A YouTube video for this project:

**YouTube:** [Watch the project video](https://youtu.be/MKNVsa0oqVI)

## Features

- Four handcrafted grid-based platforming levels.
- Keyboard-controlled browser game with responsive canvas rendering.
- Deterministic, fixed-timestep JavaScript physics and collision system.
- Shared Gym-like game API: `reset()` and `step(action)`.
- Headless Gymnasium adapter backed by a long-lived Node.js bridge.
- Optional browser-visible Gymnasium adapter powered by Playwright.
- NEAT-Python training notebook, genome checkpointing, model playback, and
  genome structure inspection tools.
- Local tile observations suitable for reinforcement learning or
  neuroevolution experiments.

## Project Layout

```text
.
├── src/                         # Browser game and shared JavaScript engine
│   ├── index.html               # Entry point; selects play mode and level
│   ├── gameEngine.js            # Deterministic physics, rewards, and observations
│   ├── levels.js                # Four tile-map levels
│   ├── UIController.js          # Canvas rendering, resize handling, input loop
│   ├── sprite.js                # Player sprite loading and animation fallback
│   ├── style.css                # Full-screen canvas layout
│   └── assets/                  # Player animation frames
├── environment/                 # JavaScript-to-Python environment adapters
│   ├── bridge.mjs               # JSON-lines Node.js protocol bridge
│   ├── game_env.py              # Headless Gymnasium environment
│   └── game_env_ui.py           # Playwright-backed visual Gymnasium environment
├── notebook/
│   └── neat.ipynb               # Primary NEAT training workflow
├── model/
│   └── model_logger.py          # Per-generation genome checkpoint reporter
├── test/
│   ├── model_tester.py          # Load and visually play a trained genome
│   ├── model_structure.py       # Print a genome's network structure
│   └── neat_config.txt          # Example NEAT configuration
└── requirements.txt             # Python dependencies
```

## Requirements

- Python 3.10+ recommended
- Node.js with ES module support
- A modern browser for manual play
- Playwright's Chromium browser for visual model playback

## Installation

From the repository root:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
playwright install chromium
```

`playwright install chromium` is only required for the browser-visible Python
environment and trained-model playback. Manual browser play and the headless
Node bridge do not require it.

## Play the Game

Serve `src/` through a local HTTP server. ES module imports and sprite assets
should not be opened directly through `file://`.

```bash
python3 -m http.server 8080 --directory src
```

Then open:

```text
http://localhost:8080/index.html?play=1&lvl=1
```

### URL Parameters

| Parameter | Values | Effect |
| --- | --- | --- |
| `play` | `1` | Enables keyboard input. Omit it for AI/observation-only mode. |
| `lvl` | `1`, `2`, `3`, `4` | Chooses a level. Invalid or omitted values load level 1. |

Examples:

```text
http://localhost:8080/index.html?play=1&lvl=4
http://localhost:8080/index.html?lvl=2
```

### Controls

| Action | Keys |
| --- | --- |
| Move left | `Left Arrow` or `A` |
| Move right | `Right Arrow` or `D` |
| Jump | `Up Arrow`, `W`, or `Space` |
| Move and jump | Hold a direction plus a jump key |

### Goal and Failure States

- Reach the green goal tile to win.
- Touch a hazard or fall below the level to lose.
- Orange tiles are solid collision surfaces.
- Hazard tiles are logical gameplay elements; they currently use the same
  white background as empty space rather than a distinct visible sprite.

## Levels

All levels use 12-pixel tiles and contain one spawn tile and one goal tile.

| Level | Grid size | Description |
| --- | ---: | --- |
| 1 | 34 × 20 | Introductory gap-jumping level. |
| 2 | 46 × 20 | Longer route with two hazardous gaps. |
| 3 | 95 × 45 | Large multi-platform challenge. |
| 4 | 95 × 45 | Large advanced level with substantially more hazards. |

## Architecture

```text
Keyboard input                 Python training / evaluation
      │                                  │
      ▼                                  ▼
UIController ───────────► GameEngine ◄── Node bridge / Playwright
      │                         │
      ▼                         ▼
Canvas renderer           Gym-style observations, rewards,
and player sprites        terminal state, and truncation
```

### Shared Game Engine

`src/gameEngine.js` owns all game rules and deliberately contains no DOM,
canvas, or asset code. It uses fixed-timestep arcade physics:

- Gravity, horizontal movement, jumping, and a maximum fall speed.
- Axis-separated collision resolution against solid tiles.
- A 24 × 28-pixel player hitbox.
- A maximum episode length of 2,000 game ticks.
- Win, death, and time-limit terminal states.

The UI reads a safe render snapshot from `getRenderState()`. Human input and
both Python adapters advance the engine with the same `step(action)` method,
so agents and players experience the same mechanics.

### Browser Layer

`UIController` renders the complete tile map and player on a `<canvas>`,
scales the canvas to the viewport, and runs interactive input at 60 updates
per second. `sprite.js` loads idle, walk, and jump frames from `src/assets/`;
if an image cannot load, it renders a simple blue fallback player instead.

For inspection or browser automation, `index.html` publishes this debug
surface:

```js
window.game = { engine, ui, ACTION_COUNT, TILE };
```

## Game and RL Interface

### Tiles

| Value | Name | Meaning |
| ---: | --- | --- |
| `0` | `EMPTY` | Traversable space |
| `1` | `SOLID` | Collision surface |
| `2` | `HAZARD` | Ends the episode with death |
| `3` | `SPAWN` | Initial player location |
| `4` | `GOAL` | Ends the episode with victory |

### Actions

| Value | Name | Meaning |
| ---: | --- | --- |
| `0` | `NOOP` | No input |
| `1` | `LEFT` | Move left |
| `2` | `RIGHT` | Move right |
| `3` | `JUMP` | Jump when grounded |
| `4` | `LEFT_JUMP` | Move left and jump |
| `5` | `RIGHT_JUMP` | Move right and jump |

### Observations

`GameEngine.getObservation(viewRadius)` returns a square tile grid centered on
the player. The center cell is always encoded as `SPAWN` (`3`) to identify the
agent's position; original spawn-map tiles outside the center are encoded as
empty. Off-map cells are encoded as solid.

The default engine radius is `10`, giving a `21 × 21` observation. The Python
environments default to radius `2`, giving a `5 × 5` observation, unless you
provide another `view_radius`.

### Step Result and Rewards

The JavaScript engine returns:

```js
{
  observation, // local tile grid
  reward,      // number
  terminated,  // true after win or death
  truncated,   // true after the time limit
  info: { status, steps }
}
```

Reward behavior:

- Each tick receives a time penalty of `-0.1` (`-200 / 2000`).
- A win adds `+100`.
- Death adds no extra reward beyond the tick penalty.
- The engine is intended to add a bonus for new maximum rightward progress.

## Python Environments

### Headless Gymnasium Environment

`environment/game_env.py` exposes `PicoParkEnv`, a `gymnasium.Env` that keeps
`environment/bridge.mjs` running as a Node.js subprocess. The bridge exchanges
one JSON object per line:

| Command | Response |
| --- | --- |
| `{"cmd":"meta"}` | Action count, tile bounds, and observation shape |
| `{"cmd":"reset"}` | Initial observation |
| `{"cmd":"step","action":N}` | Observation, reward, terminal flags, and info |

The environment creates its `Discrete(6)` action space and bounded tile-grid
observation space from bridge metadata rather than hard-coding them in Python.

Run its random-action smoke example from the `environment/` directory so the
default relative bridge path resolves correctly:

```bash
cd environment
python game_env.py
```

Use it from Python with an explicit bridge path when your current directory is
the repository root:

```python
from environment.game_env import PicoParkEnv

env = PicoParkEnv(
    bridge_path="environment/bridge.mjs",
    view_radius=10,
    level=1,
)
observation, info = env.reset()
observation, reward, terminated, truncated, info = env.step(5)
env.close()
```

### Visual Gymnasium Environment

`environment/game_env_ui.py` exposes `PicoParkEnvUI`. It starts Chromium with
Playwright, loads the local game page in non-interactive mode, and calls
`window.game.engine` directly. It requires a running server for `src/`.

In one terminal:

```bash
python3 -m http.server 8080 --directory src
```

In another terminal:

```bash
python environment/game_env_ui.py
```

By default, this opens a visible Chromium window at
`http://localhost:8080/index.html?lvl=1`. Pass `headless=True` when creating
`PicoParkEnvUI` in your own script to run without a visible browser.

## Train a NEAT Agent

The primary training workflow is `notebook/neat.ipynb`. It uses:

- `neat-python` feed-forward networks.
- The headless `PicoParkEnv` for fast engine stepping.
- Flattened tile observations normalized to `[-1, 1]`.
- `argmax` over six network outputs to select an action.
- Two evaluation episodes per genome, capped at 400 steps each.
- A population of 20 genomes with direct fully connected inputs/outputs.
- Standard NEAT checkpoints every 10 generations.
- Per-generation ranked genome exports through `GenomeCheckpointer`.

Open the notebook from the `notebook/` directory or a notebook session whose
working directory is `notebook/`, then run the setup cells and call:

```python
run(generations=5, view_radius=10, level=1)
```

The notebook saves training artifacts beneath:

```text
model/level<level>/winner.pkl
model/level<level>/generations/gen_<generation>/
```

Trained `.pkl` genome files are intentionally ignored by Git, so this
repository does not include a pre-trained model. Train one locally before
using model playback.

> Keep the observation radius consistent between training and playback. A
> model trained with `view_radius=10` expects 441 input values.

## Play a Trained Model

After training a winner, start the local game server:

```bash
python3 -m http.server 8080 --directory src
```

Then, from the `test/` directory, run:

```bash
cd test
python model_tester.py ../model/level1/winner.pkl 1
```

Arguments:

1. Path to a pickled NEAT genome.
2. Level number (`1`–`4`).

`model_tester.py` regenerates a compatible NEAT configuration, opens a visible
Playwright browser, normalizes observations, and repeatedly selects the output
with the highest activation.

## Inspect a Saved Genome

Print a saved genome's inferred inputs, outputs, hidden nodes, enabled
connections, feed-forward layers, and node parameters:

```bash
python test/model_structure.py model/level1/winner.pkl
```

## Customization

### Add or Edit a Level

Edit `src/levels.js`. A level is an object with:

```js
{
  tileSize: 12,
  grid: [
    // rows of tile values (0–4)
  ],
}
```

Include exactly one spawn tile (`3`) and one goal tile (`4`). Make every row
the same length. To make a new level selectable in the browser and Python
bridge, also add it to their level-selection imports and branches.

### Tune Physics and Episode Settings

`GameEngine` accepts config overrides:

```js
const engine = new GameEngine(level1, {
  gravity: 0.9,
  moveSpeed: 4,
  jumpVelocity: -13,
  maxFallSpeed: 16,
  playerW: 24,
  playerH: 28,
  maxSteps: 2000,
  viewRadius: 10,
});
```

The reward constants and transition logic live at the top of
`src/gameEngine.js`.

### Change AI Evolution Settings

The training configuration template lives in `notebook/neat.ipynb`; the model
playback utility has its own compatible template in `test/model_tester.py`.
If you change the observation size or action count, regenerate configurations
and retrain models rather than reusing incompatible pickles.

## Limitations and Notes

- There is no automated unit-test suite; the Python scripts provide smoke and
  playback checks.
- The visual environment needs the local HTTP server to be running.
- The headless environment requires Node.js to be available as `node`, unless
  you pass another executable through `node_bin`.
- Saved models, generated NEAT configurations, notebook checkpoints, virtual
  environments, and temporary files are excluded from Git.
- The current engine’s rightward-progress reward depends on an internal
  previous-best-position value that is not initialized during `reset()`;
  verify reward shaping before relying on it for a new training run.

## Development Checklist

```bash
# Confirm the JavaScript engine can instantiate every level.
node --input-type=module -e "import('./src/levels.js').then(({level1,level2,level3,level4}) => import('./src/gameEngine.js').then(({GameEngine}) => [level1,level2,level3,level4].forEach((level) => new GameEngine(level))))"

# Run the headless Gymnasium smoke example.
(cd environment && python game_env.py)
```