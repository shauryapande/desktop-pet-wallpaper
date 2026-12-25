/**
 * Desktop pet behavior state machine.
 * States: idle | walk | sit | disturbed | dragged | fall
 *
 * Key guarantees:
 * - Walks along floor, corners, wallpaper benches, and open app window tops.
 * - Can settle/sit anywhere (corner, window edge, wallpaper bench, or floor).
 * - When disturbed (click/poke/double-click), IMMEDIATELY displays a clear
 *   disturbed reaction (`expression: 'disturbed_pout'`, `puffFx: true`) and then
 *   walks/runs briskly away from the spot to a different location!
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./surfaces'));
  } else {
    root.PetStateMachine = factory(root.SurfaceBuilder);
  }
})(typeof self !== 'undefined' ? self : this, function (SurfaceBuilder) {
  const STATES = {
    IDLE: 'idle',
    WALK: 'walk',
    SIT: 'sit',
    DISTURBED: 'disturbed',
    DRAGGED: 'dragged',
    FALL: 'fall',
  };

  class PetStateMachine {
    constructor(options) {
      const opts = options || {};
      this.rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
      this.walkSpeed = typeof opts.walkSpeed === 'number' ? opts.walkSpeed : 92;
      this.fleeSpeed = typeof opts.fleeSpeed === 'number' ? opts.fleeSpeed : 185;
      this.gravity = typeof opts.gravity === 'number' ? opts.gravity : 980;
      this.pad = typeof opts.pad === 'number' ? opts.pad : 40;

      this.x = typeof opts.x === 'number' ? opts.x : 320;
      this.y = typeof opts.y === 'number' ? opts.y : 680;
      this.vy = 0;
      this.facing = 1; // 1 = right, -1 = left
      this.state = STATES.IDLE;
      this.stateTime = 0;
      this.stateDuration = 2.0;
      this.target = null; // { x, y, surfaceId, surfaceKind, thenSit }
      this.surfaceId = 'taskbar_floor';
      this.surfaceKind = 'floor';
      this.fleeing = false;
      this.disturbedCount = 0;
      this.hopOffset = 0;
      this.blinkTimer = 2.8;
      this.isBlinking = false;
      this.expression = 'smile';
      this.puffFx = false;
      this.dragVx = 0;
    }

    getSnapshot() {
      return {
        state: this.state,
        x: this.x,
        y: this.y + this.hopOffset,
        groundY: this.y,
        facing: this.facing,
        expression: this.expression,
        puffFx: this.puffFx,
        isBlinking: this.isBlinking,
        fleeing: this.fleeing,
        surfaceId: this.surfaceId,
        surfaceKind: this.surfaceKind,
        stateTime: this.stateTime,
        disturbedCount: this.disturbedCount,
        dragTilt: Math.max(-0.35, Math.min(0.35, this.dragVx * 0.0008)),
      };
    }

    _enterState(nextState, duration) {
      this.state = nextState;
      this.stateTime = 0;
      this.stateDuration = duration;
      this.hopOffset = 0;
      if (nextState !== STATES.DISTURBED) {
        this.puffFx = false;
      }
      if (nextState === STATES.DISTURBED) {
        this.expression = 'disturbed_pout';
        this.puffFx = true;
      } else if (nextState === STATES.SIT) {
        this.expression = this.rng() < 0.35 ? 'sleepy' : 'smile';
      } else if (nextState === STATES.DRAGGED) {
        this.expression = 'surprised';
      } else if (nextState === STATES.WALK && this.fleeing) {
        this.expression = 'disturbed_pout';
      } else {
        this.expression = 'smile';
      }
    }

    disturb(surfaces) {
      this.disturbedCount += 1;
      this.fleeing = true;
      // Pick a getaway spot noticeably far from current X
      const nextTarget = this._pickTarget(surfaces, null, true);
      if (nextTarget) {
        this.facing = nextTarget.x >= this.x ? 1 : -1;
        this.target = nextTarget;
      } else {
        this.facing = -this.facing;
      }
      this._enterState(STATES.DISTURBED, 1.05);
    }

    startDrag() {
      this.target = null;
      this.fleeing = false;
      this.vy = 0;
      this._enterState(STATES.DRAGGED, Infinity);
    }

    moveDrag(x, y, dt) {
      if (this.state !== STATES.DRAGGED) return;
      const safeDt = Math.max(0.008, dt || 0.016);
      this.dragVx = (x - this.x) / safeDt;
      this.x = x;
      this.y = y;
      if (Math.abs(this.dragVx) > 25) {
        this.facing = this.dragVx > 0 ? 1 : -1;
      }
    }

    endDrag(surfaces) {
      if (this.state !== STATES.DRAGGED) return;
      this.dragVx = 0;
      const landing = SurfaceBuilder.pickNearestSurfaceBelow(surfaces, this.x, this.y, 26);
      if (landing && Math.abs(landing.y - this.y) <= 26) {
        this.y = landing.y;
        this.surfaceId = landing.id;
        this.surfaceKind = landing.kind;
        this._enterState(STATES.SIT, 4 + this.rng() * 5);
      } else {
        this.vy = 0;
        this._enterState(STATES.FALL, Infinity);
      }
    }

    commandGoToKind(surfaces, kind, thenSit) {
      const target = this._pickTarget(surfaces, kind, false);
      if (!target) return false;
      target.thenSit = thenSit !== false;
      this.fleeing = false;
      this.target = target;
      this.facing = target.x >= this.x ? 1 : -1;
      this._enterState(STATES.WALK, 12);
      return true;
    }

    _pickTarget(surfaces, preferredKind, requireDistance) {
      if (!Array.isArray(surfaces) || surfaces.length === 0) return null;
      let pool = preferredKind
        ? surfaces.filter((s) => s.kind === preferredKind)
        : surfaces.slice();
      if (!pool.length) pool = surfaces.slice();

      let chosen = pool[Math.floor(this.rng() * pool.length) % pool.length];
      let spot = SurfaceBuilder.pickSpotOnSurface(chosen, this.pad, this.rng);

      if (requireDistance) {
        // Prefer a spot at least 180px away so she visibly runs from disturbance
        for (let attempt = 0; attempt < 8; attempt++) {
          const candSurface = pool[Math.floor(this.rng() * pool.length) % pool.length];
          const candSpot = SurfaceBuilder.pickSpotOnSurface(candSurface, this.pad, this.rng);
          const dist = Math.hypot(candSpot.x - this.x, candSpot.y - this.y);
          if (dist >= 180) {
            spot = candSpot;
            chosen = candSurface;
            break;
          }
          if (dist > Math.hypot(spot.x - this.x, spot.y - this.y)) {
            spot = candSpot;
            chosen = candSurface;
          }
        }
        // Fallback: opposite side of current floor if all candidates are close
        const floor = surfaces.find((s) => s.kind === 'floor');
        if (floor && Math.abs(spot.x - this.x) < 120) {
          const mid = (floor.x1 + floor.x2) / 2;
          spot = {
            x: this.x < mid ? floor.x2 - this.pad - 40 : floor.x1 + this.pad + 40,
            y: floor.y,
            surfaceId: floor.id,
            surfaceKind: floor.kind,
          };
          chosen = floor;
        }
      }

      return {
        x: spot.x,
        y: spot.y,
        surfaceId: chosen.id,
        surfaceKind: chosen.kind,
        thenSit: chosen.kind !== 'floor' || this.rng() < 0.65,
      };
    }

    _keepGrounded(surfaces) {
      if (this.state === STATES.DRAGGED || this.state === STATES.FALL) return;
      const current = surfaces.find((s) => s.id === this.surfaceId);
      if (current && this.x >= current.x1 - 24 && this.x <= current.x2 + 24) {
        // Smoothly follow moving windows!
        this.y = current.y;
        return;
      }
      // Window moved away or closed -> drop down to the nearest ledge below
      const below = SurfaceBuilder.pickNearestSurfaceBelow(surfaces, this.x, this.y, 18);
      if (below && Math.abs(below.y - this.y) <= 22) {
        this.y = below.y;
        this.surfaceId = below.id;
        this.surfaceKind = below.kind;
      } else {
        this.vy = 0;
        this._enterState(STATES.FALL, Infinity);
      }
    }

    update(dt, surfaces) {
      const safeDt = Math.max(0, Math.min(0.1, dt));
      const list = Array.isArray(surfaces) && surfaces.length
        ? surfaces
        : [{ id: 'taskbar_floor', kind: 'floor', x1: 0, x2: 1280, y: 720 }];

      // Blink cycle
      this.blinkTimer -= safeDt;
      if (this.blinkTimer <= 0) {
        this.isBlinking = true;
        if (this.blinkTimer <= -0.14) {
          this.isBlinking = false;
          this.blinkTimer = 2.4 + this.rng() * 3.2;
        }
      }

      this.stateTime += safeDt;

      if (this.state === STATES.DRAGGED) {
        return this.getSnapshot();
      }

      if (this.state === STATES.FALL) {
        this.vy += this.gravity * safeDt;
        const prevY = this.y;
        this.y += this.vy * safeDt;
        const landing = list
          .filter((s) => this.x >= s.x1 - 20 && this.x <= s.x2 + 20 && s.y >= prevY - 4 && s.y <= this.y + 4)
          .sort((a, b) => a.y - b.y)[0];
        if (landing) {
          this.y = landing.y;
          this.vy = 0;
          this.surfaceId = landing.id;
          this.surfaceKind = landing.kind;
          this._enterState(STATES.SIT, 3.5 + this.rng() * 4.5);
        }
        return this.getSnapshot();
      }

      this._keepGrounded(list);
      if (this.state === STATES.FALL) {
        return this.getSnapshot();
      }

      if (this.state === STATES.DISTURBED) {
        // Quick startled hop during first 0.35s, then pout firmly before fleeing
        const p = Math.min(1, this.stateTime / 0.35);
        this.hopOffset = p < 1 ? -Math.sin(p * Math.PI) * 26 : 0;
        if (this.stateTime >= this.stateDuration) {
          if (!this.target) {
            this.target = this._pickTarget(list, null, true);
          }
          if (this.target) {
            this.facing = this.target.x >= this.x ? 1 : -1;
          }
          this._enterState(STATES.WALK, 10);
        }
        return this.getSnapshot();
      }

      if (this.state === STATES.WALK) {
        if (!this.target) {
          this.target = this._pickTarget(list, null, false);
        }
        const target = this.target;
        const speed = this.fleeing ? this.fleeSpeed : this.walkSpeed;
        const dx = target.x - this.x;
        const dy = target.y - this.y;
        const dist = Math.hypot(dx, dy);

        // Gently keep puffFx visible at the start of fleeing
        this.puffFx = this.fleeing && this.stateTime < 0.7;

        if (dist <= speed * safeDt + 4 || this.stateTime >= this.stateDuration) {
          this.x = target.x;
          this.y = target.y;
          this.surfaceId = target.surfaceId;
          this.surfaceKind = target.surfaceKind;
          const wasFleeing = this.fleeing;
          this.fleeing = false;
          this.target = null;
          if (target.thenSit || wasFleeing) {
            this._enterState(STATES.SIT, 4.5 + this.rng() * 6.5);
          } else {
            this._enterState(STATES.IDLE, 1.8 + this.rng() * 3.2);
          }
        } else {
          const step = speed * safeDt;
          // Walk horizontally along the current surface when near same height,
          // otherwise glide smoothly (cute little hop-jump) to the target window/bench ledge!
          this.x += (dx / dist) * step;
          this.y += (dy / dist) * step;
          if (Math.abs(dx) > 1) {
            this.facing = dx > 0 ? 1 : -1;
          }
          if (Math.abs(dy) > 10) {
            this.hopOffset = -Math.sin(Math.min(1, this.stateTime * 2) * Math.PI) * 10;
          } else {
            this.hopOffset = 0;
          }
        }
        return this.getSnapshot();
      }

      if (this.state === STATES.IDLE || this.state === STATES.SIT) {
        if (this.stateTime >= this.stateDuration) {
          const roll = this.rng();
          if (roll < 0.72) {
            this.target = this._pickTarget(list, null, false);
            if (this.target) {
              this.facing = this.target.x >= this.x ? 1 : -1;
            }
            this._enterState(STATES.WALK, 12);
          } else if (this.state === STATES.IDLE) {
            this._enterState(STATES.SIT, 4.5 + this.rng() * 6.5);
          } else {
            this._enterState(STATES.IDLE, 2.0 + this.rng() * 3.0);
          }
        }
      }

      return this.getSnapshot();
    }
  }

  return {
    STATES,
    PetStateMachine,
  };
});
