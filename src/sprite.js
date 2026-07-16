const SPRITE_PATHS = Object.freeze({
  idle: './assets/walking3.png',
  jump: './assets/walking1.png',
  walk: [
    './assets/walking1.png',
    './assets/walking2.png',
    './assets/walking3.png',
    './assets/walking4.png',
  ],
});

const DEFAULTS = Object.freeze({
  walkFrameMs: 120,
  movementEpsilon: 0.05,
  fallbackFill: '#2F80ED',
  fallbackStroke: '#1B4F9C',
});

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();

    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Failed to load sprite: ${src}`));
    image.src = src;
  });
}

function drawFallback(ctx, player, options) {
  const radius = Math.min(player.w, player.h) * 0.18;
  const x = player.x;
  const y = player.y;
  const width = player.w;
  const height = player.h;

  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();

  ctx.fillStyle = options.fallbackFill;
  ctx.fill();

  ctx.lineWidth = 2;
  ctx.strokeStyle = options.fallbackStroke;
  ctx.stroke();
}

export class PlayerSprite {
  /**
   * @param {object} [options]
   * @param {number} [options.walkFrameMs]
   * @param {number} [options.movementEpsilon]
   * @param {string} [options.fallbackFill]
   * @param {string} [options.fallbackStroke]
   */
  constructor(options = {}) {
    this.options = {
      ...DEFAULTS,
      ...options,
    };

    this.images = {
      idle: null,
      jump: null,
      walk: [],
    };

    this.ready = false;
    this.failed = false;
    this.loadError = null;

    this.direction = 1;
    this.walkFrameIndex = 0;
    this.walkFrameElapsed = 0;
    this.lastTimestamp = 0;

    this.previousPlayer = null;

    this.readyPromise = this.load();
  }

  async load() {
    try {
      const [idle, jump, ...walk] = await Promise.all([
        loadImage(SPRITE_PATHS.idle),
        loadImage(SPRITE_PATHS.jump),
        ...SPRITE_PATHS.walk.map(loadImage),
      ]);

      this.images.idle = idle;
      this.images.jump = jump;
      this.images.walk = walk;
      this.ready = true;
      this.failed = false;

      return this;
    } catch (error) {
      this.ready = false;
      this.failed = true;
      this.loadError = error;

      return this;
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {object} player
   * @param {number} player.x
   * @param {number} player.y
   * @param {number} player.w
   * @param {number} player.h
   * @param {number} [player.vx]
   * @param {number} [player.vy]
   * @param {boolean} [player.onGround]
   * @param {number} [timestamp]
   */
  draw(ctx, player, timestamp = performance.now()) {
    if (!this.ready) {
      drawFallback(ctx, player, this.options);
      this._rememberPlayer(player, timestamp);
      return;
    }

    const deltaMs = this._getDeltaMs(timestamp);
    const movement = this._getMovement(player);
    const state = this._getAnimationState(player, movement);

    this._updateDirection(movement.dx);
    this._updateWalkFrame(state, deltaMs);

    const image = this._getImageForState(state);

    this._drawImage(ctx, image, player);
    this._rememberPlayer(player, timestamp);
  }

  _getDeltaMs(timestamp) {
    if (!this.lastTimestamp) return 0;

    return Math.max(0, timestamp - this.lastTimestamp);
  }

  _getMovement(player) {
    const previous = this.previousPlayer;

    const dx =
      typeof player.vx === 'number'
        ? player.vx
        : previous
          ? player.x - previous.x
          : 0;

    const dy =
      typeof player.vy === 'number'
        ? player.vy
        : previous
          ? player.y - previous.y
          : 0;

    return { dx, dy };
  }

  _getAnimationState(player, movement) {
    const isMoving =
      Math.abs(movement.dx) > this.options.movementEpsilon;

    if (player.onGround === false) return 'jump';
    if (isMoving) return 'walk';

    return 'idle';
  }

  _updateDirection(dx) {
    if (Math.abs(dx) <= this.options.movementEpsilon) return;

    this.direction = dx < 0 ? -1 : 1;
  }

  _updateWalkFrame(state, deltaMs) {
    if (state !== 'walk') {
      this.walkFrameIndex = 0;
      this.walkFrameElapsed = 0;
      return;
    }

    this.walkFrameElapsed += deltaMs;

    while (this.walkFrameElapsed >= this.options.walkFrameMs) {
      this.walkFrameElapsed -= this.options.walkFrameMs;
      this.walkFrameIndex =
        (this.walkFrameIndex + 1) % this.images.walk.length;
    }
  }

  _getImageForState(state) {
    if (state === 'jump') return this.images.jump;

    if (state === 'walk') {
      return this.images.walk[this.walkFrameIndex];
    }

    return this.images.idle;
  }

  _drawImage(ctx, image, player) {
    const drawX = player.x;
    const drawY = player.y;
    const drawWidth = player.w;
    const drawHeight = player.h;

    ctx.save();

    if (this.direction < 0) {
      ctx.translate(drawX + drawWidth, drawY);
      ctx.scale(-1, 1);
      ctx.drawImage(image, 0, 0, drawWidth, drawHeight);
    } else {
      ctx.drawImage(image, drawX, drawY, drawWidth, drawHeight);
    }

    ctx.restore();
  }

  _rememberPlayer(player, timestamp) {
    this.previousPlayer = {
      x: player.x,
      y: player.y,
      w: player.w,
      h: player.h,
      vx: player.vx,
      vy: player.vy,
      onGround: player.onGround,
    };

    this.lastTimestamp = timestamp;
  }
}

export function createPlayerSprite(options) {
  return new PlayerSprite(options);
}
