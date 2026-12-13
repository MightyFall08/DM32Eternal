#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Builds DM32Eternal's web flasher (docs/flash/) from the DM32 web flasher's site and a DM32Eternal release.

The flasher is the DM32-nxdn-p25 project's web flasher (MIT, The RadioFoundry Authors), unchanged in how it backs up,
takes the codec and writes the radio. This script takes its English flash page and the files that page loads, lists
only the DM-32UV and only DM32Eternal's image, and gives the page DM32Eternal's header, notice and footer.

    git clone --depth 1 https://github.com/donttellmeimcute/dm32-web-cps-flasher upstream-flasher
    python3 tools/build_flasher.py --upstream upstream-flasher --release DIR --name "DM32Eternal 1.0.0"

DIR holds the release's image and manifest, as the firmware's tools/release.py writes them
(rfoundry-dm32-<version>.bin and .json). The result replaces docs/flash/.
"""
import argparse, hashlib, html, json, os, re, shutil, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMPORT = re.compile(r'''(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']''')


def js_closure(up, entries):
	"""Every static/js file the entry modules import, statically or dynamically"""
	seen, todo = set(), [os.path.normpath(os.path.join(up, e)) for e in entries]
	while todo:
		f = todo.pop()
		if f in seen or not os.path.isfile(f):
			continue
		seen.add(f)
		for m in IMPORT.finditer(open(f, encoding="utf-8").read()):
			ref = m.group(1).split("?")[0]
			if ref.startswith("."):
				todo.append(os.path.normpath(os.path.join(os.path.dirname(f), ref)))
	return seen


def page(up, out_dir, release_name, version):
	src = open(os.path.join(up, "en", "flash", "index.html"), encoding="utf-8").read()
	m = re.search(r'<script type="application/json" id="i18n">(.*?)</script>', src, re.S)
	strings = json.loads(m.group(1))
	# The few lines that name the fork's firmware: DM32Eternal's words (the table's keys are flat: "flash.done.ready")
	ours = {
		"flash.task.install.text": "Install DM32Eternal firmware. Pick your radio and follow its installation steps.",
		"flash.task.update.text": "Install DM32Eternal on a DM-32UV that already runs RadioFoundry, DM32-nxdn-p25 or DM32Eternal. Its channels and calibration stay.",
		"flash.done.ready": "DM32Eternal is running.",
		"flash.fw.source": "DM32Eternal {version}",
	}
	for key, text in ours.items():
		if key not in strings:
			sys.exit("build_flasher: the flasher has no string %s any more: check its wording" % key)
		strings[key] = text
	i18n = '<script type="application/json" id="i18n">%s</script>' % json.dumps(strings, ensure_ascii=False).replace("</", "<\\/")
	# The beta notice the flasher opens first: DM32Eternal's own words
	notice = '''<dialog id="beta-notice" class="confirm beta-notice" aria-labelledby="beta-notice-title">
	<h2 id="beta-notice-title" tabindex="-1" autofocus>Before you start</h2>
	<p>This installs <b>%(name)s</b> on a Baofeng DM-32UV. DM32Eternal is independent hobby firmware, built on DM32-nxdn-p25 and RadioFoundry.</p>
	<h3>What Can Go Wrong</h3>
	<ul>
		<li>An installation, backup or restore can stop partway, for example on a slow or unreliable programming cable. Trying again is safe.</li>
		<li>Your channels, contacts and settings may not carry over from other firmware. Keep the backup this page saves for you.</li>
	</ul>
	<div class="notice ok"><p><strong>Your radio can always be recovered.</strong> The installer never writes the radio&#x27;s bootloader, so a radio that stops working can always be installed again or restored to the manufacturer&#x27;s firmware.</p></div>
	<h3>If Something Goes Wrong</h3>
	<p>If a step fails, download the report the page offers and open an issue describing what happened.</p>
	<p class="beta-links"><a href="https://github.com/mightyfall08/DM32Eternal/issues" target="_blank" rel="noopener">Open an issue on GitHub</a></p>
	<form method="dialog" class="confirm-actions">
		<button class="btn btn-primary" value="ok">I Understand, Continue</button>
	</form>
</dialog>''' % {"name": html.escape(release_name)}
	out = '''<!doctype html>
<!-- SPDX-License-Identifier: MIT -->
<!-- The DM32 web flasher (The RadioFoundry Authors, DM32-nxdn-p25), for DM32Eternal: tools/build_flasher.py -->
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Flash · DM32Eternal</title>
<meta name="description" content="Install DM32Eternal firmware on a Baofeng DM-32UV from the browser: back up, install, verify.">
<link rel="icon" href="../favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="static/css/tokens.css">
<link rel="stylesheet" href="static/css/site.css">
<link rel="stylesheet" href="eternal.css">
<script>document.documentElement.dataset.theme="dark"</script>
</head>
<body class="page-flash" data-root="./" data-home="../">
<a class="skip" href="#main">Skip to content</a>
<header class="site-header">
	<div class="wrap header-row">
		<a class="brand" href="../index.html"><img class="brand-avatar" src="../favicon.svg" alt="" width="30" height="30"><span>DM32Eternal <b>Flasher</b></span></a>
		<nav id="site-nav" class="site-nav" aria-label="Main">
			<a href="../index.html">Home</a><a href="./index.html" aria-current="page">Flash</a><a href="../index.html#install">Instructions</a><a href="https://github.com/mightyfall08/DM32Eternal">GitHub</a>
		</nav>
	</div>
</header>
<main id="main">
<section class="wrap section page-head">
	<div class="station-copy"><p class="station-model">BAOFENG  /  DM-32UV</p>
	<h1>Flash DM32Eternal</h1>
	<p class="lead">Installs %(name)s. Use Chrome or Edge on a desktop computer, with the radio's programming cable.</p></div>
</section>
%(notice)s
<section class="wrap section">
	<noscript><p class="notice">This page needs JavaScript.</p></noscript>
	<div id="flasher" class="flasher" aria-live="polite"><p class="muted">Loading…</p></div>
</section>
</main>
<footer class="site-footer">
	<div class="wrap footer-row">
		<p>The flasher is the <a href="https://github.com/donttellmeimcute/dm32-web-cps-flasher">DM32 web flasher</a> by The RadioFoundry Authors and lyra XE1POC (MIT), set up for DM32Eternal. Firmware GPL-3.0-or-later: <a href="https://github.com/mightyfall08/DM32Eternal/tree/main/firmware">source</a>.</p>
		<p>DM32Eternal is free. If it helps, you can <a href="https://buymeacoffee.com/mightyfall08" target="_blank" rel="noopener">buy me a coffee</a> ☕</p>
		<p class="build-stamp">%(name)s · firmware build %(version)s</p>
	</div>
</footer>
<script type="module" src="static/js/site.js"></script>
%(i18n)s<script type="module" src="static/js/flasher/app.js"></script>
</body>
</html>
''' % {"name": html.escape(release_name), "version": html.escape(version), "notice": notice, "i18n": i18n}
	open(os.path.join(out_dir, "index.html"), "w", encoding="utf-8").write(out)


def main():
	ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
	ap.add_argument("--upstream", required=True, help="a checkout of dm32-web-cps-flasher")
	ap.add_argument("--release", required=True, help="the directory with the release's .bin and .json")
	ap.add_argument("--name", required=True, help='the release as people see it, e.g. "DM32Eternal 1.0.0"')
	ap.add_argument("--out", default=os.path.join(ROOT, "docs", "flash"))
	a = ap.parse_args()
	up = os.path.abspath(a.upstream)

	man_files = [f for f in os.listdir(a.release) if f.startswith("rfoundry-dm32-") and f.endswith(".json")]
	if len(man_files) != 1:
		sys.exit("build_flasher: %s needs exactly one rfoundry-dm32-*.json" % a.release)
	man = json.load(open(os.path.join(a.release, man_files[0])))
	img = os.path.join(a.release, man["image"]["file"])
	data = open(img, "rb").read()
	if hashlib.sha256(data).hexdigest() != man["image"]["sha256"] or len(data) != man["image"]["size"]:
		sys.exit("build_flasher: %s doesn't match its manifest" % img)

	if os.path.isdir(a.out):
		shutil.rmtree(a.out)
	os.makedirs(a.out)

	# The page's code: the flasher and site modules and everything they import, copied for the edits below and then
	# bundled into a few files (esbuild): the same code, in few enough files to upload through GitHub's web page
	work = tempfile.mkdtemp(prefix="flasher-")
	for f in sorted(js_closure(up, ["static/js/flasher/app.js", "static/js/site.js"])):
		rel = os.path.relpath(f, up)
		os.makedirs(os.path.join(work, os.path.dirname(rel)), exist_ok=True)
		text = open(f, encoding="utf-8").read()
		open(os.path.join(work, rel), "w", encoding="utf-8").write(re.sub(r"(\.js)\?v=[A-Za-z0-9_-]+", r"\1", text))
	jsdir = os.path.join(work, "static", "js")
	# Only this site's releases: the upstream page also merges the DM32-nxdn-p25 catalog from its repository and offers
	# whichever is newer, which here would put the fork's own builds in DM32Eternal's place
	rel_js = os.path.join(jsdir, "flasher", "releases.js")
	src = open(rel_js, encoding="utf-8").read()
	if "[root, SYNCED_RELEASE_ROOT]" not in src:
		sys.exit("build_flasher: static/js/flasher/releases.js changed upstream: check how it finds releases")
	open(rel_js, "w", encoding="utf-8").write(src.replace("[root, SYNCED_RELEASE_ROOT]", "[root]"))
	# No Custom preset: it composes builds from DM32-nxdn-p25's presets or RadioFoundry's build service, not this firmware
	app_js = os.path.join(jsdir, "flasher", "app.js")
	src = open(app_js, encoding="utf-8").read()
	# Nor the two tiles that open the fork's own codeplug editor, which this site doesn't have: Studio does both jobs
	tiles = re.search(r'choice\("help", "\?"\), h\("a", \{ class: "choice", href: HOME \+ "codeplug/index\.html#dm32-clone" \},.*?t\("flash\.task\.startup_image\.text"\)\)\)\)', src, re.S)
	if not tiles:
		sys.exit("build_flasher: static/js/flasher/app.js changed upstream: check the start page's tiles")
	src = src[:tiles.start()] + 'choice("help", "?"))' + src[tiles.end():]
	for old, new in (('	if (!S.radio.flash.experimental) presets.push("custom");\n', ""),
			 ('	if (preferred === "custom" && !S.radio.flash.experimental) {', '	if (false) {	// DM32Eternal: no Custom preset')):
		if src.count(old) != 1:
			sys.exit("build_flasher: static/js/flasher/app.js changed upstream: check the Custom preset (%r)" % old.strip())
		src = src.replace(old, new)
	open(app_js, "w", encoding="utf-8").write(src)
	esbuild = shutil.which("esbuild") or os.path.join(ROOT, "studio", "node_modules", ".bin", "esbuild")
	if not os.path.exists(esbuild):
		sys.exit("build_flasher: needs esbuild: cd studio && npm install")
	subprocess.run([esbuild, "flasher/app.js", "site.js", "--bundle", "--format=esm", "--splitting", "--target=es2022",
			"--minify-syntax", "--log-level=warning", "--outdir=" + os.path.join(a.out, "static", "js")], cwd=jsdir, check=True)
	shutil.rmtree(work)
	os.makedirs(os.path.join(a.out, "static", "css"), exist_ok=True)
	for css in ("tokens.css", "site.css"):
		shutil.copy2(os.path.join(up, "static", "css", css), os.path.join(a.out, "static", "css", css))
	shutil.copy2(os.path.join(ROOT, "tools", "flasher", "eternal.css"), os.path.join(a.out, "eternal.css"))

	# The DM-32UV's pictures: its frame and the screens the steps show
	for sub in ("radios", "screens"):
		for dirpath, _, files in os.walk(os.path.join(up, "static", "img", sub)):
			for f in files:
				rel = os.path.relpath(os.path.join(dirpath, f), up)
				if (sub == "radios" and f.startswith("dm32")) or (sub == "screens" and "240x320i10x5" in rel):
					os.makedirs(os.path.join(a.out, os.path.dirname(rel)), exist_ok=True)
					shutil.copy2(os.path.join(up, rel), os.path.join(a.out, rel))

	# Data: the DM-32UV only
	os.makedirs(os.path.join(a.out, "data"))
	for f in ("features.json", "variants.json", "flash-boards.json", "flash-dm36.json", "c7000-stub.json", "f4-stub.json"):
		if os.path.exists(os.path.join(up, "data", f)):
			shutil.copy2(os.path.join(up, "data", f), os.path.join(a.out, "data", f))
	radios = json.load(open(os.path.join(up, "data", "radios.json")))
	radios["radios"] = [r for r in radios["radios"] if r.get("flash", {}).get("board") == "dm32"]
	radios["planned"] = []
	json.dump(radios, open(os.path.join(a.out, "data", "radios.json"), "w"), indent=1)
	site = json.load(open(os.path.join(up, "data", "site.json")))
	site.update({"version": man["version"], "release": man["version"], "beta": "", "repo": "https://github.com/mightyfall08/DM32Eternal",
		     "community": "https://github.com/mightyfall08/DM32Eternal/issues", "default_language": "en",
		     "languages": [l for l in site["languages"] if l["code"] == "en"]})
	site.pop("tool", None)
	json.dump(site, open(os.path.join(a.out, "data", "site.json"), "w"), indent=1)

	# The release: DM32Eternal's image, as the one build the flasher offers. Its features as built: the release tool
	# reads the tree's default switches, and DM32Eternal builds leave the Spanish menus out
	ref = json.load(open(os.path.join(up, "data", "releases.json")))
	tmpl = next(r for r in ref["releases"] if r["board"] == "dm32" and r["variant"] == "full")
	feats = [f for f in man.get("features", tmpl["features"]).split(",") if f and f != "LANG_ES"] \
		if isinstance(man.get("features"), str) else [f for f in tmpl["features"].split(",") if f != "LANG_ES"]
	off = [f for f in (tmpl.get("off") or "").split(",") if f]
	if "LANG_ES" not in off:
		off.append("LANG_ES")
	fw_dir = os.path.join(a.out, "firmware", "dm32")
	os.makedirs(fw_dir)
	shutil.copy2(img, os.path.join(fw_dir, man["image"]["file"]))
	shutil.copy2(os.path.join(a.release, man_files[0]), os.path.join(fw_dir, man_files[0]))
	entry = dict(tmpl)
	entry.update({"variant": "full", "version": man["version"], "name": a.name, "git": man["git"],
		      "features": ",".join(feats), "off": ",".join(off),
		      "image": "firmware/dm32/" + man["image"]["file"], "manifest": "firmware/dm32/" + man_files[0],
		      "sha256": man["image"]["sha256"], "size": man["image"]["size"]})
	json.dump({"releases": [entry]}, open(os.path.join(a.out, "data", "releases.json"), "w"), indent=1)

	page(up, a.out, a.name, man["version"])
	n = sum(len(fs) for _, _, fs in os.walk(a.out))
	print("build_flasher: %s (%d files)" % (os.path.relpath(a.out), n))


if __name__ == "__main__":
	main()
