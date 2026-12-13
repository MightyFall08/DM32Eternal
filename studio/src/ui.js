// Small DOM helpers: element builder, icons, dialogs, toasts, progress

export function h(tag, attrs = {}, ...kids) {
	const el = document.createElement(tag);
	for (const [k, v] of Object.entries(attrs || {})) {
		if (v == null || v === false) continue;
		if (k === "class") el.className = v;
		else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
		else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
		else if (k === "value") el.value = v;
		else if (k === "checked" || k === "disabled" || k === "selected" || k === "readOnly") el[k] = !!v;
		else if (k === "html") el.innerHTML = v;
		else el.setAttribute(k, v === true ? "" : v);
	}
	for (const kid of kids.flat(Infinity)) {
		if (kid == null || kid === false) continue;
		el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
	}
	return el;
}

const PATHS = {
	radio: "M7 2h4M9 2v4M5 6h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM7 11h6M7 15h6",
	list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
	layers: "M12 2 2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5",
	users: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
	globe: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 4 10 15 15 0 0 1-4 10 15 15 0 0 1-4-10 15 15 0 0 1 4-10z",
	sliders: "M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6",
	file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6",
	download: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3",
	upload: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12",
	plus: "M12 5v14M5 12h14",
	trash: "M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6",
	copy: "M20 9h-9a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1",
	undo: "M3 7v6h6M3 13a9 9 0 1 0 3-7.7L3 8",
	redo: "M21 7v6h-6M21 13a9 9 0 1 1-3-7.7L21 8",
	x: "M18 6 6 18M6 6l12 12",
	up: "m18 15-6-6-6 6",
	down: "m6 9 6 6 6-6",
	grip: "M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01",
	alert: "M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01",
	check: "M20 6 9 17l-5-5",
	search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35",
	usb: "M12 2v14M8 6l4-4 4 4M7 12h10M9 16a3 3 0 1 0 6 0",
	zap: "M13 2 3 14h9l-1 8 10-12h-9l1-8z",
	edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
	play: "m5 3 14 9-14 9V3z",
};

export function icon(name, size = 16) {
	const ns = "http://www.w3.org/2000/svg";
	const svg = document.createElementNS(ns, "svg");
	svg.setAttribute("viewBox", "0 0 24 24");
	svg.setAttribute("width", size);
	svg.setAttribute("height", size);
	svg.setAttribute("fill", "none");
	svg.setAttribute("stroke", "currentColor");
	svg.setAttribute("stroke-width", "2");
	svg.setAttribute("stroke-linecap", "round");
	svg.setAttribute("stroke-linejoin", "round");
	svg.setAttribute("class", "ico");
	const p = document.createElementNS(ns, "path");
	p.setAttribute("d", PATHS[name] || "");
	svg.append(p);
	return svg;
}

let toastBox = null;
export function toast(text, kind = "info", ms = 4500) {
	toastBox ??= document.body.appendChild(h("div", { class: "toasts" }));
	const t = h("div", { class: `toast ${kind}` }, icon(kind === "bad" ? "alert" : kind === "ok" ? "check" : "zap"), h("span", {}, text));
	toastBox.append(t);
	setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 300); }, kind === "bad" ? ms * 2 : ms);
}

// A modal. buttons: [{label, kind, value, close=true}]. Resolves with the clicked button's value (undefined on Esc)
export function modal(title, body, buttons = [{ label: "OK", kind: "primary", value: true }], { wide = false, onOpen } = {}) {
	return new Promise((resolve) => {
		const prev = document.activeElement;
		const close = (v) => {
			back.remove();
			document.removeEventListener("keydown", key);
			prev?.focus?.();
			resolve(v);
		};
		const key = (e) => {
			if (e.key === "Escape") { e.preventDefault(); close(undefined); }
		};
		const btns = buttons.map((b) => h("button", {
			class: `btn ${b.kind || ""}`,
			onclick: async () => {
				if (b.check && !(await b.check())) return;
				close(typeof b.value === "function" ? b.value() : b.value);
			},
		}, b.label));
		const box = h("div", { class: `modal ${wide ? "wide" : ""}`, role: "dialog", "aria-modal": "true" },
			h("div", { class: "modal-head" }, h("h2", {}, title), h("button", { class: "icon-btn", "aria-label": "Close", onclick: () => close(undefined) }, icon("x"))),
			h("div", { class: "modal-body" }, body),
			buttons.length ? h("div", { class: "modal-foot" }, btns) : null);
		const back = h("div", { class: "backdrop", onmousedown: (e) => { if (e.target === back) close(undefined); } }, box);
		document.body.append(back);
		document.addEventListener("keydown", key);
		(box.querySelector("[autofocus]") || box.querySelector("input,select,textarea") || btns[btns.length - 1])?.focus();
		onOpen?.(box, close);
	});
}

export const confirm = (title, text, label = "Continue", kind = "primary") =>
	modal(title, h("p", {}, text), [{ label: "Cancel", value: false }, { label, kind, value: true }]);

// A progress modal around fn(set, signal); set(n, total, label)
export async function withProgress(title, fn) {
	const bar = h("div", { class: "bar-fill" });
	const label = h("div", { class: "muted small" }, "Starting…");
	const ctrl = new AbortController();
	const box = h("div", { class: "modal" },
		h("div", { class: "modal-head" }, h("h2", {}, title)),
		h("div", { class: "modal-body" }, h("div", { class: "bar" }, bar), label),
		h("div", { class: "modal-foot" }, h("button", { class: "btn", onclick: () => ctrl.abort() }, "Stop")));
	const back = h("div", { class: "backdrop" }, box);
	document.body.append(back);
	const set = (n, total, what) => {
		const pct = total ? Math.min(100, Math.round((n / total) * 100)) : 0;
		bar.style.width = pct + "%";
		label.textContent = `${what || "Working"} · ${pct}%`;
	};
	try {
		return await fn(set, ctrl.signal);
	} finally {
		back.remove();
	}
}

export function download(name, bytes, type = "application/octet-stream") {
	const url = URL.createObjectURL(new Blob([bytes], { type }));
	const a = h("a", { href: url, download: name });
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function pickFile(accept) {
	return new Promise((resolve) => {
		const input = h("input", { type: "file", accept, style: { display: "none" } });
		input.addEventListener("change", async () => {
			const f = input.files?.[0];
			input.remove();
			resolve(f ? { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) } : null);
		});
		document.body.append(input);
		input.click();
	});
}

// Several files at once: [{name, bytes}] (empty when cancelled)
export function pickFiles(accept) {
	return new Promise((resolve) => {
		const input = h("input", { type: "file", accept, multiple: true, style: { display: "none" } });
		input.addEventListener("change", async () => {
			const out = [];
			for (const f of input.files || []) out.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
			input.remove();
			resolve(out);
		});
		document.body.append(input);
		input.click();
	});
}
