/* ============================================================
   Practice Hanzi — Main Application Logic
   Supports single characters AND multi-character words:
   - Word search (Chinese, English, or pinyin)
   - Info card: pinyin + definition per character
   - Animation tab: stroke order, chained across all characters
   - Practice tab: Hanzi Writer quiz per character
   - 米字格 (rice-grid) backgrounds for all canvases
   - Pinyin autocomplete (plain latin → character suggestions)
   - i18n (English / Russian) with live switching
   ============================================================ */

(function () {
  'use strict';

  // ---- State ----
  let currentChars = [];    // array of individual CJK chars for the current query
  let currentQuery = '';    // raw query as typed
  let animWriters = [];     // HanziWriter instances for animation tab (one per char)
  let isAnimLooping = false;
  let isAnimating = false;  // an animation is currently running (incl. loop)
  let animationSpeed = 'medium'; // slow | medium | fast
  let quizWriters = {};     // char -> HanziWriter instance for practice tab
  let practicePos = 0;      // which char is being practiced
  let quizActive = false;
  let currentNextStroke = 0; // upcoming stroke number (0-based) for hint highlighting
  let outlineVisible = true; // outline contour visibility
  let practiceSize = 0;      // cached canvas size for practice tab (avoids layout-dependent recalc)
  let practiceMode = 'free';  // 'free' | 'guided' | 'repeat'
  let repeatCount = 3;        // target repetitions for 'repeat' mode
  let repeatRemaining = 0;    // remaining repetitions in current set
  let autoSelected = false;

  // Collection state
  let practiceStats = {};   // char -> { learnCount, lastPracticedAt }
  let collectionOrder = []; // ordered list of chars in collection (most recent first)
  let collectionEditMode = false; // long-press delete mode
  let activeTopic = 'all';       // topic filter for collection grid ('all' or topic id)

  // Learn mode state (20 repetitions across 4 phases)
  const LEARN_PHASES = [
    { guided: true,  outline: true  },
    { guided: false, outline: true  },
    { guided: true,  outline: false },
    { guided: false, outline: false },
  ];
  let learnActive = false;
  let learnPhaseIndex = 0;   // 0..3
  let learnRepIndex = 0;     // 0..4 (5 reps per phase)
  let learnNextStroke = 0;   // next stroke number for guided highlight
  let learnWriter = null;    // current HanziWriter instance in learn overlay
  let learnDoneWriter = null; // display writer on the congrats screen
  let learnHintTimer = null;  // auto-dismiss timer for the first-use hint

  // ---- Analytics ----
  function track(eventName, params) {
    if (typeof gtag === 'function' && window.GA_MEASUREMENT_ID) {
      try { gtag('event', eventName, params || {}); } catch (e) { /* never break the app */ }
    }
  }

  // ---- DOM references ----
  const $ = (sel) => document.querySelector(sel);
  const input          = $('#charInput');
  const homeBtn        = $('#homeBtn');
  const searchBtn      = $('#searchBtn');
  const randomBtn      = $('#randomBtn');
  const themeToggle    = $('#themeToggle');
  const splash         = $('#splash');
  const resultPanel    = $('#resultPanel');
  const infoHanzi      = $('#infoHanzi');
  const infoPinyin     = $('#infoPinyin');
  const infoDefinition = $('#infoDefinition');
  const infoRadical    = $('#infoRadical');
  const animTarget     = $('#animationTarget');
  const practiceTarget = $('#practiceTarget');
  const playBtn        = $('#playBtn');
  const loopBtn        = $('#loopBtn');
  const speedBtns      = document.querySelectorAll('.speed-opt');
  const strokeCount    = $('#strokeCount');
  const outlineToggleBtn = $('#outlineToggleBtn');
  const resetQuizBtn   = $('#resetQuizBtn');
  const showHintBtn    = $('#showHintBtn');
  const prevCharBtn    = $('#prevCharBtn');
  const nextCharBtn    = $('#nextCharBtn');
  const charCounter    = $('#charCounter');
  const quizStatus     = $('#quizStatus');
  const quizProgress   = $('#quizProgress');
  const autoList       = $('#autocompleteList');
  const langBtns       = document.querySelectorAll('.lang-btn');
  const easterOverlay  = $('#easterOverlay');
  const easterMessage  = $('#easterMessage');
  const easterOkBtn    = $('#easterOkBtn');
  const helpBtn        = $('#helpBtn');
  const aboutOverlay   = $('#aboutOverlay');
  const aboutCloseBtn  = $('#aboutCloseBtn');
  const aboutDismissBtn= $('#aboutDismissBtn');
  const aboutVersion   = $('#aboutVersion');
  const learnBtn       = $('#learnBtn');
  const learnHint      = $('#learnHint');
  const learnOverlay   = $('#learnOverlay');
  const learnBox       = $('#learnBox');
  const learnOverlayChar = $('#learnOverlayChar');
  const learnPhase     = $('#learnPhase');
  const learnProgressBar = $('#learnProgressBar');
  const learnProgressFill = $('#learnProgressFill');
  const learnStatus    = $('#learnStatus');
  const learnCanvasTarget = $('#learnCanvasTarget');
  const learnDone      = $('#learnDone');
  const learnDoneChar  = $('#learnDoneChar');
  const learnDoneInfo  = $('#learnDoneInfo');
  const learnCloseBtn  = $('#learnCloseBtn');
  const collectBtn       = $('#collectBtn');
  const collectionBar    = $('#collectionBar');
  const collectionBtn    = $('#collectionBtn');
  const collectionOverlay= $('#collectionOverlay');
  const collectionBox    = $('#collectionBox');
  const collectionCloseBtn = $('#collectionCloseBtn');
  const collectionEmpty  = $('#collectionEmpty');
  const collectionGrid   = $('#collectionGrid');
  const topicBar         = $('#topicBar');
  const splashTopicsGrid  = $('#splashTopicsGrid');
  const topicDetailOverlay= $('#topicDetailOverlay');
  const topicDetailTitle  = $('#topicDetailTitle');
  const topicDetailAddAllBtn = $('#topicDetailAddAllBtn');
  const topicDetailGrid   = $('#topicDetailGrid');
  const topicDetailCloseBtn = $('#topicDetailCloseBtn');

  // ---- Init ----
  function init() {
    loadTheme();
    loadLanguage();
    updateLangToggle();
    loadOutlinePreference();
    loadCollectionData();
    updateCollectionBar();
    buildSplashTopics();
    bindEvents();
    if (location.hash && location.hash.length > 1) {
      const q = decodeURIComponent(location.hash.slice(1));
      if (q) searchCharacter(q);
    }
    // First-launch tutorial
    if (!localStorage.getItem('hanzi-seen-intro')) {
      showAboutOverlay();
      localStorage.setItem('hanzi-seen-intro', '1');
    }
  }

  // ---- Theme ----
  function setThemeIcons(dark) {
    document.querySelector('.theme-icon-moon').classList.toggle('hidden', dark);
    document.querySelector('.theme-icon-sun').classList.toggle('hidden', !dark);
  }
  function loadTheme() {
    const saved = localStorage.getItem('hanzi-theme');
    if (saved === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
      setThemeIcons(true);
    } else {
      document.documentElement.removeAttribute('data-theme');
      setThemeIcons(false);
    }
  }
  function toggleTheme() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    if (isDark) {
      document.documentElement.removeAttribute('data-theme');
      localStorage.setItem('hanzi-theme', 'light');
      setThemeIcons(false);
    } else {
      document.documentElement.setAttribute('data-theme', 'dark');
      localStorage.setItem('hanzi-theme', 'dark');
      setThemeIcons(true);
    }
    track('theme_toggle', { theme: isDark ? 'light' : 'dark' });
    // Refresh practice canvas to apply new drawing / stroke / outline colors
    if (currentChars.length) {
      loadPracticeChar();
    }
  }

  // ---- Language events ----
  function updateLangToggle() {
    document.querySelectorAll('.lang-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.lang === currentLang);
    });
  }
  function onLangChange() {
    // Re-render info panel, quiz status, and dynamic text that uses t()
    if (currentChars.length) {
      renderInfoCard(
        HANZI_DICT[currentQuery]
          ? { char: currentQuery, pinyin: HANZI_DICT[currentQuery][0], definition: HANZI_DICT[currentQuery][1] }
          : null
      );
    }
    // Update quiz status if active
    const writer = getQuizWriter();
    const ch = currentChars[practicePos];
    if (writer && ch) {
      if (quizActive) {
        quizStatus.textContent = t('practice.draw_strokes', { char: ch });
      } else {
        quizStatus.textContent = t('practice.draw');
      }
    }
    // Update outline button
    outlineToggleBtn.setAttribute('data-i18n-title', outlineVisible ? 'outline.hide' : 'outline.show');
    outlineToggleBtn.title = outlineVisible ? t('outline.hide') : t('outline.show');
    outlineToggleBtn.classList.toggle('active', outlineVisible);
    // Update lang toggle button
    updateLangToggle();
    // Update mode UI (translations for repeat counter / easter egg)
    updateModeUI();
    // Update loop button
    setLoopBtn(isAnimLooping);
    // Update stroke count
    updateStrokeCount();
    // Update collection bar translation
    updateCollectionBar();
    // Update splash topics (language may change)
    if (!currentChars.length && splash.classList.contains('hidden') === false) {
      buildSplashTopics();
    }
    // Refresh autocomplete if visible
    if (!autoList.classList.contains('hidden')) {
      showAutocomplete();
    }
    // Reset active lang button
    langBtns.forEach((btn) => btn.classList.toggle('active', btn.dataset.lang === currentLang));
  }

  // ---- Learn mode ----
  function startLearnMode(ch) {
    if (!ch) return;
    track('learn_start', { char: ch, lang: currentLang });
    learnActive = true;
    learnPhaseIndex = 0;
    learnRepIndex = 0;
    learnNextStroke = 0;
    learnWriter = null;
    learnDoneWriter = null;

    learnOverlayChar.textContent = ch;
    learnCanvasTarget.innerHTML = '';
    learnBox.classList.remove('done');
    learnDone.classList.add('hidden');

    learnOverlay.classList.remove('hidden');
    startLearnRepetition(ch);
  }

  function startLearnRepetition(ch) {
    if (!ch) return;
    const phase = LEARN_PHASES[learnPhaseIndex];
    const totalReps = 5;

    // Build phase label
    const phaseKey = phase.guided
      ? (phase.outline ? 'learn.phase_guided_outline' : 'learn.phase_guided_no_outline')
      : (phase.outline ? 'learn.phase_free_outline' : 'learn.phase_free_no_outline');
    learnPhase.textContent = t(phaseKey, { n: learnRepIndex + 1 });

    // Update progress bar
    const done = learnPhaseIndex * totalReps + learnRepIndex;
    const total = LEARN_PHASES.length * totalReps;
    learnProgressFill.style.width = (done / total * 100) + '%';

    learnCanvasTarget.innerHTML = '';

    const size = Math.min(window.innerWidth - 80, 320);
    const pad = 8;

    const wrapper = document.createElement('div');
    wrapper.style.position = 'relative';
    wrapper.style.width = size + 'px';
    wrapper.style.height = size + 'px';
    wrapper.style.margin = '0 auto';
    learnCanvasTarget.appendChild(wrapper);

    // Grid
    const gridSvg = createGridSvg(size, size, pad);
    gridSvg.style.position = 'absolute';
    gridSvg.style.top = '0';
    gridSvg.style.left = '0';
    gridSvg.style.pointerEvents = 'none';
    wrapper.appendChild(gridSvg);

    const hwDiv = document.createElement('div');
    hwDiv.style.width = size + 'px';
    hwDiv.style.height = size + 'px';
    wrapper.appendChild(hwDiv);

    const writer = HanziWriter.create(hwDiv, ch, {
      width: size,
      height: size,
      padding: pad,
      strokeColor: isDarkTheme() ? '#e0e0ee' : '#555',
      radicalColor: '#e74c3c',
      outlineColor: isDarkTheme() ? '#666' : '#ccc',
      drawingColor: drawingColor(),
      drawingWidth: 5,
      showCharacter: false,
      showOutline: phase.outline,
      showHintAfterMisses: phase.guided ? 1 : 3,
      highlightOnComplete: true,
      ...(phase.guided ? {
        strokeAnimationSpeed: 0.4,
        strokeHighlightSpeed: 1.0,
        strokeFadeDuration: 500,
      } : {}),
      renderer: 'svg',
    });
    learnWriter = writer;

    learnStatus.textContent = t('learn.status');

    // Start quiz
    writer.cancelQuiz();
    writer.hideCharacter({ duration: 0 });
    if (phase.outline) {
      writer.showOutline({ duration: 0 });
    } else {
      writer.hideOutline({ duration: 0 });
    }
    learnNextStroke = 0;

    if (phase.guided) {
      HanziWriter.loadCharacterData(ch).then((data) => {
        const total = data.strokes.length;
        learnStatus.textContent = t('learn.guided_prompt', { num: 1, total });
        writer.highlightStroke(0);
      }).catch(() => {
        learnStatus.textContent = t('learn.status');
      });
    }

    writer.quiz({
      showHintAfterMisses: phase.guided ? 1 : 3,
      onComplete: function (data) {
        if (data.totalMistakes === 0) {
          learnStatus.textContent = t('learn.perfect');
        } else {
          learnStatus.textContent = t('learn.mistakes', { n: data.totalMistakes });
        }

        // Advance to next repetition or phase
        learnRepIndex++;
        if (learnRepIndex >= 5) {
          learnRepIndex = 0;
          learnPhaseIndex++;
          if (learnPhaseIndex >= LEARN_PHASES.length) {
            // All done
            showLearnDone(ch);
            return;
          }
        }

        // Progress bar update after short delay
        setTimeout(() => {
          const doneTotal = learnPhaseIndex * 5 + learnRepIndex;
          learnProgressFill.style.width = (doneTotal / (LEARN_PHASES.length * 5) * 100) + '%';
        }, 100);

        setTimeout(() => {
          if (learnActive) startLearnRepetition(ch);
        }, 700);
      },
      onCorrectStroke: function (data) {
        learnNextStroke = data.strokeNum + 1;
        const phase_ = LEARN_PHASES[learnPhaseIndex];
        if (phase_.guided) {
          const total = data.strokesRemaining + data.strokeNum + 1;
          learnStatus.textContent = t('learn.guided_prompt', { num: data.strokeNum + 1, total });
          if (data.strokesRemaining > 0) {
            setTimeout(() => {
              if (learnActive && learnWriter) learnWriter.highlightStroke(data.strokeNum + 1);
            }, 350);
          }
        } else {
          learnStatus.textContent = t('learn.stroke_correct', { num: data.strokeNum + 1, remaining: data.strokesRemaining });
        }
      },
      onMistake: function (data) {
        learnStatus.textContent = t('learn.stroke_mistake', { num: data.strokeNum + 1, mistakes: data.mistakesOnStroke });
      }
    });
  }

  function showLearnDone(ch) {
    learnActive = false;
    track('learn_complete', { char: ch, lang: currentLang });
    incrementLearnCount(ch);
    learnStatus.textContent = '';
    if (learnWriter) {
      learnWriter.cancelQuiz();
      learnWriter = null;
    }
    learnDoneChar.textContent = '';
    learnCanvasTarget.innerHTML = '';
    learnProgressFill.style.width = '100%';

    // Draw the learned glyph (animated) in the canvas box
    learnDoneWriter = createCongratsWriter(learnCanvasTarget, ch);

    // Show congrats
    learnBox.classList.add('done');
    learnDone.classList.remove('hidden');
    // Play the glyph animation once (works whether or not it's visible yet)
    setTimeout(() => {
      if (learnDoneWriter) learnDoneWriter.animateCharacter({});
    }, 150);
    const info = lookupChar(ch);
    if (info) {
      learnDoneInfo.textContent = `[${info.pinyin}] — ${info.definition}`;
    } else {
      learnDoneInfo.textContent = ch;
    }
  }

  // Compact display writer for the congratulations screen (no grid, auto-plays)
  function createCongratsWriter(container, ch) {
    const size = Math.min(window.innerWidth - 140, 220);
    const pad = 0; // no grid on the congrats screen
    const hwDiv = document.createElement('div');
    hwDiv.style.width = size + 'px';
    hwDiv.style.height = size + 'px';
    hwDiv.style.margin = '0 auto';
    container.innerHTML = '';
    container.appendChild(hwDiv);

    const writer = HanziWriter.create(hwDiv, ch, {
      width: size,
      height: size,
      padding: pad,
      strokeColor: isDarkTheme() ? '#e0e0ee' : '#4a6cf7',
      radicalColor: '#e74c3c',
      showCharacter: true,
      showOutline: true,
      strokeAnimationSpeed: 1.2,
      delayBetweenStrokes: 180,
      renderer: 'svg',
    });
    return writer;
  }

  function closeLearnMode() {
    learnActive = false;
    learnOverlay.classList.add('hidden');
    if (learnWriter) {
      learnWriter.cancelQuiz();
      learnWriter = null;
    }
    if (learnDoneWriter) {
      learnDoneWriter = null;
    }
    learnBox.classList.remove('done');
    learnCanvasTarget.innerHTML = '';
    learnPhaseIndex = 0;
    learnRepIndex = 0;
  }

  // ---- First-use hint for the Learn button ----
  function maybeShowLearnHint() {
    // Only for single characters, and only once per user
    if (learnBtn.classList.contains('hidden')) return;
    if (localStorage.getItem('hanzi-seen-learn-hint')) return;

    learnBtn.classList.add('pulse');
    learnHint.classList.remove('hidden');
    track('learn_hint_shown', {});

    if (learnHintTimer) clearTimeout(learnHintTimer);
    learnHintTimer = setTimeout(dismissLearnHint, 6000);
  }

  function dismissLearnHint() {
    if (learnHintTimer) { clearTimeout(learnHintTimer); learnHintTimer = null; }
    learnBtn.classList.remove('pulse');
    learnHint.classList.add('hidden');
    localStorage.setItem('hanzi-seen-learn-hint', '1');
  }

  // ---- Grid color helpers ----
  function gridLineColor() {
    return isDarkTheme() ? '#555' : '#ccc';
  }
  function gridDiagColor() {
    return isDarkTheme() ? '#444' : '#ddd';
  }
  function gridInnerColor() {
    return isDarkTheme() ? '#3a3a50' : '#eee';
  }

  function drawingColor() {
    return isDarkTheme() ? '#ffffff' : '#333';
  }

  function isDarkTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  }

  // ---- 米字格 (rice-grid) SVG builder ----
  function createGridSvg(width, height, padding) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttributeNS(null, 'width', width);
    svg.setAttributeNS(null, 'height', height);
    svg.style.display = 'block';

    const p = padding || 0;
    const x0 = p;
    const y0 = p;
    const x1 = width - p;
    const y1 = height - p;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;

    addLine(svg, x0, y0, x1, y0, gridLineColor(), 1);
    addLine(svg, x1, y0, x1, y1, gridLineColor(), 1);
    addLine(svg, x1, y1, x0, y1, gridLineColor(), 1);
    addLine(svg, x0, y1, x0, y0, gridLineColor(), 1);
    addLine(svg, x0, cy, x1, cy, gridDiagColor(), 0.5);
    addLine(svg, cx, y0, cx, y1, gridDiagColor(), 0.5);
    addLine(svg, x0, y0, x1, y1, gridDiagColor(), 0.5);
    addLine(svg, x1, y0, x0, y1, gridDiagColor(), 0.5);

    const inset = (x1 - x0) * 0.1;
    const ix0 = x0 + inset;
    const iy0 = y0 + inset;
    const ix1 = x1 - inset;
    const iy1 = y1 - inset;
    const dash = '2,3';
    addLine(svg, ix0, iy0, ix1, iy0, gridInnerColor(), 0.5, dash);
    addLine(svg, ix1, iy0, ix1, iy1, gridInnerColor(), 0.5, dash);
    addLine(svg, ix1, iy1, ix0, iy1, gridInnerColor(), 0.5, dash);
    addLine(svg, ix0, iy1, ix0, iy0, gridInnerColor(), 0.5, dash);

    return svg;
  }

  function addLine(svg, x1, y1, x2, y2, color, width, dash) {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttributeNS(null, 'x1', x1);
    line.setAttributeNS(null, 'y1', y1);
    line.setAttributeNS(null, 'x2', x2);
    line.setAttributeNS(null, 'y2', y2);
    line.setAttributeNS(null, 'stroke', color);
    line.setAttributeNS(null, 'stroke-width', width);
    if (dash) line.setAttributeNS(null, 'stroke-dasharray', dash);
    svg.appendChild(line);
  }

  // ---- Build an SVG with grid + render HanziWriter into it ----
  function createGriddedWriter(container, char, size, padding, extraOpts) {
    const wrapper = document.createElement('div');
    wrapper.style.position = 'relative';
    wrapper.style.width = size + 'px';
    wrapper.style.height = size + 'px';
    container.appendChild(wrapper);

    const gridSvg = createGridSvg(size, size, padding);
    gridSvg.style.position = 'absolute';
    gridSvg.style.top = '0';
    gridSvg.style.left = '0';
    gridSvg.style.pointerEvents = 'none';
    wrapper.appendChild(gridSvg);

    const hwDiv = document.createElement('div');
    hwDiv.style.width = size + 'px';
    hwDiv.style.height = size + 'px';
    wrapper.appendChild(hwDiv);

    const writer = HanziWriter.create(hwDiv, char, Object.assign({
      width: size,
      height: size,
      padding: padding,
      strokeColor: '#4a6cf7',
      radicalColor: '#e74c3c',
      outlineColor: '#ccc',
      strokeAnimationSpeed: 1.4,
      delayBetweenStrokes: 160,
      showCharacter: true,
      showOutline: true,
    }, extraOpts || {}));
    return writer;
  }

  // ---- Character extraction ----
  function extractChars(query) {
    const out = [];
    for (const ch of query) {
      const code = ch.codePointAt(0);
      if ((code >= 0x4E00 && code <= 0x9FFF) || (code >= 0x3400 && code <= 0x4DBF)) out.push(ch);
    }
    return out;
  }

  // ---- Dictionary lookup helpers ----
  function lookupChar(ch) {
    // Use RU_DICT when language is Russian, fall back to HANZI_DICT
    const dict = currentLang === 'ru' && RU_DICT[ch] ? RU_DICT : HANZI_DICT;
    const entry = dict[ch];
    return entry ? { char: ch, pinyin: entry[0], definition: entry[1] } : null;
  }

  // Search by Russian definition text (in RU_DICT) or English/pinyin via lookupHanzi.
  // Works in any language mode; RU_DICT is only consulted when the query
  // contains a Cyrillic character, to avoid Latin/pinyin cross-contamination.
  function lookupByText(query) {
    const q = query.trim().toLowerCase();
    if (!q) return null;

    // Only search RU_DICT when the query contains Cyrillic text
    // (RU_DICT definitions may embed Latin pinyin, so never match Latin queries against them)
    if (/[\u0400-\u04FF\u0500-\u052F]/.test(q)) {
      const ruMatches = Object.keys(RU_DICT).filter((ch) =>
        RU_DICT[ch][1].toLowerCase().includes(q)
      );
      if (ruMatches.length > 0) {
        // Prefer an exact definition match, then words (multi-char) over single chars
        const exact = ruMatches.filter((ch) => {
          const def = RU_DICT[ch][1].toLowerCase();
          return def === q || def.indexOf(q) === 0;
        });
        const pool = exact.length > 0 ? exact : ruMatches;
        const ch = pool.sort((a, b) => b.length - a.length)[0];
        // Show definition in the active language
        const dict = currentLang === 'ru' ? RU_DICT : HANZI_DICT;
        const pinyin = RU_DICT[ch][0];
        const def = dict[ch] ? dict[ch][1] : RU_DICT[ch][1];
        return { char: ch, pinyin, definition: def };
      }
    }
    // Fall back to English/pinyin search
    return lookupHanzi(query);
  }

  // ---- Pinyin autocomplete ----
  function showAutocomplete() {
    const val = input.value.trim();
    if (val.length < 2 || extractChars(val).length > 0 || /[\u4e00-\u9fff\u3400-\u4dbf]/.test(val)) {
      autoList.classList.add('hidden');
      return;
    }

    const suggestions = autocompletePinyin(val);
    if (!suggestions || suggestions.length === 0) {
      autoList.classList.add('hidden');
      return;
    }

    autoList.innerHTML = suggestions
      .map((s, i) => {
        // Look up definition in current language dynamically
        const info = lookupChar(s.char);
        const def = info ? info.definition : s.definition;
        return `<button class="auto-item" data-index="${i}" data-char="${s.char}"><span class="auto-char">${s.char}</span> <span class="auto-pinyin">[${s.pinyin}]</span> <span class="auto-def">${def}</span></button>`;
      })
      .join('');
    autoList.classList.remove('hidden');
  }

  function selectAuto(char) {
    autoSelected = true;
    input.value = char;
    autoList.classList.add('hidden');
    searchCharacter(char);
  }

  // ---- Search ----
  function searchCharacter(query) {
    if (!query || query.trim().length === 0) return;
    query = query.trim();

    const chars = extractChars(query);
    let fullInfo = null;

    if (chars.length === 0) {
      fullInfo = lookupByText(query);
      if (fullInfo) {
        input.value = fullInfo.char;
        query = fullInfo.char;
        currentChars = extractChars(query);
      } else {
        showError(t('error.default', { q: query }));
        return;
      }
    } else {
      currentChars = chars;
      // Word-level lookup: prefer Russian definition when language is RU
      const wordDict = currentLang === 'ru' && RU_DICT[query] ? RU_DICT : HANZI_DICT;
      fullInfo = wordDict[query]
        ? { char: query, pinyin: wordDict[query][0], definition: wordDict[query][1] }
        : null;
    }

    if (currentChars.length === 0) {
      showError(t('error.no_chinese'));
      return;
    }

    currentQuery = query;
    try { location.hash = encodeURIComponent(query); } catch (e) { /* ignore */ }

    track('search', { query: query, chars: currentChars.length, lang: currentLang });

    splash.classList.add('hidden');
    resultPanel.classList.remove('hidden');

    renderInfoCard(fullInfo);
    loadAnimationWriters();
    setupPractice();
    resetAnimationButtons();
    resetQuizState();
  }

  function showError(msg) {
    splash.classList.add('hidden');
    resultPanel.classList.remove('hidden');
    infoHanzi.textContent = '⚠️';
    infoPinyin.textContent = '';
    infoDefinition.textContent = msg;
    infoRadical.textContent = '';
    animTarget.innerHTML = '';
    practiceTarget.innerHTML = '';
    animWriters = [];
    quizWriters = {};
  }

  // ---- Info card ----
  function renderInfoCard(wordInfo) {
    if (currentChars.length === 1) {
      const info = lookupChar(currentChars[0]);
      infoHanzi.textContent = info ? info.char : currentChars[0];
      infoPinyin.textContent = info ? `[${info.pinyin}]` : '';
      infoDefinition.textContent = info ? info.definition : t('error.no_dict');
      infoDefinition.classList.remove('word-defs');
    } else {
      infoHanzi.textContent = wordInfo ? wordInfo.char : currentQuery;
      const pinyins = currentChars.map((c) => {
        const info = lookupChar(c);
        return info ? info.pinyin : c;
      });
      infoPinyin.textContent = `[${pinyins.join(' ')}]`;
      if (wordInfo && currentChars.length === currentQuery.length) {
        infoDefinition.textContent = wordInfo.definition;
      } else {
        infoDefinition.textContent = '';
      }
      infoDefinition.classList.add('word-defs');
      infoDefinition.innerHTML += currentChars
        .map((c) => {
          const info = lookupChar(c);
          return info
            ? `<div class="word-def"><b>${c}</b> ${info.pinyin} — ${info.definition}</div>`
            : `<div class="word-def"><b>${c}</b> — ${t('error.no_dict')}</div>`;
        })
        .join('');
    }
    infoRadical.textContent = '';
    // Learn button is only for single characters
    learnBtn.classList.toggle('hidden', currentChars.length !== 1);
    // Collection + button: single chars only
    if (currentChars.length === 1) {
      updateCollectBtnState(currentChars[0]);
    } else {
      collectBtn.classList.add('hidden');
    }
    // First time a single char is searched, highlight the Learn button
    maybeShowLearnHint();
  }

  // ---- Sizing ----
  function computeCanvasSize(selector) {
    const container = document.querySelector(selector || '.canvas-container');
    const width = container && container.clientWidth > 0 ? container.clientWidth : 400;
    return Math.min(Math.max(width - 20, 160), 300);
  }

  function computePracticeCanvasSize() {
    const container = document.querySelector('.practice-container');
    if (container && container.clientWidth > 0) {
      return Math.min(Math.max(container.clientWidth - 20, 160), 300);
    }
    const main = document.querySelector('.main-content');
    const width = main ? main.clientWidth : 400;
    return Math.min(Math.max(width - 40, 160), 280);
  }

  // ---- Animation tab ----
  function loadAnimationWriters() {
    animTarget.innerHTML = '';
    animWriters = [];

    const wrapper = document.createElement('div');
    wrapper.className = 'writer-row';
    animTarget.appendChild(wrapper);

    const size = computeCanvasSize();
    const perCanvas = currentChars.length > 1
      ? Math.min(size, Math.floor((size * 0.92) / Math.min(currentChars.length, 4)))
      : size;
    const pad = 6;

    currentChars.forEach((ch, i) => {
      const div = document.createElement('div');
      div.className = 'writer-cell';
      div.style.width = perCanvas + 'px';
      wrapper.appendChild(div);

      const speed = getSpeedParams();
      const writer = createGriddedWriter(div, ch, perCanvas, pad, Object.assign({
        strokeColor: '#4a6cf7',
        radicalColor: '#e74c3c',
        showCharacter: true,
        showOutline: true,
        onLoadCharDataError: () => {
          const err = document.createElement('div');
          err.style.cssText = 'position:absolute;bottom:4px;left:0;right:0;text-align:center;font-size:0.75rem;color:#e74c3c';
          err.textContent = t('error.no_data');
          div.appendChild(err);
        }
      }, speed));
      animWriters.push(writer);

      const label = document.createElement('div');
      label.className = 'writer-label';
      label.textContent = `${ch} · ${i + 1}`;
      div.appendChild(label);
    });

    updateStrokeCount();
  }

  function updateStrokeCount() {
    strokeCount.textContent = '…';
    const counts = currentChars.map((ch) =>
      HanziWriter.loadCharacterData(ch)
        .then((d) => d.strokes.length)
        .catch(() => null)
    );
    Promise.all(counts).then((nums) => {
      const valid = nums.filter((n) => n !== null);
      if (valid.length > 0) {
        strokeCount.textContent = valid.length > 1
          ? t('stroke.count_multi', { nums: valid.join(' + '), total: valid.reduce((a, b) => a + b, 0) })
          : t('stroke.count_single', { n: valid[0] });
      } else {
        strokeCount.textContent = '—';
      }
    });
  }

  // ---- Speed settings ----
  function getSpeedParams() {
    switch (animationSpeed) {
      case 'slow':  return { strokeAnimationSpeed: 0.8, delayBetweenStrokes: 300, chainDelay: 500 };
      case 'fast':  return { strokeAnimationSpeed: 2.5, delayBetweenStrokes: 80,  chainDelay: 200 };
      default:      return { strokeAnimationSpeed: 1.4, delayBetweenStrokes: 160, chainDelay: 350 };
    }
  }

  function setAnimationSpeed(speed) {
    animationSpeed = speed;
    speedBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.speed === speed);
    });
    if (currentChars.length) {
      stopLoop();
      isAnimating = false;
      playBtn.classList.remove('active');
      loadAnimationWriters();
    }
  }

  // ---- Animation controls ----
  function playAnimation() {
    if (!animWriters.length) return;
    stopLoop();
    isAnimating = true;
    playBtn.classList.add('active');
    chainAnimate(0);
  }

  function chainAnimate(idx) {
    if (!isAnimating) { isAnimating = false; playBtn.classList.remove('active'); return; }
    if (idx >= animWriters.length) { isAnimating = false; playBtn.classList.remove('active'); return; }
    const params = getSpeedParams();
    animWriters[idx].animateCharacter({
      onComplete: function () {
        if (isAnimating) {
          setTimeout(() => chainAnimate(idx + 1), params.chainDelay);
        } else {
          isAnimating = false;
          playBtn.classList.remove('active');
        }
      }
    });
  }

  function toggleLoop() {
    if (!animWriters.length) return;
    if (isAnimLooping) {
      stopLoop();
    } else {
      isAnimLooping = true;
      isAnimating = true;
      setLoopBtn(true);
      loopChain(0);
    }
  }

  function loopChain(idx) {
    if (!isAnimLooping) return;
    const params = getSpeedParams();
    animWriters[idx].animateCharacter({
      onComplete: function () {
        if (!isAnimLooping) return;
        setTimeout(() => loopChain((idx + 1) % animWriters.length), params.chainDelay + 50);
      }
    });
  }

  function setLoopBtn(looping) {
    document.querySelector('.ctrl-loop-icon').classList.toggle('hidden', looping);
    document.querySelector('.ctrl-stop-icon').classList.toggle('hidden', !looping);
    loopBtn.title = looping ? t('animation.stop') : t('animation.loop');
    loopBtn.classList.toggle('active', looping);
  }

  function stopLoop() {
    isAnimLooping = false;
    setLoopBtn(false);
  }

  function resetAnimationButtons() {
    isAnimLooping = false;
    isAnimating = false;
    playBtn.classList.remove('active');
    setLoopBtn(false);
  }

  // ---- Outline persistence ----
  function loadOutlinePreference() {
    const saved = localStorage.getItem('hanzi-outline');
    outlineVisible = saved !== 'false';
  }
  function saveOutlinePreference() {
    localStorage.setItem('hanzi-outline', outlineVisible ? 'true' : 'false');
  }

  // ---- Collection persistence ----
  const STATS_KEY = 'practice-stats';
  const COLL_KEY = 'collection-order';

  function loadCollectionData() {
    try {
      const raw = localStorage.getItem(STATS_KEY);
      practiceStats = raw ? JSON.parse(raw) : {};
    } catch (e) { practiceStats = {}; }
    try {
      const raw = localStorage.getItem(COLL_KEY);
      collectionOrder = raw ? JSON.parse(raw) : [];
    } catch (e) { collectionOrder = []; }
  }

  function saveCollectionData() {
    try {
      localStorage.setItem(STATS_KEY, JSON.stringify(practiceStats));
      localStorage.setItem(COLL_KEY, JSON.stringify(collectionOrder));
    } catch (e) { /* localStorage full or unavailable — silently ignore */ }
  }

  function getLearnCount(ch) { return (practiceStats[ch] && practiceStats[ch].learnCount) || 0; }

  function incrementLearnCount(ch) {
    if (!ch || ch.length !== 1) return;
    if (!practiceStats[ch]) practiceStats[ch] = { learnCount: 0, lastPracticedAt: 0 };
    practiceStats[ch].learnCount = (practiceStats[ch].learnCount || 0) + 1;
    practiceStats[ch].lastPracticedAt = Date.now();
    saveCollectionData();
  }

  function isInCollection(ch) { return collectionOrder.indexOf(ch) !== -1; }

  function addToCollection(ch) {
    if (!ch || ch.length !== 1) return;
    if (isInCollection(ch)) return;
    collectionOrder.unshift(ch); // most recent first
    saveCollectionData();
    updateCollectionBar();
    updateCollectBtnState(ch);
    track('collection_add', { char: ch });
  }

  function removeFromCollection(ch) {
    const idx = collectionOrder.indexOf(ch);
    if (idx === -1) return;
    collectionOrder.splice(idx, 1);
    saveCollectionData();
    updateCollectionBar();
    updateCollectBtnState(ch);
    track('collection_remove', { char: ch });
  }

  function updateCollectionBar() {
    const count = collectionOrder.length;
    if (count > 0) {
      collectionBar.classList.remove('hidden');
      collectionBtn.textContent = t('collection.btn') + ' (' + count + ')';
    } else {
      collectionBar.classList.add('hidden');
    }
  }

  function updateCollectBtnState(ch) {
    if (!ch || ch.length !== 1) { collectBtn.classList.add('hidden'); return; }
    collectBtn.classList.remove('hidden');
    const plusIcon = collectBtn.querySelector('.collect-icon-plus');
    const checkIcon = collectBtn.querySelector('.collect-icon-check');
    if (isInCollection(ch)) {
      collectBtn.classList.add('in-collection');
      collectBtn.classList.remove('active');
      if (plusIcon) plusIcon.classList.add('hidden');
      if (checkIcon) checkIcon.classList.remove('hidden');
      collectBtn.title = t('collection.add');
    } else {
      collectBtn.classList.remove('in-collection');
      if (plusIcon) plusIcon.classList.remove('hidden');
      if (checkIcon) checkIcon.classList.add('hidden');
      collectBtn.title = t('collection.add');
    }
  }

  function getCollectionColor(learnCount) {
    if (learnCount >= 5) return '#2196f3';  // blue
    if (learnCount === 4) return '#4caf50';  // green
    if (learnCount === 3) return '#ffeb3b';  // yellow
    if (learnCount === 2) return '#ff9800';  // orange
    if (learnCount === 1) return '#ef5350';  // red
    return '#9e9e9e';                         // gray
  }

  function renderCollectionGrid() {
    collectionGrid.innerHTML = '';
    if (collectionOrder.length === 0) {
      collectionEmpty.classList.remove('hidden');
      return;
    }
    collectionEmpty.classList.add('hidden');

    collectionEditMode = false;

    // Filter by active topic
    var charsToShow;
    if (activeTopic === 'all') {
      charsToShow = collectionOrder;
    } else {
      charsToShow = collectionOrder.filter(function (ch) {
        return getTopicForChar(ch) === activeTopic;
      });
    }

    if (charsToShow.length === 0) {
      collectionEmpty.classList.remove('hidden');
      return;
    }

    charsToShow.forEach(function (ch) {
      const cell = document.createElement('div');
      cell.className = 'collection-cell';
      cell.dataset.char = ch;

      const charEl = document.createElement('span');
      charEl.className = 'collection-cell-char';
      charEl.textContent = ch;
      cell.appendChild(charEl);

      const indicator = document.createElement('div');
      indicator.className = 'collection-cell-indicator';
      const lc = getLearnCount(ch);
      indicator.style.background = getCollectionColor(lc);
      cell.appendChild(indicator);

      const deleteBtn = document.createElement('button');
      deleteBtn.className = 'collection-cell-delete';
      deleteBtn.textContent = '\u00d7';
      deleteBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        removeFromCollection(ch);
        renderCollectionGrid();
      });
      cell.appendChild(deleteBtn);

      // Tap to navigate to practice
      cell.addEventListener('click', function () {
        if (cell.classList.contains('edit-mode')) return;
        closeCollectionOverlay();
        input.value = ch;
        searchCharacter(ch);
      });

      // Long-press to toggle edit mode
      let holdTimer = null;
      cell.addEventListener('pointerdown', function () {
        holdTimer = setTimeout(function () {
          cell.classList.add('edit-mode');
          collectionEditMode = true;
        }, 500);
      });
      cell.addEventListener('pointerup', function () { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } });
      cell.addEventListener('pointerleave', function () { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } });

      collectionGrid.appendChild(cell);
    });
  }

  function openCollectionOverlay() {
    buildTopicBar();
    renderCollectionGrid();
    // Apply translations inside the overlay
    applyTranslations();
    collectionOverlay.classList.remove('hidden');
    track('collection_open', { count: collectionOrder.length });
  }

  function closeCollectionOverlay() {
    collectionOverlay.classList.add('hidden');
  }

  // ---- Topics ----
  function getTopicForChar(ch) {
    for (let i = 0; i < TOPICS.length; i++) {
      if (TOPICS[i].chars.indexOf(ch) !== -1) return TOPICS[i].id;
    }
    return null;
  }

  function getTopicLabel(topicId) {
    if (topicId === 'all') return t('topics.filter_all');
    for (let i = 0; i < TOPICS.length; i++) {
      if (TOPICS[i].id === topicId) return TOPICS[i].label[currentLang] || TOPICS[i].label.en;
    }
    return topicId;
  }

  function buildTopicBar() {
    topicBar.innerHTML = '';
    // "All" pill
    const allPill = document.createElement('button');
    allPill.className = 'topic-pill' + (activeTopic === 'all' ? ' active' : '');
    allPill.dataset.topic = 'all';
    allPill.textContent = t('topics.filter_all');
    allPill.addEventListener('click', function () {
      activeTopic = 'all';
      renderCollectionGrid();
      buildTopicBar();
    });
    topicBar.appendChild(allPill);

    // One pill per topic
    TOPICS.forEach(function (topic) {
      const collected = topic.chars.filter(function (ch) { return isInCollection(ch); });
      const count = collected.length;
      const pill = document.createElement('button');
      pill.className = 'topic-pill' + (activeTopic === topic.id ? ' active' : '') + ' add-all-pill';
      pill.dataset.topic = topic.id;

      // Label
      const labelSpan = document.createElement('span');
      labelSpan.textContent = topic.label[currentLang] || topic.label.en;
      pill.appendChild(labelSpan);

      // Count badge
      const countSpan = document.createElement('span');
      countSpan.className = 'topic-count';
      countSpan.textContent = count > 0 ? count.toString() : '0';
      pill.appendChild(countSpan);

      // Add-all icon (if not all collected)
      if (count < topic.chars.length) {
        const addIcon = document.createElement('span');
        addIcon.className = 'topic-add-icon';
        addIcon.textContent = ' +';
        pill.appendChild(addIcon);
      } else {
        pill.classList.add('added-all');
      }

      pill.addEventListener('click', function () {
        if (activeTopic === topic.id) {
          // Already on this topic — tap again to add all missing
          if (count < topic.chars.length) {
            topic.chars.forEach(function (ch) {
              addToCollection(ch);
            });
            renderCollectionGrid();
            buildTopicBar();
            updateCollectBtnState(currentChars.length === 1 ? currentChars[0] : null);
          }
        } else {
          activeTopic = topic.id;
          renderCollectionGrid();
          buildTopicBar();
        }
      });

      topicBar.appendChild(pill);
    });
  }

  // ---- Splash topics grid ----
  function buildSplashTopics() {
    splashTopicsGrid.innerHTML = '';
    TOPICS.forEach(function (topic) {
      var card = document.createElement('div');
      card.className = 'splash-topic-card';
      card.dataset.topic = topic.id;

      var nameEl = document.createElement('div');
      nameEl.className = 'splash-topic-card-name';
      nameEl.textContent = topic.label[currentLang] || topic.label.en;
      card.appendChild(nameEl);

      var infoEl = document.createElement('div');
      infoEl.className = 'splash-topic-card-info';
      var collectedCount = topic.chars.filter(function (ch) { return isInCollection(ch); }).length;
      infoEl.textContent = collectedCount + '/' + topic.chars.length + ' ' + t('collection.learned', { n: '' }).replace(/:\s*\{n\}x/g, '').trim();
      card.appendChild(infoEl);

      // Button row
      var btnRow = document.createElement('div');
      btnRow.style.cssText = 'display:flex;gap:6px;margin-top:2px;flex-wrap:wrap;';

      // Add all / done button
      var addBtn = document.createElement('button');
      addBtn.className = 'splash-topic-card-btn';
      if (collectedCount >= topic.chars.length) {
        addBtn.textContent = t('topics.add_all_done');
        addBtn.disabled = true;
        addBtn.style.opacity = '0.5';
      } else {
        addBtn.textContent = t('topics.add_all') + ' (' + (topic.chars.length - collectedCount) + ')';
        addBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          topic.chars.forEach(function (ch) { addToCollection(ch); });
          buildSplashTopics();
          updateCollectBtnState(currentChars.length === 1 ? currentChars[0] : null);
        });
      }
      btnRow.appendChild(addBtn);

      // View detail button
      var viewBtn = document.createElement('button');
      viewBtn.className = 'splash-topic-card-btn';
      viewBtn.textContent = t('topics.view_detail');
      viewBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        openTopicDetail(topic);
      });
      btnRow.appendChild(viewBtn);

      card.appendChild(btnRow);

      // Character preview row
      var previewRow = document.createElement('div');
      previewRow.style.cssText = 'display:flex;gap:2px;flex-wrap:wrap;margin-top:4px;';
      var previewChars = topic.chars.slice(0, 6).join(' ');
      var previewEl = document.createElement('span');
      previewEl.style.cssText = 'font-size:0.85rem;font-family:var(--font-cjk);color:var(--text-muted);';
      previewEl.textContent = previewChars;
      previewRow.appendChild(previewEl);
      if (topic.chars.length > 6) {
        var moreEl = document.createElement('span');
        moreEl.style.cssText = 'font-size:0.7rem;color:var(--text-muted);margin-left:3px;';
        moreEl.textContent = '+' + (topic.chars.length - 6);
        previewRow.appendChild(moreEl);
      }
      card.appendChild(previewRow);

      // Tap card to see all
      card.addEventListener('click', function () {
        openTopicDetail(topic);
      });

      splashTopicsGrid.appendChild(card);
    });
  }

  // ---- Topic detail overlay ----
  function openTopicDetail(topic) {
    topicDetailTitle.textContent = topic.label[currentLang] || topic.label.en;
    topicDetailGrid.innerHTML = '';

    var allCollected = topic.chars.every(function (ch) { return isInCollection(ch); });
    if (allCollected) {
      topicDetailAddAllBtn.textContent = t('topics.add_all_done');
      topicDetailAddAllBtn.disabled = true;
      topicDetailAddAllBtn.style.opacity = '0.5';
      topicDetailAddAllBtn.style.cursor = 'default';
    } else {
      topicDetailAddAllBtn.textContent = t('topics.add_all') + ' (' + (topic.chars.length - topic.chars.filter(function (ch) { return isInCollection(ch); }).length) + ')';
      topicDetailAddAllBtn.disabled = false;
      topicDetailAddAllBtn.style.opacity = '';
      topicDetailAddAllBtn.style.cursor = '';
    }

    topic.chars.forEach(function (ch) {
      var cell = document.createElement('div');
      cell.className = 'collection-cell';
      cell.dataset.char = ch;

      var charEl = document.createElement('span');
      charEl.className = 'collection-cell-char';
      charEl.textContent = ch;
      cell.appendChild(charEl);

      var indicator = document.createElement('div');
      indicator.className = 'collection-cell-indicator';
      var lc = getLearnCount(ch);
      indicator.style.background = getCollectionColor(lc);
      cell.appendChild(indicator);

      // Toggle add/remove button
      var toggleBtn = document.createElement('button');
      toggleBtn.style.cssText = 'position:absolute;top:2px;right:2px;width:22px;height:22px;border-radius:50%;border:2px solid var(--surface);font-size:1.1rem;font-weight:700;line-height:1;display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:2;-webkit-tap-highlight-color:transparent;touch-action:manipulation;';
      if (isInCollection(ch)) {
        toggleBtn.style.background = 'var(--success)';
        toggleBtn.style.color = '#fff';
        toggleBtn.textContent = '\u2713';
      } else {
        toggleBtn.style.background = 'var(--accent)';
        toggleBtn.style.color = '#fff';
        toggleBtn.textContent = '+';
      }
      toggleBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (isInCollection(ch)) {
          removeFromCollection(ch);
        } else {
          addToCollection(ch);
        }
        openTopicDetail(topic);
      });
      cell.appendChild(toggleBtn);

      cell.addEventListener('click', function () {
        closeTopicDetail();
        searchCharacter(ch);
      });

      topicDetailGrid.appendChild(cell);
    });

    applyTranslations();
    topicDetailOverlay.classList.remove('hidden');
    track('topic_detail_open', { topic: topic.id, count: topic.chars.length });
  }

  function closeTopicDetail() {
    topicDetailOverlay.classList.add('hidden');
    buildSplashTopics();
    updateCollectBtnState(currentChars.length === 1 ? currentChars[0] : null);
  }

  // ---- Go home (return to splash) ----
  function goHome() {
    // Close any open overlays
    collectionOverlay.classList.add('hidden');
    topicDetailOverlay.classList.add('hidden');
    aboutOverlay.classList.add('hidden');
    easterOverlay.classList.add('hidden');
    learnOverlay.classList.add('hidden');
    // Hide result panel, show splash
    resultPanel.classList.add('hidden');
    splash.classList.remove('hidden');
    location.hash = '';
    currentChars = [];
    currentQuery = '';
    input.value = '';
    // Clear animation / practice canvases
    animTarget.innerHTML = '<div class="canvas-placeholder" data-i18n="splash.text"></div>';
    practiceTarget.innerHTML = '';
    quizActive = false;
    animWriters.forEach(function (w) { try { w && w.removeQuiz && w.removeQuiz(); } catch (e) {} });
    animWriters = [];
    quizWriters = {};
    // Reset practice state
    practicePos = 0;
    resetQuizState();
    // Refresh splash topics
    buildSplashTopics();
    applyTranslations();
    track('go_home');
  }

  // ---- Practice mode persistence ----
  function loadModePreference() {
    const saved = localStorage.getItem('hanzi-mode');
    if (saved === 'guided' || saved === 'repeat') practiceMode = saved;
    const savedCount = localStorage.getItem('hanzi-repeat-count');
    if (savedCount) repeatCount = parseInt(savedCount, 10) || 3;
  }
  function saveModePreference() {
    localStorage.setItem('hanzi-mode', practiceMode);
    localStorage.setItem('hanzi-repeat-count', String(repeatCount));
  }
  function updateModeUI() {
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === practiceMode);
    });
    const repeatBtn = $('#repeatModeBtn');
    if (practiceMode === 'repeat') {
      repeatBtn.innerHTML = t('mode.repeat') + ' ' + repeatCount + 'x';
    } else {
      repeatBtn.innerHTML = t('mode.repeat');
    }
  }

  // ---- Easter egg overlay ----
  function showEasterOverlay(count, glyph) {
    if (count === 100) {
      easterMessage.textContent = t('mode.easter_egg_100', { glyph, n: count });
    } else if (count === 50) {
      easterMessage.textContent = t('mode.easter_egg_50');
    }
    easterOverlay.classList.remove('hidden');
  }
  easterOkBtn.addEventListener('click', () => {
    easterOverlay.classList.add('hidden');
  });

  // ---- About / Help overlay ----
  function showAboutOverlay() {
    // Set version from the global constant (defined in index.html)
    aboutVersion.textContent = typeof APP_VERSION !== 'undefined' ? APP_VERSION : '?';
    // Apply translations inside the overlay since it may not have been visible at init
    applyTranslations();
    aboutOverlay.classList.remove('hidden');
  }
  function hideAboutOverlay() {
    aboutOverlay.classList.add('hidden');
  }
  helpBtn.addEventListener('click', showAboutOverlay);
  aboutCloseBtn.addEventListener('click', hideAboutOverlay);
  aboutDismissBtn.addEventListener('click', hideAboutOverlay);
  aboutOverlay.addEventListener('click', (e) => {
    if (e.target === aboutOverlay) hideAboutOverlay();
  });

  learnBtn.addEventListener('click', () => {
    dismissLearnHint();
    const ch = currentChars.length === 1 ? currentChars[0] : null;
    if (ch) startLearnMode(ch);
  });
  learnCloseBtn.addEventListener('click', closeLearnMode);
  learnOverlay.addEventListener('click', (e) => {
    if (e.target === learnOverlay && !learnActive) closeLearnMode();
  });

  // ---- Practice tab ----
  function setupPractice() {
    practiceTarget.innerHTML = '';
    quizWriters = {};
    practicePos = 0;
    easterOverlay.classList.add('hidden');
    loadOutlinePreference();
    loadModePreference();
    repeatRemaining = repeatCount;
    updateModeUI();
    practiceSize = Math.min(computePracticeCanvasSize() + 20, 320);
    updatePracticeChrome();
    loadPracticeChar();
  }

  function loadPracticeChar() {
    const ch = currentChars[practicePos];
    if (!ch) return;

    const size = practiceSize || Math.min(computePracticeCanvasSize() + 20, 320);
    const pad = 8;

    practiceTarget.innerHTML = '';

    const wrapper = document.createElement('div');
    wrapper.className = 'practice-writer-wrapper';
    wrapper.style.position = 'relative';
    wrapper.style.width = size + 'px';
    wrapper.style.height = size + 'px';
    wrapper.style.margin = '0 auto';
    practiceTarget.appendChild(wrapper);

    const gridSvg = createGridSvg(size, size, pad);
    gridSvg.style.position = 'absolute';
    gridSvg.style.top = '0';
    gridSvg.style.left = '0';
    gridSvg.style.pointerEvents = 'none';
    wrapper.appendChild(gridSvg);

    const hwDiv = document.createElement('div');
    hwDiv.style.width = size + 'px';
    hwDiv.style.height = size + 'px';
    wrapper.appendChild(hwDiv);

    const writer = HanziWriter.create(hwDiv, ch, {
      width: size,
      height: size,
      padding: pad,
      strokeColor: isDarkTheme() ? '#e0e0ee' : '#555',
      radicalColor: '#e74c3c',
      outlineColor: isDarkTheme() ? '#666' : '#ccc',
      drawingColor: drawingColor(),
      drawingWidth: 5,
      showCharacter: false,
      showOutline: outlineVisible,
      showHintAfterMisses: 3,
      highlightOnComplete: true,
      ...(practiceMode === 'guided' ? {
        strokeAnimationSpeed: 0.4,
        strokeHighlightSpeed: 1.0,
        strokeFadeDuration: 500,
      } : {}),
      renderer: 'svg'
    });
    quizWriters[ch] = writer;
    outlineToggleBtn.setAttribute('data-i18n-title', outlineVisible ? 'outline.hide' : 'outline.show');
    outlineToggleBtn.title = outlineVisible ? t('outline.hide') : t('outline.show');
    if (!outlineVisible) {
      writer.hideOutline({ duration: 0 });
    }
    startQuizOnWriter(writer, ch);
  }

  function startQuizOnWriter(writer, ch) {
    if (!writer) return;
    writer.cancelQuiz();
    writer.hideCharacter({ duration: 0 });
    if (outlineVisible) {
      writer.showOutline({ duration: 0 });
    } else {
      writer.hideOutline({ duration: 0 });
    }
    currentNextStroke = 0;
    quizActive = true;

    // For guided mode, show initial hint immediately
    if (practiceMode === 'guided') {
      HanziWriter.loadCharacterData(ch).then((data) => {
        const total = data.strokes.length;
        quizStatus.textContent = t('mode.guided_prompt', { num: 1, total });
        quizProgress.textContent = t('practice.stroke_correct', { num: 1, remaining: total - 1 });
        writer.highlightStroke(0);
        // currentNextStroke stays 0 until the user actually draws the first stroke
      }).catch(() => {
        quizStatus.textContent = t('practice.draw_strokes', { char: ch });
      });
    } else {
      quizStatus.textContent = t('practice.draw_strokes', { char: ch });
      if (practiceMode === 'repeat') {
        quizProgress.textContent = t('mode.repeat_count') + ' ' + repeatRemaining + '/' + repeatCount + 'x';
      } else {
        quizProgress.textContent = '';
      }
    }

    const quizOpts = {
      showHintAfterMisses: practiceMode === 'guided' ? 1 : 3,
      onComplete: function (data) {
        if (practiceMode === 'guided') {
          quizStatus.textContent = t('practice.complete', { char: ch });
          quizProgress.textContent = data.totalMistakes === 0 ? t('practice.perfect') : t('practice.mistakes', { n: data.totalMistakes });
          quizActive = false;
          track('practice_complete', { char: ch, mode: 'guided', mistakes: data.totalMistakes, perfect: data.totalMistakes === 0 });
        } else if (practiceMode === 'repeat') {
          repeatRemaining--;
          if (repeatRemaining > 0) {
            // Re-quiz the same character
            setTimeout(() => startQuizOnWriter(writer, ch), 600);
            const label = t('mode.repeat_count') + ' ' + repeatRemaining + '/' + repeatCount + 'x';
            quizStatus.textContent = label;
            quizProgress.textContent = t('practice.complete', { char: ch });
          } else {
            quizStatus.textContent = t('practice.complete', { char: ch });
            quizProgress.textContent = data.totalMistakes === 0 ? t('practice.perfect') : t('practice.mistakes', { n: data.totalMistakes });
            quizActive = false;
            repeatRemaining = repeatCount; // reset for next time
            track('practice_complete', { char: ch, mode: 'repeat', reps: repeatCount, mistakes: data.totalMistakes, perfect: data.totalMistakes === 0 });
          }
        } else {
          // Free mode
          quizStatus.textContent = t('practice.complete', { char: ch });
          quizProgress.textContent = data.totalMistakes === 0 ? t('practice.perfect') : t('practice.mistakes', { n: data.totalMistakes });
          quizActive = false;
          track('practice_complete', { char: ch, mode: 'free', mistakes: data.totalMistakes, perfect: data.totalMistakes === 0 });
        }
      },
      onCorrectStroke: function (data) {
        currentNextStroke = data.strokeNum + 1;
        if (practiceMode === 'guided') {
          const total = data.strokesRemaining + data.strokeNum + 1;
          quizStatus.textContent = t('mode.guided_prompt', { num: data.strokeNum + 1, total });
          quizProgress.textContent = t('practice.stroke_correct', { num: data.strokeNum + 1, remaining: data.strokesRemaining });
          // Auto-highlight next stroke after a brief pause
          if (data.strokesRemaining > 0) {
            setTimeout(() => {
              writer.highlightStroke(data.strokeNum + 1);
            }, 350);
          }
        } else {
          quizProgress.textContent = t('practice.stroke_correct', { num: data.strokeNum + 1, remaining: data.strokesRemaining });
        }
      },
      onMistake: function (data) {
        quizProgress.textContent = t('practice.stroke_mistake', { num: data.strokeNum + 1, mistakes: data.mistakesOnStroke });
      }
    };
    writer.quiz(quizOpts);
  }

  function toggleOutline() {
    const writer = getQuizWriter();
    if (!writer) return;
    if (outlineVisible) {
      writer.hideOutline({ duration: 200 });
      outlineVisible = false;
      saveOutlinePreference();
      outlineToggleBtn.setAttribute('data-i18n-title', 'outline.show');
      outlineToggleBtn.title = t('outline.show');
      outlineToggleBtn.classList.remove('active');
      quizStatus.textContent = t('practice.draw_no_outline');
    } else {
      writer.showOutline({ duration: 200 });
      outlineVisible = true;
      saveOutlinePreference();
      outlineToggleBtn.setAttribute('data-i18n-title', 'outline.hide');
      outlineToggleBtn.title = t('outline.hide');
      outlineToggleBtn.classList.add('active');
      quizStatus.textContent = t('practice.draw');
    }
  }

  function resetPractice() {
    const ch = currentChars[practicePos];
    if (!ch) return;
    loadPracticeChar();
  }

  function updatePracticeChrome() {
    const nav = $('#charNavigator');
    if (currentChars.length <= 1) {
      charCounter.textContent = '';
      nav.classList.add('hidden');
    } else {
      charCounter.textContent = `${currentChars[practicePos]}  (${practicePos + 1} / ${currentChars.length})`;
      nav.classList.remove('hidden');
      prevCharBtn.disabled = practicePos === 0;
      nextCharBtn.disabled = practicePos === currentChars.length - 1;
    }
  }

  function prevChar() {
    if (practicePos > 0) {
      practicePos--;
      loadPracticeChar();
      updatePracticeChrome();
    }
  }
  function nextChar() {
    if (practicePos < currentChars.length - 1) {
      practicePos++;
      loadPracticeChar();
      updatePracticeChrome();
    }
  }

  function getQuizWriter() {
    return quizWriters[currentChars[practicePos]] || null;
  }

  function showHint() {
    const writer = getQuizWriter();
    if (!writer || !quizActive) return;

    const strokeNum = currentNextStroke;

    HanziWriter.loadCharacterData(currentChars[practicePos]).then((data) => {
      if (strokeNum < data.strokes.length) {
        writer.highlightStroke(strokeNum);
        quizStatus.textContent = t('hint.highlighted', { num: strokeNum + 1, total: data.strokes.length });
      } else {
        quizStatus.textContent = t('hint.done');
      }
    }).catch(() => {
      writer.highlightStroke(0);
      quizStatus.textContent = t('hint.first');
    });
  }

  function resetQuizState(updateChrome) {
    quizActive = false;
    quizStatus.textContent = t('practice.draw');
    quizProgress.textContent = '';
    if (updateChrome !== false) updatePracticeChrome();
  }

  // ---- Random ----
  function randomCharacter() {
    const keys = Object.keys(HANZI_DICT).filter((k) => k.length === 1);
    if (keys.length === 0) return;
    const randomChar = keys[Math.floor(Math.random() * keys.length)];
    input.value = randomChar;
    track('random_char', { char: randomChar });
    searchCharacter(randomChar);
  }

  // ---- Tabs ----
  function switchTab(tabId) {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach((t) => t.classList.remove('active'));
    document.querySelector(`.tab-btn[data-tab="${tabId}"]`).classList.add('active');
    document.getElementById('tab' + tabId.charAt(0).toUpperCase() + tabId.slice(1)).classList.add('active');
    if (tabId === 'practice' && currentChars.length) {
      const writer = getQuizWriter();
      const ch = currentChars[practicePos];
      if (writer && !quizActive) {
        startQuizOnWriter(writer, ch);
      }
    }
  }

  // ---- Events ----
  function bindEvents() {
    searchBtn.addEventListener('click', () => {
      autoList.classList.add('hidden');
      searchCharacter(input.value);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        autoList.classList.add('hidden');
        searchCharacter(input.value);
      }
    });
    input.addEventListener('input', showAutocomplete);
    input.addEventListener('blur', () => {
      setTimeout(() => autoList.classList.add('hidden'), 200);
    });
    input.addEventListener('focus', () => {
      if (input.value.length >= 2) showAutocomplete();
    });

    autoList.addEventListener('click', (e) => {
      const btn = e.target.closest('.auto-item');
      if (btn) {
        selectAuto(btn.dataset.char);
      }
    });

    randomBtn.addEventListener('click', randomCharacter);
    themeToggle.addEventListener('click', toggleTheme);

    document.querySelectorAll('.tab-btn').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));

    playBtn.addEventListener('click', playAnimation);
    loopBtn.addEventListener('click', toggleLoop);
    speedBtns.forEach((btn) => btn.addEventListener('click', () => setAnimationSpeed(btn.dataset.speed)));

    outlineToggleBtn.addEventListener('click', toggleOutline);
    resetQuizBtn.addEventListener('click', resetPractice);
    showHintBtn.addEventListener('click', showHint);
    prevCharBtn.addEventListener('click', prevChar);
    nextCharBtn.addEventListener('click', nextChar);

    // Practice mode selector
    document.querySelectorAll('.mode-btn').forEach((btn) => btn.addEventListener('click', () => {
      if (btn.dataset.mode === 'repeat' && practiceMode === 'repeat') {
        // Cycle repeat count
        const opts = [3, 5, 10, 20, 50, 100];
        let idx = opts.indexOf(repeatCount);
        if (idx === -1 || idx >= opts.length - 1) idx = 0; else idx++;
        const newCount = opts[idx];
        repeatCount = newCount;
        repeatRemaining = repeatCount;
        saveModePreference();
        updateModeUI();

        // Show easter egg overlay for 50 or 100
        if (newCount === 50 || newCount === 100) {
          const ch = currentChars[practicePos] || '';
          showEasterOverlay(newCount, ch);
        }

        if (currentChars.length) {
          const ch = currentChars[practicePos];
          if (ch) loadPracticeChar();
        }
      } else if (btn.dataset.mode !== practiceMode) {
        practiceMode = btn.dataset.mode;
        if (practiceMode === 'repeat') {
          repeatRemaining = repeatCount;
        }
        saveModePreference();
        updateModeUI();
        if (currentChars.length) {
          const ch = currentChars[practicePos];
          if (ch) loadPracticeChar();
        }
      }
    }));

    // Language switch
    $('#langToggle').addEventListener('click', () => {
      const next = currentLang === 'en' ? 'ru' : 'en';
      switchLanguage(next);
      updateLangToggle();
      track('lang_toggle', { lang: next });
      onLangChange();
    });
    // Listen for langchange event from i18n.js (in case it's triggered programmatically)
    document.addEventListener('langchange', onLangChange);

    // Collection events
    collectBtn.addEventListener('click', function () {
      const ch = currentChars.length === 1 ? currentChars[0] : null;
      if (!ch) return;
      if (isInCollection(ch)) {
        removeFromCollection(ch);
      } else {
        addToCollection(ch);
      }
      updateCollectBtnState(ch);
    });

    // Home button (logo area)
    homeBtn.addEventListener('click', goHome);

    collectionBtn.addEventListener('click', openCollectionOverlay);
    collectionCloseBtn.addEventListener('click', closeCollectionOverlay);
    collectionOverlay.addEventListener('click', function (e) {
      if (e.target === collectionOverlay) closeCollectionOverlay();
    });

    // Topic detail events
    topicDetailCloseBtn.addEventListener('click', closeTopicDetail);
    topicDetailOverlay.addEventListener('click', function (e) {
      if (e.target === topicDetailOverlay) closeTopicDetail();
    });
    topicDetailAddAllBtn.addEventListener('click', function () {
      // Find which topic is open by reading the title
      if (!topicDetailTitle.textContent) return;
      // Find the topic by matching the title
      var title = topicDetailTitle.textContent;
      for (var i = 0; i < TOPICS.length; i++) {
        var label = TOPICS[i].label[currentLang] || TOPICS[i].label.en;
        if (label === title) {
          TOPICS[i].chars.forEach(function (ch) { addToCollection(ch); });
          openTopicDetail(TOPICS[i]);
          updateCollectBtnState(currentChars.length === 1 ? currentChars[0] : null);
          break;
        }
      }
    });

    window.addEventListener('resize', () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (currentChars.length) {
          loadAnimationWriters();
          setupPractice();
          resetAnimationButtons();
        }
      }, 200);
    });
  }

  // ---- Responsive ----
  let resizeTimer = null;

  // ---- Entry ----
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();