// Near Coffee — the Vision section's map, lifted into a slowly tilting 3D orbit.
// Progressive enhancement: the flat CSS map in the HTML stays as the fallback.
// Three.js loads only when the map is about to scroll into view, and never under
// reduced motion, data-saver, or without WebGL.
const map = document.querySelector(".orbit-map");

const canEnhance = () => {
    if (!map || !("IntersectionObserver" in window)) return false;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    if (navigator.connection && navigator.connection.saveData) return false;
    try {
        const c = document.createElement("canvas");
        return !!(c.getContext("webgl2") || c.getContext("webgl"));
    } catch { return false; }
};

if (canEnhance()) {
    const io = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        import(new URL("../vendor/three-orbit.min.js", import.meta.url).href)
            .then(start)
            .catch(() => { /* keep the flat map */ });
    }, { rootMargin: "300px 0px" });
    io.observe(map);
}

function start(THREE) {
    const EMBER = 0xe07a4a, EMBER_SOFT = 0xf0a77f, CREMA = 0xf3ebdd;

    // Pair each pin with its label, keeping the label's offset from the original layout.
    const pct = (el, prop) => parseFloat(el.style[prop]) / 100;
    const pins = [...map.querySelectorAll(".om-pin")].map((pin) => {
        const label = pin.nextElementSibling;
        const px = pct(pin, "left"), py = pct(pin, "top");
        return {
            live: pin.classList.contains("is-live"),
            pos: new THREE.Vector3((px - 0.5) * 2, 0, (py - 0.5) * 2),
            label,
            dx: pct(label, "left") - px,
            dy: pct(label, "top") - py,
        };
    });

    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    } catch { return; }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const canvas = renderer.domElement;
    canvas.className = "om-canvas";
    canvas.setAttribute("aria-hidden", "true");
    map.prepend(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 20);
    const elev = 0.9; // radians above the disk
    camera.position.set(0, Math.sin(elev) * 3.5, Math.cos(elev) * 3.5);
    camera.lookAt(0, 0, 0);

    const system = new THREE.Group();
    scene.add(system);

    // Soft round sprite, reused for glow and dust.
    const dotTexture = (() => {
        const c = document.createElement("canvas");
        c.width = c.height = 64;
        const g = c.getContext("2d");
        const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        grad.addColorStop(0, "rgba(255,255,255,1)");
        grad.addColorStop(0.35, "rgba(255,255,255,.55)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = grad;
        g.fillRect(0, 0, 64, 64);
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        return t;
    })();
    const ringTexture = (() => {
        const c = document.createElement("canvas");
        c.width = c.height = 128;
        const g = c.getContext("2d");
        g.strokeStyle = "#fff";
        g.lineWidth = 4;
        g.beginPath();
        g.arc(64, 64, 58, 0, Math.PI * 2);
        g.stroke();
        return new THREE.CanvasTexture(c);
    })();

    const circle = (r, segments = 160) => {
        const pts = [];
        for (let i = 0; i < segments; i++) {
            const a = (i / segments) * Math.PI * 2;
            pts.push(Math.cos(a) * r, 0, Math.sin(a) * r);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
        return geo;
    };

    // The three orbits, matching the flat map's 38% / 70% / 100% rings.
    const solid = (r, opacity) => new THREE.LineLoop(circle(r),
        new THREE.LineBasicMaterial({ color: CREMA, transparent: true, opacity }));
    system.add(solid(0.38, 0.16), solid(1, 0.12));
    const dashed = new THREE.LineLoop(circle(0.7),
        new THREE.LineDashedMaterial({ color: EMBER_SOFT, transparent: true, opacity: 0.4, dashSize: 0.035, gapSize: 0.03 }));
    dashed.computeLineDistances();
    system.add(dashed);

    // Coffee-ground dust on Keplerian orbits: the inner grounds circle faster.
    const DUST = 320;
    const dust = Array.from({ length: DUST }, () => {
        const r = 0.12 + Math.pow(Math.random(), 0.7) * 0.98;
        return { r, a: Math.random() * Math.PI * 2, y: (Math.random() - 0.5) * 0.05, w: 0.035 / Math.pow(r, 1.5) };
    });
    const dustPos = new Float32Array(DUST * 3);
    const dustCol = new Float32Array(DUST * 3);
    const palette = [[0.95, 0.92, 0.87], [0.94, 0.65, 0.5], [0.88, 0.48, 0.29]];
    dust.forEach((d, i) => {
        const c = palette[Math.random() < 0.7 ? 0 : Math.random() < 0.6 ? 1 : 2];
        dustCol.set(c, i * 3);
    });
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.Float32BufferAttribute(dustPos, 3));
    dustGeo.setAttribute("color", new THREE.Float32BufferAttribute(dustCol, 3));
    const dustPoints = new THREE.Points(dustGeo, new THREE.PointsMaterial({
        size: 0.035, map: dotTexture, vertexColors: true, transparent: true, opacity: 0.75,
        depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    system.add(dustPoints);

    // Pins: the flagship is a glowing ember planet; future spaces are dashed outlines.
    let pulse = null;
    for (const p of pins) {
        if (p.live) {
            const planet = new THREE.Mesh(new THREE.SphereGeometry(0.05, 32, 16), new THREE.MeshBasicMaterial({ color: EMBER }));
            planet.position.copy(p.pos).setY(0.05);
            const glow = new THREE.Sprite(new THREE.SpriteMaterial({
                map: dotTexture, color: EMBER, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending,
            }));
            glow.scale.setScalar(0.42);
            glow.position.copy(planet.position);
            pulse = new THREE.Sprite(new THREE.SpriteMaterial({
                map: ringTexture, color: EMBER, transparent: true, depthWrite: false,
            }));
            pulse.position.copy(planet.position);
            system.add(glow, planet, pulse);
            p.anchor = planet;
        } else {
            const outline = new THREE.LineLoop(circle(0.04, 48),
                new THREE.LineDashedMaterial({ color: EMBER_SOFT, transparent: true, opacity: 0.75, dashSize: 0.012, gapSize: 0.01 }));
            outline.computeLineDistances();
            outline.position.copy(p.pos);
            system.add(outline);
            p.anchor = outline;
        }
    }

    // Size to the container.
    let w = 0, h = 0;
    const resize = () => {
        w = map.clientWidth; h = map.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
    };
    resize();
    new ResizeObserver(resize).observe(map);

    // Gentle pointer tilt on fine pointers; a slow idle sway otherwise.
    let tx = 0, ty = 0, rx = 0, ry = 0;
    const section = map.closest("section") || map;
    if (window.matchMedia("(pointer: fine)").matches) {
        section.addEventListener("pointermove", (e) => {
            const r = map.getBoundingClientRect();
            tx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / r.width));
            ty = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / r.height));
        });
        section.addEventListener("pointerleave", () => { tx = ty = 0; });
    }

    const v = new THREE.Vector3();
    const placeLabels = () => {
        for (const p of pins) {
            p.anchor.getWorldPosition(v).project(camera);
            const x = (v.x + 1) / 2, y = (1 - v.y) / 2;
            p.label.style.left = `${(x + p.dx) * w}px`;
            p.label.style.top = `${(y + p.dy) * h}px`;
        }
    };

    let last = 0, labelsLive = false;
    const draw = (t) => {
        const dt = last ? Math.min(t - last, 50) / 1000 : 0;
        last = t;

        const sway = Math.sin(t * 0.00018) * 0.12;
        ry += ((tx * 0.35 + sway) - ry) * 0.06;
        rx += ((ty * 0.14) - rx) * 0.06;
        system.rotation.set(rx, ry, 0);

        dashed.rotation.y -= dt * 0.05;
        const pos = dustGeo.attributes.position.array;
        dust.forEach((d, i) => {
            d.a += d.w * dt;
            pos[i * 3] = Math.cos(d.a) * d.r;
            pos[i * 3 + 1] = d.y;
            pos[i * 3 + 2] = Math.sin(d.a) * d.r;
        });
        dustGeo.attributes.position.needsUpdate = true;

        if (pulse) {
            const k = (t % 2600) / 2600;
            pulse.scale.setScalar(0.1 + k * 0.32);
            pulse.material.opacity = 0.55 * (1 - k);
        }

        system.updateMatrixWorld();
        renderer.render(scene, camera);
        if (labelsLive) placeLabels();
    };

    // Only animate while the map is on screen and the tab is visible.
    let running = false, raf = 0, inView = true;
    const loop = (t) => { draw(t); if (running) raf = requestAnimationFrame(loop); };
    const play = () => { if (!running && inView && !document.hidden) { running = true; last = 0; raf = requestAnimationFrame(loop); } };
    const pause = () => { running = false; cancelAnimationFrame(raf); };
    new IntersectionObserver(([e]) => { inView = e.isIntersecting; inView ? play() : pause(); }).observe(map);
    document.addEventListener("visibilitychange", () => (document.hidden ? pause() : play()));

    // If the GPU drops the context, fall back to the flat map for good.
    canvas.addEventListener("webglcontextlost", () => {
        pause();
        map.classList.remove("is-3d", "is-entering");
        canvas.remove();
        pins.forEach((p) => { p.label.style.left = `${(p.pos.x / 2 + 0.5 + p.dx) * 100}%`; p.label.style.top = `${(p.pos.z / 2 + 0.5 + p.dy) * 100}%`; });
    });

    // First frame, then cross-fade from the flat map; labels glide to their new spots.
    draw(performance.now());
    map.classList.add("is-entering");
    requestAnimationFrame(() => {
        map.classList.add("is-3d");
        labelsLive = true;
        placeLabels();
        setTimeout(() => map.classList.remove("is-entering"), 900);
        play();
    });
}
