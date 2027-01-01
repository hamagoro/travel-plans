/* ==========================================================================
   travel-plans 共通スクリプト
   - 初回アクセス時の共通パスワード認証（SHA-256 ハッシュ照合）
   - 旅程の日別フィルタ / リンクカテゴリフィルタ
   - 旅行計画PDF（複数ページ自動サムネイル対応）＆イラスト拡大ライトボックス
   ========================================================================== */

(function () {
  "use strict";

  const SITE_PASSWORD_HASH =
    "0054df3f08eaed574bb4584a408d86b39178aa8b3b8a5f961eaa694e629b97bc";
  const AUTH_STORAGE_KEY = "travel_plans_auth_v1";
  const AUTH_QUERY_PARAM = "key";
  let verifiedKeyInMemory = "";

  // file:// 環境でも動作する純JS版 SHA-256（UTF-8対応）
  function sha256Hex(asciiStr) {
    const bytes = new TextEncoder().encode(asciiStr);
    const bitLen = bytes.length * 8;
    const withOne = bytes.length + 1;
    const paddedLen = Math.ceil((withOne + 8) / 64) * 64;
    const data = new Uint8Array(paddedLen);
    data.set(bytes);
    data[bytes.length] = 0x80;

    const view = new DataView(data.buffer);
    view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
    view.setUint32(paddedLen - 4, bitLen >>> 0, false);

    const k = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
      0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
      0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
      0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
      0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
      0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
      0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
      0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
      0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let h0 = 0x6a09e667,
      h1 = 0xbb67ae85,
      h2 = 0x3c6ef372,
      h3 = 0xa54ff53a,
      h4 = 0x510e527f,
      h5 = 0x9b05688c,
      h6 = 0x1f83d9ab,
      h7 = 0x5be0cd19;

    const w = new Uint32Array(64);
    const rotr = (v, n) => (v >>> n) | (v << (32 - n));

    for (let offset = 0; offset < paddedLen; offset += 64) {
      for (let i = 0; i < 16; i++) {
        w[i] = view.getUint32(offset + i * 4, false);
      }
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }

      let a = h0,
        b = h1,
        c = h2,
        d = h3,
        e = h4,
        f = h5,
        g = h6,
        h = h7;

      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + k[i] + w[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;

        h = g;
        g = f;
        f = e;
        e = (d + temp1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) >>> 0;
      }

      h0 = (h0 + a) >>> 0;
      h1 = (h1 + b) >>> 0;
      h2 = (h2 + c) >>> 0;
      h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0;
      h5 = (h5 + f) >>> 0;
      h6 = (h6 + g) >>> 0;
      h7 = (h7 + h) >>> 0;
    }

    return [h0, h1, h2, h3, h4, h5, h6, h7]
      .map((n) => n.toString(16).padStart(8, "0"))
      .join("");
  }

  function isValidPassword(candidate) {
    return typeof candidate === "string" && sha256Hex(candidate) === SITE_PASSWORD_HASH;
  }

  function stripAuthQueryParam() {
    try {
      const url = new URL(window.location.href);
      if (!url.searchParams.has(AUTH_QUERY_PARAM)) return;
      url.searchParams.delete(AUTH_QUERY_PARAM);
      window.history.replaceState(null, "", url.toString());
    } catch (_) {}
  }

  function getValidKeyParam() {
    try {
      const params = new URLSearchParams(window.location.search);
      const key = params.get(AUTH_QUERY_PARAM);
      if (typeof key !== "string") return "";
      const trimmed = key.trim();
      return isValidPassword(trimmed) ? trimmed : "";
    } catch (_) {
      return "";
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
    verifiedKeyInMemory = "";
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
      if (!content || content.hidden || !verifiedKeyInMemory) return;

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
        dest.searchParams.set(AUTH_QUERY_PARAM, verifiedKeyInMemory);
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

    const paramKey = getValidKeyParam();
    if (paramKey) {
      verifiedKeyInMemory = paramKey;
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
        if (isValidPassword(entered)) {
          verifiedKeyInMemory = entered;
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
     5. コンパクト ToDo チェックリスト（タップ切替・端末保存）
     ------------------------------------------------------------------------ */
  function initTodoLists() {
    document.querySelectorAll("[data-todo-list]").forEach((listEl) => {
      const listId = listEl.getAttribute("data-todo-list");
      const storageKey = `travel_plans_todo_${listId}`;
      const checkboxes = Array.from(
        listEl.querySelectorAll("input[type='checkbox'][data-todo-id]")
      );
      const countEl = document.querySelector(`[data-todo-count="${listId}"]`);

      let saved = null;
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) saved = JSON.parse(raw);
      } catch (_) {}

      const syncUI = () => {
        let doneCount = 0;
        checkboxes.forEach((cb) => {
          const item = cb.closest(".todo-item");
          if (item) item.classList.toggle("is-done", cb.checked);
          if (cb.checked) doneCount++;
        });
        if (countEl) {
          countEl.textContent = `済 ${doneCount} / ${checkboxes.length}`;
        }
      };

      const persist = () => {
        const state = {};
        checkboxes.forEach((cb) => {
          state[cb.getAttribute("data-todo-id")] = cb.checked;
        });
        try {
          localStorage.setItem(storageKey, JSON.stringify(state));
        } catch (_) {}
      };

      if (saved && typeof saved === "object") {
        checkboxes.forEach((cb) => {
          const id = cb.getAttribute("data-todo-id");
          if (Object.prototype.hasOwnProperty.call(saved, id)) {
            cb.checked = Boolean(saved[id]);
          }
        });
      }

      checkboxes.forEach((cb) => {
        cb.addEventListener("change", () => {
          syncUI();
          persist();
        });
      });

      syncUI();
    });
  }

  /* ------------------------------------------------------------------------
     6. 過去旅ページの写真アルバム・ハイライト動画（shared/photos.json）
     ------------------------------------------------------------------------ */
  function getCurrentPastPageId() {
    const parts = window.location.pathname
      .replace(/\\/g, "/")
      .split("/")
      .filter(Boolean);
    const pastIdx = parts.lastIndexOf("past");
    if (pastIdx !== -1 && parts[pastIdx + 1]) {
      return parts[pastIdx + 1];
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      if (/^p\d{2}-/i.test(parts[i])) return parts[i];
    }
    return "";
  }

  function buildPhotoTile(role, url) {
    const isAlbum = role === "album";
    const a = document.createElement("a");
    a.className = "link-tile";
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.setAttribute("data-photo-role", role);

    const head = document.createElement("div");
    head.className = "link-tile-head";

    const icon = document.createElement("span");
    icon.className = "link-tile-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = isAlbum ? "📷" : "🎬";

    const ext = document.createElement("span");
    ext.className = "link-tile-ext";
    ext.setAttribute("aria-hidden", "true");
    ext.textContent = "↗";

    head.appendChild(icon);
    head.appendChild(ext);

    const body = document.createElement("div");
    const name = document.createElement("p");
    name.className = "link-tile-name";
    name.textContent = isAlbum
      ? "Googleフォト アルバム"
      : "ハイライト動画（Googleフォト）";

    const note = document.createElement("p");
    note.className = "link-tile-note";
    note.textContent = isAlbum
      ? "旅の写真をまとめて閲覧"
      : "思い出のハイライトムービーを再生";

    body.appendChild(name);
    body.appendChild(note);
    a.appendChild(head);
    a.appendChild(body);
    return a;
  }

  function ensureAlbumQuickNavLink() {
    const nav = document.querySelector(".quick-nav");
    if (!nav || nav.querySelector('a[href="#album"]')) return;
    const link = document.createElement("a");
    link.href = "#album";
    link.textContent = "アルバム・動画";
    const illustLink = nav.querySelector('a[href="#illustrations"]');
    const mapLink = nav.querySelector('a[href="#map"]');
    if (illustLink && illustLink.nextSibling) {
      nav.insertBefore(link, illustLink.nextSibling);
    } else if (mapLink) {
      nav.insertBefore(link, mapLink);
    } else {
      nav.appendChild(link);
    }
  }

  function applyPhotoEntry(entry) {
    const albumUrl = entry && typeof entry.albumUrl === "string" ? entry.albumUrl.trim() : "";
    const videoUrl = entry && typeof entry.videoUrl === "string" ? entry.videoUrl.trim() : "";
    const hasAny = Boolean(albumUrl || videoUrl);

    let section = document.getElementById("album");
    if (section) {
      const albumLink = section.querySelector('[data-photo-role="album"]');
      const videoLink = section.querySelector('[data-photo-role="video"]');
      if (albumLink) {
        if (albumUrl) {
          albumLink.href = albumUrl;
          albumLink.hidden = false;
        } else {
          albumLink.hidden = true;
        }
      }
      if (videoLink) {
        if (videoUrl) {
          videoLink.href = videoUrl;
          videoLink.hidden = false;
        } else {
          videoLink.hidden = true;
        }
      }
      section.hidden = !hasAny;
      if (hasAny) ensureAlbumQuickNavLink();
      return;
    }

    if (!hasAny) return;

    section = document.createElement("section");
    section.className = "section";
    section.id = "album";

    const header = document.createElement("div");
    header.className = "section-header";
    const title = document.createElement("h2");
    title.className = "section-title";
    const bar = document.createElement("span");
    bar.className = "section-title-bar";
    bar.setAttribute("aria-hidden", "true");
    title.appendChild(bar);
    title.appendChild(document.createTextNode(" 写真アルバム・ハイライト動画"));
    const sub = document.createElement("p");
    sub.className = "section-sub";
    sub.textContent = "Googleフォトで開く";
    header.appendChild(title);
    header.appendChild(sub);

    const grid = document.createElement("div");
    grid.className = "link-grid";
    if (albumUrl) grid.appendChild(buildPhotoTile("album", albumUrl));
    if (videoUrl) grid.appendChild(buildPhotoTile("video", videoUrl));

    section.appendChild(header);
    section.appendChild(grid);

    const illustSection = document.getElementById("illustrations");
    const mapSection = document.getElementById("map");
    const mainEl = document.querySelector("main");
    if (illustSection && illustSection.parentNode) {
      illustSection.parentNode.insertBefore(section, illustSection.nextSibling);
    } else if (mapSection && mapSection.parentNode) {
      mapSection.parentNode.insertBefore(section, mapSection);
    } else if (mainEl) {
      mainEl.appendChild(section);
    }

    ensureAlbumQuickNavLink();
  }

  function initPhotoAlbumLinks() {
    const pageId = getCurrentPastPageId();
    if (!pageId) return;

    fetch("../../shared/photos.json", { cache: "no-cache" })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (!data || typeof data !== "object") return;
        const shortId = pageId.split("-")[0];
        const entry = data[pageId] || data[shortId] || null;
        applyPhotoEntry(entry);
      })
      .catch(() => {
        const section = document.getElementById("album");
        if (section) section.hidden = true;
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
      initTodoLists();
      bindStaticThumbnails();
      initPhotoAlbumLinks();
    }
    initPdfGalleries();
  }

  document.addEventListener("DOMContentLoaded", initAuthGate);
})();
