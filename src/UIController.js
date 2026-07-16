import { ACTION, TILE } from './gameEngine.js';

const COLORS = Object.freeze({
  empty: '#FFFFFF',
  solid: '#FF8848',
  hazard: '#FFFFFF',
  spawn: '#FFFFFF',
  goal: '#74D96C',
  player: '#2F80ED',
  playerStroke: '#1B4F9C',
});

const FIXED_STEP_MS = 1000 / 60;

export class UIController {
  /**
   * @param {object} options
   * @param {HTMLCanvasElement} options.canvas
   * @param {GameEngine} options.engine
   * @param {boolean} [options.interactive]
   */
  constructor({ canvas, engine, interactive = false }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.engine = engine;
    this.interactive = interactive;

    this.keys = new Set();
    this.running = false;
    this.lastTime = 0;
    this.accumulator = 0;

    this.logicalWidth = 0;
    this.logicalHeight = 0;
    this.viewScale = 1;
    this.dpr = 1;

    this._handleResize = this._handleResize.bind(this);
    this._loop = this._loop.bind(this);

    this._setupInput();
    this._handleResize();
  }

  start() {
    if (this.running) return;

    this.running = true;
    this.lastTime = performance.now();
    this.render();

    requestAnimationFrame(this._loop);
  }

  stop() {
    this.running = false;
  }

  render() {
    const state = this.engine.getRenderState();
    const ctx = this.ctx;

    this._prepareFrame();
    this._drawWorld(state);
    this._drawPlayer(state.player);
    this._drawStatusMessage(state.status);
  }

  _loop(now) {
    if (!this.running) return;

    const elapsed = Math.min(now - this.lastTime, 250);
    this.lastTime = now;

    if (this.interactive) {
      this.accumulator += elapsed;

      while (this.accumulator >= FIXED_STEP_MS) {
        this.engine.step(this._getActionFromKeys());
        this.accumulator -= FIXED_STEP_MS;
      }
    }

    this.render();
    requestAnimationFrame(this._loop);
  }

  _setupInput() {
    window.addEventListener('resize', this._handleResize);

    if (!this.interactive) return;

    this.canvas.tabIndex = 0;
    this.canvas.focus();

    window.addEventListener('keydown', (event) => {
      if (this._isGameKey(event.code)) {
        event.preventDefault();
        this.keys.add(event.code);
      }
    });

    window.addEventListener('keyup', (event) => {
      if (this._isGameKey(event.code)) {
        event.preventDefault();
        this.keys.delete(event.code);
      }
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
    });
  }

  _isGameKey(code) {
    return [
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'KeyA',
      'KeyD',
      'KeyW',
      'Space',
    ].includes(code);
  }

  _getActionFromKeys() {
    const left = this.keys.has('ArrowLeft') || this.keys.has('KeyA');
    const right = this.keys.has('ArrowRight') || this.keys.has('KeyD');
    const jump =
      this.keys.has('ArrowUp') ||
      this.keys.has('KeyW') ||
      this.keys.has('Space');

    if (left && jump) return ACTION.LEFT_JUMP;
    if (right && jump) return ACTION.RIGHT_JUMP;
    if (left) return ACTION.LEFT;
    if (right) return ACTION.RIGHT;
    if (jump) return ACTION.JUMP;

    return ACTION.NOOP;
  }

  _handleResize() {
    const state = this.engine.getRenderState();

    this.logicalWidth = state.cols * state.tileSize;
    this.logicalHeight = state.rows * state.tileSize;

    const viewportPadding = 24;
    const availableWidth = Math.max(1, window.innerWidth - viewportPadding);
    const availableHeight = Math.max(1, window.innerHeight - viewportPadding);

    this.viewScale = Math.min(
      availableWidth / this.logicalWidth,
      availableHeight / this.logicalHeight
    );

    this.viewScale = Math.max(1, this.viewScale);

    this.dpr = Math.max(1, window.devicePixelRatio || 1);

    const cssWidth = Math.floor(this.logicalWidth * this.viewScale);
    const cssHeight = Math.floor(this.logicalHeight * this.viewScale);

    this.canvas.style.width = `${cssWidth}px`;
    this.canvas.style.height = `${cssHeight}px`;

    this.canvas.width = Math.floor(cssWidth * this.dpr);
    this.canvas.height = Math.floor(cssHeight * this.dpr);

    this.render();
  }

  _prepareFrame() {
    const ctx = this.ctx;

    ctx.setTransform(
      this.viewScale * this.dpr,
      0,
      0,
      this.viewScale * this.dpr,
      0,
      0
    );

    ctx.clearRect(0, 0, this.logicalWidth, this.logicalHeight);
    ctx.fillStyle = COLORS.empty;
    ctx.fillRect(0, 0, this.logicalWidth, this.logicalHeight);
  }

  _drawWorld(state) {
    const tileSize = state.tileSize;

    for (let row = 0; row < state.rows; row += 1) {
      for (let col = 0; col < state.cols; col += 1) {
        const tile = state.grid[row][col];

        if (tile === TILE.SOLID) {
          this._drawSolidTile(state, row, col, tileSize);
          continue;
        }

        if (tile === TILE.GOAL) {
          this._drawGoalTile(col * tileSize, row * tileSize, tileSize);
        }
      }
    }
  }

  _drawSolidTile(state, row, col, size) {
    const x = col * size;
    const y = row * size;
    const radius = Math.max(4, size * 0.22);

    const up = this._isSolid(state, row - 1, col);
    const right = this._isSolid(state, row, col + 1);
    const down = this._isSolid(state, row + 1, col);
    const left = this._isSolid(state, row, col - 1);

    const radii = {
      topLeft: !up && !left ? radius : 0,
      topRight: !up && !right ? radius : 0,
      bottomRight: !down && !right ? radius : 0,
      bottomLeft: !down && !left ? radius : 0,
    };

    this.ctx.fillStyle = COLORS.solid;
    this._roundedRect(x, y, size, size, radii);
    this.ctx.fill();
  }

  _isSolid(state, row, col) {
    if (row < 0 || col < 0 || row >= state.rows || col >= state.cols) {
      return false;
    }

    return state.grid[row][col] === TILE.SOLID;
  }

  _drawGoalTile(x, y, size) {
    const ctx = this.ctx;
    const padding = size * 0.18;
    const width = size - padding * 2;
    const height = size - padding * 2;

    ctx.fillStyle = COLORS.goal;
    this._roundedRect(x + padding, y + padding, width, height, {
      topLeft: size * 0.18,
      topRight: size * 0.18,
      bottomRight: size * 0.08,
      bottomLeft: size * 0.08,
    });
    ctx.fill();
  }

  _drawPlayer(player) {
    const ctx = this.ctx;
    const radius = Math.min(player.w, player.h) * 0.18;

    ctx.fillStyle = COLORS.player;
    this._roundedRect(player.x, player.y, player.w, player.h, {
      topLeft: radius,
      topRight: radius,
      bottomRight: radius,
      bottomLeft: radius,
    });
    ctx.fill();

    ctx.lineWidth = 2;
    ctx.strokeStyle = COLORS.playerStroke;
    ctx.stroke();
  }

  _drawStatusMessage(status) {
    if (status === 'playing') return;

    this.ctx.fillStyle = '#222222';
    this.ctx.font = 'bold 20px sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(
      status === 'won' ? 'You win!' : 'You lose!',
      this.logicalWidth / 2,
      this.logicalHeight / 2
    );
    this.ctx.textAlign = 'start';
  }

  _roundedRect(x, y, width, height, radii) {
    const ctx = this.ctx;

    const tl = radii.topLeft || 0;
    const tr = radii.topRight || 0;
    const br = radii.bottomRight || 0;
    const bl = radii.bottomLeft || 0;

    ctx.beginPath();
    ctx.moveTo(x + tl, y);
    ctx.lineTo(x + width - tr, y);

    if (tr > 0) ctx.quadraticCurveTo(x + width, y, x + width, y + tr);
    else ctx.lineTo(x + width, y);

    ctx.lineTo(x + width, y + height - br);

    if (br > 0) {
      ctx.quadraticCurveTo(
        x + width,
        y + height,
        x + width - br,
        y + height
      );
    } else {
      ctx.lineTo(x + width, y + height);
    }

    ctx.lineTo(x + bl, y + height);

    if (bl > 0) ctx.quadraticCurveTo(x, y + height, x, y + height - bl);
    else ctx.lineTo(x, y + height);

    ctx.lineTo(x, y + tl);

    if (tl > 0) ctx.quadraticCurveTo(x, y, x + tl, y);
    else ctx.lineTo(x, y);

    ctx.closePath();
  }
}
