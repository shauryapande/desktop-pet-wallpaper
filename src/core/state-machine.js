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
    CLIMB: 'climb',
    FLY: 'fly',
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
      this.staySeated = Boolean(opts.staySeated);
      this.expressionTimer = 6.0;
      // Pattern-based sit/stand alternation when undisturbed at a spot
      this.posturePatterns = [
        ['sit', 'sit', 'idle', 'sit', 'idle'],
        ['sit', 'idle', 'sit', 'sit', 'idle'],
        ['sit', 'sit', 'idle', 'sit', 'sit', 'idle'],
      ];
      this.activePattern = this.posturePatterns[0];
      this.patternIndex = 0;

      // Random periodic thought/message bubbles (every ~2-4 minutes by default)
      this.messages = Array.isArray(opts.messages) ? opts.messages.slice() : [];
      this.messagesEnabled = opts.messagesEnabled !== false;
      this.activeThought = null;
      this.thoughtDisplayTimer = 0;
      this.nextThoughtTimer = this._pickNextThoughtDelay();

      // Cozy sitting props ('none' | 'tea' | 'book' | 'auto')
      this.propMode = typeof opts.propMode === 'string' ? opts.propMode : 'auto';
      this.activeProp = 'none';

      // Optional Pomodoro / focus companion timer
      this.pomodoroMinutes = Number.isFinite(opts.pomodoroMinutes) ? opts.pomodoroMinutes : 0;
      this.pomodoroRemaining = this.pomodoroMinutes > 0 ? this.pomodoroMinutes * 60 : 0;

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
      this.climbStyle = null; // 'ladder' | 'stairs'
      this.climbStartX = this.x;
      this.climbStartY = this.y;
      this.climbEndX = this.x;
      this.climbEndY = this.y;
      this.wasAirborneWhenDisturbed = false;
      this.aligningForLadder = false;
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
        climbStyle: this.climbStyle,
        climbStartX: this.climbStartX,
        climbStartY: this.climbStartY,
        climbEndX: this.climbEndX,
        climbEndY: this.climbEndY,
        thought: this.activeThought,
        activeProp: this.state === STATES.SIT ? this.activeProp : 'none',
        pomodoroRemaining: this.pomodoroMinutes > 0 ? Math.max(0, Math.round(this.pomodoroRemaining)) : 0,
      };
    }

    setPomodoroMinutes(mins) {
      const n = Number.isFinite(mins) && mins > 0 ? Math.round(mins) : 0;
      this.pomodoroMinutes = n;
      this.pomodoroRemaining = n > 0 ? n * 60 : 0;
    }

    _pickSitProp() {
      if (this.propMode === 'none') return 'none';
      if (this.propMode === 'tea' || this.propMode === 'book') return this.propMode;
      const r = this.rng();
      return r < 0.35 ? 'tea' : r < 0.7 ? 'book' : 'none';
    }

    _pickNextThoughtDelay() {
      // Every ~2 to 4 minutes (120-240 seconds) so thoughts feel natural, never spammy
      return 120 + this.rng() * 120;
    }

    triggerThought(customText) {
      let text = typeof customText === 'string' ? customText.trim() : '';
      if (!text && this.messages.length > 0) {
        text = this.messages[Math.floor(this.rng() * this.messages.length) % this.messages.length];
      }
      if (!text) return null;
      this.activeThought = text;
      this.thoughtDisplayTimer = 5.5;
      this.nextThoughtTimer = this._pickNextThoughtDelay();
      return text;
    }

    _enterState(nextState, duration) {
      this.state = nextState;
      this.stateTime = 0;
      this.stateDuration = duration;
      this.hopOffset = 0;
      if (nextState !== STATES.DISTURBED) {
        this.puffFx = false;
      }
      if (nextState !== STATES.CLIMB) {
        this.climbStyle = null;
      }
      if (nextState === STATES.DISTURBED) {
        this.expression = 'disturbed_pout';
        this.puffFx = true;
      } else if (nextState === STATES.SIT) {
        const sitMoods = ['smile', 'sleepy', 'yawn', 'happy_grin', 'shy'];
        this.expression = sitMoods[Math.floor(this.rng() * sitMoods.length) % sitMoods.length];
        this.activeProp = this._pickSitProp();
      } else if (nextState === STATES.DRAGGED) {
        this.expression = 'surprised';
      } else if (nextState === STATES.FLY) {
        this.expression = this.fleeing ? 'disturbed_pout' : 'excited';
      } else if (nextState === STATES.CLIMB) {
        this.expression = this.fleeing ? 'disturbed_pout' : 'curious';
      } else if (nextState === STATES.WALK && this.fleeing) {
        this.expression = 'disturbed_pout';
      } else if (nextState === STATES.WALK) {
        const walkMoods = ['smile', 'happy_grin', 'wink', 'curious'];
        this.expression = walkMoods[Math.floor(this.rng() * walkMoods.length) % walkMoods.length];
      } else {
        const idleMoods = ['smile', 'wink', 'curious', 'shy'];
        this.expression = idleMoods[Math.floor(this.rng() * idleMoods.length) % idleMoods.length];
      }
    }

    disturb(surfaces) {
      this.disturbedCount += 1;
      this.fleeing = true;
      this.aligningForLadder = false;
      this.wasAirborneWhenDisturbed =
        this.state === STATES.CLIMB ||
        this.state === STATES.FLY ||
        this.state === STATES.FALL;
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

    _durationFor(dist, speed, minDur) {
      return Math.max(minDur || 4, dist / Math.max(10, speed) + 2.5);
    }

    commandGoToKind(surfaces, kind, thenSit) {
      const target = this._pickTarget(surfaces, kind, false);
      if (!target) return false;
      target.thenSit = thenSit !== false;
      this.fleeing = false;
      this.aligningForLadder = false;
      this.target = target;
      this.facing = target.x >= this.x ? 1 : -1;
      const dist = Math.hypot(target.x - this.x, target.y - this.y);
      this._enterState(STATES.WALK, this._durationFor(dist, this.walkSpeed, 12));
      return true;
    }

    _pickTarget(surfaces, preferredKind, requireDistance) {
      if (!Array.isArray(surfaces) || surfaces.length === 0) return null;
      let pool = preferredKind
        ? surfaces.filter((s) => s.kind === preferredKind)
        : surfaces.slice();
      if (!pool.length) pool = surfaces.slice();

      // When roaming freely (no explicit preferredKind), actively encourage visiting
      // elevated spots when she's on the floor so she climbs UP by herself regularly!
      if (!preferredKind && !requireDistance) {
        const elevated = pool.filter((s) => s.y < this.y - 60);
        if (elevated.length > 0 && this.rng() < 0.68) {
          pool = elevated;
        }
      }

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
        climbStyle: this.rng() < 0.5 ? 'ladder' : 'stairs',
        downStyle: (() => {
          const r = this.rng();
          return r < 0.42 ? 'fly' : r < 0.72 ? 'stairs' : 'ladder';
        })(),
      };
    }

    _keepGrounded(surfaces) {
      if (
        this.state === STATES.DRAGGED ||
        this.state === STATES.FALL ||
        this.state === STATES.CLIMB ||
        this.state === STATES.FLY ||
        (this.state === STATES.DISTURBED && this.wasAirborneWhenDisturbed) ||
        (this.state === STATES.WALK && this.aligningForLadder)
      ) {
        return;
      }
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

      // Random periodic thought bubbles (stay silent most of the time, pop up briefly!)
      if (this.thoughtDisplayTimer > 0) {
        this.thoughtDisplayTimer -= safeDt;
        if (this.thoughtDisplayTimer <= 0) {
          this.activeThought = null;
          this.thoughtDisplayTimer = 0;
        }
      } else if (this.messagesEnabled && this.messages.length > 0 && this.state !== STATES.DRAGGED && this.state !== STATES.FALL) {
        this.nextThoughtTimer -= safeDt;
        if (this.nextThoughtTimer <= 0) {
          this.triggerThought();
        }
      }

      // Optional Pomodoro / focus companion reminder
      if (this.pomodoroMinutes > 0) {
        this.pomodoroRemaining -= safeDt;
        if (this.pomodoroRemaining <= 0) {
          this.pomodoroRemaining = this.pomodoroMinutes * 60;
          this.expression = 'excited';
          this.triggerThought(`${this.pomodoroMinutes} min focus done! Take a quick stretch & sip water~`);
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
          return this.getSnapshot();
        }
        // Hard safety floor clamp so character can never fall infinitely below screen bottom
        const floor = list.find((s) => s.kind === 'floor') || list.reduce((a, b) => (b.y > a.y ? b : a), list[0]);
        if (floor && this.y >= floor.y) {
          this.y = floor.y;
          this.vy = 0;
          this.surfaceId = floor.id;
          this.surfaceKind = floor.kind;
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
          this.wasAirborneWhenDisturbed = false;
          if (!this.target) {
            this.target = this._pickTarget(list, null, true);
          }
          if (this.target) {
            this.facing = this.target.x >= this.x ? 1 : -1;
          }
          const dist = this.target ? Math.hypot(this.target.x - this.x, this.target.y - this.y) : 400;
          this._enterState(STATES.WALK, this._durationFor(dist, this.fleeSpeed, 10));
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

        // If target surface is noticeably higher OR lower:
        // - Going UP: random 'ladder' or 'stairs'
        // - Going DOWN: random 'fly', 'stairs', or 'ladder'
        if (Math.abs(dy) > 18) {
          if (dy > 18 && target.downStyle === 'fly') {
            this.aligningForLadder = false;
            this.climbStartX = this.x;
            this.climbStartY = this.y;
            this.climbEndX = target.x;
            this.climbEndY = target.y;
            this.facing = target.x >= this.x ? 1 : -1;
            const flySpeed = this.fleeing ? 200 : 125;
            this._enterState(STATES.FLY, this._durationFor(dist, flySpeed, 10));
            return this.getSnapshot();
          }

          const tripStyle = dy > 18 && target.downStyle && target.downStyle !== 'fly'
            ? target.downStyle
            : (target.climbStyle || 'ladder');
          if (tripStyle === 'stairs') {
            this.aligningForLadder = false;
            this.climbStartX = this.x;
            this.climbStartY = this.y;
            this.climbEndX = target.x;
            this.climbEndY = target.y;
            this.facing = target.x >= this.x ? 1 : -1;
            const stairSpeed = this.fleeing ? 128 : 92;
            this._enterState(STATES.CLIMB, this._durationFor(dist, stairSpeed, 10));
            this.climbStyle = 'stairs';
            return this.getSnapshot();
          }

          // Ladder is strictly vertical! If stepping off a narrow ledge creates a diagonal
          // hypotenuse path to target.x, ALWAYS use 'stairs' (relaxed still arms, NO moving hands).
          const curSurf = list.find((s) => s.id === this.surfaceId);
          const horizDx = target.x - this.x;
          const nextX = this.x + Math.sign(horizDx) * speed * safeDt;
          const wouldLeaveLedge =
            curSurf &&
            curSurf.kind !== 'floor' &&
            (nextX < curSurf.x1 + 8 || nextX > curSurf.x2 - 8);

          if (!wouldLeaveLedge && Math.abs(horizDx) > speed * safeDt + 6) {
            this.aligningForLadder = true;
            this.x = nextX;
            this.facing = horizDx > 0 ? 1 : -1;
            this.hopOffset = 0;
            return this.getSnapshot();
          }
          this.aligningForLadder = false;
          const startX = wouldLeaveLedge ? this.x : target.x;
          const isDiagonal = Math.abs(target.x - startX) > 20;
          this.x = startX;
          this.climbStartX = startX;
          this.climbStartY = this.y;
          this.climbEndX = target.x;
          this.climbEndY = target.y;
          this.facing = target.x >= startX ? 1 : -1;
          const climbSpeed = isDiagonal
            ? (this.fleeing ? 128 : 92)
            : (this.fleeing ? 128 : 76);
          this._enterState(STATES.CLIMB, this._durationFor(dist, climbSpeed, 10));
          // Strictly 'stairs' for any diagonal/hypotenuse climb so hands stay still!
          this.climbStyle = isDiagonal ? 'stairs' : 'ladder';
          return this.getSnapshot();
        }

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
          this.x += (dx / dist) * step;
          this.y += (dy / dist) * step;
          if (Math.abs(dx) > 1) {
            this.facing = dx > 0 ? 1 : -1;
          }
          this.hopOffset = 0;
        }
        return this.getSnapshot();
      }

      if (this.state === STATES.FLY) {
        if (!this.target) {
          this._enterState(STATES.FALL, Infinity);
          return this.getSnapshot();
        }
        const totalDx = this.climbEndX - this.climbStartX;
        const totalDy = this.climbEndY - this.climbStartY;
        const totalDist = Math.max(1, Math.hypot(totalDx, totalDy));
        const flySpeed = this.fleeing ? 200 : 125;
        const duration = Math.max(0.45, totalDist / flySpeed);
        const t = Math.min(1, this.stateTime / duration);
        // Smooth ease-in-out glide with gentle airy float curve
        const ease = t * t * (3 - 2 * t);
        this.x = this.climbStartX + totalDx * ease;
        this.y = this.climbStartY + totalDy * ease;
        this.hopOffset = Math.sin(t * Math.PI * 3) * 6;
        if (Math.abs(totalDx) > 2) this.facing = totalDx >= 0 ? 1 : -1;
        this.puffFx = this.fleeing && this.stateTime < 0.7;

        if (t >= 1 || this.stateTime >= this.stateDuration) {
          this.x = this.target.x;
          this.y = this.target.y;
          this.surfaceId = this.target.surfaceId;
          this.surfaceKind = this.target.surfaceKind;
          const wasFleeing = this.fleeing;
          const shouldSit = this.target.thenSit || wasFleeing;
          this.fleeing = false;
          this.target = null;
          if (shouldSit) {
            this._enterState(STATES.SIT, 4.5 + this.rng() * 6.5);
          } else {
            this._enterState(STATES.IDLE, 1.8 + this.rng() * 3.2);
          }
        }
        return this.getSnapshot();
      }

      if (this.state === STATES.CLIMB) {
        if (!this.target) {
          this._enterState(STATES.FALL, Infinity);
          return this.getSnapshot();
        }
        const totalDx = this.climbEndX - this.climbStartX;
        const totalDy = this.climbEndY - this.climbStartY;
        const totalDist = Math.max(1, Math.hypot(totalDx, totalDy));
        const climbSpeed = this.fleeing ? 128 : this.climbStyle === 'stairs' ? 92 : 76;
        const duration = Math.max(0.4, totalDist / climbSpeed);
        const t = Math.min(1, this.stateTime / duration);

        this.puffFx = this.fleeing && this.stateTime < 0.7;
        this.x = this.climbStartX + totalDx * t;
        this.y = this.climbStartY + totalDy * t;

        if (this.climbStyle === 'stairs') {
          // Cute step-by-step lift bob matching the home staircase steps
          const stepCount = Math.max(4, Math.min(14, Math.round(Math.abs(totalDy) / 28)));
          const stepPhase = (t * stepCount) % 1;
          this.hopOffset = -Math.sin(stepPhase * Math.PI) * 5;
          if (Math.abs(totalDx) > 2) this.facing = totalDx >= 0 ? 1 : -1;
        } else {
          this.hopOffset = 0;
        }

        if (t >= 1 || this.stateTime >= this.stateDuration) {
          this.x = this.target.x;
          this.y = this.target.y;
          this.surfaceId = this.target.surfaceId;
          this.surfaceKind = this.target.surfaceKind;
          const wasFleeing = this.fleeing;
          const shouldSit = this.target.thenSit || wasFleeing;
          this.fleeing = false;
          this.target = null;
          if (shouldSit) {
            this._enterState(STATES.SIT, 4.5 + this.rng() * 6.5);
          } else {
            this._enterState(STATES.IDLE, 1.8 + this.rng() * 3.2);
          }
        }
        return this.getSnapshot();
      }

      if (this.state === STATES.IDLE || this.state === STATES.SIT) {
        if (this.staySeated) {
          // Stay right at her spot unless disturbed/dragged/commanded,
          // naturally alternating sitting and standing with a weighted randomized pattern!
          this.expressionTimer -= safeDt;
          if (this.expressionTimer <= 0) {
            const moods =
              this.state === STATES.SIT
                ? ['smile', 'sleepy', 'yawn', 'happy_grin', 'shy', 'wink', 'curious']
                : ['smile', 'happy_grin', 'wink', 'curious', 'shy'];
            this.expression = moods[Math.floor(this.rng() * moods.length) % moods.length];
            this.expressionTimer = 5.5 + this.rng() * 5.0;
          }
          if (this.stateTime >= this.stateDuration) {
            this.patternIndex = (this.patternIndex + 1) % this.activePattern.length;
            if (this.patternIndex === 0) {
              this.activePattern =
                this.posturePatterns[Math.floor(this.rng() * this.posturePatterns.length) % this.posturePatterns.length];
            }
            const nextPosture = this.activePattern[this.patternIndex];
            if (nextPosture === 'sit') {
              this._enterState(STATES.SIT, 8.0 + this.rng() * 9.0);
            } else {
              this._enterState(STATES.IDLE, 4.0 + this.rng() * 5.0);
            }
          }
          return this.getSnapshot();
        }
        if (this.stateTime >= this.stateDuration) {
          const roll = this.rng();
          if (roll < 0.8) {
            this.target = this._pickTarget(list, null, false);
            if (this.target) {
              this.facing = this.target.x >= this.x ? 1 : -1;
            }
            const dist = this.target ? Math.hypot(this.target.x - this.x, this.target.y - this.y) : 400;
            this._enterState(STATES.WALK, this._durationFor(dist, this.walkSpeed, 12));
          } else if (this.state === STATES.IDLE) {
            this._enterState(STATES.SIT, 3.0 + this.rng() * 4.5);
          } else {
            this._enterState(STATES.IDLE, 1.5 + this.rng() * 2.5);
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
