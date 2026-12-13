// The startup image: designs drawn from the owner's text, or a picture, packed the way the radio stores them
// (engine/codeplug/bootimage.js): a 128x128 picture in 16 colors for the DM-32's color screen, and a 64x64 picture in
// 4 shades that older screens use and the color one is checked against. The radio scales the square to the screen's
// width, centers it, and paints the bands above and below with the picture's first palette color.
import { packBootImage, packBootColor, bootColorPalette, bootColorIndex, BOOT_COLOR_EDGE, BOOT_IMAGE_EDGE } from "../engine/codeplug/bootimage.js";

export const ACCENTS = [
	["#6ea8ff", "Blue"], ["#4fd1c5", "Teal"], ["#7bd88f", "Green"], ["#f6a04d", "Amber"], ["#ff6b6b", "Red"], ["#e7e9ec", "White"],
];
const BG = "#0b0d10", INK = "#e7e9ec", MUTED = "#7d8590";
const FONT = 'ui-sans-serif, -apple-system, "Segoe UI", Inter, Roboto, Arial, sans-serif';

function canvas(edge) {
	const c = document.createElement("canvas");
	c.width = c.height = edge;
	return c;
}

// Largest bold size that fits the width
function fitText(g, text, weight, max, width) {
	let size = max;
	for (; size > 6; size--) {
		g.font = `${weight} ${size}px ${FONT}`;
		if (g.measureText(text).width <= width) break;
	}
	return size;
}

function waves(g, cx, cy, accent, scale = 1) {
	g.strokeStyle = accent;
	g.lineCap = "round";
	for (let i = 1; i <= 3; i++) {
		g.globalAlpha = 1 - (i - 1) * 0.28;
		g.lineWidth = 3.2 * scale;
		g.beginPath();
		g.arc(cx, cy, 7 * i * scale, -Math.PI * 0.78, -Math.PI * 0.22);
		g.stroke();
	}
	g.globalAlpha = 1;
	g.fillStyle = accent;
	g.beginPath();
	g.arc(cx, cy, 3.2 * scale, 0, Math.PI * 2);
	g.fill();
}

export const DESIGNS = {
	callsign: {
		name: "Callsign",
		draw(g, e, { line1, line2, accent }) {
			g.fillStyle = BG; g.fillRect(0, 0, e, e);
			const size = fitText(g, line1, 800, 34, e - 20);
			g.fillStyle = INK; g.textAlign = "center"; g.textBaseline = "alphabetic";
			g.fillText(line1, e / 2, e / 2 + size * 0.32);
			g.fillStyle = accent;
			g.fillRect(e / 2 - 14, e / 2 + size * 0.32 + 9, 28, 3);
			if (line2) {
				fitText(g, line2, 600, 11, e - 24);
				g.fillStyle = MUTED;
				g.fillText(line2.toUpperCase(), e / 2, e / 2 + size * 0.32 + 28);
			}
		},
	},
	signal: {
		name: "Signal",
		draw(g, e, { line1, line2, accent }) {
			g.fillStyle = BG; g.fillRect(0, 0, e, e);
			waves(g, e / 2, 50, accent, 1.15);
			const size = fitText(g, line1, 800, 26, e - 20);
			g.fillStyle = INK; g.textAlign = "center"; g.textBaseline = "alphabetic";
			g.fillText(line1, e / 2, 84 + size * 0.2);
			if (line2) {
				fitText(g, line2, 600, 10, e - 24);
				g.fillStyle = MUTED;
				g.fillText(line2.toUpperCase(), e / 2, 104 + size * 0.1);
			}
		},
	},
	tile: {
		name: "Tile",
		draw(g, e, { line1, line2, accent }) {
			g.fillStyle = BG; g.fillRect(0, 0, e, e);
			const r = 18, x = 18, y = 18, w = e - 36, h = e - 36;
			g.fillStyle = "#151a21";
			g.beginPath();
			g.roundRect(x, y, w, h, r);
			g.fill();
			g.strokeStyle = accent; g.lineWidth = 2;
			g.stroke();
			const size = fitText(g, line1, 800, 26, w - 16);
			g.fillStyle = INK; g.textAlign = "center"; g.textBaseline = "alphabetic";
			g.fillText(line1, e / 2, e / 2 + size * 0.32 - (line2 ? 5 : 0));
			if (line2) {
				fitText(g, line2, 600, 10, w - 20);
				g.fillStyle = accent;
				g.fillText(line2.toUpperCase(), e / 2, e / 2 + size * 0.32 + 13);
			}
		},
	},
	scope: {
		name: "Scope",
		draw(g, e, { line1, line2, accent }) {
			g.fillStyle = BG; g.fillRect(0, 0, e, e);
			// a quiet trace across the middle, the callsign above it
			g.strokeStyle = accent; g.lineWidth = 2.2; g.lineJoin = "round";
			g.beginPath();
			for (let x = 10; x <= e - 10; x++) {
				const t = (x - 10) / (e - 20);
				const env = Math.sin(Math.PI * t) ** 2;
				const y = 82 + Math.sin(t * Math.PI * 9) * 11 * env;
				x === 10 ? g.moveTo(x, y) : g.lineTo(x, y);
			}
			g.stroke();
			const size = fitText(g, line1, 800, 26, e - 20);
			g.fillStyle = INK; g.textAlign = "center"; g.textBaseline = "alphabetic";
			g.fillText(line1, e / 2, 50 + size * 0.2);
			if (line2) {
				fitText(g, line2, 600, 10, e - 24);
				g.fillStyle = MUTED;
				g.fillText(line2.toUpperCase(), e / 2, 112);
			}
		},
	},
};

// A design or a picture, as the two packed images: {bootColor, bootImage}
function pack(c128) {
	const color = packBootColor(c128.getContext("2d").getImageData(0, 0, BOOT_COLOR_EDGE, BOOT_COLOR_EDGE).data);
	const c64 = canvas(BOOT_IMAGE_EDGE);
	const g = c64.getContext("2d");
	g.imageSmoothingQuality = "high";
	g.drawImage(c128, 0, 0, BOOT_IMAGE_EDGE, BOOT_IMAGE_EDGE);
	return { bootColor: color, bootImage: packBootImage(g.getImageData(0, 0, BOOT_IMAGE_EDGE, BOOT_IMAGE_EDGE).data) };
}

export function renderDesign(key, opts) {
	const c = canvas(BOOT_COLOR_EDGE);
	const g = c.getContext("2d");
	DESIGNS[key].draw(g, BOOT_COLOR_EDGE, { ...opts, line1: (opts.line1 || "N0CALL").toUpperCase() });
	return pack(c);
}

// A picture the owner picked: cropped to the centered square (or fitted inside it), on the dark background
export async function renderPicture(bytes, type, fit = "cover") {
	const blob = new Blob([bytes], { type: type || "image/png" });
	const bmp = await createImageBitmap(blob);
	const c = canvas(BOOT_COLOR_EDGE);
	const g = c.getContext("2d");
	g.fillStyle = BG;
	g.fillRect(0, 0, BOOT_COLOR_EDGE, BOOT_COLOR_EDGE);
	const s = fit === "cover" ? Math.max(BOOT_COLOR_EDGE / bmp.width, BOOT_COLOR_EDGE / bmp.height) : Math.min(BOOT_COLOR_EDGE / bmp.width, BOOT_COLOR_EDGE / bmp.height);
	const w = bmp.width * s, h = bmp.height * s;
	g.imageSmoothingQuality = "high";
	g.drawImage(bmp, (BOOT_COLOR_EDGE - w) / 2, (BOOT_COLOR_EDGE - h) / 2, w, h);
	return pack(c);
}

// What the radio shows: the color picture scaled to the screen's width, centered, the bands in palette color 0
export function drawPreview(target, bootColor, width = 240, height = 320) {
	target.width = width;
	target.height = height;
	const g = target.getContext("2d");
	if (!bootColor) {
		g.fillStyle = "#000";
		g.fillRect(0, 0, width, height);
		g.fillStyle = "#5d636c";
		g.font = `600 ${Math.round(width / 12)}px ${FONT}`;
		g.textAlign = "center";
		g.fillText("Built-in", width / 2, height / 2);
		return;
	}
	const pal = bootColorPalette(bootColor);
	const css = (i) => `rgb(${pal[i][0]},${pal[i][1]},${pal[i][2]})`;
	g.fillStyle = css(0);
	g.fillRect(0, 0, width, height);
	const edge = Math.min(width, height), left = (width - edge) / 2, top = (height - edge) / 2;
	const img = g.createImageData(edge, edge);
	for (let y = 0; y < edge; y++) {
		const sy = Math.floor(y * BOOT_COLOR_EDGE / edge);
		for (let x = 0; x < edge; x++) {
			const sx = Math.floor(x * BOOT_COLOR_EDGE / edge);
			const c = pal[bootColorIndex(bootColor, sy * BOOT_COLOR_EDGE + sx)];
			const o = (y * edge + x) * 4;
			img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
		}
	}
	g.putImageData(img, left, top);
}
