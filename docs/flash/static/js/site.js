// langhint.js
var KEY = "rfoundry-lang";
function suggestLanguage(browser, available, page, chosen) {
  if (chosen) return null;
  for (let l of browser || []) {
    let code = String(l).split("-")[0].toLowerCase();
    if (code === page) return null;
    if (available.includes(code)) return code;
  }
  return null;
}
function remember(code) {
  try {
    localStorage.setItem(KEY, code);
  } catch {
  }
}
function initLanguageHint(doc = document) {
  let links = [...doc.querySelectorAll(".lang-switch a[hreflang]")];
  if (!links.length) return;
  let page = doc.documentElement.lang;
  for (let a2 of links) a2.addEventListener("click", () => remember(a2.hreflang));
  let menu = doc.querySelector("details.lang-switch");
  doc.addEventListener("click", (e) => {
    menu?.open && !menu.contains(e.target) && (menu.open = !1);
  });
  let chosen = null;
  try {
    chosen = localStorage.getItem(KEY);
  } catch {
  }
  let code = suggestLanguage(globalThis.navigator?.languages, links.map((a2) => a2.hreflang), page, chosen), a = links.find((x) => x.hreflang === code);
  if (!a) return;
  let bar = doc.createElement("div");
  bar.className = "lang-hint", bar.lang = code, bar.setAttribute("role", "region"), bar.setAttribute("aria-label", a.dataset.hint);
  let p = doc.createElement("p");
  p.textContent = a.dataset.hint;
  let go = doc.createElement("a");
  go.href = a.href, go.className = "btn btn-primary", go.textContent = a.dataset.go, go.addEventListener("click", () => remember(code));
  let no = doc.createElement("button");
  no.type = "button", no.className = "btn btn-quiet", no.textContent = a.dataset.no, no.addEventListener("click", () => {
    remember(page), bar.remove();
  });
  let wrap = doc.createElement("div");
  wrap.className = "wrap", wrap.append(p, go, no), bar.append(wrap), doc.querySelector(".site-header")?.after(bar);
}

// site.js
var root = document.documentElement;
initLanguageHint();
document.querySelector(".theme-toggle")?.addEventListener("click", () => {
  let dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark";
  try {
    localStorage.setItem("rfoundry-theme", root.dataset.theme);
  } catch {
  }
});
var navToggle = document.querySelector(".nav-toggle");
navToggle?.addEventListener("click", () => {
  let open = document.getElementById("site-nav").classList.toggle("open");
  navToggle.setAttribute("aria-expanded", String(open));
});
var filter = document.getElementById("feature-filter");
filter?.addEventListener("input", () => {
  let q = filter.value.trim().toLowerCase();
  for (let body of document.querySelectorAll("#features-table tbody")) {
    let shown = 0;
    for (let tr of body.querySelectorAll("tr[data-search]")) {
      let hit = !q || tr.dataset.search.toLowerCase().includes(q);
      tr.hidden = !hit, shown += hit;
    }
    body.hidden = shown === 0;
  }
});
var screen = document.getElementById("device-screen");
for (let b of document.querySelectorAll(".shot-show"))
  b.addEventListener("click", () => {
    screen.src = b.dataset.src;
    for (let o of document.querySelectorAll(".shot-show")) o.setAttribute("aria-pressed", String(o === b));
    screen.closest(".radio-device").scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
var screensPage = document.querySelector("[data-screens]");
if (screensPage) {
  let all = screensPage.querySelector(".rshots-all"), sections = [...all.querySelectorAll(".rshots")], picks = [...screensPage.querySelectorAll(".radio-pick a")], toggle = screensPage.querySelector(".variants-toggle"), pick = (id) => {
    let cur = sections.find((s) => s.id === id) ?? sections[0];
    for (let s of sections) s.classList.toggle("is-current", s === cur);
    for (let a of picks)
      a.hash === "#" + cur.id ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current");
    return toggle.hidden = !cur.querySelector(".gshot-variant"), cur;
  };
  all.classList.add("js"), pick(decodeURIComponent(location.hash.slice(1)));
  for (let a of picks)
    a.addEventListener("click", (ev) => {
      ev.preventDefault();
      let cur = pick(a.hash.slice(1));
      history.replaceState(null, "", "#" + cur.id);
    });
  addEventListener("hashchange", () => pick(decodeURIComponent(location.hash.slice(1))));
}
for (let box of document.querySelectorAll("[data-carousel]")) {
  let track = box.querySelector(".carousel-track"), slides = [...track.children], controls = box.querySelector(".carousel-controls"), prev = box.querySelector(".carousel-prev"), next = box.querySelector(".carousel-next"), pos = box.querySelector(".carousel-pos"), still = matchMedia("(prefers-reduced-motion: reduce)"), edges = () => {
    let r = track.getBoundingClientRect();
    return slides.map((s) => {
      let b = s.getBoundingClientRect();
      return { l: b.left - r.left, r: b.right - r.left };
    });
  }, go = (dx) => track.scrollBy({ left: dx, behavior: still.matches ? "auto" : "smooth" });
  next.addEventListener("click", () => {
    let e = edges(), w = track.clientWidth, i = e.findIndex((s) => s.r > w + 2);
    i < 0 && (i = slides.length - 1), e[i].l <= 2 && i + 1 < slides.length && i++, go(e[i].l);
  }), prev.addEventListener("click", () => {
    let e = edges(), w = track.clientWidth, before = e.map((s, i2) => i2).filter((i2) => e[i2].l < -2);
    if (!before.length) return;
    let last = before[before.length - 1], i = before.find((j) => e[last].r - e[j].l <= w + 2) ?? last;
    go(e[i].l);
  });
  let timer = 0, update = () => {
    let e = edges(), w = track.clientWidth, seen = e.map((s, i) => i).filter((i) => e[i].l >= -2 && e[i].r <= w + 2), from = (seen[0] ?? e.findIndex((s) => s.r > 0)) + 1, to = seen.length ? seen[seen.length - 1] + 1 : from, text = (from === to ? pos.dataset.one : pos.dataset.range).replace("{from}", from).replace("{to}", to).replace("{n}", slides.length);
    pos.textContent !== text && (pos.textContent = text), prev.disabled = track.scrollLeft <= 2, next.disabled = track.scrollLeft + w >= track.scrollWidth - 2;
  }, later = () => {
    clearTimeout(timer), timer = setTimeout(update, 80);
  };
  track.addEventListener("scroll", later, { passive: !0 }), addEventListener("resize", later);
  for (let img of track.querySelectorAll("img")) img.addEventListener("load", later);
  controls.hidden = !1, update();
}
var terms = document.querySelectorAll("abbr.gl");
if (terms.length) {
  let pop = document.createElement("div");
  pop.id = "gl-pop", pop.className = "gl-pop", pop.setAttribute("role", "tooltip"), pop.hidden = !0;
  let text = document.createElement("span"), more = document.createElement("a");
  more.textContent = document.body.dataset.glMore || "More", pop.append(text, " ", more), document.body.append(pop);
  let current = null, timer = 0, hide = () => {
    clearTimeout(timer), pop.hidden = !0, current?.removeAttribute("aria-describedby"), current = null;
  }, later = () => {
    clearTimeout(timer), timer = setTimeout(hide, 200);
  }, show = (el) => {
    if (clearTimeout(timer), current === el && !pop.hidden) return;
    current?.removeAttribute("aria-describedby"), current = el, text.textContent = el.dataset.def, more.href = el.dataset.more, el.setAttribute("aria-describedby", pop.id), pop.hidden = !1;
    let r = el.getBoundingClientRect(), w = Math.min(pop.offsetWidth, innerWidth - 16), left = Math.max(8, Math.min(r.left + scrollX, scrollX + innerWidth - w - 8)), below = r.bottom + pop.offsetHeight + 8 < innerHeight || r.top < pop.offsetHeight + 8;
    pop.style.left = left + "px", pop.style.top = (below ? r.bottom + scrollY + 6 : r.top + scrollY - pop.offsetHeight - 6) + "px";
  };
  for (let el of terms)
    el.dataset.def = el.title, el.removeAttribute("title"), el.addEventListener("mouseenter", () => show(el)), el.addEventListener("mouseleave", later), el.addEventListener("focus", () => show(el)), el.addEventListener("blur", later), el.addEventListener("click", (ev) => {
      ev.preventDefault(), current === el && !pop.hidden ? hide() : show(el);
    }), el.addEventListener("keydown", (ev) => {
      ev.key === "Enter" && (location.href = el.dataset.more);
    });
  pop.addEventListener("mouseenter", () => clearTimeout(timer)), pop.addEventListener("mouseleave", later), pop.addEventListener("focusin", () => clearTimeout(timer)), pop.addEventListener("focusout", later), document.addEventListener("keydown", (ev) => {
    ev.key === "Escape" && hide();
  }), document.addEventListener("click", (ev) => {
    ev.target.closest("abbr.gl, #gl-pop") || hide();
  });
}
