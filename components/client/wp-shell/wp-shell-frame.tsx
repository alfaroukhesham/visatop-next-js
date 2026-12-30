"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useOnBfcacheRestore } from "@/lib/client/use-on-bfcache-restore";
import {
  buildCustomerLocaleSetCookieValue,
  planCustomerLocaleSwitch,
} from "@/lib/i18n/customer-locale";
import { classifyWpShellNavigateUrl } from "@/lib/wp-headless/classify-shell-navigate-url";
import type { WpShellLanguageOption } from "@/lib/wp-headless/types";
import {
  WP_SHELL_LANG_OVERLAY_MIN_WIDTH_PX,
  resolveWpShellFrameHeight,
} from "./wp-shell-frame-height";
import { LANG_TRIGGER_TO_FOCUS_SOURCE } from "./wp-shell-lang-focus";
import {
  WP_SHELL_NARROW_HEADER_CSS,
  WP_SHELL_OPEN_MENU_NARROW_CSS,
} from "./wp-shell-header-narrow-css";
import {
  WP_SHELL_COMPACT_HEADER_OVERRIDES_CSS,
  WP_SHELL_COMPACT_MQ,
  WP_SHELL_DESKTOP_FEATURED_LOGO_CSS,
  WP_SHELL_MENU_OPEN_ATTR,
  sizeWpShellHeaderImages,
  wpShellHeaderCspMeta,
  wpShellStylesheetLinks,
} from "./wp-shell-srcdoc";

const APP_BASE_PATH = "/visa-processing";

const HEADER_SLOT_HEIGHT_PX = 130;
const HEADER_PLACEHOLDER_SRCDOC =
  "<!doctype html><html><head><meta charset=utf-8><style>html,body{margin:0;background:#012031;height:100%}</style></head><body></body></html>";

interface ILanguageSwitcherConfig {
  current: string;
  available: WpShellLanguageOption[];
}

function stableShellToken(input: {
  kind: "header" | "footer";
  html: string;
  cssUrls: string[];
  hideLangSwitcher: boolean;
  languageSwitcher: ILanguageSwitcherConfig | null;
}): string {
  const switcherKey = input.languageSwitcher
    ? `${input.languageSwitcher.current}|${input.languageSwitcher.available.map((l) => l.slug).join(",")}`
    : "";
  const payload = [
    input.kind,
    input.hideLangSwitcher ? "1" : "0",
    switcherKey,
    input.cssUrls.join("|"),
    input.html,
  ].join("\0");
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `wp-shell-${input.kind}-${(hash >>> 0).toString(36)}`;
}

function escapeAttr(value: string): string {
  return value.replace(/"/g, "&quot;");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const LANG_SWITCHER_STYLES = `
      header#header nav.menu ul li.lang-switcher-item > a.lang-switcher-trigger {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px 10px;
        border: 1px solid rgba(255, 255, 255, 0.35);
        border-radius: 20px;
        white-space: nowrap;
        transition: border-color 0.2s linear, color 0.2s linear;
      }
      header#header nav.menu ul li.lang-switcher-item > a.lang-switcher-trigger:hover {
        border-color: #FCCD64;
        color: #FCCD64;
      }
      header#header nav.menu ul li.lang-switcher-item > a.lang-switcher-trigger:before,
      header#header nav.menu ul li.lang-switcher-item > a.lang-switcher-trigger:after {
        display: none !important;
        content: none !important;
      }
      header#header nav.menu .lang-globe {
        flex-shrink: 0;
        vertical-align: middle;
      }
      header#header nav.menu .lang-switcher-label {
        font-size: 14px;
        font-family: ui-sans-serif, system-ui, sans-serif;
        font-weight: 400;
        line-height: 1;
      }
      header#header nav.menu ul li.lang-switcher-item .lang-sub-menu {
        width: 160px;
        min-width: 160px;
        columns: 1;
        column-gap: 0;
        padding: 16px 20px;
        left: 50%;
        transform: translateX(-50%);
      }
      header#header nav.menu ul li.lang-switcher-item .lang-sub-menu li {
        margin-bottom: 10px;
        break-inside: avoid;
      }
      header#header nav.menu ul li.lang-switcher-item .lang-sub-menu li:last-child {
        margin-bottom: 0;
      }
      header#header nav.menu ul li.lang-switcher-item .lang-sub-menu a {
        font-size: 14px;
        font-weight: 400;
        color: #224D64;
        padding: 0;
        display: block;
      }
      header#header nav.menu ul li.lang-switcher-item .lang-sub-menu a:hover {
        color: #CE8E00;
      }
      header#header nav.menu ul li.lang-switcher-item .lang-sub-menu a:after {
        display: none;
      }
      header#header nav.menu ul li.lang-switcher-item .lang-sub-menu .current-lang a {
        color: #CE8E00;
        font-weight: 600;
      }
      header#header nav.menu ul li.lang-switcher-item.open .lang-sub-menu {
        display: block;
        opacity: 1;
        visibility: visible;
      }
      @media screen and (max-width: 767px) {
        header#header nav.menu ul li.lang-switcher-item .lang-sub-menu {
          width: calc(100% + 40px);
          transform: unset;
          left: -20px;
        }
        header#header nav.menu ul li.lang-switcher-item > a.lang-switcher-trigger {
          border-color: rgba(255, 255, 255, 0.25);
        }
      }
`;

function buildInjectedLanguageSwitcherHtml(config: ILanguageSwitcherConfig): string {
  const current =
    config.available.find((item) => item.slug === config.current) ??
    config.available.find((item) => item.isCurrent) ??
    config.available[0];
  const currentLabel = escapeHtml(current?.name ?? config.current.toUpperCase());
  const items = config.available
    .map((item) => {
      const currentClass = item.slug === config.current ? " current-lang" : "";
      return `<li class="lang-item${currentClass}"><a href="#" data-vt-locale="${escapeHtml(item.slug)}">${escapeHtml(item.name)}</a></li>`;
    })
    .join("");
  return `<li class="lang-switcher-item menu-item menu-item-has-children" data-vt-injected-lang-switcher="1">
    <a href="#" class="lang-switcher-trigger" aria-haspopup="true" aria-expanded="false">
      <svg class="lang-globe" width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.5"></circle>
        <path d="M3 12h18M12 3c2.5 2.8 2.5 14.2 0 18M12 3c-2.5 2.8-2.5 14.2 0 18" stroke="currentColor" stroke-width="1.5"></path>
      </svg>
      <span class="lang-switcher-label">${currentLabel}</span>
    </a>
    <ul class="lang-sub-menu sub-menu">${items}</ul>
  </li>`;
}

function subscribeCompactHeader(onStoreChange: () => void) {
  const mq = window.matchMedia(WP_SHELL_COMPACT_MQ);
  mq.addEventListener("change", onStoreChange);
  return () => mq.removeEventListener("change", onStoreChange);
}

function getCompactHeaderSnapshot() {
  return window.matchMedia(WP_SHELL_COMPACT_MQ).matches;
}

function buildSrcDoc(input: {
  html: string;
  cssUrls: string[];
  kind: "header" | "footer";
  baseHref: string | null;
  postMessageToken: string;
  hideLangSwitcher?: boolean;
  languageSwitcher?: ILanguageSwitcherConfig | null;
  compactHeader?: boolean;
}): string {
  const links = wpShellStylesheetLinks({ cssUrls: input.cssUrls, kind: input.kind });
  const compactHeader = input.compactHeader === true;

  const baseHref = input.baseHref
    ? input.baseHref.endsWith("/")
      ? input.baseHref
      : `${input.baseHref}/`
    : null;

  // Force WP page-like selectors to apply.
  const bodyClass = "page";
  const injectLangSwitcher =
    input.kind === "header" &&
    Boolean(input.languageSwitcher && input.languageSwitcher.available.length > 0);
  const injectedSwitcherHtml = injectLangSwitcher
    ? buildInjectedLanguageSwitcherHtml(input.languageSwitcher!)
    : "";

  // Ensure the iframe document has no default margins and doesn't scroll.
  // WP header is often position:fixed; we still measure its height explicitly from parent.
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    ${wpShellHeaderCspMeta({ kind: input.kind, compactHeader })}
    <base ${baseHref ? `href="${escapeAttr(baseHref)}"` : ""} />
    ${links}
    <style>
      html, body { margin: 0; padding: 0; background: transparent !important; }
      body { overflow: hidden; }

      /* Fallback alignment: in WP this is handled by theme/plugin CSS, but our headless CSS
         bundle may omit those rules. This keeps "Time in UAE" pinned to the right. */
      header#header .featured_on .inner { display: flex; align-items: center; }
      header#header .featured_on .uae-time { margin-left: auto; }

      /* Prod (#50) featured-logo size. Compact 64×16 lock follows so it wins at ≤414px. */
      ${input.kind === "header" ? WP_SHELL_DESKTOP_FEATURED_LOGO_CSS : ""}
      ${input.kind === "header" ? WP_SHELL_COMPACT_HEADER_OVERRIDES_CSS : ""}

      /* Polylang language switcher (headless markup differs on prod: href="#pll_switcher" with no class). */
      header#header nav.menu a[href="#pll_switcher"] {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px 10px;
        border: 1px solid rgba(255, 255, 255, 0.35);
        border-radius: 20px;
        white-space: nowrap;
        transition: border-color 0.2s linear, color 0.2s linear;
      }
      header#header nav.menu a[href="#pll_switcher"]:hover {
        border-color: #FCCD64;
        color: #FCCD64;
      }
      header#header nav.menu a[href="#pll_switcher"]::before,
      header#header nav.menu a[href="#pll_switcher"]::after {
        display: none !important;
        content: none !important;
      }

      ${
        input.hideLangSwitcher
          ? `
      /* Hide native Polylang / theme language UI; keep the injected Next switcher visible. */
      header#header nav.menu ul li.lang-switcher-item:not([data-vt-injected-lang-switcher]) {
        display: none !important;
      }
      @supports selector(header#header nav.menu li:has(a[href="#pll_switcher"])) {
        header#header nav.menu li:has(a[href="#pll_switcher"]) {
          display: none !important;
        }
      }
      footer#footer .footer-lang-dropdown {
        display: none !important;
      }
      `
          : ""
      }

      ${injectLangSwitcher ? LANG_SWITCHER_STYLES : ""}

      /* Mobile drawer: theme JS is not bundled in headless shell — replicate drawer + hamburger up to tablet width */
      @media screen and (max-width: 991px) {
        header#header .mobile_menu {
          display: block;
          cursor: pointer;
          touch-action: manipulation;
        }
        header#header nav.menu {
          position: fixed;
          top: 0;
          right: -280px;
          left: auto;
          width: 280px;
          height: 100vh;
          height: 100dvh;
          max-height: -webkit-fill-available;
          background: #012031;
          padding: 80px 35px 40px;
          align-items: flex-start;
          z-index: 101;
          transition: right 0.2s linear;
          overflow-x: hidden;
        }
        header#header nav.menu ul {
          flex-direction: column;
          align-items: flex-start;
          width: 100%;
        }
        header#header nav.menu ul > li + li {
          margin-top: 25px;
        }
        @supports (gap: 1px) {
          header#header nav.menu ul {
            gap: 25px;
          }
          header#header nav.menu ul > li + li {
            margin-top: 0;
          }
        }
        header#header nav.menu ul li {
          width: 100%;
        }
        header#header nav.menu ul li.menu-item-has-children.open .sub-menu {
          display: block;
          opacity: 1;
          visibility: visible;
        }
        body.show-menu {
          overflow: hidden;
        }
        body.show-menu header#header:before {
          content: "";
          position: fixed;
          top: 0;
          left: 0;
          display: block;
          width: 100%;
          height: 100%;
          background-color: #012031;
          opacity: 0.75;
          z-index: 100;
        }
        body.show-menu header#header .mobile_menu {
          border-top-color: transparent;
        }
        body.show-menu header#header .mobile_menu:before {
          top: 12px;
          transform: rotate(45deg);
        }
        body.show-menu header#header .mobile_menu:after {
          bottom: 11px;
          transform: rotate(-45deg);
        }
        body.show-menu header#header nav.menu {
          right: 0;
        }
      }

      ${input.kind === "header" ? WP_SHELL_NARROW_HEADER_CSS : ""}
      ${input.kind === "header" ? WP_SHELL_OPEN_MENU_NARROW_CSS : ""}
      @media screen and (min-width: 320px) and (max-width: 359px) {
        header#header .featured_on .inner { justify-content: space-between; gap: 4px; padding-inline: 8px; }
        header#header .featured_on .inner a img { width: 46px; max-width: 46px; height: 14px; }
        header#header .featured_on .inner a { padding-left: 1px !important; padding-right: 1px !important; flex-shrink: 0; }
        header#header .featured_on .uae-time { flex-shrink: 0; font-size: 10px; margin-left: 0 !important; margin-right: 0 !important; direction: ltr; }
      }
    </style>
  </head>
  <body class="${bodyClass}">
    ${input.html}
    <script>
      var WP_SHELL_TOKEN = ${JSON.stringify(input.postMessageToken)};
      var KIND = ${JSON.stringify(input.kind)};
      var INJECT_LANG_SWITCHER = ${injectLangSwitcher ? "true" : "false"};
      var INJECTED_LANG_SWITCHER_HTML = ${JSON.stringify(injectedSwitcherHtml)};

      function post(type, payload) {
        try {
          if (!window.parent) return;
          window.parent.postMessage(Object.assign({ type: type, kind: KIND, token: WP_SHELL_TOKEN }, payload || {}), '*');
        } catch (e) {}
      }

      function pickTarget() {
        try {
          var doc = document;
          if (KIND === 'header') return doc.querySelector('header#header') || doc.body;
          if (KIND === 'footer') return doc.querySelector('footer#footer') || doc.body;
          return doc.body;
        } catch (e) {
          return document.body;
        }
      }

      function measureTargetHeight(target) {
        var rect = target.getBoundingClientRect();
        var height = Math.max(0, Math.ceil(rect.height));
        if (height > 0) return height;
        if (KIND !== "header") return height;
        var container = document.querySelector("header#header > .container");
        var featured = document.querySelector("header#header .featured_on");
        var maxBottom = 0;
        if (container && container.getBoundingClientRect) {
          maxBottom = Math.max(maxBottom, Math.ceil(container.getBoundingClientRect().bottom));
        }
        if (featured && featured.getBoundingClientRect) {
          maxBottom = Math.max(maxBottom, Math.ceil(featured.getBoundingClientRect().bottom));
        }
        return maxBottom;
      }

      function measureAndPost() {
        try {
          var target = pickTarget();
          if (!target) return;
          var baseHeight = measureTargetHeight(target);
          var expandedHeight = baseHeight;
          var menuOpen = KIND === "header" && document.body.classList.contains("show-menu");

          if (KIND === "header") {
            var subs = Array.prototype.slice.call(document.querySelectorAll("header#header .sub-menu"));
            for (var i = 0; i < subs.length; i++) {
              var el = subs[i];
              if (!el || !el.getBoundingClientRect) continue;
              var cs = window.getComputedStyle(el);
              if (!cs) continue;
              if (cs.display === "none" || cs.visibility === "hidden") continue;
              var opacity = parseFloat(cs.opacity || "1");
              if (opacity <= 0) continue;
              var r = el.getBoundingClientRect();
              expandedHeight = Math.max(expandedHeight, Math.ceil(r.bottom));
            }
          }

          var langMenuOpen = KIND === "header" && !!document.querySelector("[data-vt-injected-lang-switcher].open");
          post("wp-shell:height", {
            height: expandedHeight,
            baseHeight: baseHeight,
            menuOpen: menuOpen,
            langMenuOpen: langMenuOpen,
          });
          if (KIND === "header") {
            post("wp-menu", { open: menuOpen });
          }

          if (baseHeight === 0) {
            requestAnimationFrame(function () {
              requestAnimationFrame(measureAndPost);
            });
          }
        } catch (e) {}
      }

      function notifyParentLayout() {
        measureAndPost();
        setTimeout(measureAndPost, 220);
      }

      try {
        var ro = new ResizeObserver(function () { measureAndPost(); });
        ro.observe(document.documentElement);
      } catch (e) {}

      try {
        window.addEventListener("load", function () { measureAndPost(); });
        document.addEventListener("DOMContentLoaded", function () { measureAndPost(); });
      } catch (e) {}

      function injectLanguageSwitcher() {
        if (!INJECT_LANG_SWITCHER || !INJECTED_LANG_SWITCHER_HTML) return;
        try {
          var nav = document.querySelector("header#header nav.menu ul");
          if (!nav || nav.querySelector("[data-vt-injected-lang-switcher]")) return;
          nav.insertAdjacentHTML("beforeend", INJECTED_LANG_SWITCHER_HTML);
        } catch (e) {}
      }

      function closeLangMenus(exceptLi) {
        try {
          var items = document.querySelectorAll("[data-vt-injected-lang-switcher]");
          for (var i = 0; i < items.length; i++) {
            if (exceptLi && items[i] === exceptLi) continue;
            items[i].classList.remove("open");
            var trigger = items[i].querySelector(".lang-switcher-trigger");
            if (trigger) trigger.setAttribute("aria-expanded", "false");
          }
        } catch (e) {}
      }

      function langMenuIsOpen() {
        try {
          return !!document.querySelector("[data-vt-injected-lang-switcher].open");
        } catch (e) {
          return false;
        }
      }

      function closeLangMenuAndNotify() {
        if (!langMenuIsOpen()) return;
        closeLangMenus(null);
        notifyParentLayout();
      }

      function desktopLangOverlay() {
        return window.innerWidth >= ${WP_SHELL_LANG_OVERLAY_MIN_WIDTH_PX};
      }

      ${LANG_TRIGGER_TO_FOCUS_SOURCE}

      function closeLangMenuRestoreFocus() {
        var trigger = langTriggerToFocus(document.activeElement, desktopLangOverlay());
        closeLangMenuAndNotify();
        if (trigger && trigger.focus) trigger.focus();
      }

      injectLanguageSwitcher();

      // WP bakes "Time in UAE" into the cached layout HTML; refresh it live (WP format "D, d M y H:i", Asia/Dubai). en-US keeps "Sep" (en-GB gives "Sept").
      function updateUaeClock() {
        try {
          var nodes = document.querySelectorAll(".uae-time");
          if (!nodes.length) return;
          var parts = {};
          new Intl.DateTimeFormat("en-US", {
            timeZone: "Asia/Dubai", weekday: "short", day: "2-digit", month: "short",
            year: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
          }).formatToParts(new Date()).forEach(function (p) { parts[p.type] = p.value; });
          var text = parts.weekday + ", " + parts.day + " " + parts.month + " " + parts.year + " " + parts.hour + ":" + parts.minute;
          for (var n = 0; n < nodes.length; n += 1) {
            var label = nodes[n].querySelector(".uae-time-label");
            var tail = label ? label.nextSibling : nodes[n].firstChild;
            if (tail && tail.nodeType === 3) {
              tail.nodeValue = text;
            } else {
              nodes[n].insertBefore(document.createTextNode(text), tail || null);
            }
          }
        } catch (e) {}
      }
      updateUaeClock();
      document.addEventListener("DOMContentLoaded", updateUaeClock);
      setInterval(updateUaeClock, 30000);
      document.addEventListener("DOMContentLoaded", injectLanguageSwitcher);
      try {
        if (document.fonts && document.fonts.ready) {
          document.fonts.ready.then(function () { post("wp-shell:fonts-ready"); });
        } else {
          post("wp-shell:fonts-ready");
        }
      } catch (e) {
        post("wp-shell:fonts-ready");
      }

      function setMenuOpen(open) {
        if (KIND !== "header") return;
        var next = !!open;
        if (next) document.body.classList.add("show-menu");
        else document.body.classList.remove("show-menu");
        post("wp-menu", { open: next });
        notifyParentLayout();
      }

      document.addEventListener("keydown", function (e) {
        if (e.key !== "Escape") return;
        if (document.body.classList.contains("show-menu")) {
          setMenuOpen(false);
        }
        if (desktopLangOverlay()) closeLangMenuRestoreFocus();
      });

      document.addEventListener("focusout", function (e) {
        if (!desktopLangOverlay() || !langMenuIsOpen()) return;
        var switcher = e.target && e.target.closest ? e.target.closest("[data-vt-injected-lang-switcher]") : null;
        if (!switcher) return;
        var next = e.relatedTarget;
        if (next && switcher.contains(next)) return;
        closeLangMenuAndNotify();
      });

      window.addEventListener("message", function (event) {
        try {
          var data = event.data;
          if (!data || typeof data !== "object") return;
          if (data.token && data.token !== WP_SHELL_TOKEN) return;
          if (data.type === "wp-menu-close" || (data.type === "wp-menu" && data.open === false)) {
            if (document.body.classList.contains("show-menu")) {
              setMenuOpen(false);
            }
          }
          if (data.type === "wp-lang-menu-close") {
            closeLangMenuRestoreFocus();
          }
        } catch (err) {}
      });

      document.addEventListener("click", (e) => {
        const inLangSwitcher =
          e.target && e.target.closest
            ? e.target.closest("[data-vt-injected-lang-switcher]")
            : null;
        if (!inLangSwitcher && desktopLangOverlay()) closeLangMenuAndNotify();

        const langTrigger =
          e.target && e.target.closest
            ? e.target.closest("[data-vt-injected-lang-switcher] > a.lang-switcher-trigger")
            : null;
        if (langTrigger) {
          e.preventDefault();
          e.stopPropagation();
          const li = langTrigger.closest("[data-vt-injected-lang-switcher]");
          if (!li) return;
          const willOpen = !li.classList.contains("open");
          closeLangMenus(willOpen ? li : null);
          li.classList.toggle("open", willOpen);
          langTrigger.setAttribute("aria-expanded", willOpen ? "true" : "false");
          notifyParentLayout();
          return;
        }

        const langChoice =
          e.target && e.target.closest
            ? e.target.closest("[data-vt-injected-lang-switcher] a[data-vt-locale]")
            : null;
        if (langChoice) {
          e.preventDefault();
          e.stopPropagation();
          const slug = langChoice.getAttribute("data-vt-locale");
          if (slug) {
            post("wp-shell:locale", { slug: slug });
          }
          closeLangMenuAndNotify();
          if (document.body.classList.contains("show-menu")) {
            setMenuOpen(false);
          }
          return;
        }

        const mobileBtn =
          e.target && e.target.closest
            ? e.target.closest("header#header .mobile_menu, header#header button.mobile_menu, header#header .menu-close")
            : null;
        if (mobileBtn) {
          e.preventDefault();
          setMenuOpen(!document.body.classList.contains("show-menu"));
          setTimeout(notifyParentLayout, 220);
          return;
        }

        if (document.body.classList.contains("show-menu") && KIND === "header") {
          const nav = document.querySelector("header#header nav.menu");
          const onBackdrop =
            e.target &&
            e.target.closest &&
            e.target.closest("header#header") &&
            !(nav && nav.contains(e.target)) &&
            !e.target.closest("header#header .mobile_menu");
          if (onBackdrop) {
            setMenuOpen(false);
            return;
          }
        }

        const a = e.target && e.target.closest ? e.target.closest("a") : null;
        if (!a) return;
        const href = a.getAttribute("href");
        const li = a.closest ? a.closest("li") : null;

        // Dropdown behavior for parent menu items.
        // WP header markup usually uses: li.menu-item-has-children > a[href="#"] + ul.sub-menu
        if (li && li.classList && li.classList.contains("menu-item-has-children")) {
          const isToggleHref =
            !href ||
            href === "#" ||
            href === "/#" ||
            href.endsWith("/#") ||
            href.startsWith("#");

          if (isToggleHref) {
            e.preventDefault();
            e.stopPropagation();

            // Close sibling dropdowns for cleaner UX.
            const parentUl = li.parentElement;
            if (parentUl) {
              for (const sib of parentUl.children) {
                if (sib !== li && sib.classList) sib.classList.remove("open");
              }
            }

            li.classList.toggle("open");
            // Absolutely-positioned submenus don't resize the document, so ask parent to remeasure.
            notifyParentLayout();
            setTimeout(notifyParentLayout, 220);
            return;
          }
        }

        if (!href || href.startsWith("#")) return;
        if (href === "#pll_switcher" || href.endsWith("#pll_switcher")) return;

        e.preventDefault();
        e.stopPropagation();

        if (document.body.classList.contains("show-menu")) {
          setMenuOpen(false);
        }

        post("wp-shell:navigate", { href: href });
      }, true);
    </script>
  </body>
</html>`;
}

export function WpShellFrame(props: {
  html: string;
  cssUrls: string[];
  kind: "header" | "footer";
  baseHref?: string;
  /** When true, hides WP header/footer language controls (see DISABLE_WP_LANG_SWITCHER). */
  hideLangSwitcher?: boolean;
  /** Injected lookalike switcher for Next locale (header only). */
  languageSwitcher?: ILanguageSwitcherConfig;
  /** SSR stand-in for matchMedia(414px); desktop UAs stay false so prod fonts paint. */
  ssrCompact?: boolean;
}) {
  const router = useRouter();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const menuOpenRef = useRef(false);
  const langMenuOpenRef = useRef(false);
  const sameOriginObserverRef = useRef<MutationObserver | null>(null);
  const lastGoodHeightRef = useRef<number>(
    props.kind === "header" ? HEADER_SLOT_HEIGHT_PX : 400,
  );
  const [heightPx, setHeightPx] = useState<number>(
    props.kind === "header" ? HEADER_SLOT_HEIGHT_PX : 400,
  );
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [headerRevealed, setHeaderRevealed] = useState(false);
  const compactHeader = useSyncExternalStore(
    subscribeCompactHeader,
    getCompactHeaderSnapshot,
    () => props.ssrCompact === true,
  );
  const languageSwitcher =
    props.kind === "header" && props.languageSwitcher ? props.languageSwitcher : null;
  const postMessageToken = useMemo(
    () =>
      stableShellToken({
        kind: props.kind,
        html: props.html,
        cssUrls: props.cssUrls,
        hideLangSwitcher: props.hideLangSwitcher === true,
        languageSwitcher,
      }),
    [props.html, props.cssUrls, props.kind, props.hideLangSwitcher, languageSwitcher],
  );

  const headerHtmlWithSizedLogo =
    props.kind === "header" ? sizeWpShellHeaderImages(props.html, compactHeader) : props.html;

  const srcDoc = useMemo(
    () =>
      buildSrcDoc({
        html: headerHtmlWithSizedLogo,
        cssUrls: props.cssUrls,
        kind: props.kind,
        baseHref: props.baseHref ?? null,
        postMessageToken,
        hideLangSwitcher: props.hideLangSwitcher === true,
        languageSwitcher,
        compactHeader: props.kind === "header" && compactHeader,
      }),
    [
      headerHtmlWithSizedLogo,
      props.cssUrls,
      props.kind,
      props.baseHref,
      postMessageToken,
      props.hideLangSwitcher,
      languageSwitcher,
      compactHeader,
    ],
  );

  const assignIframeSrcDoc = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    iframe.srcdoc = srcDoc;
  }, [srcDoc]);

  useOnBfcacheRestore(assignIframeSrcDoc);

  const applyHeaderMenuOpen = useCallback((open: boolean) => {
    menuOpenRef.current = open;
    setHeaderMenuOpen(open);
    if (props.kind !== "header") return;
    if (!open) {
      // A following wp-menu close must not collapse the desktop language overlay.
      if (!langMenuOpenRef.current) setHeightPx(HEADER_SLOT_HEIGHT_PX);
      return;
    }
    const viewportH =
      typeof window !== "undefined"
        ? (window.visualViewport?.height ??
          window.innerHeight ??
          document.documentElement.clientHeight ??
          0)
        : 0;
    if (viewportH > 0) setHeightPx(viewportH);
  }, [props.kind]);

  const postMenuCloseToIframe = useCallback(() => {
    iframeRef.current?.contentWindow?.postMessage(
      { type: "wp-menu-close", token: postMessageToken },
      "*",
    );
  }, [postMessageToken]);

  const attachSameOriginMenuListeners = useCallback(
    (iframe: HTMLIFrameElement | null) => {
      sameOriginObserverRef.current?.disconnect();
      sameOriginObserverRef.current = null;
      if (!iframe || props.kind !== "header") return;
      try {
        const doc = iframe.contentDocument;
        if (!doc?.body) return;
        const sync = () => {
          applyHeaderMenuOpen(doc.body.classList.contains("show-menu"));
        };
        const observer = new MutationObserver(sync);
        observer.observe(doc.body, { attributes: true, attributeFilter: ["class"] });
        sameOriginObserverRef.current = observer;
        const burgers = doc.querySelectorAll(
          "header#header .mobile_menu, header#header button.mobile_menu, header#header .menu-close",
        );
        burgers.forEach((el) => {
          el.addEventListener("click", () => window.setTimeout(sync, 0));
        });
      } catch {
        // Sandbox without allow-same-origin is opaque; srcdoc postMessage is the path.
      }
    },
    [applyHeaderMenuOpen, props.kind],
  );

  const shellReady = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );

  useLayoutEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      const data: unknown = event.data;
      if (typeof data !== "object" || data === null) return;
      const msg = data as {
        token?: unknown;
        type?: unknown;
        kind?: unknown;
        height?: unknown;
        baseHeight?: unknown;
        menuOpen?: unknown;
        langMenuOpen?: unknown;
        href?: unknown;
        slug?: unknown;
        open?: unknown;
      };
      if (msg.token !== postMessageToken) return;
      if (msg.type === "wp-menu" && props.kind === "header") {
        applyHeaderMenuOpen(msg.open === true);
        return;
      }
      if (msg.type === "wp-shell:fonts-ready" && props.kind === "header") {
        setHeaderRevealed(true);
      }
      if (msg.type === "wp-shell:locale" && typeof msg.slug === "string" && msg.slug.trim()) {
        const planned = planCustomerLocaleSwitch({
          href: window.location.href,
          slug: msg.slug,
        });
        document.cookie = buildCustomerLocaleSetCookieValue(planned.slug);
        if (planned.sameUrl) {
          router.refresh();
          return;
        }
        window.location.assign(planned.nextPath);
        return;
      }
      if (msg.type === "wp-shell:navigate" && typeof msg.href === "string") {
        const { href } = msg;
        const appOrigin =
          typeof window !== "undefined" ? window.location.origin : "https://visatop.com";
        const target = classifyWpShellNavigateUrl({
          href,
          wpBaseHref: props.baseHref ?? null,
          appBasePath: APP_BASE_PATH,
          appOrigin,
        });
        if (target.mode === "internal") {
          router.push(target.path);
        } else {
          window.location.assign(target.url);
        }
        return;
      }
      if (msg.type === "wp-shell:height" && msg.kind === props.kind) {
        const h = Number(msg.height);
        const baseH = Number(msg.baseHeight);
        const menuOpen = msg.menuOpen === true;
        const langMenuOpen = msg.langMenuOpen === true;
        if (props.kind === "header") {
          applyHeaderMenuOpen(menuOpen);
        }
        const viewportH =
          typeof window !== "undefined"
            ? window.visualViewport?.height ??
              window.innerHeight ??
              document.documentElement.clientHeight ??
              0
            : 0;
        const viewportW = typeof window !== "undefined" ? window.innerWidth ?? 0 : 0;
        const nextHeight = resolveWpShellFrameHeight({
          kind: props.kind,
          reportedHeight: h,
          menuOpen,
          langMenuOpen,
          viewportHeight: viewportH,
          viewportWidth: viewportW,
          slotHeightPx: HEADER_SLOT_HEIGHT_PX,
        });
        if (props.kind === "footer" && Number.isFinite(h) && h > 0) {
          lastGoodHeightRef.current = h;
        }
        if (props.kind === "header") {
          langMenuOpenRef.current =
            !menuOpen && nextHeight !== null && nextHeight > HEADER_SLOT_HEIGHT_PX;
        }
        if (nextHeight !== null) setHeightPx(nextHeight);
        if (props.kind === "header" && Number.isFinite(baseH) && baseH > 0) {
          lastGoodHeightRef.current = Math.max(lastGoodHeightRef.current, baseH);
          document.documentElement.style.setProperty("--wp-shell-header-height", `${Math.ceil(baseH)}px`);
        } else if (props.kind === "header" && lastGoodHeightRef.current > 0) {
          document.documentElement.style.setProperty(
            "--wp-shell-header-height",
            `${Math.ceil(lastGoodHeightRef.current)}px`,
          );
        } else if (props.kind === "footer" && Number.isFinite(h) && h > 0) {
          document.documentElement.style.setProperty("--wp-shell-footer-height", `${Math.ceil(h)}px`);
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
    };
  }, [applyHeaderMenuOpen, props.baseHref, props.kind, postMessageToken, router]);

  useEffect(() => {
    if (props.kind !== "header") return;
    const closeLangOverlay = () => {
      if (!langMenuOpenRef.current) return;
      langMenuOpenRef.current = false;
      setHeightPx(HEADER_SLOT_HEIGHT_PX);
      iframeRef.current?.contentWindow?.postMessage(
        { type: "wp-lang-menu-close", token: postMessageToken },
        "*",
      );
    };
    const closeOverlay = () => {
      if (!menuOpenRef.current) return;
      applyHeaderMenuOpen(false);
      postMenuCloseToIframe();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      closeOverlay();
      closeLangOverlay();
    };
    const onOutsideClick = (event: MouseEvent) => {
      if (!langMenuOpenRef.current) return;
      const iframe = iframeRef.current;
      if (event.target instanceof Node && iframe?.contains(event.target)) return;
      closeLangOverlay();
    };
    const onViewportChange = () => {
      if (!menuOpenRef.current) return;
      const viewportH =
        window.visualViewport?.height ??
        window.innerHeight ??
        document.documentElement.clientHeight ??
        0;
      if (viewportH > 0) setHeightPx(viewportH);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("click", onOutsideClick);
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("orientationchange", onViewportChange);
    window.visualViewport?.addEventListener("resize", onViewportChange);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("click", onOutsideClick);
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("orientationchange", onViewportChange);
      window.visualViewport?.removeEventListener("resize", onViewportChange);
    };
  }, [applyHeaderMenuOpen, postMenuCloseToIframe, postMessageToken, props.kind]);

  useEffect(() => {
    return () => {
      sameOriginObserverRef.current?.disconnect();
    };
  }, []);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      assignIframeSrcDoc();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [assignIframeSrcDoc]);

  const headerLangOverlay =
    props.kind === "header" && !headerMenuOpen && heightPx > HEADER_SLOT_HEIGHT_PX;

  return (
    <>
      {props.kind === "header" ? (
        <div
          aria-hidden
          data-wp-shell-slot="header"
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            width: "100%",
            height: HEADER_SLOT_HEIGHT_PX,
            background: "#012031",
            zIndex: 2147483646,
          }}
        />
      ) : null}
      <iframe
        ref={iframeRef}
        title={props.kind === "header" ? "WP Header" : "WP Footer"}
        data-wp-shell={props.kind}
        {...(props.kind === "header"
          ? { [WP_SHELL_MENU_OPEN_ATTR]: headerMenuOpen ? "true" : "false" }
          : null)}
        srcDoc={
          shellReady || props.kind !== "header" || !compactHeader
            ? srcDoc
            : HEADER_PLACEHOLDER_SRCDOC
        }
        width={props.kind === "header" ? 412 : 1280}
        height={heightPx}
        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
        onLoad={() => {
          attachSameOriginMenuListeners(iframeRef.current);
          if (props.kind !== "header" || !compactHeader) return;
          window.setTimeout(() => setHeaderRevealed(true), 1500);
        }}
        style={{
          width: compactHeader && headerMenuOpen ? "100vw" : "100%",
          height: compactHeader && headerMenuOpen ? "100dvh" : `${heightPx}px`,
          minHeight:
            compactHeader && headerMenuOpen
              ? "100dvh"
              : props.kind === "header"
                ? HEADER_SLOT_HEIGHT_PX
                : undefined,
          border: "0",
          display: "block",
          visibility:
            props.kind === "header" && compactHeader && !headerRevealed ? "hidden" : "visible",
          overflow:
            (compactHeader && headerMenuOpen) || headerLangOverlay ? "visible" : "hidden",
          background: props.kind === "header" && !headerLangOverlay ? "#012031" : "transparent",
          ...(props.kind === "header"
            ? compactHeader && headerMenuOpen
              ? {
                  position: "fixed",
                  inset: 0,
                  zIndex: 2147483647,
                }
              : {
                  position: "fixed",
                  top: 0,
                  left: 0,
                  // Intentionally extreme to beat app stacking contexts (dialogs, sticky bars, etc).
                  zIndex: 2147483647,
                }
            : null),
        }}
        scrolling="no"
      />
    </>
  );
}

