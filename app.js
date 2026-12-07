/**
 * 글로벌 인사이트 뉴스 아카이브 — Front Page (Today's Edition) & List Search App
 */

(function () {
  "use strict";

  const ARCHIVE = window.GLOBAL_INSIGHT_ARCHIVE;
  if (!ARCHIVE) {
    document.getElementById("mainContent").innerHTML =
      "<p>데이터를 불러오지 못했습니다. build_web_archive.py를 먼저 실행해 주세요.</p>";
    return;
  }

  // Fast lookup map: "YYYY-MM-DD|country" -> archive record
  const RECORDS_BY_DATE_COUNTRY = new Map();
  for (let i = 0; i < ARCHIVE.records.length; i++) {
    const r = ARCHIVE.records[i];
    RECORDS_BY_DATE_COUNTRY.set(`${r.d}|${r.c}`, r);
  }

  // Unique sorted dates descending (index 0 = latest / today's edition)
  const ALL_DATES = Array.from(new Set(ARCHIVE.records.map((r) => r.d))).sort().reverse();
  const ALL_DATES_SET = new Set(ALL_DATES);
  const LATEST_DATE = ALL_DATES[0] || "";
  const MIN_DATE = ARCHIVE.stats.min_date || "2025-10-15";
  const ALL_YEARS = Array.from(new Set(ALL_DATES.map((d) => Number(d.slice(0, 4))))).sort((a, b) => b - a);

  const state = {
    mode: "frontpage", // "frontpage" | "search"
    currentDate: LATEST_DATE,
    calYear: Number((LATEST_DATE || "2026-11-07").slice(0, 4)),
    calMonth: Number((LATEST_DATE || "2026-11-07").slice(5, 7)),
    query: "",
    country: "ALL",
    category: "ALL",
    month: "ALL",
    searchLimit: 60,
  };

  // DOM Elements
  const elSinceLabel = document.getElementById("sinceLabel");
  const elFooterSince = document.getElementById("footerSince");
  const elMastheadSub = document.getElementById("mastheadSub");
  const elToggleSearchBtn = document.getElementById("toggleSearchBtn");
  const elSearchDrawer = document.getElementById("searchDrawer");
  const elSearchForm = document.getElementById("searchForm");
  const elSearchInput = document.getElementById("searchInput");
  const elCountrySelect = document.getElementById("countrySelect");
  const elCategorySelect = document.getElementById("categorySelect");
  const elMonthSelect = document.getElementById("monthSelect");
  const elResetSearchBtn = document.getElementById("resetSearchBtn");
  const elHomeTitleBtn = document.getElementById("homeTitleBtn");
  const elEditionBar = document.getElementById("editionBar");
  const elCalendarTriggerWrap = document.getElementById("calendarTriggerWrap");
  const elCurrentEditionLabel = document.getElementById("currentEditionLabel");
  const elCalendarPopover = document.getElementById("calendarPopover");
  const elCalPrevMonthBtn = document.getElementById("calPrevMonthBtn");
  const elCalNextMonthBtn = document.getElementById("calNextMonthBtn");
  const elCalYearSelect = document.getElementById("calYearSelect");
  const elCalMonthSelect = document.getElementById("calMonthSelect");
  const elCalDaysGrid = document.getElementById("calDaysGrid");
  const elCalGoLatestBtn = document.getElementById("calGoLatestBtn");
  const elCalCloseBtn = document.getElementById("calCloseBtn");
  const elPrevDateBtn = document.getElementById("prevDateBtn");
  const elNextDateBtn = document.getElementById("nextDateBtn");
  const elTodayDateBtn = document.getElementById("todayDateBtn");
  const elEditionYoutubeArea = document.getElementById("editionYoutubeArea");
  const elMainContent = document.getElementById("mainContent");
  const ANALYSIS = window.GLOBAL_INSIGHT_ANALYSIS || {};

  const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
  const CAT_LABELS = {
    POLITICS: "정치·외교",
    ECONOMY: "경제·기술",
    SOCIETY: "문화·사회",
  };

  function formatDotDate(dateStr) {
    const p = dateStr.split("-");
    if (p.length !== 3) return dateStr;
    return `${p[0]}. ${p[1]}. ${p[2]}.`;
  }

  function formatKoreanDate(dateStr) {
    const parts = dateStr.split("-");
    if (parts.length !== 3) return dateStr;
    const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    const w = WEEKDAYS[dt.getDay()] || "";
    return `${parts[0]}년 ${Number(parts[1])}월 ${Number(parts[2])}일 (${w})`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function highlightText(text, rawQuery) {
    const safe = escapeHtml(text);
    if (!rawQuery) return safe;
    const terms = rawQuery
      .trim()
      .split(/\s+/)
      .filter((t) => t.length >= 1)
      .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    if (terms.length === 0) return safe;
    const re = new RegExp(`(${terms.join("|")})`, "gi");
    return safe.replace(re, '<mark class="kw-hit">$1</mark>');
  }

  const STOP_WORDS = new Set([
    "가운데", "따르면", "통해", "위해", "대한", "관련해", "관련", "대해",
    "최근", "이번", "오는", "지난", "오늘", "내일", "올해", "현재", "향후",
    "밝혔다", "발표했다", "전했다", "보도했다", "나타났다", "강조했다", "말했다",
    "있다", "했다", "이다", "것으로", "이어", "함께", "대규모", "주요", "본격",
    "추진", "진행", "개최", "예정", "발생", "기록", "수준", "영향", "우려"
  ]);

  function buildGoogleNewsUrl(text, countryKey, dateStr, preQuery) {
    let q = preQuery && String(preQuery).trim();

    if (!q) {
      const cMeta = ARCHIVE.countries[countryKey];
      const countryKo = countryKey === "korea" ? "" : cMeta ? cMeta.ko : countryKey;

      const cleaned = String(text)
        .replace(/\([^)]*\)/g, " ")
        .replace(/['"“”‘’\[\]《》<>]/g, " ")
        .slice(0, 95);

      const rawTokens = cleaned.split(/[\s,.:;·/]+/).filter(Boolean);
      const keywords = [];

      if (countryKo && !cleaned.includes(countryKo)) {
        keywords.push(countryKo);
      }

      for (let i = 0; i < rawTokens.length; i++) {
        let tok = rawTokens[i];
        const stripped = tok.replace(/(은|는|이|가|을|를|의|에|에서|으로|로|과|와|며|고|도|만|부터|까지)$/, "");
        if (stripped.length >= 2) {
          tok = stripped;
        }
        if (tok.length < 2) continue;
        if (/^\d+(년|월|일|명|건|차)$/.test(tok)) continue;
        if (STOP_WORDS.has(tok)) continue;
        if (!keywords.includes(tok)) {
          keywords.push(tok);
        }
        if (keywords.length >= 4) break;
      }

      q = keywords.join(" ") || `${countryKo || "한국"}`;
    }

    const parts = String(dateStr || "").split("-");
    const ymSuffix =
      parts.length >= 2 ? `${parts[0]}년 ${Number(parts[1])}월` : "";
    const fullQuery = [q, ymSuffix, "뉴스"].filter(Boolean).join(" ");
    return `https://www.google.com/search?q=${encodeURIComponent(fullQuery)}`;
  }

  function isMobileDevice() {
    return (
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "") ||
      Boolean(window.matchMedia && window.matchMedia("(max-width: 768px)").matches)
    );
  }

  function initMetadataAndFilters() {
    const sinceDot = `Since ${formatDotDate(MIN_DATE)}`;
    elSinceLabel.textContent = sinceDot;
    elFooterSince.textContent = sinceDot;
    elMastheadSub.textContent = `${sinceDot} · 각국 현지 언론 기반 글로벌 일일 팩트 브리핑`;

    // Populate Country Select (Clean names only, no item counts)
    Object.keys(ARCHIVE.countries).forEach((ck) => {
      const cMeta = ARCHIVE.countries[ck];
      const opt = document.createElement("option");
      opt.value = ck;
      opt.textContent = `${cMeta.flag} ${cMeta.ko} (${cMeta.en})`;
      elCountrySelect.appendChild(opt);
    });

    // Populate Month Select
    ARCHIVE.months.forEach((ym) => {
      const opt = document.createElement("option");
      opt.value = ym;
      opt.textContent = `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월`;
      elMonthSelect.appendChild(opt);
    });

    // Populate Calendar Year & Month Selects
    ALL_YEARS.forEach((yr) => {
      const opt = document.createElement("option");
      opt.value = String(yr);
      opt.textContent = `${yr}년`;
      elCalYearSelect.appendChild(opt);
    });

    for (let m = 1; m <= 12; m++) {
      const opt = document.createElement("option");
      opt.value = String(m);
      opt.textContent = `${m}월`;
      elCalMonthSelect.appendChild(opt);
    }
  }

  function renderCalendarGrid() {
    const yr = state.calYear;
    const mo = state.calMonth;
    elCalYearSelect.value = String(yr);
    elCalMonthSelect.value = String(mo);

    const firstDayOfWeek = new Date(yr, mo - 1, 1).getDay();
    const daysInMonth = new Date(yr, mo, 0).getDate();
    const ymPrefix = `${yr}-${String(mo).padStart(2, "0")}`;

    const cells = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push(`<div class="cal-day-cell cal-day-empty"></div>`);
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dStr = `${ymPrefix}-${String(d).padStart(2, "0")}`;
      const isAvail = ALL_DATES_SET.has(dStr);
      const isSel = dStr === state.currentDate;
      const hasBroadcast = Boolean(ARCHIVE.broadcasts[dStr]);

      if (isAvail) {
        const dotHtml = hasBroadcast ? `<span class="cal-day-dot" title="유튜브 방송 있음"></span>` : "";
        const selClass = isSel ? " cal-day-selected" : "";
        cells.push(
          `<button type="button" class="cal-day-cell cal-day-available${selClass}" data-date="${dStr}" title="${dStr} 발행 지면 보기">
            <span>${d}</span>
            ${dotHtml}
          </button>`
        );
      } else {
        cells.push(
          `<button type="button" class="cal-day-cell cal-day-disabled" disabled title="수집된 뉴스 없음">
            <span>${d}</span>
          </button>`
        );
      }
    }

    elCalDaysGrid.innerHTML = cells.join("");
  }

  function openCalendarPopover() {
    const parts = (state.currentDate || LATEST_DATE).split("-");
    if (parts.length === 3) {
      state.calYear = Number(parts[0]);
      state.calMonth = Number(parts[1]);
    }
    renderCalendarGrid();
    elCalendarPopover.hidden = false;
    elCurrentEditionLabel.setAttribute("aria-expanded", "true");
  }

  function closeCalendarPopover() {
    elCalendarPopover.hidden = true;
    elCurrentEditionLabel.setAttribute("aria-expanded", "false");
  }

  function getGeoSimGlobalTension(dateStr) {
    const gs = window.GEOSIM_SUMMARY;
    if (!gs || !gs.globalTension) return null;
    if (typeof gs.globalTension[dateStr] === "number") return gs.globalTension[dateStr];
    return null;
  }

  function getGeoSimCountryStatus(dateStr, countryKey) {
    const gs = window.GEOSIM_SUMMARY;
    if (!gs || !gs.statusByDate) return null;
    const targetDate = dateStr || LATEST_DATE;
    const dayMap = gs.statusByDate[targetDate];
    if (dayMap && dayMap[countryKey]) return dayMap[countryKey];
    const dates = gs.dates || [];
    for (let i = dates.length - 1; i >= 0; i--) {
      const d = dates[i];
      if (d <= targetDate && gs.statusByDate[d] && gs.statusByDate[d][countryKey]) {
        return gs.statusByDate[d][countryKey];
      }
    }
    return null;
  }

  function renderCountryMiniTrend(dateStr, countryKey, simUrl) {
    const gs = window.GEOSIM_SUMMARY;
    if (!gs || !gs.dates || !gs.statusByDate) return "";
    const targetDate = dateStr || LATEST_DATE;
    const endIdx = gs.dates.indexOf(targetDate);
    if (endIdx < 0) return "";

    const [ey, em, ed] = targetDate.split("-").map(Number);
    const cutoffDate = new Date(Date.UTC(ey - 1, em - 1, ed)).toISOString().slice(0, 10);

    const rawPts = [];
    for (let i = 0; i <= endIdx; i++) {
      const d = gs.dates[i];
      if (d < cutoffDate) continue;
      const st = (gs.statusByDate[d] || {})[countryKey];
      if (st) {
        rawPts.push({
          d,
          score: st.score,
          dip: st.dip ?? st.score,
          dom: st.dom ?? st.score,
          eco: st.eco ?? st.score,
        });
      }
    }
    if (rawPts.length < 2) return "";

    const radius = rawPts.length > 180 ? 3 : rawPts.length > 80 ? 2 : rawPts.length > 35 ? 1 : 0;
    const smoothed = radius === 0 ? rawPts : rawPts.map((p, idx) => {
      if (idx === 0 || idx === rawPts.length - 1) return p;
      const lo = Math.max(0, idx - radius);
      const hi = Math.min(rawPts.length - 1, idx + radius);
      let sScore = 0, sDip = 0, sDom = 0, sEco = 0;
      const cnt = hi - lo + 1;
      for (let j = lo; j <= hi; j++) {
        sScore += rawPts[j].score;
        sDip += rawPts[j].dip;
        sDom += rawPts[j].dom;
        sEco += rawPts[j].eco;
      }
      return { d: p.d, score: sScore / cnt, dip: sDip / cnt, dom: sDom / cnt, eco: sEco / cnt };
    });

    const MAX_PTS = 48;
    let pts = smoothed;
    if (smoothed.length > MAX_PTS) {
      pts = [];
      for (let k = 0; k < MAX_PTS; k++) {
        pts.push(smoothed[Math.round((k / (MAX_PTS - 1)) * (smoothed.length - 1))]);
      }
    }

    const W = 210, H = 64, PAD = 4;
    const xAt = (idx) => PAD + (idx / (pts.length - 1)) * (W - PAD * 2);
    const yAt = (val) => H - PAD - ((Math.max(10, Math.min(95, val)) - 10) / 85) * (H - PAD * 2);
    const clampY = (y) => Math.max(PAD, Math.min(H - PAD, y));

    const toPath = (key) => {
      const coords = pts.map((p, idx) => ({ x: xAt(idx), y: yAt(p[key]) }));
      let dStr = `M ${coords[0].x.toFixed(1)},${coords[0].y.toFixed(1)}`;
      const t = 0.7;
      for (let i = 0; i < coords.length - 1; i++) {
        const p0 = coords[Math.max(0, i - 1)];
        const p1 = coords[i];
        const p2 = coords[i + 1];
        const p3 = coords[Math.min(coords.length - 1, i + 2)];
        const cp1x = p1.x + ((p2.x - p0.x) / 6) * t;
        const cp1y = clampY(p1.y + ((p2.y - p0.y) / 6) * t);
        const cp2x = p2.x - ((p3.x - p1.x) / 6) * t;
        const cp2y = clampY(p2.y - ((p3.y - p1.y) / 6) * t);
        dStr += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
      }
      return dStr;
    };

    const last = rawPts[rawPts.length - 1];
    const lx = xAt(pts.length - 1).toFixed(1);
    const ly = yAt(last.score).toFixed(1);
    const scorePath = toPath("score");
    const areaPath = `${scorePath} L ${lx},${H - PAD} L ${PAD},${H - PAD} Z`;

    return `
      <button type="button" class="mini-trend-box js-open-trend-modal" data-country="${escapeHtml(countryKey)}" data-date="${escapeHtml(targetDate)}" aria-haspopup="dialog" title="클릭하여 상세 긴장도 그래프 및 주요 기사 보기">
        <div class="mini-trend-head">
          <span class="mini-trend-title">긴장도 추이 (1년) · 상세 🔍</span>
          <span class="mini-trend-legend">
            <span><i style="background:#111111"></i>종합</span>
            <span><i style="background:#dc2626"></i>외교/정치</span>
            <span><i style="background:#eab308"></i>경제</span>
            <span><i style="background:#2563eb"></i>사회</span>
          </span>
        </div>
        <svg class="mini-trend-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="최근 1년 긴장도 추이">
          <line x1="${PAD}" y1="${yAt(68).toFixed(1)}" x2="${W - PAD}" y2="${yAt(68).toFixed(1)}" stroke="rgba(220,38,38,0.28)" stroke-dasharray="3 3" stroke-width="0.8" />
          <line x1="${PAD}" y1="${yAt(48).toFixed(1)}" x2="${W - PAD}" y2="${yAt(48).toFixed(1)}" stroke="rgba(217,119,6,0.24)" stroke-dasharray="3 3" stroke-width="0.8" />
          <path d="${areaPath}" fill="rgba(17,17,17,0.06)" />
          <path d="${toPath("dip")}" fill="none" stroke="#dc2626" stroke-width="1.2" stroke-opacity="0.85" />
          <path d="${toPath("eco")}" fill="none" stroke="#eab308" stroke-width="1.3" stroke-opacity="0.92" />
          <path d="${toPath("dom")}" fill="none" stroke="#2563eb" stroke-width="1.2" stroke-opacity="0.85" />
          <path d="${scorePath}" fill="none" stroke="#111111" stroke-width="1.8" />
          <circle cx="${lx}" cy="${ly}" r="2.6" fill="#dc2626" stroke="#ffffff" stroke-width="1" />
        </svg>
      </button>
    `;
  }

  function renderCountryBriefBox(countryKey, showHistoryBtn, dateStr = state.currentDate) {
    const m = ARCHIVE.countries[countryKey];
    if (!m) return "";

    const historyBtnHtml = showHistoryBtn
      ? `<button type="button" class="wiki-pill js-country-search" data-country="${countryKey}">이 국가 지난 뉴스 목록 보기 →</button>`
      : "";

    const cSt = getGeoSimCountryStatus(dateStr, countryKey);
    let tensionBadgeHtml = "";
    if (cSt) {
      const daily = typeof cSt.daily === "number" ? cSt.daily : cSt.score;
      const diff = daily - cSt.score;
      const arrow = diff >= 4 ? "▲" : diff <= -4 ? "▼" : "▶";
      const lvlCls = cSt.color ? `lvl-${cSt.color}` : "";
      tensionBadgeHtml = `<span class="country-tension-badge ${lvlCls}" title="90일 누적 긴장도 ${cSt.score} / 당일 ${daily}">긴장도 ${cSt.score} · 당일 ${daily} ${arrow}</span>`;
    }

    const simUrl = `sim.html?date=${encodeURIComponent(dateStr || LATEST_DATE)}&country=${encodeURIComponent(countryKey)}`;
    const miniTrendHtml = renderCountryMiniTrend(dateStr, countryKey, simUrl);

    return `
      <div class="country-header-line">
        <h2 class="country-title">
          <span>${m.flag} ${escapeHtml(m.ko)}</span>
          <span class="en-label">${escapeHtml(m.en)}</span>
          ${tensionBadgeHtml}
        </h2>
        <div class="country-meta-links">
          <a href="${escapeHtml(m.wiki_ko)}" target="_blank" rel="noopener noreferrer" class="wiki-pill">📖 한국어 위키백과 ↗</a>
          <a href="${escapeHtml(m.wiki_en)}" target="_blank" rel="noopener noreferrer" class="wiki-pill">🌐 English Wiki ↗</a>
          ${historyBtnHtml}
          <a href="${simUrl}" target="_blank" rel="noopener noreferrer" class="wiki-pill geosim-pill" title="${escapeHtml(m.ko)} GeoSim 시뮬레이션 열기">🗺️ GeoSim 보기 ↗</a>
        </div>
      </div>
      <div class="country-brief-box">
        <div class="country-brief-main">
          <div class="country-brief-specs">
            <strong>권역:</strong> ${escapeHtml(m.region)} ·
            <strong>수도:</strong> ${escapeHtml(m.capital)} ·
            <strong>체제:</strong> ${escapeHtml(m.system)} ·
            <strong>핵심 경제:</strong> ${escapeHtml(m.economy)}
          </div>
          <p class="country-summary">${escapeHtml(m.summary)}</p>
        </div>
        ${miniTrendHtml}
      </div>
    `;
  }

  function renderFrontPageEdition() {
    elEditionBar.hidden = false;
    const dateStr = state.currentDate;
    const isLatest = dateStr === LATEST_DATE;
    elCurrentEditionLabel.textContent = `📅 ${formatKoreanDate(dateStr)} ${isLatest ? "오늘자 발행 지면" : "발행 지면"} ▾`;

    const idx = ALL_DATES.indexOf(dateStr);
    elPrevDateBtn.disabled = idx < 0 || idx >= ALL_DATES.length - 1;
    elNextDateBtn.disabled = idx <= 0;
    elTodayDateBtn.style.display = isLatest ? "none" : "inline-block";

    // Broadcast link + Global Tension + GeoSim link for this edition date
    const b = ARCHIVE.broadcasts[dateStr];
    const gt = getGeoSimGlobalTension(dateStr);
    let gtHtml = "";
    if (gt !== null) {
      let gtLabel = "안정", gtCls = "lvl-calm";
      if (gt >= 65) { gtLabel = "위기"; gtCls = "lvl-crisis"; }
      else if (gt >= 52) { gtLabel = "긴장"; gtCls = "lvl-tense"; }
      else if (gt >= 42) { gtLabel = "경계"; gtCls = "lvl-watch"; }
      gtHtml = `<span class="geosim-tension-pill ${gtCls}" title="${escapeHtml(dateStr)} 글로벌 평균 긴장도 지수">🌐 글로벌 긴장도 <strong>${gt}</strong> · ${gtLabel}</span>`;
    }
    const geoSimBtnHtml = `<a href="sim.html?date=${encodeURIComponent(dateStr)}" target="_blank" rel="noopener noreferrer" class="action-btn geosim-action-btn" title="${escapeHtml(dateStr)} GeoSim 전체 지도 열기">🗺️ GeoSim ↗</a>`;
    const ytBtnHtml = b
      ? `<a href="${escapeHtml(b.youtube_url)}" target="_blank" rel="noopener noreferrer" class="action-btn" title="${escapeHtml(b.title)}">📺 ${escapeHtml(b.title)} 보러가기 ↗</a>`
      : "";
    const elTensionSlot = document.getElementById("editionTensionSlot");
    if (elTensionSlot) elTensionSlot.innerHTML = gtHtml;
    elEditionYoutubeArea.innerHTML = `<div class="edition-right-tools">${ytBtnHtml}${geoSimBtnHtml}</div>`;

    // Filter records for currentDate
    const dayRecords = ARCHIVE.records.filter((r) => r.d === dateStr);

    // Sort countries on the front page: Korea first, then broadcast featured countries, then canonical order
    const featuredSet = new Set((b && b.featured) || []);
    const countryOrder = Object.keys(ARCHIVE.countries);
    dayRecords.sort((a, bRec) => {
      if (a.c === "korea") return -1;
      if (bRec.c === "korea") return 1;
      const aFeat = featuredSet.has(a.c) ? 0 : 1;
      const bFeat = featuredSet.has(bRec.c) ? 0 : 1;
      if (aFeat !== bFeat) return aFeat - bFeat;
      return countryOrder.indexOf(a.c) - countryOrder.indexOf(bRec.c);
    });

    if (dayRecords.length === 0) {
      elMainContent.innerHTML = `<p>해당 일자의 뉴스가 없습니다.</p>`;
      return;
    }

    const linkTargetAttr = isMobileDevice() ? "" : ' target="_blank" rel="noopener noreferrer"';

    const dayAnalysis = ANALYSIS[dateStr] || null;
    const countryAnalyses = (dayAnalysis && dayAnalysis.c) || {};

    const blocksHtml = dayRecords
      .map((rec) => {
        const renderCol = (title, items, queries) => {
          const listHtml =
            items.length > 0
              ? `<ol class="news-list">${items
                  .map((t, idx) => {
                    const qStr = queries && queries[idx] ? queries[idx] : "";
                    const gUrl = buildGoogleNewsUrl(t, rec.c, dateStr, qStr);
                    const tip = qStr ? `구글 검색: ${qStr} ↗` : "구글에서 관련 기사 검색 ↗";
                    return `<li class="news-item"><a href="${escapeHtml(gUrl)}"${linkTargetAttr} class="news-item-link" title="${escapeHtml(tip)}">${escapeHtml(t)} <span class="news-ext-hint" aria-hidden="true">↗</span></a></li>`;
                  })
                  .join("")}</ol>`
              : `<p class="news-item" style="color:#777;">주요 뉴스 없음</p>`;
          return `
            <div class="news-col">
              <div class="cat-header">${title}</div>
              ${listHtml}
            </div>
          `;
        };

        const aParas = countryAnalyses[rec.c];
        const analysisHtml =
          Array.isArray(aParas) && aParas.length > 0
            ? `<div class="country-analysis-box" aria-label="국가별 심층 분석">
                <div class="country-analysis-head"><span class="country-analysis-badge">분석</span></div>
                <div class="country-analysis-body">${aParas.map((p) => `<p>${escapeHtml(p)}</p>`).join("")}</div>
              </div>`
            : "";

        return `
          <article class="country-article-block">
            ${renderCountryBriefBox(rec.c, true)}
            <div class="newspaper-columns">
              ${renderCol("정치 · 외교 (POLITICS)", rec.p, rec.pq)}
              ${renderCol("경제 · 기술 (ECONOMY & TECH)", rec.e, rec.eq)}
              ${renderCol("문화 · 사회 (CULTURE & SOCIETY)", rec.s, rec.sq)}
            </div>
            ${analysisHtml}
          </article>
        `;
      })
      .join("");

    const rawSummaryText =
      dayAnalysis && dayAnalysis.s
        ? dayAnalysis.s
        : b && b.summary
          ? b.summary
          : "";
    const summaryText = rawSummaryText
      .replace(/((?:오늘|본|이번)\s*)방송/g, "$1지면")
      .replace(/(^|\s)방송(에서는|에서|을|은|이|의)/g, "$1지면$2");
    const summaryTitle = (b && b.title) || formatKoreanDate(dateStr);
    const summaryBannerHtml = summaryText
      ? `<section class="daily-summary-banner" aria-label="오늘의 글로벌 종합 요약">
          <div class="daily-summary-head">
            <span class="daily-summary-tag">📌 오늘의 글로벌 종합 요약</span>
            <span class="daily-summary-title">${escapeHtml(summaryTitle)}</span>
          </div>
          <p class="daily-summary-text">${escapeHtml(summaryText)}</p>
        </section>`
      : "";

    const dailyArchiveBarHtml =
      dateStr >= "2026-08-30"
        ? `<nav class="daily-nav-bar" aria-label="해당 일자 전체 지면 바로가기">
            <div class="daily-nav-group">
              <a href="./daily/${encodeURIComponent(dateStr)}/" class="action-btn action-btn-primary">📰 ${escapeHtml(dateStr)} 전체 지면 및 대담 전문 보기 →</a>
              <a href="./daily/" class="date-step-btn">일일 아카이브 목록</a>
            </div>
          </nav>`
        : "";

    elMainContent.innerHTML = summaryBannerHtml + blocksHtml + dailyArchiveBarHtml;
  }

  function renderSearchResultsList() {
    elEditionBar.hidden = true;

    const q = state.query.trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];

    // Flatten matching items into clean list rows: { date, country, catKey, text, queryStr }
    const rows = [];

    for (let i = 0; i < ARCHIVE.records.length; i++) {
      const rec = ARCHIVE.records[i];
      if (state.country !== "ALL" && rec.c !== state.country) continue;
      if (state.month !== "ALL" && !rec.d.startsWith(state.month)) continue;

      const cMeta = ARCHIVE.countries[rec.c];
      const countryNameMatched =
        terms.length > 0 &&
        cMeta &&
        terms.every(
          (t) =>
            cMeta.ko.toLowerCase().includes(t) ||
            cMeta.en.toLowerCase().includes(t) ||
            rec.c.includes(t)
        );

      const pushCatItems = (catKey, list, qList) => {
        if (state.category !== "ALL" && state.category !== catKey) return;
        for (let j = 0; j < list.length; j++) {
          const txt = list[j];
          const queryStr = qList && qList[j] ? qList[j] : "";
          if (terms.length === 0 || countryNameMatched) {
            rows.push({ date: rec.d, country: rec.c, catKey, text: txt, queryStr });
          } else {
            const lower = txt.toLowerCase();
            if (terms.every((t) => lower.includes(t))) {
              rows.push({ date: rec.d, country: rec.c, catKey, text: txt, queryStr });
            }
          }
        }
      };

      pushCatItems("POLITICS", rec.p, rec.pq);
      pushCatItems("ECONOMY", rec.e, rec.eq);
      pushCatItems("SOCIETY", rec.s, rec.sq);
    }

    // If a single country is selected, show its Country Introduction Box at the top of the list
    const topCountryBox =
      state.country !== "ALL"
        ? `<div style="margin-bottom: 1.5rem; padding-bottom: 1rem; border-bottom: 2px solid #111;">
             ${renderCountryBriefBox(state.country, false)}
           </div>`
        : "";

    const filterSummaryParts = [];
    if (state.query.trim()) filterSummaryParts.push(`키워드: "${state.query.trim()}"`);
    if (state.country !== "ALL") {
      filterSummaryParts.push(`국가: ${ARCHIVE.countries[state.country]?.ko || state.country}`);
    }
    if (state.category !== "ALL") filterSummaryParts.push(`분야: ${CAT_LABELS[state.category]}`);
    if (state.month !== "ALL") filterSummaryParts.push(`기간: ${state.month}`);
    const conditionTitle = filterSummaryParts.length > 0 ? filterSummaryParts.join(" · ") : "전체 아카이브 목록";

    if (rows.length === 0) {
      elMainContent.innerHTML = `
        ${topCountryBox}
        <div class="search-mode-header">
          <strong>🔍 검색 조건: ${escapeHtml(conditionTitle)}</strong>
          <button type="button" class="action-btn js-back-frontpage">← 오늘자 첫 화면으로 돌아가기</button>
        </div>
        <div style="padding: 3rem 1rem; text-align: center; border: 1px solid #111;">
          <p style="font-weight: 700;">일치하는 뉴스가 없습니다.</p>
          <p style="font-size: 0.875rem; color: #555;">검색어나 국가·분야·기간 필터를 변경해 보세요.</p>
        </div>
      `;
      return;
    }

    const visibleRows = rows.slice(0, state.searchLimit);
    const linkTargetAttr = isMobileDevice() ? "" : ' target="_blank" rel="noopener noreferrer"';
    const listHtml = visibleRows
      .map((item) => {
        const cMeta = ARCHIVE.countries[item.country] || { ko: item.country, flag: "🌐", wiki_ko: "#" };
        const b = ARCHIVE.broadcasts[item.date];
        const ytLinkHtml = b
          ? `<a href="${escapeHtml(b.youtube_url)}" target="_blank" rel="noopener noreferrer" class="wiki-pill" title="${escapeHtml(b.title)}">📺 방송 ↗</a>`
          : "";

        const gUrl = buildGoogleNewsUrl(item.text, item.country, item.date, item.queryStr);
        const tip = item.queryStr
          ? `구글 검색: ${item.queryStr} ↗`
          : "구글에서 관련 기사 검색 ↗";

        return `
          <li class="search-row">
            <div class="search-row-meta">
              <a href="#date-${item.date}" class="search-row-date js-jump-date" data-date="${item.date}" title="이 날짜 전체 신문 지면 보기">
                ${item.date}
              </a>
              <div class="search-row-badges">
                <button type="button" class="badge-country js-country-search" data-country="${item.country}" title="이 국가 뉴스 및 국가 소개 보기">
                  ${cMeta.flag} ${escapeHtml(cMeta.ko)}
                </button>
                <span class="badge-cat">${CAT_LABELS[item.catKey]}</span>
              </div>
            </div>
            <div class="search-row-text">
              <a href="${escapeHtml(gUrl)}"${linkTargetAttr} class="news-item-link" title="${escapeHtml(tip)}">
                ${highlightText(item.text, state.query)} <span class="news-ext-hint" aria-hidden="true">↗</span>
              </a>
            </div>
            <div class="search-row-links">
              ${ytLinkHtml}
            </div>
          </li>
        `;
      })
      .join("");

    const loadMoreHtml =
      rows.length > state.searchLimit
        ? `<div class="load-more-container">
            <button type="button" id="loadMoreSearchBtn" class="action-btn action-btn-primary" style="padding: 0.55rem 1.5rem;">
              이전 검색 결과 더 보기
            </button>
          </div>`
        : "";

    elMainContent.innerHTML = `
      ${topCountryBox}
      <div class="search-mode-header">
        <strong>🔍 검색 목록 (${escapeHtml(conditionTitle)})</strong>
        <button type="button" class="action-btn js-back-frontpage">← 오늘자 첫 화면으로 돌아가기</button>
      </div>
      <ul class="search-results-list">
        ${listHtml}
      </ul>
      ${loadMoreHtml}
    `;
  }

  function render() {
    if (state.mode === "frontpage") {
      renderFrontPageEdition();
    } else {
      renderSearchResultsList();
    }
  }

  function openSearchDrawer() {
    elSearchDrawer.hidden = false;
    elToggleSearchBtn.setAttribute("aria-expanded", "true");
    elToggleSearchBtn.textContent = "✕ 검색창 닫기";
    elSearchInput.focus();
  }

  function closeSearchAndReturnFrontPage() {
    elSearchDrawer.hidden = true;
    elToggleSearchBtn.setAttribute("aria-expanded", "false");
    elToggleSearchBtn.textContent = "🔍 뉴스 검색";
    state.mode = "frontpage";
    state.currentDate = LATEST_DATE;
    state.query = "";
    state.country = "ALL";
    state.category = "ALL";
    state.month = "ALL";
    elSearchInput.value = "";
    elCountrySelect.value = "ALL";
    elCategorySelect.value = "ALL";
    elMonthSelect.value = "ALL";
    render();
  }

  function triggerSearch() {
    state.query = elSearchInput.value;
    state.country = elCountrySelect.value;
    state.category = elCategorySelect.value;
    state.month = elMonthSelect.value;
    state.searchLimit = 60;
    state.mode = "search";
    render();
  }

  // Event Listeners
  elToggleSearchBtn.addEventListener("click", () => {
    if (elSearchDrawer.hidden) {
      openSearchDrawer();
    } else {
      closeSearchAndReturnFrontPage();
    }
  });

  elSearchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    triggerSearch();
  });

  elCountrySelect.addEventListener("change", triggerSearch);
  elCategorySelect.addEventListener("change", triggerSearch);
  elMonthSelect.addEventListener("change", triggerSearch);

  elResetSearchBtn.addEventListener("click", closeSearchAndReturnFrontPage);
  elHomeTitleBtn.addEventListener("click", closeSearchAndReturnFrontPage);

  elPrevDateBtn.addEventListener("click", () => {
    const idx = ALL_DATES.indexOf(state.currentDate);
    if (idx >= 0 && idx < ALL_DATES.length - 1) {
      state.currentDate = ALL_DATES[idx + 1];
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });

  elNextDateBtn.addEventListener("click", () => {
    const idx = ALL_DATES.indexOf(state.currentDate);
    if (idx > 0) {
      state.currentDate = ALL_DATES[idx - 1];
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });

  elTodayDateBtn.addEventListener("click", () => {
    state.currentDate = LATEST_DATE;
    closeCalendarPopover();
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // Calendar Popover Events
  elCurrentEditionLabel.addEventListener("click", (e) => {
    e.stopPropagation();
    if (elCalendarPopover.hidden) {
      openCalendarPopover();
    } else {
      closeCalendarPopover();
    }
  });

  elCalYearSelect.addEventListener("change", () => {
    state.calYear = Number(elCalYearSelect.value);
    renderCalendarGrid();
  });

  elCalMonthSelect.addEventListener("change", () => {
    state.calMonth = Number(elCalMonthSelect.value);
    renderCalendarGrid();
  });

  elCalPrevMonthBtn.addEventListener("click", () => {
    state.calMonth -= 1;
    if (state.calMonth < 1) {
      state.calMonth = 12;
      state.calYear -= 1;
    }
    renderCalendarGrid();
  });

  elCalNextMonthBtn.addEventListener("click", () => {
    state.calMonth += 1;
    if (state.calMonth > 12) {
      state.calMonth = 1;
      state.calYear += 1;
    }
    renderCalendarGrid();
  });

  elCalDaysGrid.addEventListener("click", (e) => {
    const dayBtn = e.target.closest(".cal-day-available");
    if (!dayBtn) return;
    const targetDate = dayBtn.getAttribute("data-date");
    if (targetDate) {
      state.currentDate = targetDate;
      closeCalendarPopover();
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });

  elCalGoLatestBtn.addEventListener("click", () => {
    state.currentDate = LATEST_DATE;
    closeCalendarPopover();
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  elCalCloseBtn.addEventListener("click", closeCalendarPopover);

  document.addEventListener("click", (e) => {
    if (!elCalendarPopover.hidden && !elCalendarTriggerWrap.contains(e.target)) {
      closeCalendarPopover();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !elCalendarPopover.hidden) {
      closeCalendarPopover();
    }
  });

  elMainContent.addEventListener("click", (e) => {
    const trendBtn = e.target.closest(".js-open-trend-modal");
    if (trendBtn) {
      const ck = trendBtn.getAttribute("data-country");
      const dt = trendBtn.getAttribute("data-date") || state.currentDate || LATEST_DATE;
      if (ck) openTrendModal(ck, dt);
      return;
    }

    const countryBtn = e.target.closest(".js-country-search");
    if (countryBtn) {
      const ck = countryBtn.getAttribute("data-country");
      elSearchDrawer.hidden = false;
      elToggleSearchBtn.setAttribute("aria-expanded", "true");
      elToggleSearchBtn.textContent = "✕ 검색창 닫기";
      elCountrySelect.value = ck;
      triggerSearch();
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    const jumpDateLink = e.target.closest(".js-jump-date");
    if (jumpDateLink) {
      e.preventDefault();
      const targetDate = jumpDateLink.getAttribute("data-date");
      state.mode = "frontpage";
      state.currentDate = targetDate;
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    const backBtn = e.target.closest(".js-back-frontpage");
    if (backBtn) {
      closeSearchAndReturnFrontPage();
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    if (e.target.id === "loadMoreSearchBtn") {
      state.searchLimit += 60;
      render();
    }
  });

  // ============================================================================
  // Standalone Country Tension Detail Modal (<dialog id="trendModal">)
  // ============================================================================
  const elTrendModal = document.getElementById("trendModal");
  const elTrendModalTitle = document.getElementById("trendModalTitle");
  const elTrendModalSub = document.getElementById("trendModalSub");
  const elTrendRangeGroup = document.getElementById("trendRangeGroup");
  const elTrendZoomOutBtn = document.getElementById("trendZoomOutBtn");
  const elTrendZoomInBtn = document.getElementById("trendZoomInBtn");
  const elTrendZoomLabel = document.getElementById("trendZoomLabel");
  const elTrendSeriesGroup = document.getElementById("trendSeriesGroup");
  const elTrendChartWrap = document.getElementById("trendChartWrap");
  const elTrendChartScroll = document.getElementById("trendChartScroll");
  const elTrendChartSvg = document.getElementById("trendChartSvg");
  const elTrendFloatPill = document.getElementById("trendFloatPill");
  const elTrendInspector = document.getElementById("trendInspector");

  const TREND_RANGES = [
    { days: 30, label: "30일" },
    { days: 90, label: "90일" },
    { days: 180, label: "180일" },
    { days: 365, label: "1년" },
    { days: 0, label: "전체" },
  ];
  const TREND_SERIES = [
    { key: "score", label: "종합", color: "#111111", width: 2.2 },
    { key: "dip", label: "외교/정치", color: "#dc2626", width: 1.5 },
    { key: "eco", label: "경제", color: "#d97706", width: 1.6 },
    { key: "dom", label: "사회", color: "#2563eb", width: 1.5 },
  ];
  const TREND_ZOOMS = [0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 4.0];

  const trendState = {
    countryKey: "",
    anchorDate: "",
    rangeDays: 0,
    zoomIdx: 2, // 1.0x
    visible: { score: true, dip: true, eco: true, dom: true },
    pts: [],
    pinnedIdx: -1,
    hoverIdx: -1,
    isLocked: false,
    layout: null,
  };

  function getCountryAllTrendPoints(countryKey) {
    const gs = window.GEOSIM_SUMMARY;
    if (!gs || !gs.dates || !gs.statusByDate) return [];
    const all = [];
    for (let i = 0; i < gs.dates.length; i++) {
      const d = gs.dates[i];
      const st = (gs.statusByDate[d] || {})[countryKey];
      if (!st) continue;
      all.push({
        d,
        score: st.score,
        daily: typeof st.daily === "number" ? st.daily : st.score,
        dip: typeof st.dip === "number" ? st.dip : st.score,
        eco: typeof st.eco === "number" ? st.eco : st.score,
        dom: typeof st.dom === "number" ? st.dom : st.score,
        asOf: st.asOf || d,
        ti: Array.isArray(st.ti) ? st.ti : null,
      });
    }
    return all;
  }

  function renderTrendToolbar() {
    if (!elTrendRangeGroup || !elTrendSeriesGroup) return;
    elTrendRangeGroup.innerHTML = TREND_RANGES.map(
      (r) =>
        `<button type="button" class="date-step-btn trend-range-btn${trendState.rangeDays === r.days ? " is-active" : ""}" data-days="${r.days}">${r.label}</button>`
    ).join("");

    elTrendSeriesGroup.innerHTML = TREND_SERIES.map((s) => {
      const on = !!trendState.visible[s.key];
      return `<button type="button" class="trend-series-btn${on ? "" : " is-off"}" data-series="${s.key}" aria-pressed="${on}">
        <span class="trend-series-dot trend-series-dot-${s.key}"></span>${s.label}
      </button>`;
    }).join("");

    const z = TREND_ZOOMS[trendState.zoomIdx] || 1.0;
    if (elTrendZoomLabel) elTrendZoomLabel.textContent = `${z.toFixed(2).replace(/\.00$/, ".0").replace(/(\.\d)0$/, "$1")}×`;
    if (elTrendZoomOutBtn) elTrendZoomOutBtn.disabled = trendState.zoomIdx <= 0;
    if (elTrendZoomInBtn) elTrendZoomInBtn.disabled = trendState.zoomIdx >= TREND_ZOOMS.length - 1;
  }

  function pickTopCategoryArticle(rec, catField, topIdxHint) {
    if (!rec) return { text: "", query: "" };
    const list = rec[catField] || [];
    const qList = rec[catField + "q"] || [];
    if (!list.length) return { text: "", query: "" };
    let idx = typeof topIdxHint === "number" && topIdxHint >= 0 && topIdxHint < list.length ? topIdxHint : 0;
    return { text: list[idx] || "", query: qList[idx] || "" };
  }

  function renderTrendInspector(idx) {
    if (!elTrendInspector) return;
    const pts = trendState.pts;
    if (!pts.length) {
      elTrendInspector.innerHTML = `<p class="trend-art-text">표시할 긴장도 데이터가 없습니다.</p>`;
      return;
    }
    const safeIdx = Math.max(0, Math.min(pts.length - 1, idx));
    const pt = pts[safeIdx];
    const artDate = pt.asOf || pt.d;
    const rec = RECORDS_BY_DATE_COUNTRY.get(`${artDate}|${trendState.countryKey}`);
    const ti = pt.ti || [0, 0, 0];

    const pol = pickTopCategoryArticle(rec, "p", ti[0]);
    const eco = pickTopCategoryArticle(rec, "e", ti[1]);
    const soc = pickTopCategoryArticle(rec, "s", ti[2]);

    const makeCard = (cls, catLabel, item) => {
      if (!item.text) {
        return `<article class="trend-art-card ${cls}">
          <span class="trend-art-cat">${catLabel}</span>
          <p class="trend-art-text">해당 날짜 주요 기사 없음</p>
        </article>`;
      }
      const url = buildGoogleNewsUrl(item.text, trendState.countryKey, artDate, item.query);
      return `<article class="trend-art-card ${cls}">
        <span class="trend-art-cat">${catLabel}</span>
        <p class="trend-art-text"><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="trend-art-link" title="구글 뉴스에서 관련 기사 검색 ↗">${escapeHtml(item.text)} ↗</a></p>
      </article>`;
    };

    const carriedNote = artDate !== pt.d ? ` <span class="trend-pin-hint">(${artDate} 브리핑 기준)</span>` : "";
    const hasArchiveDay = ALL_DATES_SET.has(artDate);
    const jumpBtn = hasArchiveDay
      ? `<button type="button" class="date-step-btn js-trend-jump-date" data-date="${escapeHtml(artDate)}">${artDate} 지면 보기 →</button>`
      : "";
    const statusHtml = trendState.isLocked
      ? `<button type="button" class="trend-pin-badge js-trend-unlock" title="클릭하거나 그래프를 다시 클릭하면 마우스 추적이 재개됩니다">🔒 고정됨 · 해제 ✕</button>`
      : `<span class="trend-pin-hint">${trendState.hoverIdx >= 0 ? "미리보기 (클릭 시 고정)" : "그래프 위 마우스로 탐색 (클릭 시 고정)"}</span>`;

    elTrendInspector.innerHTML = `
      <div class="trend-inspector-head">
        <div>
          <span class="trend-inspector-date">📅 ${escapeHtml(formatKoreanDate(pt.d))}</span>${carriedNote}
        </div>
        <div class="trend-inspector-scores">
          <span class="trend-score-chip"><strong>종합</strong> ${pt.score}</span>
          <span class="trend-score-chip"><strong>당일</strong> ${pt.daily}</span>
          <span class="trend-score-chip"><strong>외교·정치</strong> ${pt.dip}</span>
          <span class="trend-score-chip"><strong>경제</strong> ${pt.eco}</span>
          <span class="trend-score-chip"><strong>사회</strong> ${pt.dom}</span>
        </div>
        <div class="trend-inspector-actions">
          ${statusHtml}
          ${jumpBtn}
        </div>
      </div>
      <div class="trend-top-articles">
        ${makeCard("cat-dip", "외교 · 정치 최고 긴장 기사", pol)}
        ${makeCard("cat-eco", "경제 · 기술 최고 긴장 기사", eco)}
        ${makeCard("cat-dom", "문화 · 사회 최고 긴장 기사", soc)}
      </div>
    `;
  }

  function updateTrendCrosshair(idx, showFloatPill) {
    const lay = trendState.layout;
    if (!lay || !elTrendChartSvg) return;
    const pts = trendState.pts;
    if (!pts.length) return;
    const safeIdx = Math.max(0, Math.min(pts.length - 1, idx));
    const pt = pts[safeIdx];
    const x = lay.xAt(safeIdx);

    const vLine = elTrendChartSvg.querySelector("#trendCrossLine");
    if (vLine) {
      vLine.setAttribute("x1", x.toFixed(1));
      vLine.setAttribute("x2", x.toFixed(1));
      vLine.setAttribute("stroke-width", trendState.isLocked ? "1.6" : "1");
      if (trendState.isLocked) {
        vLine.removeAttribute("stroke-dasharray");
      } else {
        vLine.setAttribute("stroke-dasharray", "3 2");
      }
      vLine.setAttribute("opacity", "1");
    }
    for (const s of TREND_SERIES) {
      const dot = elTrendChartSvg.querySelector(`#trendDot_${s.key}`);
      if (dot) {
        if (trendState.visible[s.key]) {
          dot.setAttribute("cx", x.toFixed(1));
          dot.setAttribute("cy", lay.yAt(pt[s.key]).toFixed(1));
          dot.setAttribute("opacity", "1");
        } else {
          dot.setAttribute("opacity", "0");
        }
      }
    }

    if (elTrendFloatPill) {
      if (showFloatPill) {
        elTrendFloatPill.hidden = false;
        elTrendFloatPill.innerHTML =
          `<strong>${escapeHtml(pt.d)}</strong> · 종합 <strong>${pt.score}</strong> ` +
          `<span>(정치 ${pt.dip} / 경제 ${pt.eco} / 사회 ${pt.dom})</span>`;
        const scrollLeft = elTrendChartScroll ? elTrendChartScroll.scrollLeft : 0;
        const wrapW = elTrendChartWrap ? elTrendChartWrap.clientWidth : 600;
        const pillW = elTrendFloatPill.offsetWidth || 260;
        const localX = x - scrollLeft;
        const leftPx = Math.max(8, Math.min(wrapW - pillW - 8, localX > wrapW * 0.58 ? localX - pillW - 12 : localX + 12));
        elTrendFloatPill.style.left = `${Math.round(leftPx)}px`;
      } else {
        elTrendFloatPill.hidden = true;
      }
    }
  }

  function renderTrendChart(preserveAnchorRatio) {
    if (!elTrendChartSvg || !elTrendChartScroll) return;
    const pts = trendState.pts;
    if (!pts.length) {
      elTrendChartSvg.innerHTML = "";
      renderTrendInspector(0);
      return;
    }

    const zoom = TREND_ZOOMS[trendState.zoomIdx] || 1.0;
    const wrapW = Math.max(480, elTrendChartScroll.clientWidth || 720);
    const basePxPerDay = pts.length <= 35 ? 24 : pts.length <= 100 ? 9.5 : 4.4;
    const W = Math.max(wrapW, Math.round(pts.length * basePxPerDay * zoom));
    const H = window.innerWidth <= 768 ? 205 : 240;
    const PAD_L = 34;
    const PAD_R = 16;
    const PAD_T = 16;
    const PAD_B = 26;
    const plotW = Math.max(10, W - PAD_L - PAD_R);
    const plotH = Math.max(10, H - PAD_T - PAD_B);

    const xAt = (idx) => (pts.length <= 1 ? PAD_L + plotW / 2 : PAD_L + (idx / (pts.length - 1)) * plotW);
    const yAt = (val) => PAD_T + (1 - (Math.max(10, Math.min(95, val)) - 10) / 85) * plotH;

    trendState.layout = { W, H, PAD_L, PAD_R, PAD_T, PAD_B, plotW, plotH, xAt, yAt };

    const yTicks = [
      { v: 20, label: "20", stroke: "#ece9e1", dash: "" },
      { v: 40, label: "40", stroke: "#ece9e1", dash: "" },
      { v: 48, label: "48 주의", stroke: "rgba(217, 119, 6, 0.35)", dash: "4 3" },
      { v: 68, label: "68 위기", stroke: "rgba(220, 38, 38, 0.38)", dash: "4 3" },
      { v: 80, label: "80", stroke: "#ece9e1", dash: "" },
      { v: 95, label: "95", stroke: "#ece9e1", dash: "" },
    ];

    const yGridSvg = yTicks
      .map((tk) => {
        const y = yAt(tk.v).toFixed(1);
        const da = tk.dash ? ` stroke-dasharray="${tk.dash}"` : "";
        return `<line x1="${PAD_L}" y1="${y}" x2="${W - PAD_R}" y2="${y}" stroke="${tk.stroke}" stroke-width="1"${da} />` +
          `<text x="${PAD_L - 5}" y="${y}" dy="0.32em" text-anchor="end" font-size="10" fill="#6b7280">${tk.label}</text>`;
      })
      .join("");

    // Dynamic X-axis date ticks (~92px spacing so full dates never overlap)
    const minTickPx = 92;
    const step = Math.max(1, Math.ceil((minTickPx * Math.max(1, pts.length - 1)) / plotW));
    const tickIndices = [];
    for (let i = 0; i < pts.length; i += step) tickIndices.push(i);
    if (tickIndices[tickIndices.length - 1] !== pts.length - 1) {
      const prevIdx = tickIndices[tickIndices.length - 1];
      if (xAt(pts.length - 1) - xAt(prevIdx) < 62) {
        tickIndices.pop();
      }
      tickIndices.push(pts.length - 1);
    }

    const xTicksSvg = tickIndices
      .map((idx, ti) => {
        const x = xAt(idx).toFixed(1);
        const anchor = ti === 0 ? "start" : ti === tickIndices.length - 1 ? "end" : "middle";
        const dStr = pts[idx].d;
        return `<line x1="${x}" y1="${PAD_T}" x2="${x}" y2="${H - PAD_B}" stroke="#f3f1eb" stroke-width="1" />` +
          `<text x="${x}" y="${H - 8}" text-anchor="${anchor}" font-size="10" fill="#595959">${escapeHtml(dStr)}</text>`;
      })
      .join("");

    const seriesSvg = TREND_SERIES.map((s) => {
      if (!trendState.visible[s.key]) return "";
      const coords = pts.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p[s.key]).toFixed(1)}`).join(" L ");
      let area = "";
      if (s.key === "score") {
        const baseY = (H - PAD_B).toFixed(1);
        area = `<path d="M ${xAt(0).toFixed(1)},${baseY} L ${coords} L ${xAt(pts.length - 1).toFixed(1)},${baseY} Z" fill="rgba(17,17,17,0.06)" />`;
      }
      return `${area}<path d="M ${coords}" fill="none" stroke="${s.color}" stroke-width="${s.width}" stroke-linejoin="round" stroke-linecap="round" />`;
    }).join("");

    const dotsSvg = TREND_SERIES.map(
      (s) =>
        `<circle id="trendDot_${s.key}" cx="0" cy="0" r="${s.key === "score" ? 4.2 : 3.3}" fill="${s.color}" stroke="#ffffff" stroke-width="1.3" opacity="0" />`
    ).join("");

    elTrendChartSvg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    elTrendChartSvg.style.width = `${W}px`;
    elTrendChartSvg.style.height = `${H}px`;
    elTrendChartSvg.innerHTML =
      `${yGridSvg}${xTicksSvg}${seriesSvg}` +
      `<line id="trendCrossLine" x1="0" y1="${PAD_T}" x2="0" y2="${H - PAD_B}" stroke="#111111" stroke-width="1" stroke-dasharray="3 2" opacity="0" />` +
      `${dotsSvg}`;

    const activeIdx = trendState.isLocked ? trendState.pinnedIdx : (trendState.hoverIdx >= 0 ? trendState.hoverIdx : trendState.pinnedIdx);
    updateTrendCrosshair(activeIdx, trendState.isLocked || trendState.hoverIdx >= 0);
    renderTrendInspector(activeIdx);

    if (typeof preserveAnchorRatio === "number") {
      const maxScroll = Math.max(0, W - elTrendChartScroll.clientWidth);
      elTrendChartScroll.scrollLeft = Math.round(maxScroll * preserveAnchorRatio);
    } else if (activeIdx >= 0) {
      const targetX = xAt(activeIdx);
      const viewW = elTrendChartScroll.clientWidth || wrapW;
      elTrendChartScroll.scrollLeft = Math.max(0, Math.round(targetX - viewW * 0.72));
    }
  }

  function applyTrendRangeAndAnchor(countryKey, anchorDate, rangeDays) {
    const allPts = getCountryAllTrendPoints(countryKey);
    let filtered = allPts;
    if (rangeDays > 0 && allPts.length > 0) {
      const lastD = anchorDate && allPts.some((p) => p.d <= anchorDate) ? anchorDate : allPts[allPts.length - 1].d;
      const [y, m, d] = lastD.split("-").map(Number);
      const cut = new Date(Date.UTC(y, m - 1, d - rangeDays)).toISOString().slice(0, 10);
      filtered = allPts.filter((p) => p.d >= cut && p.d <= lastD);
      if (filtered.length < 2) filtered = allPts.slice(-Math.min(allPts.length, rangeDays));
    }
    trendState.pts = filtered;
    trendState.hoverIdx = -1;
    trendState.isLocked = false;
    let pIdx = filtered.length - 1;
    if (anchorDate) {
      for (let i = 0; i < filtered.length; i++) {
        if (filtered[i].d <= anchorDate) pIdx = i;
      }
    }
    trendState.pinnedIdx = pIdx;
  }

  function openTrendModal(countryKey, anchorDate) {
    if (!elTrendModal || typeof elTrendModal.showModal !== "function") return;
    const m = ARCHIVE.countries[countryKey] || {};
    trendState.countryKey = countryKey;
    trendState.anchorDate = anchorDate || LATEST_DATE;
    trendState.rangeDays = 0; // Show full timeline with X-axis scroll/zoom right away
    trendState.zoomIdx = 2; // 1.0x

    applyTrendRangeAndAnchor(countryKey, trendState.anchorDate, trendState.rangeDays);

    if (elTrendModalTitle) {
      elTrendModalTitle.textContent = `${m.flag || "🌐"} ${m.ko || countryKey.toUpperCase()} 긴장도 상세 추이`;
    }
    if (elTrendModalSub && trendState.pts.length > 0) {
      const firstD = trendState.pts[0].d;
      const lastD = trendState.pts[trendState.pts.length - 1].d;
      elTrendModalSub.textContent = `${firstD} ~ ${lastD} (${trendState.pts.length}일) · 마우스를 올리면 해당 날짜의 분야별 최고 긴장 기사가 표시됩니다.`;
    }

    renderTrendToolbar();
    elTrendModal.showModal();
    requestAnimationFrame(() => renderTrendChart());
  }

  if (elTrendModal) {
    // Fallback light-dismiss for Safari / browsers without closedby="any"
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const outside = (e) => {
        const r = elTrendModal.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      elTrendModal.addEventListener("pointerdown", (e) => {
        pressedOutside = outside(e);
      });
      elTrendModal.addEventListener("pointerup", (e) => {
        if (pressedOutside && outside(e)) elTrendModal.close();
      });
    }

    elTrendRangeGroup.addEventListener("click", (e) => {
      const btn = e.target.closest(".trend-range-btn");
      if (!btn) return;
      trendState.rangeDays = Number(btn.getAttribute("data-days")) || 0;
      applyTrendRangeAndAnchor(trendState.countryKey, trendState.anchorDate, trendState.rangeDays);
      renderTrendToolbar();
      renderTrendChart();
    });

    elTrendSeriesGroup.addEventListener("click", (e) => {
      const btn = e.target.closest(".trend-series-btn");
      if (!btn) return;
      const key = btn.getAttribute("data-series");
      if (!key) return;
      const activeCnt = TREND_SERIES.filter((s) => trendState.visible[s.key]).length;
      if (trendState.visible[key] && activeCnt <= 1) return; // keep at least 1 series visible
      trendState.visible[key] = !trendState.visible[key];
      renderTrendToolbar();
      renderTrendChart(
        elTrendChartScroll.scrollWidth > elTrendChartScroll.clientWidth
          ? elTrendChartScroll.scrollLeft / (elTrendChartScroll.scrollWidth - elTrendChartScroll.clientWidth)
          : 0
      );
    });

    const stepZoom = (delta) => {
      const nextIdx = Math.max(0, Math.min(TREND_ZOOMS.length - 1, trendState.zoomIdx + delta));
      if (nextIdx === trendState.zoomIdx) return;
      const maxOld = Math.max(1, elTrendChartScroll.scrollWidth - elTrendChartScroll.clientWidth);
      const ratio = elTrendChartScroll.scrollWidth > elTrendChartScroll.clientWidth ? elTrendChartScroll.scrollLeft / maxOld : 1;
      trendState.zoomIdx = nextIdx;
      renderTrendToolbar();
      renderTrendChart(ratio);
    };

    elTrendZoomOutBtn.addEventListener("click", () => stepZoom(-1));
    elTrendZoomInBtn.addEventListener("click", () => stepZoom(1));

    // Wheel zoom (Ctrl/Meta + wheel) inside chart
    elTrendChartScroll.addEventListener(
      "wheel",
      (e) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          stepZoom(e.deltaY < 0 ? 1 : -1);
        }
      },
      { passive: false }
    );

    // Drag to pan horizontally + pointer hover to inspect dates
    let dragStartX = 0;
    let dragStartScroll = 0;
    let isDragging = false;
    let didDragMove = false;

    const svgPointIdxFromClientX = (clientX) => {
      const lay = trendState.layout;
      const pts = trendState.pts;
      if (!lay || !pts.length) return -1;
      const rect = elTrendChartSvg.getBoundingClientRect();
      const xInSvg = ((clientX - rect.left) / Math.max(1, rect.width)) * lay.W;
      const ratio = (xInSvg - lay.PAD_L) / Math.max(1, lay.plotW);
      return Math.max(0, Math.min(pts.length - 1, Math.round(ratio * (pts.length - 1))));
    };

    elTrendChartScroll.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      isDragging = true;
      didDragMove = false;
      dragStartX = e.clientX;
      dragStartScroll = elTrendChartScroll.scrollLeft;
      elTrendChartScroll.classList.add("is-dragging");
    });

    window.addEventListener("pointermove", (e) => {
      if (!isDragging) return;
      const dx = e.clientX - dragStartX;
      if (Math.abs(dx) > 4) didDragMove = true;
      elTrendChartScroll.scrollLeft = dragStartScroll - dx;
    });

    window.addEventListener("pointerup", () => {
      if (!isDragging) return;
      isDragging = false;
      elTrendChartScroll.classList.remove("is-dragging");
    });

    elTrendChartSvg.addEventListener("pointermove", (e) => {
      if (trendState.isLocked || (isDragging && didDragMove)) return;
      const idx = svgPointIdxFromClientX(e.clientX);
      if (idx < 0 || idx === trendState.hoverIdx) return;
      trendState.hoverIdx = idx;
      updateTrendCrosshair(idx, true);
      renderTrendInspector(idx);
    });

    elTrendChartSvg.addEventListener("pointerleave", () => {
      if (trendState.isLocked || trendState.hoverIdx < 0) return;
      trendState.hoverIdx = -1;
      updateTrendCrosshair(trendState.pinnedIdx, false);
      renderTrendInspector(trendState.pinnedIdx);
    });

    elTrendChartSvg.addEventListener("click", (e) => {
      if (didDragMove) {
        didDragMove = false;
        return;
      }
      const idx = svgPointIdxFromClientX(e.clientX);
      if (idx < 0) return;
      if (trendState.isLocked) {
        trendState.isLocked = false;
        trendState.hoverIdx = idx;
        updateTrendCrosshair(idx, true);
        renderTrendInspector(idx);
      } else {
        trendState.isLocked = true;
        trendState.pinnedIdx = idx;
        trendState.hoverIdx = -1;
        updateTrendCrosshair(idx, true);
        renderTrendInspector(idx);
      }
    });

    elTrendInspector.addEventListener("click", (e) => {
      const unlockBtn = e.target.closest(".js-trend-unlock");
      if (unlockBtn) {
        trendState.isLocked = false;
        updateTrendCrosshair(trendState.pinnedIdx, false);
        renderTrendInspector(trendState.pinnedIdx);
        return;
      }
      const jumpBtn = e.target.closest(".js-trend-jump-date");
      if (!jumpBtn) return;
      const targetDate = jumpBtn.getAttribute("data-date");
      if (targetDate && ALL_DATES_SET.has(targetDate)) {
        elTrendModal.close();
        state.mode = "frontpage";
        state.currentDate = targetDate;
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
  }

  // Initialize
  initMetadataAndFilters();
  render();
})();
