/* ==========================================================================
   Koło Fortuny — Interactive Wheel Engine, Conjuring FX & Controls
   ========================================================================== */

(() => {
  'use strict';

  // ------------------------------------------------------------------------
  // Constants & Initial State
  // ------------------------------------------------------------------------
  const STORAGE_KEY = 'kolo_fortuny_state_v2';
  const DEFAULT_DURATION = 5; // Default 5 seconds as requested
  const DEFAULT_OPTIONS = ['Opcja 1', 'Opcja 2', 'Opcja 3'];

  // Golden angle guarantees maximally distinct hues even for 100+ options
  const GOLDEN_ANGLE = 137.50776405;

  let colorSeed = 14;
  let options = []; // { id: string, text: string, color: string }
  let history = []; // { text: string, color: string, duration: number, time: string }
  let durationSec = DEFAULT_DURATION;
  let soundEnabled = true;

  // Wheel & Spin state
  let currentRotation = 0; // radians, clockwise
  let isSpinning = false;
  let spinRafId = null;
  let highlightedIndex = -1;
  let lastWinnerId = null;

  // Pointer physics state
  let pointerAngle = 0;
  let pointerVel = 0;
  let lastSliceUnderPointer = -1;
  let lastTickSoundMs = 0;

  // Audio context (lazy initialized on user gesture)
  let audioCtx = null;

  // ------------------------------------------------------------------------
  // DOM Elements
  // ------------------------------------------------------------------------
  const stageEl = document.getElementById('stage');
  const enchanterRigMount = document.getElementById('enchanter-rig-mount');
  const wheelCanvas = document.getElementById('wheel-canvas');
  const wheelCtx = wheelCanvas.getContext('2d');
  const wheelPointerEl = document.getElementById('wheel-pointer');
  const wheelHubBtn = document.getElementById('wheel-hub-btn');

  const magicCanvas = document.getElementById('magic-canvas');
  const magicCtx = magicCanvas.getContext('2d');
  const confettiCanvas = document.getElementById('confetti-canvas');
  const confettiCtx = confettiCanvas.getContext('2d');

  const spinBtn = document.getElementById('spin-btn');
  const spinBtnLabel = document.getElementById('spin-btn-label');
  const spinStatusText = document.getElementById('spin-status-text');

  const soundToggleBtn = document.getElementById('sound-toggle-btn');
  const soundIconOn = document.getElementById('sound-icon-on');
  const soundIconOff = document.getElementById('sound-icon-off');

  const tabOptionsBtn = document.getElementById('tab-options');
  const tabHistoryBtn = document.getElementById('tab-history');
  const paneOptions = document.getElementById('pane-options');
  const paneHistory = document.getElementById('pane-history');
  const optionsCountBadge = document.getElementById('options-count-badge');
  const historyCountBadge = document.getElementById('history-count-badge');

  const durationSlider = document.getElementById('duration-slider');
  const durationInput = document.getElementById('duration-input');
  const durationReadout = document.getElementById('duration-readout');
  const presetChips = Array.from(document.querySelectorAll('.preset-chip'));

  const addOptionForm = document.getElementById('add-option-form');
  const newOptionInput = document.getElementById('new-option-input');
  const optionsListEl = document.getElementById('options-list');
  const addEmptyRowBtn = document.getElementById('add-empty-row-btn');

  const bulkToggleBtn = document.getElementById('bulk-toggle-btn');
  const bulkDrawer = document.getElementById('bulk-drawer');
  const bulkTextarea = document.getElementById('bulk-textarea');
  const bulkAddConfirmBtn = document.getElementById('bulk-add-confirm');
  const shuffleBtn = document.getElementById('shuffle-btn');
  const recolorBtn = document.getElementById('recolor-btn');
  const clearBtn = document.getElementById('clear-btn');

  const historyListEl = document.getElementById('history-list');
  const clearHistoryBtn = document.getElementById('clear-history-btn');

  const winnerOverlay = document.getElementById('winner-overlay');
  const winnerNameEl = document.getElementById('winner-name');
  const winnerSubEl = document.getElementById('winner-sub');
  const winnerSpinAgainBtn = document.getElementById('winner-spin-again-btn');
  const winnerRemoveBtn = document.getElementById('winner-remove-btn');
  const winnerCloseBtn = document.getElementById('winner-close-btn');

  // ------------------------------------------------------------------------
  // Color Utilities (Distinct Golden-Angle Jewel Palette)
  // ------------------------------------------------------------------------
  function hslToHex(h, s, l) {
    const sNorm = s / 100;
    const lNorm = l / 100;
    const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = lNorm - c / 2;
    let r = 0;
    let g = 0;
    let b = 0;

    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];

    const toHex = (v) =>
      Math.round((v + m) * 255)
        .toString(16)
        .padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  function generateDistinctColor(index, seed = colorSeed) {
    const hue = (seed + index * GOLDEN_ANGLE) % 360;
    // Slight harmonic variation in saturation & lightness so neighbors stay extra distinct
    const satSteps = [68, 76, 62, 72, 65];
    const lightSteps = [44, 51, 38, 48, 41];
    const sat = satSteps[index % satSteps.length];
    const light = lightSteps[index % lightSteps.length];
    return hslToHex(hue, sat, light);
  }

  function getContrastTextColor(hex) {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.substring(0, 2), 16) / 255;
    const g = parseInt(clean.substring(2, 4), 16) / 255;
    const b = parseInt(clean.substring(4, 6), 16) / 255;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return lum > 0.58 ? '#15120d' : '#faf7f0';
  }

  function makeId() {
    return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  // ------------------------------------------------------------------------
  // Persistence (localStorage)
  // ------------------------------------------------------------------------
  function saveState() {
    try {
      const payload = {
        options,
        durationSec,
        soundEnabled,
        colorSeed,
        history: history.slice(0, 40),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.options) && parsed.options.length > 0) {
          options = parsed.options.map((o, idx) => ({
            id: o.id || makeId(),
            text: typeof o.text === 'string' ? o.text : String(o),
            color:
              typeof o.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.color)
                ? o.color
                : generateDistinctColor(idx),
          }));
        }
        if (typeof parsed.durationSec === 'number' && parsed.durationSec >= 1 && parsed.durationSec <= 120) {
          durationSec = parsed.durationSec;
        }
        if (typeof parsed.soundEnabled === 'boolean') {
          soundEnabled = parsed.soundEnabled;
        }
        if (typeof parsed.colorSeed === 'number') {
          colorSeed = parsed.colorSeed;
        }
        if (Array.isArray(parsed.history)) {
          history = parsed.history;
        }
      }
    } catch {
      // Fall back to defaults
    }

    if (options.length === 0) {
      options = DEFAULT_OPTIONS.map((text, idx) => ({
        id: makeId(),
        text,
        color: generateDistinctColor(idx),
      }));
    }
  }

  // ------------------------------------------------------------------------
  // Audio Engine (Custom assets/win.mp3 + Web Audio Clicks & Fallback Chime)
  // ------------------------------------------------------------------------
  const WIN_AUDIO_SRC = 'assets/win.mp3';
  const winAudio = new Audio(WIN_AUDIO_SRC);
  winAudio.preload = 'auto';
  let winAudioFailed = false;
  let winAudioUnlocked = false;
  winAudio.addEventListener('error', () => {
    winAudioFailed = true;
  });

  function unlockWinAudio() {
    if (!soundEnabled || winAudioFailed || winAudioUnlocked) return;
    try {
      winAudio.muted = true;
      const playPromise = winAudio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            winAudio.pause();
            winAudio.currentTime = 0;
            winAudio.muted = false;
            winAudioUnlocked = true;
          })
          .catch(() => {
            winAudio.muted = false;
          });
      } else {
        winAudio.muted = false;
      }
    } catch {
      winAudio.muted = false;
    }
  }

  function stopWinSound() {
    try {
      if (!winAudio.paused) {
        winAudio.pause();
      }
      winAudio.currentTime = 0;
    } catch {
      // Ignore if media not loaded
    }
  }

  function ensureAudio() {
    if (!soundEnabled) return null;
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTickSound(speedRatio = 0.5) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = performance.now();
    if (now - lastTickSoundMs < 28) return;
    lastTickSoundMs = now;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = 'triangle';
    const baseFreq = 540 + Math.min(1, speedRatio) * 340;
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.032);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, t);
    filter.Q.value = 1.4;

    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.036);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(t);
    osc.stop(t + 0.04);
  }

  function playFallbackWinChime() {
    const ctx = ensureAudio();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [293.66, 369.99, 440.0, 554.37, 659.25, 880.0];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + 1.15);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 1.2);
    });
  }

  function playWinChime() {
    if (!soundEnabled) return;
    if (!winAudioFailed) {
      try {
        winAudio.muted = false;
        winAudio.currentTime = 0;
        const playPromise = winAudio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            playFallbackWinChime();
          });
        }
        return;
      } catch {
        // Fall through to synthesized chime
      }
    }
    playFallbackWinChime();
  }

  // ------------------------------------------------------------------------
  // Active Options Helper
  // ------------------------------------------------------------------------
  function getActiveOptions() {
    return options.filter((o) => o.text.trim().length > 0);
  }

  // Returns index in activeOptions directly beneath the 12-o'clock pointer
  function getSliceIndexAtPointer(rotRad, count) {
    if (count <= 0) return -1;
    const twoPi = Math.PI * 2;
    const sliceAngle = twoPi / count;
    const rel = ((-Math.PI / 2 - rotRad) % twoPi + twoPi) % twoPi;
    return Math.floor(rel / sliceAngle) % count;
  }

  // ------------------------------------------------------------------------
  // High-DPI Static Wheel Renderer + Zero-Copy GPU CSS Transform Rotation
  // ------------------------------------------------------------------------
  function resizeWheelCanvas() {
    const rect = wheelCanvas.parentElement.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = Math.round(rect.width * dpr);
    if (wheelCanvas.width !== size || wheelCanvas.height !== size) {
      wheelCanvas.width = size;
      wheelCanvas.height = size;
    }
    drawWheel();
  }

  function truncateLabel(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let trimmed = text;
    while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
      trimmed = trimmed.slice(0, -1);
    }
    return `${trimmed}…`;
  }

  function applyWheelRotation() {
    wheelCanvas.style.transform = `rotate(${currentRotation.toFixed(5)}rad)`;
  }

  function drawWheel() {
    const size = wheelCanvas.width;
    if (!size) return;

    const ctx = wheelCtx;
    const cx = size / 2;
    const cy = size / 2;
    const outerR = size * 0.492;
    const bezelWidth = size * 0.032;
    const wheelR = outerR - bezelWidth;

    ctx.clearRect(0, 0, size, size);

    // 1. Metallic Antique Brass Outer Bezel
    const bezelGrad = ctx.createLinearGradient(0, 0, size, size);
    bezelGrad.addColorStop(0, '#f4d98d');
    bezelGrad.addColorStop(0.28, '#b98625');
    bezelGrad.addColorStop(0.55, '#594012');
    bezelGrad.addColorStop(0.82, '#d8a841');
    bezelGrad.addColorStop(1, '#785515');

    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fillStyle = bezelGrad;
    ctx.fill();

    // Inner dark recess ring inside bezel
    ctx.beginPath();
    ctx.arc(cx, cy, wheelR + size * 0.004, 0, Math.PI * 2);
    ctx.fillStyle = '#0e0f14';
    ctx.fill();

    const active = getActiveOptions();
    const count = active.length;

    if (count === 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, wheelR, 0, Math.PI * 2);
      ctx.fillStyle = '#151821';
      ctx.fill();

      ctx.fillStyle = 'rgba(245, 241, 232, 0.55)';
      ctx.font = `600 ${Math.round(size * 0.036)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Dodaj opcje po prawej', cx, cy - size * 0.14);
      applyWheelRotation();
      return;
    }

    const sliceAngle = (Math.PI * 2) / count;
    const sharedSheen = ctx.createRadialGradient(cx, cy, wheelR * 0.12, cx, cy, wheelR);
    sharedSheen.addColorStop(0, 'rgba(0, 0, 0, 0.28)');
    sharedSheen.addColorStop(0.55, 'rgba(255, 255, 255, 0.04)');
    sharedSheen.addColorStop(1, 'rgba(0, 0, 0, 0.22)');

    // 2. Draw Slices at rotation = 0 (rotated purely on GPU via CSS transform)
    for (let i = 0; i < count; i++) {
      const opt = active[i];
      const start = i * sliceAngle;
      const end = start + sliceAngle;
      const mid = start + sliceAngle / 2;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, wheelR, start, end);
      ctx.closePath();

      ctx.fillStyle = opt.color;
      ctx.fill();

      ctx.fillStyle = sharedSheen;
      ctx.fill();

      if (highlightedIndex >= 0 && highlightedIndex !== i) {
        ctx.fillStyle = 'rgba(8, 9, 13, 0.44)';
        ctx.fill();
      } else if (highlightedIndex === i) {
        ctx.fillStyle = 'rgba(255, 240, 185, 0.22)';
        ctx.fill();
      }

      ctx.strokeStyle = count > 45 ? 'rgba(9, 10, 13, 0.45)' : 'rgba(9, 10, 13, 0.65)';
      ctx.lineWidth = count > 60 ? Math.max(1, size * 0.0014) : Math.max(1.5, size * 0.0028);
      ctx.stroke();

      if (highlightedIndex === i) {
        ctx.strokeStyle = '#f8e19d';
        ctx.lineWidth = Math.max(2.5, size * 0.006);
        ctx.stroke();
      }

      if (count <= 140) {
        ctx.translate(cx, cy);
        ctx.rotate(mid);

        const arcThicknessAtMid = sliceAngle * (wheelR * 0.68);
        const maxFont = size * (count <= 8 ? 0.044 : count <= 16 ? 0.036 : count <= 32 ? 0.027 : 0.021);
        const fontSize = Math.max(
          size * 0.011,
          Math.min(maxFont, arcThicknessAtMid * 0.56)
        );

        ctx.font = `700 ${fontSize}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';

        const textColor = getContrastTextColor(opt.color);
        const labelRadius = wheelR * 0.91;
        const hubClearance = wheelR * 0.25;
        const maxLabelW = labelRadius - hubClearance;
        const label = truncateLabel(ctx, opt.text.trim(), maxLabelW);

        if (textColor === '#faf7f0') {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
          ctx.shadowBlur = Math.max(2, size * 0.006);
        }
        ctx.fillStyle = textColor;
        ctx.fillText(label, labelRadius, 0);
      }

      ctx.restore();
    }

    // 3. Inner Subtle Shadow Ring around Hub
    const centerShadow = ctx.createRadialGradient(
      cx,
      cy,
      wheelR * 0.14,
      cx,
      cy,
      wheelR * 0.34
    );
    centerShadow.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
    centerShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.beginPath();
    ctx.arc(cx, cy, wheelR * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = centerShadow;
    ctx.fill();

    // 4. Decorative Brass Rivets / Pegs along Bezel
    const pegCount = count <= 48 ? count : 48;
    const pegRingR = wheelR + bezelWidth * 0.5;
    const pegR = Math.max(2, size * 0.0065);
    const pegStep = (Math.PI * 2) / pegCount;

    ctx.fillStyle = '#fff1c1';
    ctx.strokeStyle = '#3b290a';
    ctx.lineWidth = Math.max(1, size * 0.0018);

    for (let p = 0; p < pegCount; p++) {
      const a = p * pegStep;
      const px = cx + Math.cos(a) * pegRingR;
      const py = cy + Math.sin(a) * pegRingR;

      ctx.beginPath();
      ctx.arc(px, py, pegR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    applyWheelRotation();
  }

  function renderWheelRotated() {
    applyWheelRotation();
  }

  // ------------------------------------------------------------------------
  // Spin Animation & Pointer Deflection Physics (Unified Single RAF)
  // ------------------------------------------------------------------------
  let activeSpin = null;
  let lastPointerRendered = 0;
  let lastStatusLabel = '';

  function easeOutQuinticSuspense(t) {
    return 1 - Math.pow(1 - t, 4.6);
  }

  function updatePointerPhysics() {
    if (pointerAngle === 0 && pointerVel === 0) return;

    const stiffness = 0.24;
    const damping = 0.72;
    const force = -pointerAngle * stiffness;
    pointerVel = (pointerVel + force) * damping;
    pointerAngle += pointerVel;

    if (Math.abs(pointerAngle) < 0.08 && Math.abs(pointerVel) < 0.08) {
      pointerAngle = 0;
      pointerVel = 0;
    }

    const rounded = Math.round(pointerAngle * 10) / 10;
    if (rounded !== lastPointerRendered) {
      lastPointerRendered = rounded;
      wheelPointerEl.style.transform = `translate3d(-50%, 0, 0) rotate(${rounded}deg)`;
    }
  }

  function startSpin() {
    if (isSpinning) return;

    const active = getActiveOptions();
    if (active.length < 2) {
      spinStatusText.textContent = 'Dodaj co najmniej 2 opcje, aby zakręcić kołem.';
      newOptionInput.focus();
      return;
    }

    ensureAudio();
    stopWinSound();
    unlockWinAudio();
    closeWinnerOverlay();

    isSpinning = true;
    if (highlightedIndex !== -1) {
      highlightedIndex = -1;
      drawWheel();
    }
    stageEl.classList.remove('is-winner');
    stageEl.classList.add('is-spinning');
    spinBtn.disabled = true;
    wheelHubBtn.disabled = true;
    spinBtnLabel.textContent = 'Losowanie...';
    wheelHubBtn.textContent = '...';
    lastStatusLabel = '';

    // Choose truly uniform random winning slice & safe interior landing offset
    const count = active.length;
    const twoPi = Math.PI * 2;
    const sliceAngle = twoPi / count;
    const targetSliceIdx = Math.floor(Math.random() * count);
    const innerOffset = (0.1 + Math.random() * 0.8) * sliceAngle;

    const desiredRel = targetSliceIdx * sliceAngle + innerOffset;
    const desiredMod = ((-Math.PI / 2 - desiredRel) % twoPi + twoPi) % twoPi;
    const currentMod = ((currentRotation % twoPi) + twoPi) % twoPi;
    const deltaToTarget = (desiredMod - currentMod + twoPi) % twoPi;

    const fullTurns = Math.max(4, Math.round(durationSec * 1.45) + Math.floor(Math.random() * 2));
    const totalDelta = fullTurns * twoPi + deltaToTarget;

    lastSliceUnderPointer = getSliceIndexAtPointer(currentRotation, count);
    activeSpin = {
      active,
      count,
      startRotation: currentRotation,
      totalDelta,
      durationMs: Math.max(1000, durationSec * 1000),
      startTime: performance.now(),
    };
  }

  function stepSpinFrame(now) {
    if (!activeSpin) return;
    const { active, count, startRotation, totalDelta, durationMs, startTime } = activeSpin;

    const elapsed = now - startTime;
    const t = Math.min(1, elapsed / durationMs);
    const eased = easeOutQuinticSuspense(t);

    const prevRot = currentRotation;
    currentRotation = startRotation + totalDelta * eased;
    const angularSpeed = Math.abs(currentRotation - prevRot);
    rigState.spinSpeed = angularSpeed;

    // Throttle DOM text updates to only when the 0.1s readout actually changes
    const remainingText = ((Math.max(0, durationMs - elapsed)) / 1000).toFixed(1);
    if (remainingText !== lastStatusLabel) {
      lastStatusLabel = remainingText;
      spinStatusText.textContent = `Losowanie... ${remainingText} s`;
    }

    // Check slice boundary crossing for pointer flick + audio click + character micro-impulse
    const currentIdx = getSliceIndexAtPointer(currentRotation, count);
    if (currentIdx !== lastSliceUnderPointer) {
      lastSliceUnderPointer = currentIdx;
      const kick = -Math.min(30, 14 + angularSpeed * 55);
      pointerAngle = Math.min(pointerAngle, kick);
      pointerVel = -3.2;
      triggerRigTick(angularSpeed);
      playTickSound(angularSpeed * 6);
    }

    updatePointerPhysics();
    renderWheelRotated();

    if (t >= 1) {
      activeSpin = null;
      finishSpin(active);
    }
  }

  function finishSpin(active) {
    isSpinning = false;
    spinRafId = null;
    rigState.spinSpeed = 0;

    pointerAngle = 0;
    pointerVel = 0;
    lastPointerRendered = 0;
    wheelPointerEl.style.transform = 'translate3d(-50%, 0, 0) rotate(0deg)';

    const winIdx = getSliceIndexAtPointer(currentRotation, active.length);
    const winner = active[winIdx];
    highlightedIndex = winIdx;
    lastWinnerId = winner ? winner.id : null;

    stageEl.classList.remove('is-spinning');
    stageEl.classList.add('is-winner');
    spinBtn.disabled = false;
    wheelHubBtn.disabled = false;
    spinBtnLabel.textContent = 'Zakręć kołem';
    wheelHubBtn.textContent = 'Zakręć';

    drawWheel();
    renderOptionsList();

    if (winner) {
      spinStatusText.textContent = `Wygrana opcja: ${winner.text}`;
      recordHistory(winner);
      triggerRigWin();
      playWinChime();
      launchConfetti(winner.color);

      setTimeout(() => {
        openWinnerOverlay(winner);
      }, 420);
    }
  }

  // ------------------------------------------------------------------------
  // Winner Overlay & History
  // ------------------------------------------------------------------------
  function openWinnerOverlay(winner) {
    winnerNameEl.textContent = winner.text;
    winnerSubEl.textContent = `Wylosowano po ${durationSec} s • ${getActiveOptions().length} opcji na kole`;
    winnerRemoveBtn.style.display = getActiveOptions().length > 1 ? 'inline-flex' : 'none';
    winnerOverlay.classList.add('is-open');
  }

  function closeWinnerOverlay() {
    winnerOverlay.classList.remove('is-open');
  }

  function recordHistory(winner) {
    const now = new Date();
    const timeStr = now.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    history.unshift({
      text: winner.text,
      color: winner.color,
      duration: durationSec,
      time: timeStr,
    });
    if (history.length > 50) history.length = 50;
    saveState();
    renderHistory();
  }

  function renderHistory() {
    historyCountBadge.textContent = String(history.length);
    if (history.length === 0) {
      historyListEl.innerHTML = '<div class="empty-state">Brak wylosowanych opcji w tej sesji. Zakręć kołem!</div>';
      return;
    }

    historyListEl.innerHTML = '';
    history.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'history-item';

      const dot = document.createElement('span');
      dot.className = 'history-dot';
      dot.style.backgroundColor = item.color;

      const text = document.createElement('span');
      text.className = 'history-text';
      text.textContent = item.text;
      text.title = item.text;

      const meta = document.createElement('span');
      meta.className = 'history-meta';
      meta.textContent = `${item.time} • ${item.duration}s`;

      row.append(dot, text, meta);
      historyListEl.appendChild(row);
    });
  }

  // ------------------------------------------------------------------------
  // Options Management (Add, Inline Edit, Recolor, Bulk Paste, Remove)
  // ------------------------------------------------------------------------
  function nextUniqueColor() {
    // Pick next golden-angle index that isn't identical to the last item
    return generateDistinctColor(options.length, colorSeed);
  }

  function addOption(text, focusNewRow = false) {
    const item = {
      id: makeId(),
      text,
      color: nextUniqueColor(),
    };
    options.push(item);
    highlightedIndex = -1;
    stageEl.classList.remove('is-winner');
    saveState();
    renderOptionsList(focusNewRow ? item.id : null);
    drawWheel();
  }

  function removeOptionById(id) {
    options = options.filter((o) => o.id !== id);
    highlightedIndex = -1;
    stageEl.classList.remove('is-winner');
    saveState();
    renderOptionsList();
    drawWheel();
  }

  function recolorAllOptions() {
    colorSeed = (colorSeed + 37 + Math.floor(Math.random() * 60)) % 360;
    options.forEach((opt, idx) => {
      opt.color = generateDistinctColor(idx, colorSeed);
    });
    saveState();
    renderOptionsList();
    drawWheel();
  }

  function shuffleOptions() {
    for (let i = options.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [options[i], options[j]] = [options[j], options[i]];
    }
    highlightedIndex = -1;
    saveState();
    renderOptionsList();
    drawWheel();
  }

  function renderOptionsList(focusId = null) {
    const activeCount = getActiveOptions().length;
    optionsCountBadge.textContent = String(activeCount);

    optionsListEl.innerHTML = '';

    if (options.length === 0) {
      optionsListEl.innerHTML =
        '<div class="empty-state">Koło jest puste. Wpisz pierwszą opcję powyżej i kliknij <strong>+</strong>.</div>';
      return;
    }

    const fragment = document.createDocumentFragment();

    options.forEach((opt, idx) => {
      const row = document.createElement('div');
      row.className = 'option-row';
      if (lastWinnerId && opt.id === lastWinnerId && highlightedIndex >= 0) {
        row.classList.add('is-highlighted');
      }

      const num = document.createElement('span');
      num.className = 'option-index';
      num.textContent = String(idx + 1);

      const swatchWrap = document.createElement('label');
      swatchWrap.className = 'color-swatch-wrap';
      swatchWrap.title = 'Zmień kolor opcji';

      const swatchDot = document.createElement('span');
      swatchDot.className = 'color-swatch';
      swatchDot.style.backgroundColor = opt.color;

      const colorPicker = document.createElement('input');
      colorPicker.type = 'color';
      colorPicker.className = 'color-input-hidden';
      colorPicker.value = opt.color;
      colorPicker.setAttribute('aria-label', `Kolor opcji ${opt.text || idx + 1}`);
      colorPicker.addEventListener('input', (e) => {
        opt.color = e.target.value;
        swatchDot.style.backgroundColor = opt.color;
        drawWheel();
      });
      colorPicker.addEventListener('change', saveState);

      swatchWrap.append(swatchDot, colorPicker);

      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'option-edit-input';
      input.value = opt.text;
      input.maxLength = 80;
      input.placeholder = `Opcja ${idx + 1}...`;
      input.dataset.optId = opt.id;
      input.setAttribute('aria-label', `Edytuj opcję ${idx + 1}`);

      input.addEventListener('input', (e) => {
        opt.text = e.target.value;
        optionsCountBadge.textContent = String(getActiveOptions().length);
        highlightedIndex = -1;
        drawWheel();
        saveState();
      });

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          addOption('', true);
        }
      });

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'option-remove-btn';
      removeBtn.innerHTML = '&times;';
      removeBtn.title = 'Usuń opcję';
      removeBtn.setAttribute('aria-label', `Usuń opcję ${opt.text || idx + 1}`);
      removeBtn.addEventListener('click', () => removeOptionById(opt.id));

      row.append(num, swatchWrap, input, removeBtn);
      fragment.appendChild(row);
    });

    optionsListEl.appendChild(fragment);

    if (focusId) {
      const targetInput = optionsListEl.querySelector(`input[data-opt-id="${focusId}"]`);
      if (targetInput) {
        targetInput.focus();
        targetInput.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }

  // ------------------------------------------------------------------------
  // Duration Synchronization (Default 5s)
  // ------------------------------------------------------------------------
  function setDuration(seconds) {
    const clamped = Math.max(1, Math.min(120, Math.round(Number(seconds) || DEFAULT_DURATION)));
    durationSec = clamped;
    durationReadout.textContent = `${clamped} s`;
    durationSlider.value = String(Math.min(60, clamped));
    durationInput.value = String(clamped);

    presetChips.forEach((chip) => {
      const val = Number(chip.dataset.duration);
      chip.classList.toggle('is-active', val === clamped);
    });
    saveState();
  }

  // ------------------------------------------------------------------------
  // Interactive 60fps Vector Puppet Rig Controller
  // ------------------------------------------------------------------------
  const rigEls = {
    svg: null,
    torso: null,
    head: null,
    handLeft: null,
    handRight: null,
    pupilLeft: null,
    pupilRight: null,
    irisGlows: [],
    energy: null,
  };

  const rigState = {
    mouseNormX: 0,
    mouseNormY: 0,
    lookX: 0,
    lookY: 0,
    hovering: false,
    hoverBlend: 0,
    spinBlend: 0,
    spinSpeed: 0,
    spinPhase: 0,
    tickImpulse: 0,
    winCelebration: 0,
    leftHandOffsetX: 0,
    leftHandOffsetY: 0,
    rightHandOffsetX: 0,
    rightHandOffsetY: 0,
    lastGlowOpacity: -1,
    lastEnergyOpacity: -1,
    lastFrameMs: performance.now(),
  };

  let blinkTimeoutId = null;

  function mountCharacterRig() {
    if (!enchanterRigMount) return;
    if (window.CWELLORD_VECTOR_SVG && !enchanterRigMount.querySelector('#enchanter-svg')) {
      enchanterRigMount.innerHTML = window.CWELLORD_VECTOR_SVG;
    }
    const svg = enchanterRigMount.querySelector('#enchanter-svg');
    if (!svg) return;

    rigEls.svg = svg;
    rigEls.torso = svg.querySelector('#rig-torso');
    rigEls.head = svg.querySelector('#rig-head');
    rigEls.handLeft = svg.querySelector('#rig-hand-left');
    rigEls.handRight = svg.querySelector('#rig-hand-right');
    rigEls.pupilLeft = svg.querySelector('#rig-pupil-left');
    rigEls.pupilRight = svg.querySelector('#rig-pupil-right');
    rigEls.irisGlows = Array.from(svg.querySelectorAll('.eye-iris-glow'));
    rigEls.energy = svg.querySelector('#rig-energy');

    scheduleNextBlink();
  }

  function triggerBlink(doubleBlink = false) {
    if (!rigEls.svg) return;
    rigEls.svg.classList.add('is-blinking');
    setTimeout(() => {
      if (rigEls.svg) rigEls.svg.classList.remove('is-blinking');
      if (doubleBlink) {
        setTimeout(() => {
          if (rigEls.svg) rigEls.svg.classList.add('is-blinking');
          setTimeout(() => {
            if (rigEls.svg) rigEls.svg.classList.remove('is-blinking');
          }, 105);
        }, 145);
      }
    }, 120);
  }

  function scheduleNextBlink() {
    if (blinkTimeoutId) clearTimeout(blinkTimeoutId);
    const delay = 2600 + Math.random() * 3800;
    blinkTimeoutId = setTimeout(() => {
      // Blink less frequently during intense spin focus
      if (!isSpinning || Math.random() < 0.35) {
        triggerBlink(Math.random() < 0.16);
      }
      scheduleNextBlink();
    }, delay);
  }

  function triggerRigTick(angularSpeed) {
    const boost = Math.min(1, 0.35 + angularSpeed * 2.4);
    rigState.tickImpulse = Math.min(1.25, rigState.tickImpulse + boost * 0.55);
  }

  function triggerRigWin() {
    rigState.winCelebration = 1.0;
    triggerBlink(true);
  }

  function updateCharacterRig(now) {
    if (!rigEls.svg) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - rigState.lastFrameMs) / 1000));
    rigState.lastFrameMs = now;
    const t = now * 0.001;

    // Smooth state blending
    const targetSpin = isSpinning ? 1 : 0;
    const targetHover = !isSpinning && rigState.hovering ? 1 : 0;
    rigState.spinBlend += (targetSpin - rigState.spinBlend) * Math.min(1, dt * 6.5);
    rigState.hoverBlend += (targetHover - rigState.hoverBlend) * Math.min(1, dt * 6.0);
    rigState.tickImpulse *= Math.pow(0.025, dt);
    if (rigState.winCelebration > 0) {
      rigState.winCelebration = Math.max(0, rigState.winCelebration - dt * 0.58);
    }

    // Advance hand phase proportional to live wheel speed
    const speedFactor = isSpinning ? 2.6 + Math.min(8.5, rigState.spinSpeed * 22) : 1.0;
    rigState.spinPhase += dt * speedFactor;

    const sb = rigState.spinBlend;
    const hb = rigState.hoverBlend;
    const winEase = Math.sin(rigState.winCelebration * Math.PI);
    const tick = rigState.tickImpulse;
    const sx = cachedMetrics.scaleX;
    const sy = cachedMetrics.scaleY;

    // 1. Torso subtle breathing + anticipation lean
    const breathY = Math.sin(t * 1.45) * 2.2;
    const breathScaleY = 1 + Math.sin(t * 1.45) * 0.007;
    const torsoY = (breathY + sb * 3.5 - winEase * 5.5 + tick * 1.6) * sy;
    if (rigEls.torso) {
      rigEls.torso.style.transform = `translate3d(0px, ${torsoY.toFixed(2)}px, 0) scaleY(${breathScaleY.toFixed(4)})`;
    }

    // 2. Smooth gaze target (follows cursor in idle, locks onto wheel/pointer during hover & spin)
    const desiredLookX = (1 - sb) * (1 - hb * 0.8) * rigState.mouseNormX + sb * Math.sin(t * 5.5) * 0.28;
    const desiredLookY = (1 - sb) * (1 - hb * 0.7) * rigState.mouseNormY + (sb * 0.92 + hb * 0.65) - winEase * 0.35;
    rigState.lookX += (desiredLookX - rigState.lookX) * Math.min(1, dt * 9);
    rigState.lookY += (desiredLookY - rigState.lookY) * Math.min(1, dt * 9);

    // 3. Head tilt, lean, tick pulse & win nod
    const idleHeadRot = Math.sin(t * 0.72) * 1.15 + rigState.lookX * 2.8;
    const spinHeadRot = Math.sin(rigState.spinPhase * 0.6) * 2.4;
    const headRot = idleHeadRot * (1 - sb) + spinHeadRot * sb + winEase * Math.sin(t * 8) * 1.8;
    const headX = rigState.lookX * 3.2 * (1 - sb) * sx;
    const headY = (breathY * 1.15 + sb * 5.5 + hb * 2.5 + tick * 2.8 - winEase * 7.5) * sy;
    if (rigEls.head) {
      rigEls.head.style.transform = `translate3d(${headX.toFixed(2)}px, ${headY.toFixed(2)}px, 0) rotate(${headRot.toFixed(2)}deg)`;
    }

    // 4. Independent Left & Right Clawed Hands
    const idleLX = Math.cos(t * 0.95) * 3.2;
    const idleLY = Math.sin(t * 1.25) * 4.8;
    const idleLRot = Math.sin(t * 1.1) * 2.2;

    const idleRX = Math.cos(t * 0.88 + 1.8) * 3.2;
    const idleRY = Math.sin(t * 1.18 + 1.4) * 4.8;
    const idleRRot = Math.sin(t * 1.05 + 2.1) * 2.2;

    const amp = 0.55 + Math.min(0.65, rigState.spinSpeed * 2.4);
    const spinLX = Math.cos(rigState.spinPhase) * 9.5 * amp;
    const spinLY = Math.sin(rigState.spinPhase) * 11.5 * amp - 6.5 - tick * 3.4;
    const spinLRot = Math.sin(rigState.spinPhase - 0.5) * 6.2 * amp - 2.2;

    const spinRX = -Math.cos(rigState.spinPhase + 0.7) * 9.5 * amp;
    const spinRY = Math.sin(rigState.spinPhase + 0.7) * 11.5 * amp - 6.5 - tick * 3.4;
    const spinRRot = -Math.sin(rigState.spinPhase + 0.2) * 6.2 * amp + 2.2;

    const lhX = idleLX * (1 - sb) + spinLX * sb - hb * 3.5 - winEase * 10;
    const lhY = idleLY * (1 - sb) + spinLY * sb - hb * 6.5 - winEase * 15;
    const lhRot = idleLRot * (1 - sb) + spinLRot * sb - hb * 2.8 - winEase * 7.5;

    const rhX = idleRX * (1 - sb) + spinRX * sb + hb * 3.5 + winEase * 10;
    const rhY = idleRY * (1 - sb) + spinRY * sb - hb * 6.5 - winEase * 15;
    const rhRot = idleRRot * (1 - sb) + spinRRot * sb + hb * 2.8 + winEase * 7.5;

    rigState.leftHandOffsetX = lhX;
    rigState.leftHandOffsetY = lhY;
    rigState.rightHandOffsetX = rhX;
    rigState.rightHandOffsetY = rhY;

    if (rigEls.handLeft) {
      rigEls.handLeft.style.transform = `translate3d(${(lhX * sx).toFixed(2)}px, ${(lhY * sy).toFixed(2)}px, 0) rotate(${lhRot.toFixed(2)}deg)`;
    }
    if (rigEls.handRight) {
      rigEls.handRight.style.transform = `translate3d(${(rhX * sx).toFixed(2)}px, ${(rhY * sy).toFixed(2)}px, 0) rotate(${rhRot.toFixed(2)}deg)`;
    }

    // 5. Live Pupil Tracking & Golden Iris Gleam (inside ultra-light 10-path #rig-eyes SVG)
    const pupilX = Math.max(-4.8, Math.min(4.8, rigState.lookX * 4.8));
    const pupilY = Math.max(-3.0, Math.min(3.8, rigState.lookY * 3.4));
    const pupilTransform = `translate3d(${pupilX.toFixed(2)}px, ${pupilY.toFixed(2)}px, 0)`;
    if (rigEls.pupilLeft) rigEls.pupilLeft.style.transform = pupilTransform;
    if (rigEls.pupilRight) rigEls.pupilRight.style.transform = pupilTransform;

    const glowPulse = 0.72 + 0.28 * Math.sin(t * 7.5);
    const glowOpacity = Math.round(Math.min(1, hb * 0.32 + sb * 0.85 * glowPulse + winEase * 1.0) * 100) / 100;
    if (glowOpacity !== rigState.lastGlowOpacity) {
      rigState.lastGlowOpacity = glowOpacity;
      for (let i = 0; i < rigEls.irisGlows.length; i++) {
        rigEls.irisGlows[i].style.opacity = String(glowOpacity);
      }
    }

    // 6. Crisp Vector Fingertip Energy Arcs (zero-filter double stroke)
    if (rigEls.energy) {
      const energyOp = Math.round(Math.min(0.95, sb * (0.45 + 0.45 * amp) + winEase * 0.85) * 100) / 100;
      if (energyOp !== rigState.lastEnergyOpacity) {
        rigState.lastEnergyOpacity = energyOp;
        rigEls.energy.style.opacity = String(energyOp);
      }
    }
  }

  // ------------------------------------------------------------------------
  // Zero-Layout-Thrash Cached Stage Metrics & Pre-rendered Particle Sprites
  // ------------------------------------------------------------------------
  const cachedMetrics = {
    stageW: 600,
    stageH: 760,
    rigLeftInStage: 0,
    rigTopInStage: 0,
    rigPageCX: 300,
    rigPageCY: 200,
    scaleX: 0.65,
    scaleY: 0.65,
    wheelCenterX: 300,
    wheelCenterY: 460,
    wheelRadius: 200,
  };

  function updateStageMetrics() {
    const stageRect = stageEl.getBoundingClientRect();
    const rigRect = enchanterRigMount.getBoundingClientRect();
    const wheelRect = wheelCanvas.parentElement.getBoundingClientRect();
    if (!stageRect.width) return;

    cachedMetrics.stageW = stageRect.width;
    cachedMetrics.stageH = stageRect.height + 16;
    cachedMetrics.rigLeftInStage = rigRect.left - stageRect.left;
    cachedMetrics.rigTopInStage = rigRect.top - stageRect.top;
    cachedMetrics.rigPageCX = rigRect.left + rigRect.width * 0.5;
    cachedMetrics.rigPageCY = rigRect.top + rigRect.height * 0.36;
    cachedMetrics.scaleX = rigRect.width ? rigRect.width / 900 : 1;
    cachedMetrics.scaleY = rigRect.height ? rigRect.height / 570 : 1;
    cachedMetrics.wheelCenterX = wheelRect.left - stageRect.left + wheelRect.width / 2;
    cachedMetrics.wheelCenterY = wheelRect.top - stageRect.top + wheelRect.height / 2 + 16;
    cachedMetrics.wheelRadius = wheelRect.width / 2;
  }

  // Pre-render glowing golden spark sprite & fingertip halo ONCE (eliminates 130x shadowBlur/frame!)
  const moteSprite = document.createElement('canvas');
  moteSprite.width = 32;
  moteSprite.height = 32;
  (() => {
    const c = moteSprite.getContext('2d');
    const g = c.createRadialGradient(16, 16, 1, 16, 16, 15);
    g.addColorStop(0, 'rgba(255, 248, 220, 1)');
    g.addColorStop(0.28, 'rgba(246, 214, 128, 0.85)');
    g.addColorStop(0.62, 'rgba(218, 166, 56, 0.26)');
    g.addColorStop(1, 'rgba(218, 166, 56, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 32, 32);
  })();

  const haloSprite = document.createElement('canvas');
  haloSprite.width = 144;
  haloSprite.height = 144;
  (() => {
    const c = haloSprite.getContext('2d');
    const g = c.createRadialGradient(72, 72, 2, 72, 72, 72);
    g.addColorStop(0, 'rgba(246, 214, 128, 0.22)');
    g.addColorStop(0.55, 'rgba(212, 161, 53, 0.08)');
    g.addColorStop(1, 'rgba(212, 161, 53, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 144, 144);
  })();

  const magicParticles = [];

  function resizeMagicCanvas() {
    updateStageMetrics();
    const w = Math.round(cachedMetrics.stageW);
    const h = Math.round(cachedMetrics.stageH);
    if (!w || !h) return;
    // Soft glowing particles look identical at 1x DPR with 4x less fill cost
    if (magicCanvas.width !== w || magicCanvas.height !== h) {
      magicCanvas.width = w;
      magicCanvas.height = h;
    }
  }

  function spawnMagicMote(lhX, lhY, rhX, rhY, intense) {
    const fromHand = intense ? Math.random() < 0.72 : Math.random() < 0.45;
    if (fromHand) {
      const useLeft = Math.random() < 0.5;
      const sx = (useLeft ? lhX : rhX) + (Math.random() - 0.5) * 60;
      const sy = (useLeft ? lhY : rhY) + (Math.random() - 0.5) * 32;

      const targetAngle = useLeft
        ? -Math.PI * (0.68 + Math.random() * 0.24)
        : -Math.PI * (0.08 + Math.random() * 0.24);
      const tx = cachedMetrics.wheelCenterX + Math.cos(targetAngle) * cachedMetrics.wheelRadius;
      const ty = cachedMetrics.wheelCenterY + Math.sin(targetAngle) * cachedMetrics.wheelRadius;

      const life = intense ? 34 + Math.random() * 28 : 68 + Math.random() * 52;
      magicParticles.push({
        x: sx,
        y: sy,
        vx: (tx - sx) / life + (Math.random() - 0.5) * 0.42,
        vy: (ty - sy) / life + (Math.random() - 0.5) * 0.32,
        radius: intense ? 6 + Math.random() * 8 : 4.5 + Math.random() * 5.5,
        alpha: intense ? 0.88 : 0.44,
        age: 0,
        maxAge: life,
      });
    } else {
      const angle = Math.random() * Math.PI * 2;
      const dist = cachedMetrics.wheelRadius * (0.85 + Math.random() * 0.35);
      magicParticles.push({
        x: cachedMetrics.wheelCenterX + Math.cos(angle) * dist,
        y: cachedMetrics.wheelCenterY + Math.sin(angle) * dist,
        vx: (Math.random() - 0.5) * 0.35,
        vy: -(0.25 + Math.random() * (intense ? 0.85 : 0.4)),
        radius: 4 + Math.random() * 6,
        alpha: intense ? 0.72 : 0.32,
        age: 0,
        maxAge: 62 + Math.random() * 54,
      });
    }
  }

  function animateMagicLayer(now = performance.now()) {
    if (document.hidden) {
      rigState.lastFrameMs = now;
      requestAnimationFrame(animateMagicLayer);
      return;
    }

    // Single unified 60fps tick: Wheel Spin -> Puppet Rig -> Sprite Particles
    if (activeSpin) {
      stepSpinFrame(now);
    }
    updateCharacterRig(now);

    const w = cachedMetrics.stageW;
    const h = cachedMetrics.stageH;
    const lhX = cachedMetrics.rigLeftInStage + (255 + rigState.leftHandOffsetX) * cachedMetrics.scaleX;
    const lhY = cachedMetrics.rigTopInStage + (335 + rigState.leftHandOffsetY) * cachedMetrics.scaleY + 16;
    const rhX = cachedMetrics.rigLeftInStage + (650 + rigState.rightHandOffsetX) * cachedMetrics.scaleX;
    const rhY = cachedMetrics.rigTopInStage + (350 + rigState.rightHandOffsetY) * cachedMetrics.scaleY + 16;

    magicCtx.clearRect(0, 0, w, h);

    const spawnCount = isSpinning ? 2 : Math.random() < 0.25 ? 1 : 0;
    for (let s = 0; s < spawnCount; s++) {
      if (magicParticles.length < 75) {
        spawnMagicMote(lhX, lhY, rhX, rhY, isSpinning);
      }
    }

    magicCtx.globalCompositeOperation = 'lighter';

    // Subtle pre-rendered fingertip halos while spinning (2 drawImage calls, zero gradient alloc)
    if (isSpinning) {
      const pulse = 0.75 + 0.25 * Math.sin(now * 0.008);
      magicCtx.globalAlpha = pulse;
      magicCtx.drawImage(haloSprite, lhX - 72, lhY - 72);
      magicCtx.drawImage(haloSprite, rhX - 72, rhY - 72);
    }

    // Ultra-fast sprite particle blit (zero shadowBlur, zero save/restore)
    for (let i = magicParticles.length - 1; i >= 0; i--) {
      const p = magicParticles[i];
      p.age += 1;
      if (p.age >= p.maxAge) {
        magicParticles.splice(i, 1);
        continue;
      }

      p.x += p.vx;
      p.y += p.vy;
      const fade = Math.sin((p.age / p.maxAge) * Math.PI);
      const r = p.radius;
      magicCtx.globalAlpha = p.alpha * fade;
      magicCtx.drawImage(moteSprite, p.x - r, p.y - r, r * 2, r * 2);
    }

    magicCtx.globalAlpha = 1;
    magicCtx.globalCompositeOperation = 'source-over';

    requestAnimationFrame(animateMagicLayer);
  }

  // ------------------------------------------------------------------------
  // Celebratory Confetti & Golden Sparks Burst on Win
  // ------------------------------------------------------------------------
  let confettiPieces = [];
  let confettiRaf = null;

  function resizeConfettiCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    confettiCanvas.width = Math.round(window.innerWidth * dpr);
    confettiCanvas.height = Math.round(window.innerHeight * dpr);
    confettiCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function launchConfetti(winnerColor) {
    resizeConfettiCanvas();
    const w = window.innerWidth;
    const h = window.innerHeight;
    const wheelRect = wheelCanvas.parentElement.getBoundingClientRect();
    const origins = [
      { x: w / 2, y: h * 0.44 },
      { x: wheelRect.left + wheelRect.width / 2, y: wheelRect.top + wheelRect.height * 0.32 },
    ];

    const palette = [winnerColor, '#f6dc93', '#e5b84b', '#fff6df', '#c69128'];
    confettiPieces = [];

    for (let i = 0; i < 160; i++) {
      const origin = i < 110 ? origins[0] : origins[1];
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.65;
      const speed = 5 + Math.random() * 12;
      confettiPieces.push({
        x: origin.x + (Math.random() - 0.5) * 90,
        y: origin.y + (Math.random() - 0.5) * 40,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.8,
        w: 5 + Math.random() * 7,
        h: 3 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.26,
        color: palette[i % palette.length],
        shape: i % 5 === 0 ? 'spark' : 'ribbon',
        alpha: 1,
        life: 0,
        maxLife: 115 + Math.random() * 75,
        screenH: h,
        screenW: w,
      });
    }

    if (confettiRaf) cancelAnimationFrame(confettiRaf);
    animateConfetti();
  }

  function animateConfetti() {
    confettiCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    for (let i = confettiPieces.length - 1; i >= 0; i--) {
      const p = confettiPieces[i];
      p.life += 1;
      p.vy += 0.19; // gravity
      p.vx *= 0.988; // air drag
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.rotSpeed;

      if (p.life > p.maxLife * 0.65) {
        p.alpha = Math.max(0, 1 - (p.life - p.maxLife * 0.65) / (p.maxLife * 0.35));
      }

      if (p.life >= p.maxLife || p.y > p.screenH + 40 || p.alpha <= 0.01) {
        confettiPieces.splice(i, 1);
        continue;
      }

      confettiCtx.save();
      confettiCtx.translate(p.x, p.y);
      confettiCtx.rotate(p.rot);
      confettiCtx.globalAlpha = p.alpha;
      confettiCtx.fillStyle = p.color;

      if (p.shape === 'spark') {
        confettiCtx.beginPath();
        confettiCtx.arc(0, 0, p.h * 0.7, 0, Math.PI * 2);
        confettiCtx.fill();
      } else {
        confettiCtx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }
      confettiCtx.restore();
    }

    if (confettiPieces.length > 0) {
      confettiRaf = requestAnimationFrame(animateConfetti);
    } else {
      confettiRaf = null;
      confettiCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
  }

  // ------------------------------------------------------------------------
  // Event Wiring
  // ------------------------------------------------------------------------
  function updateSoundUI() {
    soundToggleBtn.setAttribute('aria-pressed', String(soundEnabled));
    soundIconOn.style.display = soundEnabled ? 'block' : 'none';
    soundIconOff.style.display = soundEnabled ? 'none' : 'block';
  }

  function switchTab(tab) {
    const isOptions = tab === 'options';
    tabOptionsBtn.classList.toggle('is-active', isOptions);
    tabOptionsBtn.setAttribute('aria-selected', String(isOptions));
    tabHistoryBtn.classList.toggle('is-active', !isOptions);
    tabHistoryBtn.setAttribute('aria-selected', String(!isOptions));
    paneOptions.classList.toggle('is-active', isOptions);
    paneHistory.classList.toggle('is-active', !isOptions);
  }

  function bindEvents() {
    // Spin triggers
    spinBtn.addEventListener('click', startSpin);
    wheelHubBtn.addEventListener('click', startSpin);
    wheelCanvas.addEventListener('click', startSpin);

    // Spacebar shortcut (when not typing inside an input/textarea)
    window.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (winnerOverlay.classList.contains('is-open')) {
          closeWinnerOverlay();
          startSpin();
        } else {
          startSpin();
        }
      } else if (e.key === 'Escape' && winnerOverlay.classList.contains('is-open')) {
        closeWinnerOverlay();
      }
    });

    // Sound toggle
    soundToggleBtn.addEventListener('click', () => {
      soundEnabled = !soundEnabled;
      updateSoundUI();
      saveState();
      if (soundEnabled) {
        ensureAudio();
        playTickSound(0.6);
      } else {
        stopWinSound();
      }
    });

    // Tabs
    tabOptionsBtn.addEventListener('click', () => switchTab('options'));
    tabHistoryBtn.addEventListener('click', () => switchTab('history'));

    // Duration controls
    presetChips.forEach((chip) => {
      chip.addEventListener('click', () => setDuration(Number(chip.dataset.duration)));
    });
    durationSlider.addEventListener('input', (e) => setDuration(Number(e.target.value)));
    durationInput.addEventListener('change', (e) => setDuration(Number(e.target.value)));

    // Add single option via "+" form
    addOptionForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = newOptionInput.value.trim();
      if (!val) {
        // Clicking "+" with empty input still adds a fresh focusable row
        addOption('', true);
        return;
      }
      addOption(val, false);
      newOptionInput.value = '';
      newOptionInput.focus();
      optionsListEl.scrollTo({ top: optionsListEl.scrollHeight, behavior: 'smooth' });
    });

    // "+ Dodaj kolejną opcję" button
    addEmptyRowBtn.addEventListener('click', () => {
      addOption('', true);
    });

    // Bulk paste drawer
    bulkToggleBtn.addEventListener('click', () => {
      const open = bulkDrawer.classList.toggle('is-open');
      bulkToggleBtn.classList.toggle('is-active', open);
      if (open) bulkTextarea.focus();
    });

    bulkAddConfirmBtn.addEventListener('click', () => {
      const lines = bulkTextarea.value
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
      if (lines.length === 0) return;

      lines.forEach((line) => {
        options.push({
          id: makeId(),
          text: line.slice(0, 80),
          color: nextUniqueColor(),
        });
      });

      bulkTextarea.value = '';
      bulkDrawer.classList.remove('is-open');
      bulkToggleBtn.classList.remove('is-active');
      highlightedIndex = -1;
      saveState();
      renderOptionsList();
      drawWheel();
      optionsListEl.scrollTo({ top: optionsListEl.scrollHeight, behavior: 'smooth' });
    });

    // Toolbar actions
    shuffleBtn.addEventListener('click', shuffleOptions);
    recolorBtn.addEventListener('click', recolorAllOptions);
    clearBtn.addEventListener('click', () => {
      if (isSpinning) return;
      options = [];
      highlightedIndex = -1;
      lastWinnerId = null;
      stageEl.classList.remove('is-winner');
      saveState();
      renderOptionsList();
      drawWheel();
      newOptionInput.focus();
    });

    clearHistoryBtn.addEventListener('click', () => {
      history = [];
      saveState();
      renderHistory();
    });

    // Winner modal actions
    winnerSpinAgainBtn.addEventListener('click', () => {
      closeWinnerOverlay();
      startSpin();
    });

    winnerRemoveBtn.addEventListener('click', () => {
      if (lastWinnerId) {
        removeOptionById(lastWinnerId);
        lastWinnerId = null;
      }
      closeWinnerOverlay();
    });

    winnerCloseBtn.addEventListener('click', closeWinnerOverlay);
    winnerOverlay.addEventListener('click', (e) => {
      if (e.target === winnerOverlay) closeWinnerOverlay();
    });

    // Live pointer tracking using cached coordinates (zero layout thrash on mousemove)
    window.addEventListener('pointermove', (e) => {
      const nx = Math.max(-1, Math.min(1, (e.clientX - cachedMetrics.rigPageCX) / (window.innerWidth * 0.42)));
      const ny = Math.max(-1, Math.min(1, (e.clientY - cachedMetrics.rigPageCY) / (window.innerHeight * 0.42)));
      rigState.mouseNormX = nx;
      rigState.mouseNormY = ny;
    }, { passive: true });

    // Hover anticipation over spin controls & wheel
    [spinBtn, wheelHubBtn, wheelCanvas].forEach((el) => {
      el.addEventListener('pointerenter', () => {
        rigState.hovering = true;
      });
      el.addEventListener('pointerleave', () => {
        rigState.hovering = false;
      });
    });

    // Responsive canvas resizing & cached metrics refresh
    const handleResize = () => {
      resizeWheelCanvas();
      resizeMagicCanvas();
      resizeConfettiCanvas();
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', updateStageMetrics, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => {
        resizeWheelCanvas();
        resizeMagicCanvas();
      }).observe(stageEl);
    }
  }

  // ------------------------------------------------------------------------
  // Init
  // ------------------------------------------------------------------------
  function init() {
    mountCharacterRig();
    loadState();
    setDuration(durationSec);
    updateSoundUI();
    renderOptionsList();
    renderHistory();
    bindEvents();

    // Wait a tick for layout, then size canvases and start animation loop
    requestAnimationFrame(() => {
      resizeWheelCanvas();
      resizeMagicCanvas();
      resizeConfettiCanvas();
      animateMagicLayer();
    });
  }

  init();
})();
