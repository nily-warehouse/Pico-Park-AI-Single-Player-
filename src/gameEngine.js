// Pure game logic. No DOM, no canvas, no assets, no rendering.
// Deterministic, fixed-timestep. Exposes a Gym-like interface

// ---------- Reward config ----------
const TIME_BASE_REWARD = -2.0; // times 1/max-steps
const WIN_REWARD = 10.0;
const LOSE_REWARD = -10.0;
const PROGRESS_REWARD_COEFFICIENT = 0.1;

// ---------- Tile enum ----------
export const TILE = Object.freeze({
  EMPTY: 0,
  SOLID: 1,
  HAZARD: 2,
  SPAWN: 3,
  GOAL: 4,
});

// ---------- Discrete action space (single player) ----------
// Kept small and discrete so it maps cleanly to a gym Discrete space.
export const ACTION = Object.freeze({
  NOOP: 0,
  LEFT: 1,
  RIGHT: 2,
  JUMP: 3,
  LEFT_JUMP: 4,
  RIGHT_JUMP: 5,
});
export const ACTION_COUNT = 6;

// ---------- Physics tuning (in pixels / tick) ----------
const DEFAULTS = Object.freeze({
  gravity: 0.9,
  moveSpeed: 4.0,
  jumpVelocity: -13.0,
  maxFallSpeed: 16.0,
  playerW: 24,
  playerH: 28,
  maxSteps: 2000, // episode time limit (truncation)
  viewRadius: 10,
});

export class GameEngine {
  /**
   * @param {object} level  - level object: { tileSize, grid }
   * @param {object} [config] - optional physics/config overrides
   */
  constructor(level, config = {}) {
    this.level = level;
    this.cfg = { ...DEFAULTS, ...config };
    this.tileSize = level.tileSize;
    this.rows = level.grid.length;
    this.cols = level.grid[0].length;

    // Cache spawn and goal positions from the grid.
    this.spawn = this._findTileCenter(TILE.SPAWN);
    this.goal = this._findTileCenter(TILE.GOAL);

    this.reset();
  }

  // ---------------------------------------------------------------
  // Gym-like API
  // ---------------------------------------------------------------

  /**
   * Reset to initial state.
   * @returns {object} observation
   */
  reset() {
    this.player = {
      x: this.spawn.x - this.cfg.playerW / 2,
      y: this.spawn.y - this.cfg.playerH,
      vx: 0,
      vy: 0,
      onGround: false,
    };
    this.steps = 0;
    this.status = "playing"; // "playing" | "won" | "dead"
    this._prevGoalDist = this._distanceToGoal();
    return this.getObservation();
  }

  /**
   * Advance exactly one tick.
   * @param {number} action - value from ACTION
   * @returns {{observation:object, reward:number, terminated:boolean,
   *            truncated:boolean, info:object}}
   */
  step(action) {
    if (this.status !== "playing") {
      return this._transition(0, this.status === "won", false);
    }

    this._applyAction(action);
    this._integratePhysics();
    this._resolveTileInteractions();

    this.steps += 1;

    // ----- Reward shaping -----
    let reward = TIME_BASE_REWARD / this.cfg.maxSteps; // small time penalty: wandering back and forth is net negative
    let terminated = false;

    if (this.status === "won") {
      reward += WIN_REWARD;
      terminated = true;
    } else if (this.status === "dead") {
      reward += LOSE_REWARD;
      terminated = true;
    } else {
      // Reward ONLY genuinely new progress toward the goal. Re-covering
      // ground the agent has already reached earns nothing, so pacing
      // left/right can't farm reward.
      const dist = this._distanceToGoal();
      if (dist < this._bestGoalDist) {
        reward += (this._bestGoalDist - dist) * PROGRESS_REWARD_COEFFICIENT;
        this._bestGoalDist = dist;
      }
      this._prevGoalDist = dist;
    }

    const truncated = !terminated && this.steps >= this.cfg.maxSteps;
    return this._transition(reward, terminated, truncated);
  }

  // ---------------------------------------------------------------
  // Physics & collision (internal)
  // ---------------------------------------------------------------

  _applyAction(action) {
    const p = this.player;
    // Horizontal velocity is set directly (arcade-style control).
    let move = 0;
    let jump = false;

    switch (action) {
      case ACTION.LEFT: move = -1; break;
      case ACTION.RIGHT: move = 1; break;
      case ACTION.JUMP: jump = true; break;
      case ACTION.LEFT_JUMP: move = -1; jump = true; break;
      case ACTION.RIGHT_JUMP: move = 1; jump = true; break;
      case ACTION.NOOP:
      default: break;
    }

    p.vx = move * this.cfg.moveSpeed;
    if (jump && p.onGround) {
      p.vy = this.cfg.jumpVelocity;
      p.onGround = false;
    }
  }

  _integratePhysics() {
    const p = this.player;
    // Apply gravity, clamp fall speed.
    p.vy = Math.min(p.vy + this.cfg.gravity, this.cfg.maxFallSpeed);

    // Move on X then resolve, move on Y then resolve (axis-separated
    // sweep keeps collision resolution simple and stable).
    this._moveAxis("x", p.vx);

    // Keep a landed player pinned to the floor instead of letting gravity
    // sink it into the tile before snapping it back each tick.
    if (p.vy >= 0 && p.onGround && this._hasSolidGroundBelow()) {
      p.vy = 0;
      return;
    }

    p.onGround = false;
    this._moveAxis("y", p.vy);
  }

  _moveAxis(axis, delta) {
    const p = this.player;
    p[axis] += delta;

    const collisions = this._solidTilesOverlapping();
    for (const t of collisions) {
      const tx = t.col * this.tileSize;
      const ty = t.row * this.tileSize;

      if (axis === "x") {
        if (delta > 0) p.x = tx - this.cfg.playerW;      // hit left face
        else if (delta < 0) p.x = tx + this.tileSize;    // hit right face
        p.vx = 0;
      } else {
        if (delta > 0) {                                 // landing
          p.y = ty - this.cfg.playerH;
          p.onGround = true;
        } else if (delta < 0) {                          // head bump
          p.y = ty + this.tileSize;
        }
        p.vy = 0;
      }
    }
  }

  _resolveTileInteractions() {
    // Non-solid tiles the player currently overlaps (hazards, goal).
    for (const t of this._tilesOverlapping()) {
      const type = this.level.grid[t.row][t.col];
      if (type === TILE.HAZARD) {
        this.status = "dead";
        return;
      }
      if (type === TILE.GOAL) {
        this.status = "won";
        return;
      }
    }
    // Falling out of bounds also counts as death.
    if (this.player.y > this.rows * this.tileSize) {
      this.status = "dead";
    }
  }

  // ---------------------------------------------------------------
  // Tile queries (internal helpers)
  // ---------------------------------------------------------------

  _tilesOverlapping() {
    const p = this.player;
    const s = this.tileSize;
    const c0 = Math.floor(p.x / s);
    const c1 = Math.floor((p.x + this.cfg.playerW - 1) / s);
    const r0 = Math.floor(p.y / s);
    const r1 = Math.floor((p.y + this.cfg.playerH - 1) / s);

    const result = [];
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        if (row < 0 || col < 0 || row >= this.rows || col >= this.cols) continue;
        result.push({ row, col });
      }
    }
    return result;
  }

  _solidTilesOverlapping() {
    return this._tilesOverlapping().filter(
      (t) => this.level.grid[t.row][t.col] === TILE.SOLID
    );
  }

  _hasSolidGroundBelow() {
    const p = this.player;
    const s = this.tileSize;
    const row = Math.floor((p.y + this.cfg.playerH) / s);
    const c0 = Math.floor(p.x / s);
    const c1 = Math.floor((p.x + this.cfg.playerW - 1) / s);

    if (row < 0 || row >= this.rows) return false;

    for (let col = c0; col <= c1; col += 1) {
      if (col >= 0 && col < this.cols &&
          this.level.grid[row][col] === TILE.SOLID) {
        return true;
      }
    }

    return false;
  }

  _findTileCenter(tileType) {
    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        if (this.level.grid[row][col] === tileType) {
          return {
            x: col * this.tileSize + this.tileSize / 2,
            y: row * this.tileSize + this.tileSize / 2,
          };
        }
      }
    }
    // Fallback so the engine never crashes on a malformed level.
    return { x: this.tileSize, y: this.tileSize };
  }

  _distanceToGoal() {
    const cx = this.player.x + this.cfg.playerW / 2;
    const cy = this.player.y + this.cfg.playerH / 2;
    return Math.hypot(this.goal.x - cx, this.goal.y - cy);
  }

  // ---------------------------------------------------------------
  // State exposure (read-only for UI & gym)
  // ---------------------------------------------------------------

  /**
   * Tile observation centered on the player. The returned square has
   * @param {number} [viewRadius=this.cfg.viewRadius] - tiles visible in
   * each direction from the player
   * @returns {number[][]}
   */
  getObservation(viewRadius = this.cfg.viewRadius) {
    const p = this.player;
    if (!Number.isInteger(viewRadius) || viewRadius < 0) {
      throw new RangeError("viewRadius must be a non-negative integer");
    }

    const centerCol = Math.floor(
      (p.x + this.cfg.playerW / 2) / this.tileSize
    );
    const centerRow = Math.floor(
      (p.y + this.cfg.playerH / 2) / this.tileSize
    );
    const size = viewRadius * 2 + 1;

    return Array.from({ length: size }, (_, rowOffset) =>
      Array.from({ length: size }, (_, colOffset) => {
        if (rowOffset === viewRadius && colOffset === viewRadius) {
          return TILE.SPAWN;
        }

        const row = centerRow + rowOffset - viewRadius;
        const col = centerCol + colOffset - viewRadius;
        if (row < 0 || col < 0 || row >= this.rows || col >= this.cols) {
          return TILE.SOLID;
        }
        const tile = this.level.grid[row][col];
        return tile === TILE.SPAWN ? TILE.EMPTY : tile;
      })
    );
  }

  /**
   * Rich snapshot for the UI layer to render. Returns copies so the
   * UI can never mutate engine state.
   */
  getRenderState() {
    return {
      tileSize: this.tileSize,
      rows: this.rows,
      cols: this.cols,
      grid: this.level.grid,
      goal: { ...this.goal },
      player: {
        x: this.player.x,
        y: this.player.y,
        w: this.cfg.playerW,
        h: this.cfg.playerH,
        vx: this.player.vx,
        vy: this.player.vy,
        onGround: this.player.onGround,
      },
      status: this.status,
      steps: this.steps,
    };
  }

  _transition(reward, terminated, truncated) {
    return {
      observation: this.getObservation(),
      reward,
      terminated,
      truncated,
      info: { status: this.status, steps: this.steps },
    };
  }
}
