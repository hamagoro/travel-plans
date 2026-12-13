/* ==========================================================================
   travel-plans 共通スクリプト
   - 初回アクセス時の共通パスワード認証（"daija"）
   - 旅程の日別フィルタ / リンクカテゴリフィルタ
   - 旅行計画PDF（複数ページ自動サムネイル対応）＆イラスト拡大ライトボックス
   ========================================================================== */

(function () {
  "use strict";

  const SITE_PASSWORD = "daija";
  const AUTH_STORAGE_KEY = "travel_plans_auth_v1";
  const AUTH_QUERY_PARAM = "key";

  function stripAuthQueryParam() {
    try {
      const url = new URL(window.location.href);
      if (!url.searchParams.has(AUTH_QUERY_PARAM)) return;
      url.searchParams.delete(AUTH_QUERY_PARAM);
      window.history.replaceState(null, "", url.toString());
    } catch (_) {}
  }

  function hasValidKeyParam() {
    try {
      const params = new URLSearchParams(window.location.search);
      const key = params.get(AUTH_QUERY_PARAM);
      return typeof key === "string" && key.trim() === SITE_PASSWORD;
    } catch (_) {
      return false;
    }
  }

  function saveAuthState() {
    try {
      localStorage.setItem(AUTH_STORAGE_KEY, "ok");
    } catch (_) {}
    try {
      sessionStorage.setItem(AUTH_STORAGE_KEY, "ok");
    } catch (_) {}
  }

  function clearAuthState() {
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    } catch (_) {}
    try {
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
    } catch (_) {}
  }

  function isStoredAuthed() {
    try {
      if (localStorage.getItem(AUTH_STORAGE_KEY) === "ok") return true;
    } catch (_) {}
    try {
      if (sessionStorage.getItem(AUTH_STORAGE_KEY) === "ok") return true;
    } catch (_) {}
    return false;
  }

  let linkCarryBound = false;
  function bindInternalLinkCarry() {
    if (linkCarryBound) return;
    linkCarryBound = true;
    document.addEventListener("click", (e) => {
      const link = e.target.closest("a[href]");
      if (!link || link.target === "_blank") return;
      const rawHref = link.getAttribute("href");
      if (
        !rawHref ||
        rawHref.startsWith("#") ||
        /^(https?:|mailto:|tel:|javascript:)/i.test(rawHref)
      ) {
        return;
      }

      const content = document.getElementById("app-content");
      if (!content || content.hidden) return;

      // file:// 環境や localStorage 非対応環境でも、認証後の内部リンク移動を引き継ぐ
      const isFileProto = window.location.protocol === "file:";
      let canUseLocal = false;
      try {
        canUseLocal = localStorage.getItem(AUTH_STORAGE_KEY) === "ok";
      } catch (_) {}
      if (!isFileProto && canUseLocal) return;

      try {
        const dest = new URL(rawHref, window.location.href);
        if (!dest.pathname.endsWith(".html") && !dest.pathname.endsWith("/")) {
          return;
        }
        dest.searchParams.set(AUTH_QUERY_PARAM, SITE_PASSWORD);
        e.preventDefault();
        window.location.href = dest.toString();
      } catch (_) {}
    });
  }

  /* ------------------------------------------------------------------------
     1. 共通パスワード認証ゲート
     ------------------------------------------------------------------------ */
  function initAuthGate() {
    const gate = document.getElementById("auth-gate");
    const content = document.getElementById("app-content");
    if (!gate || !content) return;

    const unlock = () => {
      gate.hidden = true;
      content.hidden = false;
      bindInternalLinkCarry();
      initDynamicFeatures();
      if (window.location.hash) {
        const targetId = decodeURIComponent(window.location.hash.slice(1));
        const targetEl = document.getElementById(targetId);
        if (targetEl) {
          requestAnimationFrame(() => {
            targetEl.scrollIntoView({ behavior: "auto", block: "start" });
          });
        }
      }
    };

    const lock = () => {
      clearAuthState();
      stripAuthQueryParam();
      content.hidden = true;
      gate.hidden = false;
      const input = gate.querySelector("#auth-password");
      if (input) {
        input.value = "";
        input.focus();
      }
    };

    if (hasValidKeyParam()) {
      saveAuthState();
      stripAuthQueryParam();
      unlock();
    } else if (isStoredAuthed()) {
      unlock();
    } else {
      gate.hidden = false;
      content.hidden = true;
    }

    const form = gate.querySelector("#auth-form");
    const input = gate.querySelector("#auth-password");
    const errorEl = gate.querySelector("#auth-error");

    if (form && input) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const entered = input.value.trim();
        if (entered === SITE_PASSWORD) {
          saveAuthState();
          if (errorEl) errorEl.textContent = "";
          unlock();
        } else {
          if (errorEl) {
            errorEl.textContent = "合言葉が違います。もう一度お試しください。";
          }
          input.select();
        }
      });
    }

    document.querySelectorAll("[data-action='lock']").forEach((btn) => {
      btn.addEventListener("click", lock);
    });
  }

  /* ------------------------------------------------------------------------
     2. フィルタ機能（旅程の日別タブ / リンクカテゴリタブ）
     ------------------------------------------------------------------------ */
  function initFilters() {
    document.querySelectorAll("[data-filter-group]").forEach((bar) => {
      const groupName = bar.getAttribute("data-filter-group");
      const buttons = bar.querySelectorAll("[data-filter]");
      const targets = document.querySelectorAll(
        `[data-filter-target="${groupName}"]`
      );

      buttons.forEach((btn) => {
        btn.addEventListener("click", () => {
          const val = btn.getAttribute("data-filter");
          buttons.forEach((b) => b.classList.toggle("is-active", b === btn));
          targets.forEach((el) => {
            const itemVal = el.getAttribute("data-filter-value");
            el.hidden = val !== "all" && itemVal !== val;
          });
        });
      });
    });
  }

  /* ------------------------------------------------------------------------
     3. ライトボックス（PDFページ＆イラストのタップ拡大・スワイプ対応）
     ------------------------------------------------------------------------ */
  const lightboxState = {
    items: [],
    index: 0,
    zoomed: false,
    touchStartX: 0,
    touchStartY: 0,
  };

  function ensureLightboxDOM() {
    let lb = document.getElementById("lightbox");
    if (lb) return lb;

    lb = document.createElement("div");
    lb.id = "lightbox";
    lb.className = "lightbox";
    lb.hidden = true;
    lb.setAttribute("role", "dialog");
    lb.setAttribute("aria-modal", "true");
    lb.innerHTML = `
      <div class="lightbox-bar">
        <div class="lightbox-meta">
          <div class="lightbox-title" id="lightbox-title"></div>
          <div class="lightbox-counter" id="lightbox-counter"></div>
        </div>
        <div class="lightbox-controls">
          <button type="button" class="lightbox-icon-btn" id="lightbox-zoom">拡大</button>
          <button type="button" class="lightbox-icon-btn" id="lightbox-close" aria-label="閉じる">閉じる</button>
        </div>
      </div>
      <div class="lightbox-stage" id="lightbox-stage">
        <img class="lightbox-img" id="lightbox-img" alt="">
      </div>
      <div class="lightbox-nav">
        <button type="button" class="lightbox-nav-btn" id="lightbox-prev">← 前へ</button>
        <button type="button" class="lightbox-nav-btn" id="lightbox-next">次へ →</button>
      </div>
    `;
    document.body.appendChild(lb);

    const stage = lb.querySelector("#lightbox-stage");
    const img = lb.querySelector("#lightbox-img");
    const zoomBtn = lb.querySelector("#lightbox-zoom");
    const closeBtn = lb.querySelector("#lightbox-close");
    const prevBtn = lb.querySelector("#lightbox-prev");
    const nextBtn = lb.querySelector("#lightbox-next");

    const toggleZoom = () => {
      lightboxState.zoomed = !lightboxState.zoomed;
      stage.classList.toggle("is-zoomed", lightboxState.zoomed);
      zoomBtn.textContent = lightboxState.zoomed ? "標準" : "拡大";
      if (!lightboxState.zoomed) {
        stage.scrollTop = 0;
        stage.scrollLeft = 0;
      }
    };

    zoomBtn.addEventListener("click", toggleZoom);
    img.addEventListener("click", toggleZoom);
    closeBtn.addEventListener("click", closeLightbox);
    prevBtn.addEventListener("click", () => stepLightbox(-1));
    nextBtn.addEventListener("click", () => stepLightbox(1));

    lb.addEventListener("click", (e) => {
      if (e.target === stage) closeLightbox();
    });

    document.addEventListener("keydown", (e) => {
      if (lb.hidden) return;
      if (e.key === "Escape") closeLightbox();
      if (e.key === "ArrowLeft") stepLightbox(-1);
      if (e.key === "ArrowRight") stepLightbox(1);
    });

    // スマホ左右スワイプ対応（未拡大時のみ）
    stage.addEventListener(
      "touchstart",
      (e) => {
        if (lightboxState.zoomed || e.touches.length !== 1) return;
        lightboxState.touchStartX = e.touches[0].clientX;
        lightboxState.touchStartY = e.touches[0].clientY;
      },
      { passive: true }
    );

    stage.addEventListener(
      "touchend",
      (e) => {
        if (lightboxState.zoomed || e.changedTouches.length !== 1) return;
        const dx = e.changedTouches[0].clientX - lightboxState.touchStartX;
        const dy = e.changedTouches[0].clientY - lightboxState.touchStartY;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          stepLightbox(dx < 0 ? 1 : -1);
        }
      },
      { passive: true }
    );

    return lb;
  }

  function openLightbox(items, startIndex) {
    const lb = ensureLightboxDOM();
    lightboxState.items = items;
    lightboxState.index = startIndex;
    lightboxState.zoomed = false;
    renderLightboxItem();
    lb.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeLightbox() {
    const lb = document.getElementById("lightbox");
    if (!lb) return;
    lb.hidden = true;
    document.body.style.overflow = "";
  }

  function stepLightbox(delta) {
    const next = lightboxState.index + delta;
    if (next < 0 || next >= lightboxState.items.length) return;
    lightboxState.index = next;
    lightboxState.zoomed = false;
    renderLightboxItem();
  }

  async function renderLightboxItem() {
    const lb = document.getElementById("lightbox");
    if (!lb) return;
    const item = lightboxState.items[lightboxState.index];
    if (!item) return;

    const titleEl = lb.querySelector("#lightbox-title");
    const counterEl = lb.querySelector("#lightbox-counter");
    const imgEl = lb.querySelector("#lightbox-img");
    const stage = lb.querySelector("#lightbox-stage");
    const zoomBtn = lb.querySelector("#lightbox-zoom");
    const prevBtn = lb.querySelector("#lightbox-prev");
    const nextBtn = lb.querySelector("#lightbox-next");

    stage.classList.remove("is-zoomed");
    stage.scrollTop = 0;
    stage.scrollLeft = 0;
    zoomBtn.textContent = "拡大";

    titleEl.textContent = item.title || "";
    counterEl.textContent = `${lightboxState.index + 1} / ${lightboxState.items.length}`;
    prevBtn.disabled = lightboxState.index === 0;
    nextBtn.disabled = lightboxState.index === lightboxState.items.length - 1;

    if (typeof item.getSrc === "function") {
      imgEl.alt = item.title || "";
      imgEl.src = await item.getSrc();
    } else {
      imgEl.alt = item.title || "";
      imgEl.src = item.src;
    }
  }

  function bindStaticThumbnails() {
    document.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-lightbox-group]");
      if (!btn) return;
      const group = btn.getAttribute("data-lightbox-group");
      const all = Array.from(
        document.querySelectorAll(`[data-lightbox-group="${group}"]`)
      );
      const items = all.map((el) => ({
        src: el.getAttribute("data-src") || el.querySelector("img")?.src || "",
        title: el.getAttribute("data-title") || "",
      }));
      const idx = all.indexOf(btn);
      openLightbox(items, Math.max(0, idx));
    });
  }

  /* ------------------------------------------------------------------------
     4. 複数ページPDF 自動サムネイルレンダラー（PDF.js 対応）
        HTML側で <div class="thumb-grid" data-pdf-src="plan.pdf"> を指定すると
        全ページを自動でサムネイル化し、タップで高解像度表示します。
     ------------------------------------------------------------------------ */
  let pdfInitialized = false;

  async function initPdfGalleries() {
    if (pdfInitialized) return;
    pdfInitialized = true;

    const containers = document.querySelectorAll("[data-pdf-src]");
    for (const container of containers) {
      const pdfUrl = container.getAttribute("data-pdf-src");
      if (!pdfUrl) continue;

      const statusEl = document.querySelector(
        `[data-pdf-status="${container.id}"]`
      );

      if (!window.pdfjsLib) {
        if (statusEl) {
          statusEl.textContent =
            "PDF自動表示ライブラリが未読み込みのため、下の「PDFを開く」からご覧ください。";
          statusEl.hidden = false;
        }
        continue;
      }

      try {
        if (statusEl) {
          statusEl.textContent = "PDFページを読み込んでいます...";
          statusEl.hidden = false;
        }

        const pdf = await window.pdfjsLib.getDocument(pdfUrl).promise;
        const pageCount = pdf.numPages;
        container.innerHTML = "";

        const hiResCache = new Map();
        const lightboxItems = [];

        for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
          const page = await pdf.getPage(pageNum);
          const viewport = page.getViewport({ scale: 0.7 });

          const card = document.createElement("button");
          card.type = "button";
          card.className = "thumb-card";
          card.innerHTML = `
            <div class="thumb-media thumb-media--pdf">
              <canvas></canvas>
              <span class="thumb-page-badge">P.${pageNum}</span>
              <span class="thumb-zoom-hint">タップで拡大</span>
            </div>
            <div class="thumb-caption">${pageNum}ページ目</div>
          `;

          const canvas = card.querySelector("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          await page.render({
            canvasContext: canvas.getContext("2d"),
            viewport,
          }).promise;

          const itemIndex = pageNum - 1;
          lightboxItems.push({
            title: `旅行計画PDF（${pageNum} / ${pageCount}ページ）`,
            getSrc: async () => {
              if (hiResCache.has(pageNum)) return hiResCache.get(pageNum);
              const hiPage = await pdf.getPage(pageNum);
              const hiViewport = hiPage.getViewport({ scale: 2.0 });
              const hiCanvas = document.createElement("canvas");
              hiCanvas.width = hiViewport.width;
              hiCanvas.height = hiViewport.height;
              await hiPage.render({
                canvasContext: hiCanvas.getContext("2d"),
                viewport: hiViewport,
              }).promise;
              const dataUrl = hiCanvas.toDataURL("image/jpeg", 0.9);
              hiResCache.set(pageNum, dataUrl);
              return dataUrl;
            },
          });

          card.addEventListener("click", () => {
            openLightbox(lightboxItems, itemIndex);
          });

          container.appendChild(card);
        }

        if (statusEl) statusEl.hidden = true;
      } catch (_) {
        if (statusEl) {
          statusEl.textContent =
            "PDFのサムネイル表示はWeb公開後（GitHub Pages等）に自動で有効になります。";
          statusEl.hidden = false;
        }
      }
    }
  }

  function initDetailsToggle() {
    document.querySelectorAll("[data-toggle-details]").forEach((btn) => {
      const selector = btn.getAttribute("data-toggle-details");
      btn.addEventListener("click", () => {
        const list = Array.from(document.querySelectorAll(selector)).filter(
          (el) => !el.hidden
        );
        const shouldOpen = list.some((el) => !el.open);
        list.forEach((el) => {
          el.open = shouldOpen;
        });
        btn.textContent = shouldOpen ? "すべて閉じる" : "すべて開く";
      });
    });
  }

  /* ------------------------------------------------------------------------
     初期化
     ------------------------------------------------------------------------ */
  let featuresInitialized = false;
  function initDynamicFeatures() {
    if (!featuresInitialized) {
      featuresInitialized = true;
      initFilters();
      initDetailsToggle();
      bindStaticThumbnails();
    }
    initPdfGalleries();
  }

  document.addEventListener("DOMContentLoaded", initAuthGate);
})();
