/**
 * ============================================================================
 * MOTOR PRINCIPAL DE LA EXPERIENCIA CINEMATOGRÁFICA (HTML5 CANVAS)
 * ============================================================================
 * Arquitectura modular en JavaScript puro a 60 FPS:
 * - AudioController : Desbloqueo seguro de audio, manejo silencioso de errores y fade-in.
 * - GlowCache       : Sprites pre-renderizados y haz volumétrico para mezcla aditiva.
 * - TextSampler     : Muestreo preciso de CONFIG.finalText con márgenes y autoescala.
 * - Character       : Personaje minimalista con caminata real y vida continua.
 * - ChaosBlock      : Bloques con caída física real (gravedad, rotación y rebotes).
 * - DivineHand      : Mano divina estilizada en trazo luminoso que ordena las letras.
 * - SceneEngine     : Orquestación de los 4 actos, cámara e interacción.
 */

(() => {
  "use strict";

  /* ==========================================================================
     UTILIDADES MATEMÁTICAS Y DE COLOR
     ========================================================================== */

  const clamp = (val, min, max) => Math.max(min, Math.min(max, val));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (min, max) => min + Math.random() * (max - min);

  /** Easing cúbico suave para transiciones y viaje de partículas */
  const easeInOutCubic = (t) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  /** Easing cúbico de salida para desaceleraciones naturales */
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

  /** Convierte un color hexadecimal (#RRGGBB) a objeto RGB */
  function hexToRgb(hex) {
    const clean = hex.replace("#", "");
    const num = parseInt(clean, 16);
    return {
      r: (num >> 16) & 255,
      g: (num >> 8) & 255,
      b: num & 255
    };
  }

  /** Interpola linealmente entre dos colores RGB y devuelve cadena rgb(...) */
  function lerpRgbString(c1, c2, t) {
    const k = clamp(t, 0, 1);
    const r = Math.round(lerp(c1.r, c2.r, k));
    const g = Math.round(lerp(c1.g, c2.g, k));
    const b = Math.round(lerp(c1.b, c2.b, k));
    return `rgb(${r}, ${g}, ${b})`;
  }

  const PALETTE = {
    ambientBlue: hexToRgb(CONFIG.colors.ambientBlue),
    ambientPale: hexToRgb(CONFIG.colors.ambientPale),
    goldAmber: hexToRgb(CONFIG.colors.goldAmber),
    goldSoft: hexToRgb(CONFIG.colors.goldSoft),
    warmWhite: hexToRgb(CONFIG.colors.warmWhite),
    characterStroke: hexToRgb(CONFIG.colors.characterStroke)
  };

  /* ==========================================================================
     1. CONTROLADOR DE AUDIO (SILENCIOSO ANTE ARCHIVO INEXISTENTE)
     ========================================================================== */

  class AudioController {
    constructor() {
      this.audio = null;
      this.audioCtx = null;
      this.available = false;
      this.currentVolume = 0;
      this.fadeStartTime = null;
      this.fadeFrom = 0;
      this.fadeTo = CONFIG.audio.volumeLow;
      this.fadeDuration = 800;
    }

    /**
     * Desbloquea el contexto de audio tras el clic del usuario e intenta cargar
     * CONFIG.audioSrc sin lanzar errores visibles si el archivo no existe.
     */
    unlockAndStart() {
      try {
        const AudioContextClass =
          window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass && !this.audioCtx) {
          this.audioCtx = new AudioContextClass();
          if (this.audioCtx.state === "suspended") {
            this.audioCtx.resume().catch(() => {});
          }
        }
      } catch (_) {
        // Ignorar silenciosamente si el navegador bloquea AudioContext
      }

      if (!CONFIG.audioSrc) return;

      try {
        const audio = new Audio();
        audio.src = CONFIG.audioSrc;
        audio.loop = true;
        audio.preload = "auto";
        audio.volume = 0;

        audio.addEventListener(
          "error",
          () => {
            this.available = false;
          },
          { once: true }
        );

        audio.addEventListener(
          "canplay",
          () => {
            this.available = true;
          },
          { once: true }
        );

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === "function") {
          playPromise
            .then(() => {
              this.available = true;
              this.audio = audio;
              this.fadeToVolume(CONFIG.audio.volumeLow, 900);
            })
            .catch(() => {
              this.available = false;
            });
        } else {
          this.audio = audio;
          this.available = true;
          this.fadeToVolume(CONFIG.audio.volumeLow, 900);
        }
      } catch (_) {
        this.available = false;
      }
    }

    fadeToVolume(target, durationMs) {
      this.fadeFrom = this.currentVolume;
      this.fadeTo = clamp(target, 0, 1);
      this.fadeDuration = Math.max(100, durationMs);
      this.fadeStartTime = performance.now();
    }

    update(now) {
      if (!this.available || !this.audio || this.fadeStartTime === null) {
        return;
      }

      const elapsed = now - this.fadeStartTime;
      const t = clamp(elapsed / this.fadeDuration, 0, 1);
      const eased = easeOutCubic(t);
      this.currentVolume = lerp(this.fadeFrom, this.fadeTo, eased);

      try {
        this.audio.volume = clamp(this.currentVolume, 0, 1);
      } catch (_) {
        this.available = false;
      }

      if (t >= 1) {
        this.fadeStartTime = null;
      }
    }
  }

  /* ==========================================================================
     2. CACHÉ DE SPRITES LUMINOSOS (60 FPS CON MEZCLA ADITIVA)
     ========================================================================== */

  class GlowCache {
    constructor() {
      this.blue = this.createGlowSprite("108, 142, 173", "168, 198, 223");
      this.gold = this.createGlowSprite("244, 162, 97", "255, 209, 102");
      this.warm = this.createGlowSprite("255, 209, 102", "255, 248, 231");
      this.beam = this.createBeamSprite();
    }

    createGlowSprite(outerRgb, innerRgb) {
      const size = 64;
      const half = size / 2;
      const off = document.createElement("canvas");
      off.width = size;
      off.height = size;
      const octx = off.getContext("2d");

      const grad = octx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0, `rgba(${innerRgb}, 1)`);
      grad.addColorStop(0.22, `rgba(${innerRgb}, 0.72)`);
      grad.addColorStop(0.55, `rgba(${outerRgb}, 0.24)`);
      grad.addColorStop(1, `rgba(${outerRgb}, 0)`);

      octx.fillStyle = grad;
      octx.fillRect(0, 0, size, size);
      return off;
    }

    createBeamSprite() {
      const w = 256;
      const h = 256;
      const cx = w / 2;
      const off = document.createElement("canvas");
      off.width = w;
      off.height = h;
      const octx = off.getContext("2d");

      for (let y = 0; y < h; y++) {
        const ty = y / (h - 1);
        const vAlpha = Math.pow(1 - ty, 1.3);
        const halfW = lerp(0.1, 0.49, ty) * w;
        const grad = octx.createLinearGradient(cx - halfW, y, cx + halfW, y);
        grad.addColorStop(0, "rgba(244, 162, 97, 0)");
        grad.addColorStop(0.2, `rgba(244, 162, 97, ${(0.18 * vAlpha).toFixed(4)})`);
        grad.addColorStop(0.38, `rgba(255, 209, 102, ${(0.38 * vAlpha).toFixed(4)})`);
        grad.addColorStop(0.5, `rgba(255, 248, 231, ${(0.64 * vAlpha).toFixed(4)})`);
        grad.addColorStop(0.62, `rgba(255, 209, 102, ${(0.38 * vAlpha).toFixed(4)})`);
        grad.addColorStop(0.8, `rgba(244, 162, 97, ${(0.18 * vAlpha).toFixed(4)})`);
        grad.addColorStop(1, "rgba(244, 162, 97, 0)");

        octx.fillStyle = grad;
        octx.fillRect(cx - halfW, y, halfW * 2, 1.2);
      }
      return off;
    }
  }

  /* ==========================================================================
     3. MUESTREADOR DE TEXTO EN CANVAS OCULTO (CON MÁRGENES Y AUTOESCALA)
     ========================================================================== */

  class TextSampler {
    constructor() {
      this.offCanvas = document.createElement("canvas");
      this.offCtx = this.offCanvas.getContext("2d", {
        willReadFrequently: true
      });
      this.lastLayout = null;
    }

    /**
     * Divide CONFIG.finalText respetando "\n" y ajustando líneas largas
     * automáticamente según el ancho disponible.
     */
    wrapParagraphs(ctx, rawText, maxWidth) {
      const paragraphs = String(rawText || "").split("\n");
      const lines = [];

      for (const paragraph of paragraphs) {
        const trimmed = paragraph.trim();
        if (!trimmed) {
          lines.push("");
          continue;
        }

        const words = trimmed.split(/\s+/);
        let currentLine = "";

        for (const word of words) {
          const testLine = currentLine ? `${currentLine} ${word}` : word;
          if (ctx.measureText(testLine).width <= maxWidth || !currentLine) {
            currentLine = testLine;
          } else {
            lines.push(currentLine);
            currentLine = word;
          }
        }

        if (currentLine) {
          lines.push(currentLine);
        }
      }

      return lines;
    }

    /**
     * Calcula márgenes seguros, escala automática de fuente y coordenadas de
     * píxeles sin solaparse con los bordes ni con el personaje.
     */
    sample(text, width, height, charSafeTopY) {
      const safeWidth = Math.max(320, Math.floor(width));
      const safeHeight = Math.max(320, Math.floor(height));

      this.offCanvas.width = safeWidth;
      this.offCanvas.height = safeHeight;
      const ctx = this.offCtx;

      // Garantizar márgenes laterales amplios en 1366x768, 1920x1080 y ventanas menores
      const sideMargin = Math.max(safeWidth * 0.14, 110);
      const maxTextWidth = Math.min(
        safeWidth * CONFIG.typography.maxWidthRatio,
        safeWidth - sideMargin * 2
      );

      // Zona vertical libre entre el letterbox/halo superior y la cabeza del personaje
      const topSafeY = Math.max(safeHeight * 0.16, 84);
      const bottomSafeY = Math.min(
        safeHeight * 0.72,
        (charSafeTopY || safeHeight * 0.68) - 24
      );
      const maxTextHeight = Math.max(120, bottomSafeY - topSafeY);

      let fontSize = clamp(Math.round(safeWidth * 0.042), 26, 70);
      let lines = [];
      let lineHeight = 0;
      let totalHeight = 0;

      // Reducir tamaño automáticamente si la frase es larga o tiene muchas líneas
      while (fontSize >= 16) {
        ctx.font = `${CONFIG.typography.fontWeight} ${fontSize}px ${CONFIG.typography.fontFamily}`;
        lines = this.wrapParagraphs(ctx, text, maxTextWidth);
        lineHeight = fontSize * CONFIG.typography.lineHeightMultiplier;
        totalHeight = lines.length * lineHeight;

        const widest = lines.reduce(
          (acc, line) => Math.max(acc, ctx.measureText(line).width),
          0
        );

        if (totalHeight <= maxTextHeight && widest <= maxTextWidth) {
          break;
        }
        fontSize -= 2;
      }

      const centerY = topSafeY + maxTextHeight * 0.48;
      const startY = centerY - totalHeight / 2 + lineHeight * 0.5;

      ctx.clearRect(0, 0, safeWidth, safeHeight);
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `${CONFIG.typography.fontWeight} ${fontSize}px ${CONFIG.typography.fontFamily}`;

      lines.forEach((line, idx) => {
        if (line) {
          ctx.fillText(line, safeWidth / 2, startY + idx * lineHeight);
        }
      });

      const imageData = ctx.getImageData(0, 0, safeWidth, safeHeight).data;

      let step = clamp(
        CONFIG.typography.sampleDensity,
        2,
        fontSize < 42 ? 2 : 3
      );
      if (fontSize < 36) step = 2;

      let targets = this.extractTargets(imageData, safeWidth, safeHeight, step);

      const maxTargetParticles = 2600;
      while (targets.length > maxTargetParticles && step < 6) {
        step += 1;
        targets = this.extractTargets(imageData, safeWidth, safeHeight, step);
      }

      if (targets.length > maxTargetParticles) {
        const stride = targets.length / maxTargetParticles;
        const reduced = [];
        for (let i = 0; i < maxTargetParticles; i++) {
          reduced.push(targets[Math.floor(i * stride)]);
        }
        targets = reduced;
      }

      this.lastLayout = {
        lines,
        fontSize,
        lineHeight,
        startY,
        centerX: safeWidth / 2,
        centerY,
        topY: centerY - totalHeight / 2,
        bottomY: centerY + totalHeight / 2
      };

      return { targets, layout: this.lastLayout };
    }

    extractTargets(data, width, height, step) {
      const points = [];
      for (let y = 0; y < height; y += step) {
        for (let x = 0; x < width; x += step) {
          const idx = (y * width + x) * 4 + 3;
          const alpha = data[idx];
          if (alpha > 110) {
            points.push({
              x,
              y,
              alphaNorm: alpha / 255
            });
          }
        }
      }
      return points;
    }
  }

  /* ==========================================================================
     4. PERSONAJE MINIMALISTA CON CAMINATA REAL Y VIDA CONTINUA
     ========================================================================== */

  class Character {
    constructor() {
      this.x = 0;
      this.y = 0;
      this.scale = 1;
      this.mood = "trying"; // 'trying' | 'stumble' | 'wonder' | 'walking' | 'joy'
      this.stumbleProgress = 0;
      this.warmth = 0;

      // Variables de caminata real y vida continua
      this.walkPhase = 0;
      this.isWalking = false;
      this.facing = 1; // 1 = derecha, -1 = izquierda
      this.blinkTimer = 2.4;
      this.isBlinking = false;
      this.blinkDuration = 0.15;
    }

    getSideX(width) {
      return clamp(width * 0.095, 72, 165);
    }

    getScale(width, height) {
      return clamp(Math.min(width / 1440, height / 840) * 1.1, 0.78, 1.22);
    }

    update(dt, act, elapsedMs, width, height, floorY) {
      this.scale = this.getScale(width, height);
      const t1End = CONFIG.timings.act1Duration;
      const t2End = t1End + CONFIG.timings.act2Duration;

      const centerX = width * 0.5;
      const sideX = this.getSideX(width);
      const prevX = this.x || centerX;

      // Control natural de parpadeo periódico
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        if (!this.isBlinking) {
          this.isBlinking = true;
          this.blinkTimer = this.blinkDuration;
        } else {
          this.isBlinking = false;
          this.blinkTimer = rand(2.8, 5.2);
        }
      }

      if (act === 1) {
        this.isWalking = false;
        this.facing = 1;
        if (elapsedMs < CONFIG.timings.stumbleAt) {
          this.mood = "trying";
          const wobble = Math.sin(elapsedMs * 0.008) * 5;
          this.x = centerX + wobble;
          this.y = floorY;
          this.stumbleProgress = 0;
        } else {
          this.mood = "stumble";
          const sTime =
            (elapsedMs - CONFIG.timings.stumbleAt) /
            Math.max(1, t1End - CONFIG.timings.stumbleAt);
          this.stumbleProgress = clamp(sTime, 0, 1);
          const slide = easeOutCubic(clamp(sTime * 2.0, 0, 1)) * 22;
          this.x = centerX - slide;
          this.y = floorY;
        }
        this.warmth = 0;
      } else if (act === 2) {
        this.isWalking = false;
        this.mood = "wonder";
        const p2 = clamp((elapsedMs - t1End) / CONFIG.timings.act2Duration, 0, 1);
        this.x = centerX - 22;
        this.y = floorY;
        this.warmth = easeInOutCubic(p2) * 0.75;
        this.facing = 1;
      } else if (act === 3) {
        const p3 = clamp((elapsedMs - t2End) / CONFIG.timings.act3Duration, 0, 1);
        const walkStart = 0.06;
        const walkEnd = 0.84;
        const walkProgress = clamp(
          (p3 - walkStart) / (walkEnd - walkStart),
          0,
          1
        );
        const easedWalk = easeInOutCubic(walkProgress);

        this.x = lerp(centerX - 22, sideX, easedWalk);
        this.y = floorY;
        this.warmth = lerp(0.75, 1, p3);

        const speed = Math.abs(this.x - prevX) / Math.max(0.001, dt);
        if (walkProgress > 0 && walkProgress < 0.99 && speed > 8) {
          this.isWalking = true;
          this.mood = "walking";
          // Fase de paso sincronizada con la velocidad real de desplazamiento
          this.walkPhase += speed * dt * 0.145;
          this.facing = this.x < prevX ? -1 : 1;
        } else {
          this.isWalking = false;
          this.facing = 1; // Gira hacia el centro para admirar la frase
          this.mood = p3 > 0.78 ? "joy" : "wonder";
        }
      } else {
        this.isWalking = false;
        this.facing = 1;
        this.mood = "joy";
        this.x = sideX;
        this.y = floorY;
        this.warmth = 1;
      }
    }

    draw(ctx, timeSec) {
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.scale(this.scale * this.facing, this.scale);

      const strokeCol = lerpRgbString(
        PALETTE.characterStroke,
        PALETTE.warmWhite,
        this.warmth * 0.88
      );
      const glowCol = lerpRgbString(
        PALETTE.ambientBlue,
        PALETTE.goldAmber,
        this.warmth
      );

      // Sombra suave en el suelo
      ctx.fillStyle = "rgba(3, 5, 12, 0.55)";
      ctx.beginPath();
      ctx.ellipse(0, 2, 24, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Cálculo orgánico de postura y extremidades
      let bodyTilt = 0;
      let bodyOffsetY = 0;
      let headTilt = 0;
      let headOffsetY = 0;
      let leftArmAngle = -2.25;
      let rightArmAngle = -0.85;
      let leftLegSwing = 0;
      let rightLegSwing = 0;
      let leftKneeLift = 0;
      let rightKneeLift = 0;

      if (this.mood === "trying") {
        bodyTilt = Math.sin(timeSec * 5.2) * 0.075;
        bodyOffsetY = Math.abs(Math.sin(timeSec * 6.2)) * -2.2;
        leftArmAngle = -2.32 + Math.sin(timeSec * 6.8) * 0.13;
        rightArmAngle = -0.82 + Math.cos(timeSec * 6.8) * 0.13;
      } else if (this.mood === "stumble") {
        const drop = easeOutCubic(clamp(this.stumbleProgress * 1.9, 0, 1));
        bodyTilt = lerp(-0.08, -0.32, drop);
        bodyOffsetY = lerp(0, 13, drop);
        leftArmAngle = -2.75 + Math.sin(timeSec * 15) * 0.32;
        rightArmAngle = -0.35 - Math.sin(timeSec * 15) * 0.32;
      } else if (this.mood === "walking") {
        // Caminata real: pasos alternados, balanceo de torso y cabeza
        const stride = Math.sin(this.walkPhase);
        const oppStride = Math.sin(this.walkPhase + Math.PI);
        bodyOffsetY = -Math.abs(Math.cos(this.walkPhase)) * 3.4;
        bodyTilt = 0.08 + Math.sin(this.walkPhase * 2) * 0.025;
        headTilt = Math.sin(this.walkPhase) * 0.04;
        headOffsetY = Math.abs(Math.sin(this.walkPhase)) * -1.2;

        leftLegSwing = stride * 6.8;
        rightLegSwing = oppStride * 6.8;
        leftKneeLift = Math.max(0, Math.cos(this.walkPhase)) * 3.8;
        rightKneeLift = Math.max(0, Math.cos(this.walkPhase + Math.PI)) * 3.8;

        // Braceo natural contrario a las piernas
        leftArmAngle = 1.57 + oppStride * 0.42;
        rightArmAngle = 1.57 + stride * 0.42;
      } else if (this.mood === "wonder") {
        const breath = Math.sin(timeSec * 2.0) * 1.1;
        bodyTilt = 0.04;
        bodyOffsetY = -breath;
        headTilt = -0.09; // Mira hacia arriba al haz y la mano
        leftArmAngle = 2.08 + Math.sin(timeSec * 1.8) * 0.05;
        rightArmAngle = 1.06 - Math.sin(timeSec * 1.8) * 0.05;
      } else {
        // Acto 4: respiración suave, inclinación cálida y saludo periódico natural
        const breath =
          Math.sin(timeSec * 1.85) * 1.2 + Math.sin(timeSec * 0.9) * 0.45;
        const cycle = timeSec % 7.5;
        // Gesto cálido periódico (~2.2s cada 7.5s) saludando o admirando la frase
        const waveEnv =
          cycle < 2.2 ? Math.sin((cycle / 2.2) * Math.PI) : 0;

        bodyOffsetY = -Math.max(0, breath);
        bodyTilt = 0.04 + Math.sin(timeSec * 1.2) * 0.02 + waveEnv * 0.03;
        headTilt = Math.sin(timeSec * 1.1) * 0.04 - waveEnv * 0.06;
        headOffsetY = -breath * 0.35;

        leftArmAngle = 2.12 + Math.sin(timeSec * 1.6) * 0.06;
        rightArmAngle =
          lerp(1.02, -0.78, waveEnv) +
          waveEnv * Math.sin(timeSec * 6.2) * 0.16;
      }

      ctx.translate(0, bodyOffsetY);

      ctx.shadowColor = glowCol;
      ctx.shadowBlur = 10 + this.warmth * 12;
      ctx.strokeStyle = strokeCol;
      ctx.fillStyle = CONFIG.colors.characterFill;
      ctx.lineWidth = 2.3;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Piernas articuladas (caminata alternada o postura en reposo)
      if (this.mood === "stumble") {
        ctx.beginPath();
        ctx.moveTo(-6, -12);
        ctx.lineTo(-16, -2);
        ctx.moveTo(6, -12);
        ctx.lineTo(14, -3);
        ctx.stroke();
      } else {
        // Pierna izquierda (trasera/alternada)
        ctx.beginPath();
        ctx.moveTo(-5, -14);
        ctx.quadraticCurveTo(
          -5 + leftLegSwing * 0.55,
          -7 - leftKneeLift * 0.6,
          -6 + leftLegSwing,
          -leftKneeLift
        );
        ctx.stroke();

        // Pierna derecha
        ctx.beginPath();
        ctx.moveTo(5, -14);
        ctx.quadraticCurveTo(
          5 + rightLegSwing * 0.55,
          -7 - rightKneeLift * 0.6,
          6 + rightLegSwing,
          -rightKneeLift
        );
        ctx.stroke();
      }

      // Rotación suave del torso respecto a la cadera
      ctx.save();
      ctx.translate(0, -13);
      ctx.rotate(bodyTilt);
      ctx.translate(0, 13);

      // Bufanda flotante en la brisa
      const scarfWave =
        Math.sin(timeSec * 3.1) * 3.8 + (this.isWalking ? 4.5 : 0);
      ctx.beginPath();
      ctx.moveTo(-6, -42);
      ctx.quadraticCurveTo(
        -21,
        -39 + scarfWave,
        -29 - (this.isWalking ? 5 : 0),
        -30 + scarfWave * 0.7
      );
      ctx.stroke();

      // Cuerpo / abrigo redondeado
      ctx.beginPath();
      ctx.moveTo(-13, -13);
      ctx.quadraticCurveTo(-15, -36, -7, -43);
      ctx.lineTo(7, -43);
      ctx.quadraticCurveTo(15, -36, 13, -13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Brazos articulados
      const shoulderY = -36;
      const armLen = 19.5;

      ctx.beginPath();
      ctx.moveTo(-10, shoulderY);
      ctx.lineTo(
        -10 + Math.cos(leftArmAngle) * armLen,
        shoulderY + Math.sin(leftArmAngle) * armLen
      );
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(10, shoulderY);
      ctx.lineTo(
        10 + Math.cos(rightArmAngle) * armLen,
        shoulderY + Math.sin(rightArmAngle) * armLen
      );
      ctx.stroke();

      // Cabeza con balanceo independiente y parpadeo
      const headY = -58 + headOffsetY;
      ctx.save();
      ctx.translate(0, headY);
      ctx.rotate(headTilt);

      ctx.beginPath();
      ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Expresiones faciales y parpadeo natural
      ctx.shadowBlur = 4;
      ctx.fillStyle = strokeCol;

      if (this.mood === "stumble") {
        ctx.beginPath();
        ctx.arc(-4, -1, 2.6, 0, Math.PI * 2);
        ctx.arc(5, -1, 2.6, 0, Math.PI * 2);
        ctx.stroke();
      } else if (this.isBlinking && this.mood !== "trying") {
        // Parpadeo natural suave
        ctx.beginPath();
        ctx.moveTo(-6, -1);
        ctx.lineTo(-1.5, -1);
        ctx.moveTo(3, -1);
        ctx.lineTo(7.5, -1);
        ctx.stroke();
      } else if (this.mood === "trying") {
        ctx.beginPath();
        ctx.arc(-4.5, -3, 1.8, 0, Math.PI * 2);
        ctx.arc(5.5, -3, 1.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (this.mood === "wonder" || this.mood === "walking") {
        ctx.fillStyle = CONFIG.colors.warmWhite;
        ctx.beginPath();
        ctx.arc(-3, -2, 2.0, 0, Math.PI * 2);
        ctx.arc(6.5, -2, 2.0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Acto 4: ojos curvos cálidos (^ ^)
        ctx.beginPath();
        ctx.arc(-3, 0, 2.8, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(6.5, 0, 2.8, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();

        // Pequeño destello dorado sutil sobre el personaje
        const sparkPulse = 0.55 + 0.45 * Math.sin(timeSec * 3.1);
        ctx.save();
        ctx.translate(4, -27 - Math.sin(timeSec * 2.2) * 2.5);
        ctx.strokeStyle = `rgba(255, 209, 102, ${sparkPulse})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, -4.5);
        ctx.lineTo(0, 4.5);
        ctx.moveTo(-4.5, 0);
        ctx.lineTo(4.5, 0);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore(); // cabeza
      ctx.restore(); // torso
      ctx.restore(); // raíz personaje
    }
  }

  /* ==========================================================================
     5. BLOQUES DE TEXTO CON CAÍDA FÍSICA REAL ANTES DE DISPERSARSE (ACTO 1)
     ========================================================================== */

  class ChaosBlock {
    constructor(char, stackIndex, totalBlocks, centerX, floorY, scale) {
      this.char = char;
      this.stackIndex = stackIndex;
      this.totalBlocks = totalBlocks;
      this.size = 26 * scale;
      this.baseX = centerX + rand(-18, 18) * scale;
      this.baseY = floorY - (86 + stackIndex * 24) * scale;
      this.x = this.baseX;
      this.y = this.baseY;
      this.vx = 0;
      this.vy = 0;
      this.angle = rand(-0.28, 0.28);
      this.va = 0;

      // Estados físicos secuenciales: wobble -> falling -> settled -> dissolving -> done
      this.state = "wobble";
      this.bounces = 0;
      this.settledAt = 0;
      this.dissolveStart = 0;
      this.dissolveDuration = 420;
      this.alpha = 1;
      this.particlesSpawned = false;
      this.phaseOffset = rand(0, Math.PI * 2);
    }

    triggerFall() {
      if (this.state !== "wobble") return;
      this.state = "falling";
      const dir = this.stackIndex % 2 === 0 ? 1 : -1;
      this.vx = dir * rand(75, 210) + rand(-30, 30);
      this.vy = rand(-160, -25);
      this.va = dir * rand(2.8, 6.4);
    }

    update(dt, elapsedMs, floorY, width, onDissolveStart) {
      if (this.state === "done") return;

      if (this.state === "wobble") {
        const panic = clamp(elapsedMs / CONFIG.timings.stumbleAt, 0, 1);
        const amp = (2.5 + panic * 9.5) * (1 + this.stackIndex * 0.14);
        this.x =
          this.baseX +
          Math.sin(elapsedMs * 0.008 + this.phaseOffset) * amp;
        this.y =
          this.baseY +
          Math.cos(elapsedMs * 0.01 + this.phaseOffset) * 2.5;
        this.angle =
          Math.sin(elapsedMs * 0.009 + this.phaseOffset) *
          (0.14 + panic * 0.25);
        return;
      }

      if (this.state === "falling") {
        // Física real: gravedad, rotación y rebotes suaves en la línea base inferior
        const gravity = 1180;
        this.vy += gravity * dt;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.angle += this.va * dt;

        // Mantener dentro de márgenes laterales
        const margin = this.size * 0.7;
        if (this.x < margin) {
          this.x = margin;
          this.vx = Math.abs(this.vx) * 0.65;
        } else if (this.x > width - margin) {
          this.x = width - margin;
          this.vx = -Math.abs(this.vx) * 0.65;
        }

        const half = this.size * 0.5;
        if (this.y + half >= floorY) {
          this.y = floorY - half;
          this.vy = -Math.abs(this.vy) * 0.46;
          this.vx *= 0.72;
          this.va *= -0.58;
          this.bounces++;

          // Tras 2 o 3 rebotes suaves, queda asentado sobre el suelo antes de dispersarse
          if (this.bounces >= 2 && (Math.abs(this.vy) < 95 || this.bounces >= 3)) {
            this.state = "settled";
            this.vy = 0;
            this.va *= 0.25;
            this.settledAt = elapsedMs;
          }
        }
        return;
      }

      if (this.state === "settled") {
        // Desaceleración final sobre el suelo hasta quedar en reposo
        this.x += this.vx * dt;
        this.vx *= Math.pow(0.06, dt);
        this.angle += this.va * dt;
        this.va *= Math.pow(0.04, dt);
        this.y = floorY - this.size * 0.5;

        // Esperar un instante en el suelo y comenzar la transformación suave en partículas
        const dissolveTrigger = Math.min(
          CONFIG.timings.act1Duration - 520,
          Math.max(
            this.settledAt + 340,
            CONFIG.timings.act1Duration - 960 + this.stackIndex * 45
          )
        );

        if (elapsedMs >= dissolveTrigger) {
          this.state = "dissolving";
          this.dissolveStart = elapsedMs;
          if (!this.particlesSpawned) {
            this.particlesSpawned = true;
            onDissolveStart(this);
          }
        }
        return;
      }

      if (this.state === "dissolving") {
        const p = clamp(
          (elapsedMs - this.dissolveStart) / this.dissolveDuration,
          0,
          1
        );
        this.alpha = 1 - easeOutCubic(p);
        this.y -= 14 * dt;
        if (p >= 1) {
          this.state = "done";
        }
      }
    }

    draw(ctx) {
      if (this.state === "done" || this.alpha <= 0.01) return;
      ctx.save();
      ctx.globalAlpha = this.alpha;
      ctx.translate(this.x, this.y);
      ctx.rotate(this.angle);

      const s = this.size;
      ctx.shadowColor = CONFIG.colors.ambientPale;
      ctx.shadowBlur = 12;
      ctx.fillStyle = "rgba(18, 32, 66, 0.76)";
      ctx.strokeStyle = "rgba(168, 198, 223, 0.8)";
      ctx.lineWidth = 1.5;

      const r = 5;
      const half = s / 2;
      ctx.beginPath();
      ctx.moveTo(-half + r, -half);
      ctx.lineTo(half - r, -half);
      ctx.quadraticCurveTo(half, -half, half, -half + r);
      ctx.lineTo(half, half - r);
      ctx.quadraticCurveTo(half, half, half - r, half);
      ctx.lineTo(-half + r, half);
      ctx.quadraticCurveTo(-half, half, -half, half - r);
      ctx.lineTo(-half, -half + r);
      ctx.quadraticCurveTo(-half, -half, -half + r, -half);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.shadowBlur = 6;
      ctx.fillStyle = "#D8E9F8";
      ctx.font = `600 ${Math.round(s * 0.54)}px ${CONFIG.typography.fontFamily}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(this.char, 0, 1);

      ctx.restore();
    }
  }

  /* ==========================================================================
     6. MANO DIVINA ESTILIZADA EN TRAZO LUMINOSO (ACTOS 2, 3 Y RETIRO EN 4)
     ========================================================================== */

  class DivineHand {
    constructor() {
      this.x = 0;
      this.y = -140;
      this.alpha = 0;
      this.tilt = 0;
      this.scale = 1;
      this.openness = 0.5;
      this.sparkles = [];
    }

    update(dt, timeSec, act, elapsedMs, width, height, textLayout) {
      const t1End = CONFIG.timings.act1Duration;
      const t2End = t1End + CONFIG.timings.act2Duration;
      const t3End = t2End + CONFIG.timings.act3Duration;

      this.scale = clamp(Math.min(width / 1440, height / 840) * 1.15, 0.82, 1.3);

      const textTopY = textLayout
        ? Math.max(height * 0.14, textLayout.topY - 58)
        : height * 0.24;
      const restY = Math.max(104, textTopY - 18);

      if (act < 2) {
        this.alpha = 0;
        this.x = width * 0.5;
        this.y = -140;
        this.sparkles.length = 0;
        return;
      }

      if (act === 2) {
        // Desciende con serenidad por el eje superior central dentro del haz dorado
        const p2 = clamp((elapsedMs - t1End) / CONFIG.timings.act2Duration, 0, 1);
        const desc = easeOutCubic(p2);
        this.x = width * 0.5 + Math.sin(timeSec * 1.05) * 5;
        this.y = lerp(-125, restY, desc);
        this.alpha = easeInOutCubic(clamp(p2 * 1.35, 0, 1)) * 0.94;
        this.tilt = Math.sin(timeSec * 0.95) * 0.035;
        this.openness = lerp(0.28, 0.78, desc);
      } else if (act === 3) {
        // Permanece en el centro realizando un gesto solemne y armónico de guía
        const p3 = clamp((elapsedMs - t2End) / CONFIG.timings.act3Duration, 0, 1);
        const guideWave = Math.sin(p3 * Math.PI * 2);
        const arcLift = Math.sin(p3 * Math.PI);

        this.x = width * 0.5 + guideWave * 15;
        this.y = restY - arcLift * 10 + Math.cos(timeSec * 1.6) * 4;
        this.alpha = 0.96;
        this.tilt = lerp(this.tilt, guideWave * 0.085, dt * 4);
        this.openness = 0.8 + arcLift * 0.14 + Math.sin(timeSec * 2.2) * 0.04;

        // Destellos finos alrededor de la palma y los dedos mientras ordena las partículas
        if (this.sparkles.length < 40 && Math.random() < 0.62) {
          const angle = rand(0, Math.PI * 2);
          const dist = rand(14, 48) * this.scale;
          this.sparkles.push({
            x: this.x + Math.cos(angle) * dist,
            y: this.y + 12 * this.scale + Math.sin(angle) * dist * 0.85,
            vx: rand(-10, 10),
            vy: rand(8, 28),
            life: 1,
            size: rand(1.1, 2.3)
          });
        }
      } else {
        // Acto 4: se disuelve lentamente elevándose hacia la luz superior
        const p4 = clamp((elapsedMs - t3End) / 2200, 0, 1);
        const exitT = easeInOutCubic(p4);
        this.x = lerp(this.x, width * 0.5, dt * 2.2);
        this.y = lerp(restY, -120, exitT);
        this.alpha = (1 - exitT) * 0.92;
        this.tilt = lerp(this.tilt, 0, dt * 3.5);
      }

      // Actualizar destellos finos alrededor de la mano
      for (let i = this.sparkles.length - 1; i >= 0; i--) {
        const sp = this.sparkles[i];
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.life -= dt * 1.1;
        if (sp.life <= 0) {
          this.sparkles.splice(i, 1);
        }
      }
    }

    draw(ctx, glows, timeSec) {
      if (this.alpha <= 0.01 && this.sparkles.length === 0) return;

      // Destellos finos alrededor de la palma y los dedos
      if (this.sparkles.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (const sp of this.sparkles) {
          ctx.globalAlpha = sp.life * 0.78;
          const r = sp.size * 3.4;
          ctx.drawImage(glows.warm, sp.x - r, sp.y - r, r * 2, r * 2);
        }
        ctx.restore();
      }

      if (this.alpha <= 0.01) return;

      ctx.save();
      ctx.globalAlpha = this.alpha;

      // Halo luminoso difuso en capas aditivas alrededor de la palma
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const auraR = 104 * this.scale;
      ctx.globalAlpha = this.alpha * 0.42;
      ctx.drawImage(
        glows.warm,
        this.x - auraR,
        this.y - auraR * 0.65,
        auraR * 2,
        auraR * 1.85
      );
      const coreR = 54 * this.scale;
      ctx.globalAlpha = this.alpha * 0.34;
      ctx.drawImage(
        glows.gold,
        this.x - coreR,
        this.y - coreR * 0.45,
        coreR * 2,
        coreR * 1.65
      );
      ctx.restore();

      // Geometría orgánica de la mano divina con curvas Bézier suaves y simétricas
      ctx.translate(this.x, this.y);
      ctx.scale(this.scale, this.scale);
      ctx.rotate(this.tilt);

      const lineGrad = ctx.createLinearGradient(0, -110, 0, 58);
      lineGrad.addColorStop(0, "rgba(255, 248, 231, 0)");
      lineGrad.addColorStop(0.24, "rgba(255, 209, 102, 0.52)");
      lineGrad.addColorStop(0.62, "rgba(255, 248, 231, 0.94)");
      lineGrad.addColorStop(1, "rgba(255, 209, 102, 0.88)");

      const fillGrad = ctx.createRadialGradient(0, 6, 4, 0, -20, 96);
      fillGrad.addColorStop(0, "rgba(255, 248, 231, 0.26)");
      fillGrad.addColorStop(0.4, "rgba(255, 209, 102, 0.14)");
      fillGrad.addColorStop(0.75, "rgba(244, 162, 97, 0.05)");
      fillGrad.addColorStop(1, "rgba(255, 248, 231, 0)");

      ctx.shadowColor = CONFIG.colors.goldAmber;
      ctx.shadowBlur = 24;
      ctx.strokeStyle = lineGrad;
      ctx.fillStyle = fillGrad;
      ctx.lineWidth = 1.85;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      const spread = this.openness;

      ctx.beginPath();
      // Antebrazo izquierdo descendiendo suavemente hacia la muñeca y el pulgar
      ctx.moveTo(-12, -110);
      ctx.bezierCurveTo(-12, -78, -13, -48, -14.5, -25);

      // Pulgar elegante en curva continua
      ctx.bezierCurveTo(
        -23 - spread * 3,
        -16,
        -31 - spread * 5,
        -2,
        -28.5 - spread * 5,
        10.5
      );
      ctx.bezierCurveTo(
        -26.5 - spread * 4.5,
        16.5,
        -21.5 - spread * 2.5,
        15.5,
        -19 - spread * 1.5,
        9.5
      );
      ctx.bezierCurveTo(-16.5, 3, -15, 2, -13.5, 11);

      // Dedo índice (curva orgánica y punta redondeada)
      ctx.bezierCurveTo(
        -14.5,
        21,
        -15 - spread * 1.5,
        34,
        -13.5 - spread * 1.5,
        44.5
      );
      ctx.bezierCurveTo(
        -12.8 - spread * 1.5,
        49.5,
        -9 - spread * 1.2,
        49.5,
        -8 - spread * 1.0,
        44
      );
      ctx.bezierCurveTo(-7 - spread * 0.5, 33, -6.5, 23, -5.5, 17);
      ctx.quadraticCurveTo(-4.5, 14.8, -3.6, 17.2);

      // Dedo medio (eje armónico central)
      ctx.bezierCurveTo(-3.8, 28, -3.8, 42, -3.2, 52.5);
      ctx.bezierCurveTo(-2.6, 58, 2.2, 58, 2.8, 52.5);
      ctx.bezierCurveTo(3.4, 42, 3.4, 28, 3.8, 17.2);
      ctx.quadraticCurveTo(4.7, 14.8, 5.7, 17);

      // Dedo anular (simétrico al índice)
      ctx.bezierCurveTo(
        6.5,
        25,
        7.5 + spread * 1.0,
        37,
        7.8 + spread * 1.0,
        45.5
      );
      ctx.bezierCurveTo(
        8.3 + spread * 1.0,
        50,
        12 + spread * 1.2,
        49.5,
        12.5 + spread * 1.2,
        44.5
      );
      ctx.bezierCurveTo(13 + spread * 0.7, 34, 12.6, 22, 12.2, 15.2);
      ctx.quadraticCurveTo(13.2, 13, 14.2, 15.2);

      // Dedo meñique delicadamente curvado y borde exterior de la palma
      ctx.bezierCurveTo(
        15.2 + spread * 1.5,
        23.5,
        16.5 + spread * 2.1,
        31.5,
        16.8 + spread * 2.1,
        36.5
      );
      ctx.bezierCurveTo(
        17.3 + spread * 2.1,
        40.8,
        20.8 + spread * 2.0,
        40.2,
        21.2 + spread * 1.9,
        35
      );
      ctx.bezierCurveTo(21.5 + spread * 1.1, 21, 19.5, -2, 14.5, -25);

      // Antebrazo derecho elevándose suavemente hacia la luz
      ctx.bezierCurveTo(13, -48, 12, -78, 12, -110);

      ctx.fill();
      ctx.stroke();

      // Reflejo interior sutil en la palma para acentuar la delicadeza celestial
      ctx.shadowBlur = 12;
      ctx.lineWidth = 1.05;
      ctx.globalAlpha = this.alpha * 0.45;
      ctx.beginPath();
      ctx.arc(0, -3, 8.5, Math.PI * 0.18, Math.PI * 0.82);
      ctx.stroke();

      // Destello fino en la punta guía del dedo medio
      const tipPulse = 0.6 + 0.4 * Math.sin(timeSec * 3.6);
      ctx.globalAlpha = this.alpha * tipPulse;
      ctx.strokeStyle = CONFIG.colors.warmWhite;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-0.2, 55.5);
      ctx.lineTo(-0.2, 63.5);
      ctx.moveTo(-4.2, 59.5);
      ctx.lineTo(3.8, 59.5);
      ctx.stroke();

      ctx.restore();
    }
  }

  /* ==========================================================================
     7. MOTOR PRINCIPAL DE ESCENA Y CUATRO ACTOS
     ========================================================================== */

  class SceneEngine {
    constructor() {
      this.canvas = document.getElementById("scene");
      this.ctx = this.canvas.getContext("2d");

      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.floorY = this.height * 0.81;

      this.audio = new AudioController();
      this.glows = new GlowCache();
      this.sampler = new TextSampler();
      this.character = new Character();
      this.divineHand = new DivineHand();

      this.started = false;
      this.startTime = 0;
      this.lastFrameTime = 0;
      this.currentAct = 0;
      this.audioSwitchedToHigh = false;

      this.textTargets = [];
      this.textLayout = null;

      this.ambientParticles = [];
      this.chaosBlocks = [];
      this.storyParticles = [];
      this.lightMotes = [];
      this.fallingSparkles = [];

      this.cameraZoom = 1;
      this.mouse = {
        x: -9999,
        y: -9999,
        active: false,
        normX: 0,
        normY: 0
      };

      this.handleResize = this.handleResize.bind(this);
      this.loop = this.loop.bind(this);

      this.setupEvents();
      this.handleResize();
      this.initAmbientParticles();
      this.initFallingSparkles();

      requestAnimationFrame(this.loop);
    }

    setupEvents() {
      window.addEventListener("resize", this.handleResize);

      window.addEventListener("mousemove", (e) => {
        this.mouse.x = e.clientX;
        this.mouse.y = e.clientY;
        this.mouse.active = true;
        this.mouse.normX = (e.clientX / Math.max(1, this.width) - 0.5) * 2;
        this.mouse.normY = (e.clientY / Math.max(1, this.height) - 0.5) * 2;
      });

      window.addEventListener("mouseleave", () => {
        this.mouse.active = false;
      });

      const startBtn = document.getElementById("start-btn");
      const startScreen = document.getElementById("start-screen");

      startBtn.addEventListener("click", () => {
        if (this.started) return;
        this.started = true;
        this.startTime = performance.now();
        this.lastFrameTime = this.startTime;
        this.currentAct = 1;

        this.audio.unlockAndStart();
        startScreen.classList.add("is-hidden");

        this.prepareAct1();
      });
    }

    handleResize() {
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.floorY = this.height * 0.81;

      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);

      const charScale = this.character.getScale(this.width, this.height);
      const charSafeTopY = this.floorY - 86 * charScale;

      const sampled = this.sampler.sample(
        CONFIG.finalText,
        this.width,
        this.height,
        charSafeTopY
      );
      this.textTargets = sampled.targets;
      this.textLayout = sampled.layout;

      this.syncParticlesToNewTargets();

      if (this.ambientParticles.length > 0) {
        for (const p of this.ambientParticles) {
          p.x = clamp(p.x, 0, this.width);
          p.y = clamp(p.y, 0, this.height);
        }
      }
    }

    syncParticlesToNewTargets() {
      if (this.storyParticles.length === 0 || this.textTargets.length === 0) {
        return;
      }

      const targetCount = this.textTargets.length;
      const currentCount = this.storyParticles.length;

      if (currentCount < targetCount) {
        for (let i = currentCount; i < targetCount; i++) {
          const t = this.textTargets[i];
          const ref = this.storyParticles[i % currentCount];
          this.storyParticles.push({
            x: ref.x + rand(-6, 6),
            y: ref.y + rand(-6, 6),
            vx: ref.vx,
            vy: ref.vy,
            startX: ref.startX,
            startY: ref.startY,
            ctrlX: ref.ctrlX,
            ctrlY: ref.ctrlY,
            targetX: t.x,
            targetY: t.y,
            delay: clamp((t.x / Math.max(1, this.width)) * 0.34 + rand(0, 0.08), 0, 0.42),
            size: rand(1.45, 2.2),
            warmth: ref.warmth,
            phase: rand(0, Math.PI * 2),
            history: []
          });
        }
      } else if (currentCount > targetCount) {
        this.storyParticles.length = targetCount;
      }

      for (let i = 0; i < targetCount; i++) {
        const p = this.storyParticles[i];
        const t = this.textTargets[i];
        p.targetX = t.x;
        p.targetY = t.y;
        if (this.currentAct >= 4) {
          p.x = t.x;
          p.y = t.y;
          p.vx = 0;
          p.vy = 0;
        }
      }
    }

    initAmbientParticles() {
      this.ambientParticles = [];
      for (let i = 0; i < CONFIG.cinematic.ambientParticleCount; i++) {
        this.ambientParticles.push({
          x: rand(0, this.width),
          y: rand(0, this.height),
          vx: rand(-9, 9),
          vy: rand(-14, -3),
          size: rand(1.2, 2.8),
          alpha: rand(0.18, 0.62),
          phase: rand(0, Math.PI * 2)
        });
      }
    }

    initFallingSparkles() {
      this.fallingSparkles = [];
      for (let i = 0; i < CONFIG.cinematic.fallingSparkleCount; i++) {
        this.fallingSparkles.push({
          x: rand(0, this.width),
          y: rand(0, this.height),
          vy: rand(14, 34),
          vx: rand(-8, 8),
          size: rand(1.4, 3.2),
          alpha: rand(0.25, 0.75),
          phase: rand(0, Math.PI * 2)
        });
      }
    }

    prepareAct1() {
      this.chaosBlocks = [];
      this.storyParticles = [];
      this.lightMotes = [];
      this.audioSwitchedToHigh = false;
      this.cameraZoom = 1;

      const chars = ["F", "E", "A", "M", "O", "R", "?", "✧"];
      const scale = this.character.getScale(this.width, this.height);

      for (let i = 0; i < chars.length; i++) {
        this.chaosBlocks.push(
          new ChaosBlock(
            chars[i],
            i,
            chars.length,
            this.width * 0.5,
            this.floorY,
            scale
          )
        );
      }
    }

    /**
     * Cuando un bloque asentado en el suelo inicia su disolución, libera
     * suavemente su cuota de partículas luminosas desde la línea base.
     */
    releaseParticlesFromBlock(block) {
      const totalTargets = Math.max(1, this.textTargets.length);
      const totalBlocks = this.chaosBlocks.length;
      const baseQuota = Math.floor(totalTargets / totalBlocks);
      const remainingUnspawned = this.chaosBlocks.filter(
        (b) => !b.particlesSpawned
      ).length;

      const startIdx = this.storyParticles.length;
      const count =
        remainingUnspawned === 0
          ? Math.max(0, totalTargets - startIdx)
          : Math.min(baseQuota, totalTargets - startIdx);

      for (let i = 0; i < count; i++) {
        const target = this.textTargets[startIdx + i] || {
          x: this.width * 0.5,
          y: this.height * 0.45
        };

        // Dispersión suave desde el bloque en el suelo (sin explosión brusca)
        const angle = rand(-Math.PI * 0.95, -Math.PI * 0.05);
        const speed = rand(18, 72);

        this.storyParticles.push({
          x: block.x + rand(-block.size * 0.42, block.size * 0.42),
          y: clamp(
            block.y + rand(-block.size * 0.35, block.size * 0.28),
            this.floorY - block.size,
            this.floorY - 2
          ),
          vx: Math.cos(angle) * speed + block.vx * 0.25,
          vy: Math.sin(angle) * speed * 0.65 - rand(8, 28),
          startX: 0,
          startY: 0,
          ctrlX: 0,
          ctrlY: 0,
          targetX: target.x,
          targetY: target.y,
          delay: 0,
          size: rand(1.45, 2.25),
          warmth: Math.random() < 0.12 ? 0.2 : 0,
          phase: rand(0, Math.PI * 2),
          history: []
        });
      }
    }

    /** Prepara la oleada de partículas guiada por el barrido de la mano divina */
    enterAct3() {
      for (const block of this.chaosBlocks) {
        if (!block.particlesSpawned) {
          block.particlesSpawned = true;
          block.state = "done";
          this.releaseParticlesFromBlock(block);
        }
      }

      const centerX = this.width * 0.5;
      const centerY = this.textLayout ? this.textLayout.centerY : this.height * 0.44;
      const textWidth = Math.max(200, this.width * 0.68);
      const textLeft = centerX - textWidth * 0.5;

      for (let i = 0; i < this.storyParticles.length; i++) {
        const p = this.storyParticles[i];
        p.startX = p.x;
        p.startY = p.y;
        p.history = [];

        // Retardo ordenado en oleada de izquierda a derecha siguiendo la mano divina
        const normX = clamp((p.targetX - textLeft) / textWidth, 0, 1);
        p.delay = clamp(normX * 0.34 + rand(0, 0.09), 0, 0.44);

        const midX = (p.startX + p.targetX) * 0.5;
        const midY = (p.startY + p.targetY) * 0.5;
        const swirlDir = i % 2 === 0 ? 1 : -1;
        p.ctrlX =
          midX +
          (centerX - midX) * 0.28 +
          swirlDir * rand(25, 95);
        p.ctrlY =
          midY - rand(45, 145) + (centerY - midY) * 0.2;
      }
    }

    getActAndElapsed(now) {
      if (!this.started) return { act: 0, elapsed: 0 };

      const elapsed = now - this.startTime;
      const t1End = CONFIG.timings.act1Duration;
      const t2End = t1End + CONFIG.timings.act2Duration;
      const t3End = t2End + CONFIG.timings.act3Duration;

      let act = 4;
      if (elapsed < t1End) act = 1;
      else if (elapsed < t2End) act = 2;
      else if (elapsed < t3End) act = 3;

      return { act, elapsed, t1End, t2End, t3End };
    }

    loop(now) {
      const dt = Math.min(0.033, Math.max(0.001, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;
      const timeSec = now * 0.001;

      this.audio.update(now);

      const state = this.getActAndElapsed(now);
      const prevAct = this.currentAct;
      this.currentAct = state.act;

      if (prevAct !== this.currentAct) {
        if (this.currentAct === 2) {
          for (const block of this.chaosBlocks) {
            if (!block.particlesSpawned) {
              block.particlesSpawned = true;
              block.state = "done";
              this.releaseParticlesFromBlock(block);
            }
          }
          if (!this.audioSwitchedToHigh) {
            this.audioSwitchedToHigh = true;
            this.audio.fadeToVolume(
              CONFIG.audio.volumeHigh,
              CONFIG.audio.fadeDurationMs
            );
          }
        }
        if (this.currentAct === 3) {
          this.enterAct3();
        }
      }

      this.updateScene(dt, timeSec, state);
      this.renderScene(timeSec, state);

      requestAnimationFrame(this.loop);
    }

    updateScene(dt, timeSec, state) {
      const { act, elapsed, t1End, t2End, t3End } = state;

      // Partículas ambientales nocturnas
      for (const p of this.ambientParticles) {
        p.x += p.vx * dt + Math.sin(timeSec * 0.7 + p.phase) * 4 * dt;
        p.y += p.vy * dt;
        if (p.y < -10) {
          p.y = this.height + 10;
          p.x = rand(0, this.width);
        }
        if (p.x < -10) p.x = this.width + 10;
        if (p.x > this.width + 10) p.x = -10;
      }

      if (act === 0) return;

      this.character.update(dt, act, elapsed, this.width, this.height, this.floorY);
      this.divineHand.update(
        dt,
        timeSec,
        act,
        elapsed,
        this.width,
        this.height,
        this.textLayout
      );

      // Acto 1: Bloques caen con gravedad/rebote, se asientan y luego se disuelven
      if (act === 1) {
        if (elapsed >= CONFIG.timings.stumbleAt) {
          for (const b of this.chaosBlocks) {
            b.triggerFall();
          }
        }
        for (const b of this.chaosBlocks) {
          b.update(dt, elapsed, this.floorY, this.width, (blk) =>
            this.releaseParticlesFromBlock(blk)
          );
        }

        // Partículas liberadas tras la disolución flotan suavemente junto al suelo
        const gentleGravity = 90;
        for (const p of this.storyParticles) {
          p.vy += gentleGravity * dt;
          p.vx *= 0.97;
          p.x += p.vx * dt;
          p.y += p.vy * dt;

          if (p.y >= this.floorY - 2) {
            p.y = this.floorY - 2;
            p.vy = -Math.abs(p.vy) * 0.35;
            p.vx *= 0.88;
          }
          if (p.x < 16) {
            p.x = 16;
            p.vx = Math.abs(p.vx) * 0.6;
          } else if (p.x > this.width - 16) {
            p.x = this.width - 16;
            p.vx = -Math.abs(p.vx) * 0.6;
          }
        }
      }

      // Acto 2: Gravedad cero (suspensión) + partículas ascendentes en el haz
      if (act === 2) {
        const p2 = clamp((elapsed - t1End) / CONFIG.timings.act2Duration, 0, 1);

        for (const p of this.storyParticles) {
          p.vx *= 0.94;
          p.vy *= 0.93;
          p.vy -= 22 * dt;
          p.x += p.vx * dt + Math.sin(timeSec * 1.8 + p.phase) * 14 * dt;
          p.y += p.vy * dt + Math.cos(timeSec * 1.4 + p.phase) * 9 * dt;
          p.y = clamp(p.y, this.height * 0.16, this.floorY - 4);
          p.warmth = clamp(lerp(p.warmth, 0.78, dt * 1.45) + p2 * 0.02, 0, 1);
        }

        if (this.lightMotes.length < 70 && Math.random() < 0.65) {
          this.lightMotes.push({
            x: this.width * 0.5 + rand(-this.width * 0.16, this.width * 0.16),
            y: rand(this.floorY - 30, this.height * 0.9),
            vy: rand(-140, -55),
            vx: rand(-12, 12),
            size: rand(1.4, 3.2),
            alpha: rand(0.35, 0.9),
            phase: rand(0, Math.PI * 2)
          });
        }
      }

      if (act === 2 || act === 3) {
        for (let i = this.lightMotes.length - 1; i >= 0; i--) {
          const m = this.lightMotes[i];
          m.x += m.vx * dt + Math.sin(timeSec * 2 + m.phase) * 10 * dt;
          m.y += m.vy * dt;
          if (m.y < -20) {
            if (act === 2) {
              m.y = this.floorY + rand(0, 30);
              m.x =
                this.width * 0.5 +
                rand(-this.width * 0.18, this.width * 0.18);
            } else {
              this.lightMotes.splice(i, 1);
            }
          }
        }
      }

      // Acto 3: Oleada guiada por la mano divina con interpolación cúbica y estelas
      if (act === 3) {
        const rawT = clamp(
          (elapsed - t2End) / CONFIG.timings.act3Duration,
          0,
          1
        );

        for (const p of this.storyParticles) {
          p.history.push({ x: p.x, y: p.y });
          if (p.history.length > 5) p.history.shift();

          const localT = clamp((rawT - p.delay) / (1 - p.delay), 0, 1);
          const e = easeInOutCubic(localT);
          const inv = 1 - e;

          p.x =
            inv * inv * p.startX +
            2 * inv * e * p.ctrlX +
            e * e * p.targetX;
          p.y =
            inv * inv * p.startY +
            2 * inv * e * p.ctrlY +
            e * e * p.targetY;

          p.warmth = clamp(lerp(0.7, 1, e), 0, 1);
        }

        this.cameraZoom = lerp(
          1,
          CONFIG.cinematic.finalCameraZoom,
          easeInOutCubic(rawT) * 0.65
        );
      }

      // Acto 4: Cierre vivo e interactivo
      if (act === 4) {
        const afterT = clamp((elapsed - t3End) / 3000, 0, 1);
        this.cameraZoom = lerp(
          this.cameraZoom,
          CONFIG.cinematic.finalCameraZoom,
          dt * 1.5 + afterT * 0.01
        );

        const mouseR = CONFIG.cinematic.mouseRadius;
        const maxDisp = CONFIG.cinematic.mouseRepelStrength;

        const cx = this.width * 0.5;
        const cy = this.textLayout ? this.textLayout.centerY : this.height * 0.44;
        const mx = (this.mouse.x - cx) / this.cameraZoom + cx;
        const my = (this.mouse.y - cy) / this.cameraZoom + cy;

        for (const p of this.storyParticles) {
          p.history.length = 0;
          p.warmth = 1;

          const breathX =
            Math.sin(timeSec * 1.5 + p.phase + p.targetX * 0.012) * 0.42;
          const breathY =
            Math.cos(timeSec * 1.7 + p.phase + p.targetY * 0.015) * 0.48;

          const restX = p.targetX + breathX;
          const restY = p.targetY + breathY;

          let pushX = 0;
          let pushY = 0;

          if (this.mouse.active) {
            const dx = p.x - mx;
            const dy = p.y - my;
            const distSq = dx * dx + dy * dy;
            if (distSq < mouseR * mouseR && distSq > 0.001) {
              const dist = Math.sqrt(distSq);
              const factor = Math.pow(1 - dist / mouseR, 1.8);
              const force = factor * maxDisp;
              pushX = (dx / dist) * force;
              pushY = (dy / dist) * force;
            }
          }

          const desiredX = restX + pushX;
          const desiredY = restY + pushY;

          p.x += (desiredX - p.x) * Math.min(1, dt * 9.5);
          p.y += (desiredY - p.y) * Math.min(1, dt * 9.5);
        }

        for (const s of this.fallingSparkles) {
          s.y += s.vy * dt;
          s.x += s.vx * dt + Math.sin(timeSec * 1.2 + s.phase) * 12 * dt;
          if (s.y > this.height + 15) {
            s.y = -15;
            s.x = rand(0, this.width);
          }
        }
      }
    }

    renderScene(timeSec, state) {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;

      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      const warmthGlobal =
        state.act === 0 || state.act === 1
          ? 0
          : state.act === 2
            ? easeInOutCubic(
                clamp(
                  (state.elapsed - state.t1End) / CONFIG.timings.act2Duration,
                  0,
                  1
                )
              ) * 0.65
            : state.act === 3
              ? lerp(
                  0.65,
                  1,
                  clamp(
                    (state.elapsed - state.t2End) / CONFIG.timings.act3Duration,
                    0,
                    1
                  )
                )
              : 1;

      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0, CONFIG.colors.bgTop);
      bgGrad.addColorStop(1, CONFIG.colors.bgBottom);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      if (warmthGlobal > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const rad = ctx.createRadialGradient(
          w * 0.5,
          h * 0.42,
          10,
          w * 0.5,
          h * 0.45,
          Math.max(w, h) * 0.55
        );
        rad.addColorStop(0, `rgba(255, 209, 102, ${0.13 * warmthGlobal})`);
        rad.addColorStop(0.42, `rgba(244, 162, 97, ${0.06 * warmthGlobal})`);
        rad.addColorStop(1, "rgba(6, 9, 20, 0)");
        ctx.fillStyle = rad;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }

      // Cámara cinematográfica con zoom suave hacia el centro en el acto final
      ctx.save();
      const camAnchorX = w * 0.5;
      const camAnchorY = this.textLayout ? this.textLayout.centerY : h * 0.44;
      const parallaxX =
        state.act === 4 && this.mouse.active ? -this.mouse.normX * 4.5 : 0;
      const parallaxY =
        state.act === 4 && this.mouse.active ? -this.mouse.normY * 3.5 : 0;

      ctx.translate(camAnchorX + parallaxX, camAnchorY + parallaxY);
      ctx.scale(this.cameraZoom, this.cameraZoom);
      ctx.translate(-camAnchorX, -camAnchorY);

      this.drawAmbientParticles(ctx, timeSec, warmthGlobal);

      if (state.act > 0) {
        this.drawFloor(ctx, warmthGlobal);

        if (state.act >= 2) {
          this.drawCelestialBeam(ctx, timeSec, state);
        }

        // Mano divina luminosa (detrás/sobre las partículas durante los Actos 2 y 3)
        if (state.act >= 2) {
          this.divineHand.draw(ctx, this.glows, timeSec);
        }

        // Personaje minimalista
        this.character.draw(ctx, timeSec);

        // Bloques físicos del Acto 1
        if (state.act === 1) {
          for (const b of this.chaosBlocks) {
            b.draw(ctx);
          }
        }

        if (state.act === 2 || state.act === 3) {
          this.drawLightMotes(ctx, timeSec);
        }
        if (state.act === 4) {
          this.drawFallingSparkles(ctx, timeSec);
        }

        this.drawStoryParticles(ctx, timeSec, state.act);
      }

      ctx.restore();
    }

    drawAmbientParticles(ctx, timeSec, warmthGlobal) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";

      for (const p of this.ambientParticles) {
        const twinkle = 0.65 + 0.35 * Math.sin(timeSec * 1.4 + p.phase);
        const a = p.alpha * twinkle;
        ctx.globalAlpha = a;

        const sprite =
          warmthGlobal > 0.55 ? this.glows.gold : this.glows.blue;
        const r = p.size * 4.2;
        ctx.drawImage(sprite, p.x - r, p.y - r, r * 2, r * 2);
      }

      ctx.restore();
    }

    drawFloor(ctx, warmthGlobal) {
      ctx.save();
      const grad = ctx.createLinearGradient(
        this.width * 0.08,
        this.floorY,
        this.width * 0.92,
        this.floorY
      );
      const col =
        warmthGlobal > 0.4
          ? `rgba(255, 209, 102, ${0.14 + warmthGlobal * 0.12})`
          : "rgba(108, 142, 173, 0.22)";

      grad.addColorStop(0, "rgba(6, 9, 20, 0)");
      grad.addColorStop(0.5, col);
      grad.addColorStop(1, "rgba(6, 9, 20, 0)");

      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(this.width * 0.08, this.floorY + 2);
      ctx.lineTo(this.width * 0.92, this.floorY + 2);
      ctx.stroke();
      ctx.restore();
    }

    drawCelestialBeam(ctx, timeSec, state) {
      let beamReveal = 1;
      let beamIntensity = 1;

      if (state.act === 2) {
        const p2 = clamp(
          (state.elapsed - state.t1End) / CONFIG.timings.act2Duration,
          0,
          1
        );
        beamReveal = easeOutCubic(clamp(p2 * 1.35, 0, 1));
        beamIntensity = easeInOutCubic(p2);
      } else if (state.act === 3) {
        const p3 = clamp(
          (state.elapsed - state.t2End) / CONFIG.timings.act3Duration,
          0,
          1
        );
        beamIntensity = lerp(1, 0.56, p3);
      } else {
        beamIntensity = 0.48 + 0.06 * Math.sin(timeSec * 1.3);
      }

      const topX = this.width * 0.5;
      const beamHeight = Math.max(10, this.floorY * 1.06 * beamReveal);
      const beamWidth = this.width * 0.68;

      ctx.save();
      ctx.globalCompositeOperation = "lighter";

      ctx.globalAlpha = 0.85 * beamIntensity;
      ctx.drawImage(
        this.glows.beam,
        topX - beamWidth * 0.5,
        0,
        beamWidth,
        beamHeight
      );

      ctx.globalAlpha = 0.55 * beamIntensity;
      ctx.drawImage(
        this.glows.beam,
        topX - beamWidth * 0.24,
        0,
        beamWidth * 0.48,
        beamHeight * 0.92
      );

      const topGlowR = this.width * 0.16;
      ctx.globalAlpha = 0.48 * beamIntensity;
      ctx.drawImage(
        this.glows.warm,
        topX - topGlowR,
        -topGlowR * 0.35,
        topGlowR * 2,
        topGlowR * 1.4
      );

      ctx.restore();
    }

    drawLightMotes(ctx, timeSec) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";

      for (const m of this.lightMotes) {
        const pulse = 0.65 + 0.35 * Math.sin(timeSec * 3.5 + m.phase);
        ctx.globalAlpha = m.alpha * pulse;
        const r = m.size * 3.8;
        ctx.drawImage(this.glows.warm, m.x - r, m.y - r, r * 2, r * 2);
      }

      ctx.restore();
    }

    drawFallingSparkles(ctx, timeSec) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";

      for (const s of this.fallingSparkles) {
        const twinkle = 0.55 + 0.45 * Math.sin(timeSec * 2.8 + s.phase);
        ctx.globalAlpha = s.alpha * twinkle;
        const r = s.size * 3.6;
        ctx.drawImage(this.glows.gold, s.x - r, s.y - r, r * 2, r * 2);
      }

      ctx.restore();
    }

    drawStoryParticles(ctx, timeSec, act) {
      if (this.storyParticles.length === 0) return;

      ctx.save();
      ctx.globalCompositeOperation = "lighter";

      // Estelas luminosas en el Acto 3
      if (act === 3) {
        ctx.lineCap = "round";
        for (const p of this.storyParticles) {
          if (p.history.length < 2) continue;
          ctx.strokeStyle = "rgba(255, 209, 102, 0.24)";
          ctx.lineWidth = p.size * 0.9;
          ctx.beginPath();
          ctx.moveTo(p.history[0].x, p.history[0].y);
          for (let i = 1; i < p.history.length; i++) {
            ctx.lineTo(p.history[i].x, p.history[i].y);
          }
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }
      }

      // Halo aditivo suave
      for (const p of this.storyParticles) {
        const shimmer =
          act === 4
            ? 0.8 + 0.2 * Math.sin(timeSec * 2.4 + p.phase + p.x * 0.015)
            : 0.78 + 0.22 * Math.sin(timeSec * 3.2 + p.phase);

        const sprite =
          p.warmth < 0.35
            ? this.glows.blue
            : p.warmth < 0.78
              ? this.glows.gold
              : this.glows.warm;

        const glowRadius = act === 4 ? p.size * 2.8 : p.size * 3.35;
        ctx.globalAlpha = (act === 4 ? 0.62 : 0.78) * shimmer;
        ctx.drawImage(
          sprite,
          p.x - glowRadius,
          p.y - glowRadius,
          glowRadius * 2,
          glowRadius * 2
        );
      }

      ctx.restore();

      // Núcleo nítido para máxima legibilidad de la frase
      ctx.save();
      for (const p of this.storyParticles) {
        const coreColor =
          p.warmth < 0.35
            ? lerpRgbString(
                PALETTE.ambientPale,
                PALETTE.goldSoft,
                p.warmth / 0.35
              )
            : lerpRgbString(
                PALETTE.goldAmber,
                PALETTE.warmWhite,
                (p.warmth - 0.35) / 0.65
              );

        const coreRadius = act === 4 ? p.size * 0.78 : p.size * 0.72;
        ctx.fillStyle = coreColor;
        ctx.beginPath();
        ctx.arc(p.x, p.y, coreRadius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    new SceneEngine();
  });
})();
