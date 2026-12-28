/**
 * Layered 2D Canvas cartoon renderer matching the Walking Girl concept sheet:
 * - Long flowing chestnut brown hair (back + front bangs swaying with motion)
 * - Modular mix-and-match layers with live hex color tinting:
 *     top_outfit: cable_knit_sweater | oversized_hoodie | hooded_raincoat | starry_pajama_top
 *     bottoms:    dark_leggings | pleated_skirt | pajama_pants
 *     shoes:      winter_boots | sneakers | rain_boots | fluffy_slippers
 *     scarf_accessory: none | knit_scarf | neck_headphones
 * - Expressive poses: walk, idle, sit (legs dangling), disturbed (crossed arms + pout + puff mark!), dragged
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../core/wardrobe-engine'));
  } else {
    root.CharacterRenderer = factory(root.WardrobeEngine);
  }
})(typeof self !== 'undefined' ? self : this, function (WardrobeEngine) {
  const OUTLINE = '#4A352A';
  const HAIR_BASE = '#75523D';
  const HAIR_DARK = '#5B3D2C';
  const HAIR_LIGHT = '#956D53';
  const SKIN = '#FCE2D0';
  const SKIN_SHADE = '#F0C7AE';
  const BLUSH = 'rgba(235, 134, 122, 0.5)';

  function roundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function fillStroke(ctx, fill, lw) {
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = lw || 2.2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  function drawStar(ctx, cx, cy, r, fill) {
    ctx.save();
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? r : r * 0.42;
      const px = cx + Math.cos(a) * rad;
      const py = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawCharacter(ctx, options) {
    const x = options.x || 0;
    const y = options.y || 0;
    const scale = options.scale || 1;
    const facing = options.facing === -1 ? -1 : 1;
    const state = options.state || 'idle';
    const time = options.time || 0;
    const expression = options.expression || 'smile';
    const isBlinking = Boolean(options.isBlinking);
    const puffFx = Boolean(options.puffFx);
    const dragTilt = options.dragTilt || 0;
    const loadout = options.loadout || {};

    const topItem = loadout.top_outfit || { id: 'cable_knit_sweater', color: '#EAE0CF' };
    const bottomItem = loadout.bottoms || { id: 'dark_leggings', color: '#3F3B3A' };
    const shoeItem = loadout.shoes || { id: 'winter_boots', color: '#8B5E3C' };
    const accItem = loadout.scarf_accessory || { id: 'knit_scarf', color: '#B85442' };

    const topColor = WardrobeEngine.normalizeHex(topItem.color, '#EAE0CF');
    const topDark = WardrobeEngine.shadeHex(topColor, -0.18);
    const topLight = WardrobeEngine.shadeHex(topColor, 0.25);

    const botColor = WardrobeEngine.normalizeHex(bottomItem.color, '#3F3B3A');
    const botDark = WardrobeEngine.shadeHex(botColor, -0.2);

    const shoeColor = WardrobeEngine.normalizeHex(shoeItem.color, '#8B5E3C');
    const shoeDark = WardrobeEngine.shadeHex(shoeColor, -0.2);
    const shoeLight = WardrobeEngine.shadeHex(shoeColor, 0.35);

    const accColor = WardrobeEngine.normalizeHex(accItem.color, '#B85442');
    const accDark = WardrobeEngine.shadeHex(accColor, -0.2);

    const isWalking = state === 'walk';
    const isClimbing = state === 'climb';
    const isClimbingBackView = isClimbing && Boolean(options.facingAway !== false);
    const isFlying = state === 'fly';
    const climbStyle = options.climbStyle || 'ladder';
    const isSitting = state === 'sit';
    const isDisturbed = state === 'disturbed';
    const isDragged = state === 'dragged';

    const speedFreq = options.fleeing ? 12.5 : 8.2;
    const isLadderClimb = isClimbing && climbStyle === 'ladder';
    const isStairsClimb = isClimbing && climbStyle === 'stairs';
    const walkCycle = isWalking || isLadderClimb ? Math.sin(time * speedFreq) : 0;
    const stepCycle = isStairsClimb ? Math.sin(time * 7.2) : 0;
    const breathe = isSitting ? Math.sin(time * 2.2) * 1.1 : Math.sin(time * 2.6) * 1.6;
    const bob = isWalking
      ? -Math.abs(Math.sin(time * speedFreq)) * 4.4 + Math.cos(time * speedFreq * 2) * 0.8
      : isFlying
        ? Math.sin(time * 6) * 3.5
        : breathe * 0.5;
    const walkLean = isWalking ? (options.fleeing ? 0.12 : 0.065) : 0;
    const hairSway = isFlying
      ? -15 + Math.sin(time * 9.5) * 7
      : isWalking
        ? -7 + Math.sin(time * speedFreq - 0.8) * 6.5
        : isClimbing
          ? Math.sin(time * 6.5) * 8.5
          : isDisturbed
            ? Math.sin(time * 16) * 5.5
            : Math.sin(time * 2.8) * 5.0;
    const hairRipple = Math.sin(time * (isWalking || isClimbing ? 8.0 : 3.6) + 1.1) * 4.5;
    const scarfSway = isFlying
      ? -18 + Math.sin(time * 10 - 0.6) * 7
      : isWalking
        ? -10 + Math.sin(time * speedFreq - 1.1) * 6
        : Math.sin(time * 2.4 + 0.5) * 4.8;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    // Subtle soft ground shadow when grounded (fades when flying!)
    if (!isDragged && !isFlying) {
      ctx.save();
      ctx.fillStyle = isSitting ? 'rgba(55, 35, 22, 0.22)' : 'rgba(55, 35, 22, 0.16)';
      ctx.beginPath();
      ctx.ellipse(0, isSitting ? -2 : -2, isSitting ? 31 : 22, isSitting ? 7.5 : 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (isDragged) {
      ctx.rotate(dragTilt);
    } else if (isFlying) {
      ctx.rotate(facing * 0.1);
    }

    // Flip horizontally to face movement direction
    ctx.scale(facing, 1);

    // Natural subtle forward torso lean when walking or fleeing
    if (walkLean !== 0) {
      ctx.rotate(walkLean);
    }

    // Shift origin vertically so y=0 is bottom of feet when standing;
    // when sitting, drop her hips unmistakably low onto the seat!
    const torsoBaseY = (isSitting ? -26 : -44) + bob;

    // ---------------------------------------------------------
    // 1. HAIR BACK (long flowing chestnut locks - skipped in back-view where Section 4 draws full lush back hair)
    // ---------------------------------------------------------
    if (!isClimbingBackView) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-26, torsoBaseY - 46);
      ctx.bezierCurveTo(
        -34, torsoBaseY - 22,
        -37 + hairSway * 0.6, torsoBaseY - 4,
        -30 + hairSway, torsoBaseY + 12
      );
      ctx.quadraticCurveTo(-22 + hairSway * 0.7, torsoBaseY + 20, -14 + hairSway * 0.3, torsoBaseY + 12);
      ctx.lineTo(14 + hairSway * 0.2, torsoBaseY + 12);
      ctx.quadraticCurveTo(23 + hairSway * 0.5, torsoBaseY + 19, 31 + hairSway * 0.7, torsoBaseY + 10);
      ctx.bezierCurveTo(
        36 + hairSway * 0.5, torsoBaseY - 4,
        33, torsoBaseY - 24,
        26, torsoBaseY - 46
      );
      ctx.closePath();
      fillStroke(ctx, HAIR_DARK, 2.3);

      // Inner back hair volume
      ctx.fillStyle = HAIR_BASE;
      ctx.beginPath();
      ctx.ellipse(0 + hairSway * 0.2, torsoBaseY - 12, 26, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // ---------------------------------------------------------
    // 2. LEGS, BOTTOMS & SHOES
    // ---------------------------------------------------------
    function drawShoe(sx, sy, rot) {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(rot);
      if (shoeItem.id === 'rain_boots') {
        roundRect(ctx, -9, -15, 16, 17, 5);
        fillStroke(ctx, shoeColor, 2.0);
        roundRect(ctx, -8, -4, 21, 9, 4.5);
        fillStroke(ctx, shoeColor, 2.0);
        // glossy shine
        ctx.fillStyle = 'rgba(255,255,255,0.38)';
        ctx.beginPath();
        ctx.ellipse(-3, -9, 2.4, 5, -0.1, 0, Math.PI * 2);
        ctx.fill();
      } else if (shoeItem.id === 'sneakers') {
        roundRect(ctx, -8, -7, 20, 11, 5);
        fillStroke(ctx, shoeColor, 2.0);
        // white sole
        roundRect(ctx, -8, 1, 20, 4, 2);
        fillStroke(ctx, '#F7F3EC', 1.5);
        // lace ticks
        ctx.strokeStyle = '#F7F3EC';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(4, -5);
        ctx.moveTo(2, -3);
        ctx.lineTo(6, -3);
        ctx.stroke();
      } else if (shoeItem.id === 'fluffy_slippers') {
        ctx.fillStyle = shoeColor;
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.arc(-4, -1, 6, 0, Math.PI * 2);
        ctx.arc(3, -2, 6.5, 0, Math.PI * 2);
        ctx.arc(9, 0, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        roundRect(ctx, -9, -2, 22, 7.5, 4);
        fillStroke(ctx, shoeLight, 1.8);
      } else {
        // Cozy winter boots with fluffy cuff
        roundRect(ctx, -8.5, -12, 15.5, 13, 4);
        fillStroke(ctx, shoeColor, 2.0);
        roundRect(ctx, -8, -4, 20, 9, 4.2);
        fillStroke(ctx, shoeColor, 2.0);
        // cuff
        roundRect(ctx, -9.5, -14, 17.5, 5.5, 3);
        fillStroke(ctx, shoeLight, 1.6);
      }
      ctx.restore();
    }

    if (isSitting) {
      // Unmistakable seated pose: hips flat on surface, knees bent forward/outward,
      // cozy dangling/tucked boots clearly bent horizontally!
      const legKick = Math.sin(time * 2.2) * 1.5;

      // Back thigh extending forward horizontally
      roundRect(ctx, -4, torsoBaseY + 14, 24, 11, 5.5);
      fillStroke(ctx, bottomItem.id === 'pleated_skirt' ? SKIN_SHADE : botDark, 2.0);
      // Back calf angled down/forward
      roundRect(ctx, 13, torsoBaseY + 19, 10, 14, 5);
      fillStroke(ctx, bottomItem.id === 'pleated_skirt' ? SKIN_SHADE : botDark, 2.0);
      drawShoe(20, torsoBaseY + 32 + legKick * 0.35, 0.28);

      // Front thigh extending forward clearly
      roundRect(ctx, -8, torsoBaseY + 16, 26, 12, 6);
      fillStroke(ctx, bottomItem.id === 'pleated_skirt' ? SKIN : botColor, 2.1);
      // Front calf bent slightly down
      roundRect(ctx, 10, torsoBaseY + 21, 11, 14, 5);
      fillStroke(ctx, bottomItem.id === 'pleated_skirt' ? SKIN : botColor, 2.0);
      drawShoe(16, torsoBaseY + 34 - legKick * 0.35, 0.18);

      // Seated skirt / cozy hip drape fanning wide across lap
      if (bottomItem.id === 'pleated_skirt') {
        ctx.beginPath();
        ctx.moveTo(-20, torsoBaseY + 10);
        ctx.lineTo(18, torsoBaseY + 10);
        ctx.lineTo(25, torsoBaseY + 23);
        ctx.lineTo(-22, torsoBaseY + 23);
        ctx.closePath();
        fillStroke(ctx, botColor, 2.1);
      } else {
        roundRect(ctx, -20, torsoBaseY + 11, 36, 13, 6.5);
        fillStroke(ctx, botColor, 2.0);
      }
    } else {
      const legSwing = isDragged
        ? Math.sin(time * 5) * 0.18
        : isStairsClimb
          ? stepCycle * 0.5
          : walkCycle * 0.52;
      const legBaseY = torsoBaseY + 18;
      const phase = isWalking ? time * speedFreq : 0;

      // Two-segment articulated leg helper (hip -> knee bend -> heel-toe boot!)
      function drawArticulatedLeg(hipX, swing, fill, sockColor, isFront) {
        const kneeBend = isWalking
          ? Math.max(0, Math.sin(phase + (isFront ? 0.7 : Math.PI + 0.7))) * 0.62
          : isStairsClimb
            ? Math.max(0, swing) * 0.45
            : 0;
        const shoeTilt = isDragged
          ? (isFront ? 0.25 : 0.35)
          : isWalking
            ? -swing * 0.45 - kneeBend * 0.35
            : swing * 0.3;

        ctx.save();
        ctx.translate(hipX, legBaseY);
        ctx.rotate(swing);
        // Upper thigh segment
        roundRect(ctx, -6, 0, 12, 13, 5.5);
        fillStroke(ctx, fill, 2.0);
        // Knee pivot -> lower calf segment
        ctx.translate(0, 10);
        ctx.rotate(kneeBend);
        roundRect(ctx, -5.8, -1, 11.6, 13, 5);
        fillStroke(ctx, fill, 1.9);
        if (sockColor) {
          roundRect(ctx, -5.8, 3, 11.6, 9, 3);
          fillStroke(ctx, sockColor, 1.5);
        }
        if (isFront && bottomItem.id === 'pajama_pants') {
          drawStar(ctx, 0, 0, 3.0, '#FFF7D6');
        }
        drawShoe(1, 12, shoeTilt);
        ctx.restore();
      }

      // Back leg
      drawArticulatedLeg(
        -6,
        -legSwing,
        bottomItem.id === 'pleated_skirt' ? SKIN_SHADE : botDark,
        bottomItem.id === 'pleated_skirt' ? '#F2EBDD' : null,
        false
      );

      // Front leg
      drawArticulatedLeg(
        6,
        legSwing,
        bottomItem.id === 'pleated_skirt' ? SKIN : botColor,
        bottomItem.id === 'pleated_skirt' ? '#F5EFE4' : null,
        true
      );

      // Pleated skirt overlay
      if (bottomItem.id === 'pleated_skirt') {
        ctx.beginPath();
        ctx.moveTo(-18, torsoBaseY + 10);
        ctx.lineTo(18, torsoBaseY + 10);
        ctx.lineTo(25, torsoBaseY + 27);
        ctx.lineTo(-25, torsoBaseY + 27);
        ctx.closePath();
        fillStroke(ctx, botColor, 2.1);
        ctx.strokeStyle = botDark;
        ctx.lineWidth = 1.6;
        for (const px of [-12, -4, 4, 12]) {
          ctx.beginPath();
          ctx.moveTo(px * 0.85, torsoBaseY + 12);
          ctx.lineTo(px * 1.15, torsoBaseY + 26);
          ctx.stroke();
        }
      }
    }

    // ---------------------------------------------------------
    // 3. TOP OUTFIT (modular + color-tinted!)
    // ---------------------------------------------------------
    function drawTorsoBase(extraLen) {
      const h = 34 + (extraLen || 0);
      ctx.beginPath();
      ctx.moveTo(-15, torsoBaseY - 12);
      ctx.quadraticCurveTo(0, torsoBaseY - 16, 15, torsoBaseY - 12);
      ctx.lineTo(20, torsoBaseY - 12 + h);
      ctx.quadraticCurveTo(0, torsoBaseY - 8 + h, -20, torsoBaseY - 12 + h);
      ctx.closePath();
      fillStroke(ctx, topColor, 2.3);
    }

    function drawHand(hx, hy, side) {
      // Cute natural chibi hand (soft palm + tucked thumb + rounded fingers, NOT a plain circle!)
      ctx.save();
      ctx.translate(hx, hy);
      ctx.scale(side < 0 ? -1 : 1, 1);
      ctx.fillStyle = SKIN;
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.65;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      // Wrist right -> thumb outward -> fingertips -> outer palm edge -> wrist left
      ctx.moveTo(3.2, -1.8);
      ctx.quadraticCurveTo(5.6, -1.0, 5.2, 1.8);
      ctx.quadraticCurveTo(4.6, 3.0, 3.2, 2.3);
      // Soft fingers silhouette
      ctx.quadraticCurveTo(3.0, 5.8, 1.2, 6.2);
      ctx.quadraticCurveTo(-0.3, 6.4, -1.2, 5.7);
      ctx.quadraticCurveTo(-3.2, 5.4, -3.5, 2.6);
      ctx.quadraticCurveTo(-3.8, -0.4, -2.6, -1.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Tiny subtle finger separation ticks
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(0.8, 3.2);
      ctx.lineTo(1.0, 5.8);
      ctx.moveTo(-1.3, 3.0);
      ctx.lineTo(-1.3, 5.2);
      ctx.stroke();
      ctx.restore();
    }

    function drawArm(side, angle, sleeveLen) {
      const len = sleeveLen || 22;
      ctx.save();
      ctx.translate(side * 16, torsoBaseY - 8);
      ctx.rotate(angle);
      roundRect(ctx, -5.2, -2, 10.4, len - 1, 5.2);
      fillStroke(ctx, side < 0 ? topDark : topColor, 2.0);
      // Cute natural hand at sleeve cuff
      drawHand(0, len - 2, side);
      ctx.restore();
    }

    // On home staircase steps: keep arms relaxed & nearly still at her sides!
    // On rung ladder: alternating hands reach up & grip the rungs.
    const backArmAngle = isDisturbed
      ? 0.9
      : isFlying
        ? 1.15 + Math.sin(time * 9) * 0.22
        : isLadderClimb
          ? -2.3 + walkCycle * 0.55
          : isStairsClimb
            ? 0.12
            : isSitting
              ? 0.55
              : isDragged
                ? -0.9
                : 0.2 - walkCycle * 0.48;
    const frontArmAngle = isDisturbed
      ? -0.9
      : isFlying
        ? -1.15 - Math.sin(time * 9) * 0.22
        : isLadderClimb
          ? -2.3 - walkCycle * 0.55
          : isStairsClimb
            ? -0.12
            : isSitting
              ? -0.5
              : isDragged
                ? 0.9
                : -0.2 + walkCycle * 0.48;

    // Back arm behind torso unless crossed in disturbed pose or back-view (drawn clearly outside in Section 4)
    if (!isDisturbed && !isClimbingBackView) {
      drawArm(-1, backArmAngle, topItem.id === 'hooded_raincoat' ? 24 : 21);
    }

    if (isClimbingBackView) {
      // Back of outfit silhouette (clean, NO front buttons or kangaroo pocket on her back!)
      drawTorsoBase(topItem.id === 'hooded_raincoat' ? 7 : 2);
      if (topItem.id === 'oversized_hoodie') {
        // Cozy folded hood draped across upper back
        ctx.beginPath();
        ctx.moveTo(-16, torsoBaseY - 12);
        ctx.quadraticCurveTo(0, torsoBaseY - 20, 16, torsoBaseY - 12);
        ctx.quadraticCurveTo(19, torsoBaseY + 6, 0, torsoBaseY + 10);
        ctx.quadraticCurveTo(-19, torsoBaseY + 6, -16, torsoBaseY - 12);
        ctx.closePath();
        fillStroke(ctx, topDark, 1.8);
      } else if (topItem.id === 'hooded_raincoat') {
        // Back rain-flap yoke seam
        ctx.beginPath();
        ctx.moveTo(-17, torsoBaseY - 4);
        ctx.quadraticCurveTo(0, torsoBaseY + 2, 17, torsoBaseY - 4);
        ctx.strokeStyle = topDark;
        ctx.lineWidth = 2.0;
        ctx.stroke();
        roundRect(ctx, -15, torsoBaseY - 14, 30, 8, 4);
        fillStroke(ctx, topLight, 1.8);
      } else if (topItem.id === 'starry_pajama_top') {
        roundRect(ctx, -19, torsoBaseY + 18, 38, 5.5, 2.5);
        fillStroke(ctx, topLight, 1.5);
        drawStar(ctx, -9, torsoBaseY + 10, 3.0, '#FFF7D6');
        drawStar(ctx, 10, torsoBaseY + 8, 2.6, '#FFF7D6');
      } else {
        // Cozy sweater ribbed hem + subtle back cable knit
        roundRect(ctx, -19.5, torsoBaseY + 19, 39, 5.5, 2.5);
        fillStroke(ctx, topDark, 1.6);
        ctx.strokeStyle = topDark;
        ctx.lineWidth = 1.5;
        for (const cx of [-8, 0, 8]) {
          ctx.beginPath();
          ctx.moveTo(cx, torsoBaseY + 4);
          ctx.quadraticCurveTo(cx + 3, torsoBaseY + 11, cx, torsoBaseY + 18);
          ctx.stroke();
        }
      }
    } else if (topItem.id === 'hooded_raincoat') {
      drawTorsoBase(7);
      // Coat center seam & wooden/brass buttons
      ctx.strokeStyle = topDark;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(2, torsoBaseY - 11);
      ctx.lineTo(2, torsoBaseY + 29);
      ctx.stroke();
      for (const by of [0, 9, 18]) {
        ctx.fillStyle = '#5A4331';
        ctx.beginPath();
        ctx.arc(2, torsoBaseY + by, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Pocket flaps
      roundRect(ctx, -14, torsoBaseY + 12, 10, 5, 2);
      fillStroke(ctx, topDark, 1.5);
      roundRect(ctx, 6, torsoBaseY + 12, 10, 5, 2);
      fillStroke(ctx, topDark, 1.5);
      // Folded hood collar
      roundRect(ctx, -16, torsoBaseY - 15, 32, 9, 4.5);
      fillStroke(ctx, topLight, 1.8);
    } else if (topItem.id === 'oversized_hoodie') {
      drawTorsoBase(2);
      // Kangaroo pocket
      ctx.beginPath();
      ctx.moveTo(-11, torsoBaseY + 9);
      ctx.lineTo(11, torsoBaseY + 9);
      ctx.lineTo(14, torsoBaseY + 18);
      ctx.lineTo(-14, torsoBaseY + 18);
      ctx.closePath();
      fillStroke(ctx, topDark, 1.6);
      // Drawstrings
      ctx.strokeStyle = '#F7F3EB';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-4, torsoBaseY - 10);
      ctx.lineTo(-5, torsoBaseY + 1);
      ctx.moveTo(4, torsoBaseY - 10);
      ctx.lineTo(5, torsoBaseY + 1);
      ctx.stroke();
      // Ribbed hem
      roundRect(ctx, -19, torsoBaseY + 19, 38, 5.5, 2.5);
      fillStroke(ctx, topDark, 1.6);
    } else if (topItem.id === 'starry_pajama_top') {
      drawTorsoBase(1);
      // Soft cream cuffs/hem
      roundRect(ctx, -19, torsoBaseY + 18, 38, 5.5, 2.5);
      fillStroke(ctx, topLight, 1.5);
      // Cute moon & tiny stars
      ctx.fillStyle = '#FFF7D6';
      ctx.beginPath();
      ctx.arc(7, torsoBaseY + 3, 5, 0.3, Math.PI * 1.7);
      ctx.arc(9, torsoBaseY + 2.2, 4, Math.PI * 1.6, 0.4, true);
      ctx.fill();
      drawStar(ctx, -8, torsoBaseY + 1, 3.2, '#FFF7D6');
      drawStar(ctx, -2, torsoBaseY + 11, 2.6, '#FFF7D6');
    } else {
      // Cable-knit woolen sweater (default from concept sheet!)
      drawTorsoBase(2);
      // Ribbed hem
      roundRect(ctx, -19.5, torsoBaseY + 19, 39, 5.5, 2.5);
      fillStroke(ctx, topDark, 1.6);
      // Cozy cable-knit diamond pattern
      ctx.strokeStyle = topDark;
      ctx.lineWidth = 1.6;
      for (const cx of [-9, 0, 9]) {
        ctx.beginPath();
        ctx.moveTo(cx, torsoBaseY - 8);
        ctx.quadraticCurveTo(cx + 3.5, torsoBaseY - 1, cx, torsoBaseY + 6);
        ctx.quadraticCurveTo(cx - 3.5, torsoBaseY + 12, cx, torsoBaseY + 18);
        ctx.stroke();
      }
    }

    if (isDisturbed) {
      // Crossed grumpy arms right across chest (matches concept sheet!)
      roundRect(ctx, -17, torsoBaseY - 1, 22, 10, 5);
      fillStroke(ctx, topDark, 2.0);
      roundRect(ctx, -4, torsoBaseY + 1, 22, 10, 5);
      fillStroke(ctx, topColor, 2.0);
      // Cute tucked hand peeking out
      drawHand(-6.5, torsoBaseY + 5, -1);
    } else if (!isClimbingBackView) {
      drawArm(1, frontArmAngle, topItem.id === 'hooded_raincoat' ? 24 : 21);
    }

    // ---------------------------------------------------------
    // 4. HEAD & EXPRESSIONS (back-facing while climbing up!)
    // ---------------------------------------------------------
    const headY = torsoBaseY - 38;

    // Tiny ears
    ctx.fillStyle = SKIN;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.arc(-23, headY + 4, 5.5, 0, Math.PI * 2);
    ctx.arc(23, headY + 4, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (isClimbingBackView) {
      // Soft neck/shoulder shadow under her hair
      ctx.save();
      ctx.fillStyle = SKIN_SHADE;
      ctx.beginPath();
      ctx.ellipse(0, headY + 17, 9, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Subtle nape scarf wrap (back-view only, visible right below her hair!)
      if (accItem.id === 'knit_scarf') {
        roundRect(ctx, -18, torsoBaseY - 17, 36, 11, 5.5);
        fillStroke(ctx, accColor, 2.0);
        // Gentle scarf tail peeking out to one side
        ctx.beginPath();
        ctx.moveTo(11, torsoBaseY - 9);
        ctx.quadraticCurveTo(22 + scarfSway * 0.4, torsoBaseY - 3, 25 + scarfSway * 0.6, torsoBaseY + 8);
        ctx.lineTo(17 + scarfSway * 0.5, torsoBaseY + 10);
        ctx.quadraticCurveTo(13 + scarfSway * 0.3, torsoBaseY - 1, 6, torsoBaseY - 5);
        ctx.closePath();
        fillStroke(ctx, accDark, 1.8);
      }

      // Draw BOTH arms visibly on the OUTSIDE of her sweater in back-view!
      if (isLadderClimb) {
        // Raised wide V-reach so both alternating hands stay clearly visible climbing rungs!
        ctx.save();
        ctx.translate(-3, 0);
        drawArm(-1, 2.35 + walkCycle * 0.4, 24);
        ctx.restore();
        ctx.save();
        ctx.translate(3, 0);
        drawArm(1, -2.35 - walkCycle * 0.4, 24);
        ctx.restore();
      } else {
        // Stairs: arms stay relaxed and still at her sides, clearly visible!
        drawArm(-1, 0.24, 21);
        drawArm(1, -0.24, 21);
      }

      // Shoulder-length layered back hair so her cute sweater, scarf, arms, and hands are CLEARLY visible!
      const sw = hairSway * 0.65;
      const sr = hairRipple * 0.55;
      const hairBottom = headY + 25; // lands right at upper shoulders/scarf, never hides sweater!

      // Under shadow layer (darker chestnut for real 3D hair volume)
      ctx.beginPath();
      ctx.moveTo(-24, headY - 2);
      ctx.bezierCurveTo(-30, headY + 10, -29 + sw * 0.6, hairBottom - 4, -23 + sw + sr * 0.4, hairBottom + 4);
      ctx.quadraticCurveTo(-13 + sw * 0.6, hairBottom + 9, -6 + sw * 0.35 + sr * 0.3, hairBottom + 2);
      ctx.quadraticCurveTo(0 + sw * 0.25 + sr * 0.5, hairBottom + 10, 8 + sw * 0.35 + sr * 0.2, hairBottom + 2);
      ctx.quadraticCurveTo(15 + sw * 0.6, hairBottom + 9, 24 + sw + sr * 0.4, hairBottom + 4);
      ctx.bezierCurveTo(29 + sw * 0.5, hairBottom - 5, 29, headY + 10, 24, headY - 2);
      ctx.closePath();
      fillStroke(ctx, HAIR_DARK, 2.0);

      // Main rounded hair dome & flared layered shoulder-length locks
      ctx.beginPath();
      ctx.moveTo(-25, headY + 1);
      ctx.bezierCurveTo(-28, headY - 22, -14, headY - 29, 0, headY - 29);
      ctx.bezierCurveTo(15, headY - 29, 28, headY - 22, 25, headY + 1);
      ctx.bezierCurveTo(28, headY + 11, 29 + sw * 0.7, hairBottom - 6, 22 + sw + sr * 0.4, hairBottom + 1);
      ctx.quadraticCurveTo(15 + sw * 0.6, hairBottom - 3, 11 + sw * 0.5 - sr * 0.3, hairBottom + 5);
      ctx.quadraticCurveTo(5 + sw * 0.35, hairBottom - 1, 0 + sw * 0.25 + sr * 0.4, hairBottom + 6);
      ctx.quadraticCurveTo(-5 + sw * 0.35, hairBottom - 1, -11 + sw * 0.5 - sr * 0.3, hairBottom + 5);
      ctx.quadraticCurveTo(-15 + sw * 0.6, hairBottom - 3, -22 + sw + sr * 0.4, hairBottom + 1);
      ctx.bezierCurveTo(-29 + sw * 0.7, hairBottom - 6, -28, headY + 11, -25, headY + 1);
      ctx.closePath();
      fillStroke(ctx, HAIR_BASE, 2.2);

      // Warm curved angel-ring hair highlights (glossy round head volume!)
      ctx.save();
      ctx.strokeStyle = HAIR_LIGHT;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-2, headY - 5, 16, Math.PI * 1.15, Math.PI * 1.46);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(2, headY - 5, 16, Math.PI * 1.54, Math.PI * 1.85);
      ctx.stroke();
      ctx.restore();

      // Gentle curved strand accents
      ctx.strokeStyle = HAIR_DARK;
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      const curves = [
        [-13, headY + 2, -17 + sw * 0.35, headY + 12, -14 + sw * 0.6, hairBottom],
        [-5, headY + 3, -6 + sw * 0.2, headY + 13, -4 + sw * 0.35, hairBottom + 1],
        [5, headY + 3, 6 + sw * 0.2, headY + 13, 4 + sw * 0.35, hairBottom + 1],
        [13, headY + 2, 17 + sw * 0.35, headY + 12, 14 + sw * 0.6, hairBottom],
      ];
      for (const [x0, y0, cx1, cy1, x1, y1] of curves) {
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cx1, cy1, x1, y1);
        ctx.stroke();
      }

      // Cute half-up hair ribbon bow matching her scarf/accent color!
      const bowColor = accItem.id === 'knit_scarf' ? accColor : '#D98A9C';
      const bowDark = WardrobeEngine.shadeHex(bowColor, -0.2);
      const bx = 0;
      const by = headY + 6;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(bx - 1, by + 2);
      ctx.quadraticCurveTo(bx - 5 + sw * 0.2, by + 9, bx - 8 + sw * 0.35, by + 13);
      ctx.lineTo(bx - 3.5 + sw * 0.3, by + 14);
      ctx.quadraticCurveTo(bx - 1.5 + sw * 0.15, by + 9, bx, by + 3);
      ctx.closePath();
      fillStroke(ctx, bowDark, 1.4);

      ctx.beginPath();
      ctx.moveTo(bx + 1, by + 2);
      ctx.quadraticCurveTo(bx + 5 + sw * 0.2, by + 9, bx + 8 + sw * 0.35, by + 13);
      ctx.lineTo(bx + 3.5 + sw * 0.3, by + 14);
      ctx.quadraticCurveTo(bx + 1.5 + sw * 0.15, by + 9, bx, by + 3);
      ctx.closePath();
      fillStroke(ctx, bowDark, 1.4);

      ctx.beginPath();
      ctx.ellipse(bx - 7, by, 6.8, 4.1, -0.25, 0, Math.PI * 2);
      fillStroke(ctx, bowColor, 1.5);
      ctx.beginPath();
      ctx.ellipse(bx + 7, by, 6.8, 4.1, 0.25, 0, Math.PI * 2);
      fillStroke(ctx, bowColor, 1.5);
      ctx.beginPath();
      ctx.arc(bx, by, 3.0, 0, Math.PI * 2);
      fillStroke(ctx, bowDark, 1.4);
      ctx.restore();
    } else {
      // Soft round chibi face
      ctx.beginPath();
      ctx.ellipse(0, headY, 24.5, 22.5, 0, 0, Math.PI * 2);
      fillStroke(ctx, SKIN, 2.3);

      // Subtle rosy cheeks (extra warm blush when shy or excited!)
      ctx.fillStyle =
        expression === 'shy' || expression === 'excited'
          ? 'rgba(235, 112, 118, 0.72)'
          : BLUSH;
      ctx.beginPath();
      ctx.ellipse(-13.5, headY + 8, expression === 'shy' ? 6.2 : 5, expression === 'shy' ? 3.5 : 2.8, 0, 0, Math.PI * 2);
      ctx.ellipse(13.5, headY + 8, expression === 'shy' ? 6.2 : 5, expression === 'shy' ? 3.5 : 2.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Eyes (supports independent left/right eye close when hovered by cursor!)
      const closedLeftEye = Boolean(options.closedLeftEye);
      const closedRightEye = Boolean(options.closedRightEye);
      const drawEye = (ex, side) => {
        const isHoverClosed = (side === 'left' && closedLeftEye) || (side === 'right' && closedRightEye);
        const isWinkClosed = expression === 'wink' && side === 'right';
        if (isBlinking || expression === 'sleepy' || expression === 'yawn' || isWinkClosed || isHoverClosed) {
          ctx.strokeStyle = OUTLINE;
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          if (expression === 'sleepy' || expression === 'yawn' || isHoverClosed) {
            ctx.moveTo(ex - 4.8, headY + 2.5);
            ctx.quadraticCurveTo(ex, headY + 5.8, ex + 4.8, headY + 2.5);
          } else if (isWinkClosed) {
            ctx.moveTo(ex - 4.8, headY + 2.2);
            ctx.quadraticCurveTo(ex, headY - 2.2, ex + 4.8, headY + 2.2);
          } else {
            ctx.moveTo(ex - 4.5, headY + 2);
            ctx.lineTo(ex + 4.5, headY + 2);
          }
          ctx.stroke();
          return;
        }

        if (expression === 'happy_grin') {
          ctx.strokeStyle = OUTLINE;
          ctx.lineWidth = 2.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(ex, headY + 3.2, 4.8, Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();
          return;
        }

        const glanceX = expression === 'shy' ? 1.8 : expression === 'curious' ? -1.0 : 0;
        ctx.fillStyle = '#3B281E';
        ctx.beginPath();
        ctx.ellipse(ex + glanceX, headY + 1.5, 4.3, 5.1, 0, 0, Math.PI * 2);
        ctx.fill();
        // Warm lower iris tint
        ctx.fillStyle = '#7A5138';
        ctx.beginPath();
        ctx.ellipse(ex + glanceX, headY + 3.2, 3.2, 2.4, 0, 0, Math.PI);
        ctx.fill();
        if (expression === 'excited') {
          // Sparkling star catchlights
          drawStar(ctx, ex + glanceX, headY + 0.6, 3.4, '#FFF8C4');
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(ex + glanceX + 1.8, headY + 3.6, 0.9, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Sparkling catchlights
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(ex + glanceX - 1.5, headY - 0.3, 1.8, 0, Math.PI * 2);
          ctx.arc(ex + glanceX + 1.6, headY + 3.3, 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
      };
      drawEye(-9.5, 'left');
      drawEye(10.5, 'right');

      // Eyebrows & mouth based on expression
      ctx.strokeStyle = OUTLINE;
      ctx.lineCap = 'round';
      if (expression === 'disturbed_pout') {
        // Furrowed annoyed brows
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-14.5, headY - 7.5);
        ctx.lineTo(-5.5, headY - 4.5);
        ctx.moveTo(15.5, headY - 7.5);
        ctx.lineTo(6.5, headY - 4.5);
        ctx.stroke();
        // Cute puffed pout mouth
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(0.5, headY + 12.2, 3.2, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      } else if (expression === 'surprised') {
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(-9.5, headY - 7, 4.2, Math.PI * 1.1, Math.PI * 1.9);
        ctx.moveTo(6.5, headY - 7);
        ctx.arc(10.5, headY - 7, 4.2, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
        ctx.fillStyle = '#D9867D';
        ctx.beginPath();
        ctx.ellipse(0.5, headY + 11.2, 3.0, 3.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (expression === 'happy_grin' || expression === 'excited') {
        // Bright open joyful smile
        ctx.fillStyle = '#E0847E';
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.arc(0.5, headY + 9.2, 5.2, 0.08 * Math.PI, 0.92 * Math.PI);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (expression === 'wink') {
        // Cheeky raised smile
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(-3.2, headY + 10.6);
        ctx.quadraticCurveTo(1.2, headY + 14.2, 5.8, headY + 9.2);
        ctx.stroke();
      } else if (expression === 'curious') {
        // One raised brow + tiny puzzled 'o'
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(-13.5, headY - 7.8);
        ctx.quadraticCurveTo(-9.5, headY - 10.2, -5.5, headY - 7.2);
        ctx.moveTo(6.5, headY - 6.0);
        ctx.lineTo(14.5, headY - 6.2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(1.2, headY + 11.2, 2.2, 2.6, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (expression === 'shy') {
        // Soft wavy bashful mouth
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-3.6, headY + 11.5);
        ctx.quadraticCurveTo(-1.2, headY + 9.8, 0.8, headY + 11.6);
        ctx.quadraticCurveTo(2.8, headY + 13.0, 4.8, headY + 10.8);
        ctx.stroke();
      } else if (expression === 'yawn') {
        // Sleepy oval yawn mouth + tiny floating zZz
        ctx.fillStyle = '#D9867D';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(0.5, headY + 11.4, 3.2, 4.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.save();
        const drift = (time * 10) % 10;
        ctx.fillStyle = '#7A5B4B';
        ctx.font = 'bold 10px system-ui, sans-serif';
        ctx.fillText('z', 27, headY - 16 - drift * 0.7);
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.fillText('Z', 33, headY - 25 - drift * 0.9);
        ctx.restore();
      } else {
        // Gentle smile
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(-3.2, headY + 10.5);
        ctx.quadraticCurveTo(0.8, headY + 13.8, 4.8, headY + 10.5);
        ctx.stroke();
      }

      // ---------------------------------------------------------
      // 5. HAIR FRONT (fluffy bangs + side framing locks)
      // ---------------------------------------------------------
      ctx.beginPath();
      ctx.moveTo(-26, headY - 2);
      ctx.bezierCurveTo(-29, headY - 24, -12, headY - 30, 1, headY - 29);
      ctx.bezierCurveTo(16, headY - 30, 30, headY - 21, 27, headY + 1);
      // Side lock right
      ctx.quadraticCurveTo(25, headY + 13, 19, headY + 10);
      ctx.quadraticCurveTo(22, headY - 4, 17, headY - 12);
      // Soft wispy bangs
      ctx.quadraticCurveTo(13, headY - 3, 9, headY - 11);
      ctx.quadraticCurveTo(3, headY - 1, -2, headY - 12);
      ctx.quadraticCurveTo(-8, headY - 2, -13, headY - 11);
      // Side lock left
      ctx.quadraticCurveTo(-18, headY - 4, -20, headY + 12);
      ctx.quadraticCurveTo(-26, headY + 12, -26, headY - 2);
      ctx.closePath();
      fillStroke(ctx, HAIR_BASE, 2.3);

      // Warm glossy hair highlight arc
      ctx.strokeStyle = HAIR_LIGHT;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, headY - 8, 17.5, Math.PI * 1.18, Math.PI * 1.62);
      ctx.stroke();
    }

    // ---------------------------------------------------------
    // 6. SCARF / NECK ACCESSORY (modular + color-tinted!)
    //    Skipped in back-view where Section 4 renders the back nape scarf behind her hair!
    // ---------------------------------------------------------
    if (!isClimbingBackView && accItem.id === 'knit_scarf') {
      // Flowing scarf tail behind neck
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-6, torsoBaseY - 11);
      ctx.quadraticCurveTo(-20 + scarfSway * 0.6, torsoBaseY - 8, -28 + scarfSway, torsoBaseY - 1);
      ctx.lineTo(-24 + scarfSway, torsoBaseY + 7);
      ctx.quadraticCurveTo(-14 + scarfSway * 0.4, torsoBaseY - 1, -3, torsoBaseY - 5);
      ctx.closePath();
      fillStroke(ctx, accDark, 2.0);
      ctx.restore();

      // Hanging front tail
      ctx.beginPath();
      ctx.moveTo(5, torsoBaseY - 10);
      ctx.quadraticCurveTo(9, torsoBaseY + 2, 11 + scarfSway * 0.15, torsoBaseY + 14);
      ctx.lineTo(1 + scarfSway * 0.15, torsoBaseY + 15);
      ctx.quadraticCurveTo(0, torsoBaseY + 2, -2, torsoBaseY - 10);
      ctx.closePath();
      fillStroke(ctx, accColor, 2.0);
      // Fringe ticks
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.4;
      for (const fx of [2.5, 5.5, 8.5]) {
        ctx.beginPath();
        ctx.moveTo(fx + scarfSway * 0.15, torsoBaseY + 15);
        ctx.lineTo(fx + scarfSway * 0.2, torsoBaseY + 19);
        ctx.stroke();
      }

      // Cozy wrapped neck coil
      roundRect(ctx, -18, torsoBaseY - 18, 36, 12, 6);
      fillStroke(ctx, accColor, 2.2);
      // Knit texture ribs
      ctx.strokeStyle = accDark;
      ctx.lineWidth = 1.6;
      for (const sx of [-10, -3, 4, 11]) {
        ctx.beginPath();
        ctx.moveTo(sx, torsoBaseY - 17);
        ctx.lineTo(sx - 2, torsoBaseY - 7);
        ctx.stroke();
      }
    } else if (accItem.id === 'neck_headphones') {
      ctx.strokeStyle = accDark;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.arc(0, torsoBaseY - 14, 14, Math.PI * 0.1, Math.PI * 0.9);
      ctx.stroke();
      // Left & right earcups
      roundRect(ctx, -18.5, torsoBaseY - 17, 10, 12, 4.5);
      fillStroke(ctx, accColor, 2.0);
      roundRect(ctx, 8.5, torsoBaseY - 17, 10, 12, 4.5);
      fillStroke(ctx, accColor, 2.0);
    }

    // Flying sparkle + gentle breeze swirl trail!
    if (isFlying) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      for (const [wx, wy, len] of [[-26, torsoBaseY - 12, 16], [-18, torsoBaseY + 24, 14], [18, torsoBaseY - 22, 12]]) {
        const drift = Math.sin(time * 8 + wy) * 3;
        ctx.beginPath();
        ctx.moveTo(wx, wy + drift);
        ctx.lineTo(wx - len, wy - len * 0.6 + drift);
        ctx.stroke();
      }
      drawStar(ctx, -28 + Math.sin(time * 6) * 3, torsoBaseY - 30, 4.2, '#FFF3B8');
      drawStar(ctx, 26 + Math.cos(time * 5) * 3, torsoBaseY - 10, 3.6, '#FFFFFF');
      drawStar(ctx, -14, torsoBaseY + 34, 3.2, '#FFF3B8');
      ctx.restore();
    }

    // ---------------------------------------------------------
    // 6B. COZY SITTING PROP (steaming tea mug or tiny open book!)
    // ---------------------------------------------------------
    const activeProp = isSitting ? (options.activeProp || 'none') : 'none';
    if (activeProp === 'tea') {
      ctx.save();
      const mx = 16;
      const my = torsoBaseY + 2;
      // Warm ceramic mug
      roundRect(ctx, mx - 7, my - 5, 14, 14, 3);
      fillStroke(ctx, '#F8F1E7', 1.8);
      // Mug handle
      ctx.beginPath();
      ctx.arc(mx + 7, my + 2, 4, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      // Tea top
      ctx.fillStyle = '#B87246';
      ctx.beginPath();
      ctx.ellipse(mx, my - 4, 5.5, 2, 0, 0, Math.PI * 2);
      ctx.fill();
      // Rising cozy steam wisps
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      for (const sx of [-2.5, 2.5]) {
        const wisp = Math.sin(time * 3.2 + sx) * 2.5;
        ctx.beginPath();
        ctx.moveTo(mx + sx, my - 8);
        ctx.quadraticCurveTo(mx + sx + wisp, my - 13, mx + sx - wisp * 0.5, my - 18);
        ctx.stroke();
      }
      ctx.restore();
    } else if (activeProp === 'book') {
      ctx.save();
      const bx = 0;
      const by = torsoBaseY + 12;
      // Left open page
      ctx.beginPath();
      ctx.moveTo(bx, by - 5);
      ctx.quadraticCurveTo(bx - 10, by - 8, bx - 17, by - 4);
      ctx.lineTo(bx - 16, by + 8);
      ctx.quadraticCurveTo(bx - 9, by + 5, bx, by + 8);
      ctx.closePath();
      fillStroke(ctx, '#FFFBF2', 1.7);
      // Right open page
      ctx.beginPath();
      ctx.moveTo(bx, by - 5);
      ctx.quadraticCurveTo(bx + 10, by - 8, bx + 17, by - 4);
      ctx.lineTo(bx + 16, by + 8);
      ctx.quadraticCurveTo(bx + 9, by + 5, bx, by + 8);
      ctx.closePath();
      fillStroke(ctx, '#FFFBF2', 1.7);
      // Tiny book cover spine edge
      ctx.strokeStyle = '#9C5C48';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(bx, by - 5);
      ctx.lineTo(bx, by + 8);
      ctx.stroke();
      ctx.restore();
    }

    // ---------------------------------------------------------
    // 7. FX OVERLAY (disturbed puff mark!)
    // ---------------------------------------------------------
    if (puffFx) {
      const puffT = Math.min(1, (time * 3) % 1);
      const px = 26 + puffT * 8;
      const py = headY - 24 - puffT * 5;
      ctx.save();
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(px, py, 6.2, 0, Math.PI * 2);
      ctx.arc(px + 6, py - 2.5, 4.8, 0, Math.PI * 2);
      ctx.arc(px + 2.5, py - 6.5, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Tiny steam lines
      ctx.beginPath();
      ctx.moveTo(px - 7, py + 7);
      ctx.lineTo(px - 3, py + 4);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  function drawClimbStructure(ctx, snap) {
    if (!snap || snap.state !== 'climb' || !snap.climbStyle) return;
    // Normalize so (sx, sy) is always the LOWER endpoint and (ex, ey) is the HIGHER endpoint
    // (works identically for climbing UP and stepping DOWN!)
    const goingDown = snap.climbEndY > snap.climbStartY;
    const sx = goingDown ? snap.climbEndX : snap.climbStartX;
    const sy = goingDown ? snap.climbEndY : snap.climbStartY;
    const ex = goingDown ? snap.climbStartX : snap.climbEndX;
    const ey = goingDown ? snap.climbStartY : snap.climbEndY;
    const totalH = sy - ey;
    if (totalH <= 10) return;

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (snap.climbStyle === 'ladder') {
      const halfW = 20;
      const railX1 = ex - halfW;
      const railX2 = ex + halfW;

      // Rungs
      ctx.strokeStyle = '#9C734B';
      ctx.lineWidth = 5;
      const step = 28;
      for (let ry = sy - 14; ry >= ey; ry -= step) {
        ctx.beginPath();
        ctx.moveTo(railX1, ry);
        ctx.lineTo(railX2, ry);
        ctx.stroke();
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 1.4;
        ctx.strokeRect(railX1, ry - 2, halfW * 2, 4);
        ctx.strokeStyle = '#9C734B';
        ctx.lineWidth = 5;
      }

      // Vertical rails
      for (const rx of [railX1, railX2]) {
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(rx, sy + 2);
        ctx.lineTo(rx, ey - 8);
        ctx.stroke();

        ctx.strokeStyle = '#C79B6B';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(rx, sy + 2);
        ctx.lineTo(rx, ey - 8);
        ctx.stroke();
      }
    } else {
      // Cozy wooden home staircase steps rising diagonally from start to end
      const dx = ex - sx;
      const stepCount = Math.max(4, Math.min(14, Math.round(totalH / 28)));
      const dir = dx >= 0 ? 1 : -1;
      const treadW = Math.max(26, Math.abs(dx) / stepCount + 12);

      // Subtle handrail post & rail
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(sx, sy - 38);
      ctx.lineTo(ex, ey - 38);
      ctx.stroke();
      ctx.strokeStyle = '#B8895E';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(sx, sy - 38);
      ctx.lineTo(ex, ey - 38);
      ctx.stroke();

      for (let i = 0; i < stepCount; i++) {
        const frac = (i + 1) / stepCount;
        const px = sx + dx * frac;
        const py = sy - totalH * frac;
        // Vertical baluster every other step
        if (i % 2 === 0) {
          ctx.strokeStyle = '#A0744D';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px, py - 38);
          ctx.stroke();
        }
        // Step riser & tread
        ctx.fillStyle = '#C79C71';
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 1.8;
        const left = dir > 0 ? px - treadW * 0.65 : px - treadW * 0.35;
        roundRect(ctx, left, py - 2, treadW, 10, 3);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawThoughtBubble(ctx, x, y, text, scale, time) {
    if (!text) return;
    const s = scale || 1;
    const floatY = Math.sin((time || 0) * 2.5) * 2.2;
    ctx.save();
    ctx.font = `600 ${Math.round(12 * Math.max(0.9, s))}px "Segoe UI", system-ui, sans-serif`;
    const maxW = 210;
    const words = String(text).split(/\s+/);
    const lines = [];
    let current = '';
    for (const w of words) {
      const test = current ? `${current} ${w}` : w;
      if (ctx.measureText(test).width > maxW && current) {
        lines.push(current);
        current = w;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
    const lineH = 16;
    const textW = Math.max(48, ...lines.map((l) => ctx.measureText(l).width));
    const padX = 12;
    const padY = 8;
    const bw = Math.min(maxW + padX * 2, textW + padX * 2);
    const bh = lines.length * lineH + padY * 2;
    let bx = x - bw / 2;
    let by = y - 128 * s - bh + floatY;
    // Keep bubble comfortably inside screen bounds
    const vw = ctx.canvas ? ctx.canvas.clientWidth || ctx.canvas.width : 1920;
    if (bx < 12) bx = 12;
    if (bx + bw > vw - 12) bx = Math.max(12, vw - 12 - bw);
    if (by < 10) by = 10;

    // Thought bubble trail dots
    ctx.fillStyle = 'rgba(255, 251, 245, 0.96)';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x + 6, by + bh + 12, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + 12, by + bh + 6, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Soft rounded cloud bubble
    roundRect(ctx, bx, by, bw, bh, 14);
    ctx.fillStyle = 'rgba(255, 251, 245, 0.97)';
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.9;
    ctx.stroke();

    // Message text
    ctx.fillStyle = '#4A352A';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((line, idx) => {
      ctx.fillText(line, bx + bw / 2, by + padY + idx * lineH + lineH / 2);
    });
    ctx.restore();
  }

  return {
    drawCharacter,
    drawClimbStructure,
    drawThoughtBubble,
  };
});
