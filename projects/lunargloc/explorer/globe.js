/* Orthographic lunar globe. Positions use planetocentric latitude and east longitude. */
(() => {
  "use strict";

  const root = document.getElementById("dataset-globe");
  const catalog = window.LUNAR_GLOBE_CATALOG;
  if (!root || !catalog || !catalog.rows.length) return;
  const rows = catalog.rows;
  const radians = Math.PI / 180;
  const lunarRadiusKm = 1737.4;
  const initialView = { lon: -15, lat: 13, zoom: 1 };
  const view = { ...initialView };
  const clamp = (value, lower, upper) => Math.min(upper, Math.max(lower, value));
  const wrapLon = lon => ((lon + 180) % 360 + 360) % 360 - 180;
  const orientations = rows.map(([, lat, lon]) => {
    const phi = lat * radians, lambda = lon * radians;
    return [Math.cos(phi) * Math.cos(lambda), Math.cos(phi) * Math.sin(lambda), Math.sin(phi)];
  });
  const lowest = rows.reduce((min, row) => Math.min(min, row[3]), Infinity);
  const highest = rows.reduce((max, row) => Math.max(max, row[3]), -Infinity);
  const idToIndex = new Map(rows.map((row, index) => [row[0], index]));
  let selected = idToIndex.get("global_A_WAC643_M1339036948CC_F0722") ?? 0;
  let lightingIndex = selected;
  let hover = -1;
  let hoverTimer;
  let displayed = [];
  let basis;
  let layout;
  let drawRequest = 0;
  let textureImage;
  let drawTerrain;
  let selectMemo = [];
  const pointerMap = new Map();
  let drag;

  root.innerHTML = `
    <div class="lg-globe">
      <div class="lg-stage">
        <div class="lg-stage-bar"><span class="lg-eyebrow">LunarGloc5k atlas</span>
          <div class="lg-tools" role="group" aria-label="Globe view controls">
            <button type="button" data-view="minus" aria-label="Zoom out" title="Zoom out">−</button>
            <button type="button" data-view="plus" aria-label="Zoom in" title="Zoom in">+</button>
            <button type="button" data-view="reset" class="lg-reset">Reset view</button>
          </div>
        </div>
        <div class="lg-canvas-wrap">
          <canvas class="lg-terrain" aria-hidden="true"></canvas>
          <canvas class="lg-markers" tabindex="0" role="group" aria-label="Interactive lunar globe" aria-describedby="lg-help lg-light-title">Explore the same images with the image search.</canvas>
          <div class="lg-tooltip" hidden></div>
          <p class="lg-loading" role="status">Loading lunar surface…</p>
        </div>
        <div class="lg-stage-foot">
          <section class="lg-lighting" aria-labelledby="lg-light-title">
            <div class="lg-light-heading"><h3 id="lg-light-title"></h3><p>Reference time <time class="lg-light-utc"></time></p></div>
            <dl class="lg-light-angles">
              <div><dt>Image</dt><dd class="lg-light-id"></dd></div>
              <div><dt>Sun elevation</dt><dd class="lg-light-elevation"></dd></div>
              <div><dt title="Measured clockwise from lunar north at the image center">Sun azimuth</dt><dd class="lg-light-azimuth"></dd></div>
            </dl>
          </section>
          <p id="lg-help">Drag to rotate. <span class="lg-hover-help">Hover over a dot to preview its lighting. </span>Select a dot or a point on the surface to see its image.</p>
          <p class="lg-keys">Keyboard: arrow keys rotate, + and − zoom, Enter selects.</p>
          <div class="lg-legend" aria-label="Marker size and distance above the surface represent spacecraft altitude">
            <span>Altitude</span><i class="lg-key-low"></i><span class="lg-low"></span>
            <span class="lg-scale"></span><i class="lg-key-high"></i><span class="lg-high"></span>
          </div>
          <p class="lg-alt-note">Higher orbits have larger dots and sit farther above the surface.</p>
        </div>
      </div>
      <div class="lg-inspector">
        <div class="lg-image-head"><span class="lg-eyebrow">Orbital image</span><span class="lg-image-number"></span>
          <button class="lg-return" type="button">Back to globe</button></div>
        <button class="lg-open-photo" type="button" aria-haspopup="dialog" aria-controls="lg-photo-dialog">
          <span class="lg-frame"></span><span class="lg-enlarge">View full size</span>
        </button>
        <dialog class="lg-viewer" id="lg-photo-dialog" aria-labelledby="lg-viewer-title">
          <div class="lg-viewer-bar"><span id="lg-viewer-title"></span><button class="lg-close-photo" type="button" autofocus>Close</button></div>
          <div class="lg-full-frame"></div>
        </dialog>
        <p class="lg-id"></p>
        <dl class="lg-values"><div><dt>Altitude</dt><dd class="lg-alt"></dd></div>
          <div><dt>Sub-spacecraft point</dt><dd class="lg-coordinates"></dd></div></dl>
        <label class="lg-neighbor-label">Images near this location<select class="lg-neighbors"></select></label>
        <form class="lg-search" role="search"><label for="lg-find">Find an image by ID or number</label>
          <div><input id="lg-find" type="search" list="lg-suggestions" placeholder="Image ID or 1–5,000" autocomplete="off" spellcheck="false">
            <button type="submit">Find</button></div><datalist id="lg-suggestions"></datalist></form>
        <p class="lg-feedback" role="status" aria-live="polite"></p>
      </div>
    </div>`;

  const get = sel => root.querySelector(sel);
  let terrain = get(".lg-terrain");
  const markerCanvas = get(".lg-markers");
  const canvasWrap = get(".lg-canvas-wrap");
  const ctx = markerCanvas.getContext("2d");
  const tooltip = get(".lg-tooltip");
  const photoFrame = get(".lg-frame");
  const openPhoto = get(".lg-open-photo");
  const viewer = get(".lg-viewer");
  const fullFrame = get(".lg-full-frame");
  const lightTime = get(".lg-light-utc");
  let photoIndex = -1;
  let photo;
  const neighbors = get(".lg-neighbors");
  const feedback = get(".lg-feedback");
  const search = get("#lg-find");
  const suggestions = get("#lg-suggestions");

  const compactId = id => id.replace(/^.*?WAC643_/, "");
  const number = v => v.toLocaleString("en-US");
  get(".lg-low").textContent = Math.round(lowest) + " km";
  get(".lg-high").textContent = Math.round(highest) + " km";

  function axes() {
    const lat = view.lat * radians, lon = view.lon * radians;
    const cp = Math.cos(lat), sp = Math.sin(lat), cl = Math.cos(lon), sl = Math.sin(lon);
    return { right: [-sl, cl, 0], up: [-sp * cl, -sp * sl, cp], front: [cp * cl, cp * sl, sp] };
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  // The Sun and surface normals use the same Moon-fixed frame. Ambient light keeps the night-side terrain legible.
  function webGLTerrain(canvas, map) {
    const gl = canvas.getContext("webgl", { alpha: true, antialias: false, preserveDrawingBuffer: false });
    if (!gl) throw Error("WebGL unavailable");
    const shader = (type, source) => {
      const result = gl.createShader(type);
      gl.shaderSource(result, source);
      gl.compileShader(result);
      if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) throw Error("Globe shader unavailable");
      return result;
    };
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER,
      "attribute vec2 aVertex; void main() { gl_Position = vec4(aVertex, 0., 1.); }"));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `
      precision highp float;
      uniform vec2 uCenter;
      uniform float uRadius;
      uniform vec3 uRight, uUp, uFront, uSun;
      uniform sampler2D uMap;
      void main() {
        vec2 xy = (gl_FragCoord.xy - uCenter) / uRadius;
        float distance2 = dot(xy, xy);
        if (distance2 > 1.) { gl_FragColor = vec4(0.); return; }
        vec3 world = xy.x * uRight + xy.y * uUp + sqrt(max(0., 1. - distance2)) * uFront;
        vec2 uv = vec2(fract(.5 + atan(world.y,world.x) / 6.28318530718),
                         .5 - asin(clamp(world.z,-1.,1.)) / 3.14159265359);
        float sunlight = sqrt(max(dot(world, uSun), 0.));
        gl_FragColor = vec4(texture2D(uMap, uv).rgb * mix(.4, 1., sunlight), 1.);
      }`));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error("Globe shader unavailable");
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const vert = gl.getAttribLocation(program, "aVertex");
    gl.enableVertexAttribArray(vert);
    gl.vertexAttribPointer(vert, 2, gl.FLOAT, false, 0, 0);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, map);
    const uniform = name => gl.getUniformLocation(program, name);
    const center = uniform("uCenter"), radius = uniform("uRadius");
    const right = uniform("uRight"), up = uniform("uUp"), front = uniform("uFront"), sun = uniform("uSun");
    gl.uniform1i(uniform("uMap"), 0);
    return (l, b, sunDirection) => {
      const width = Math.round(l.width * l.dpr), height = Math.round(l.height * l.dpr);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.uniform2f(center, width / 2, height / 2);
      gl.uniform1f(radius, l.radius * l.dpr);
      gl.uniform3fv(right, b.right);
      gl.uniform3fv(up, b.up);
      gl.uniform3fv(front, b.front);
      gl.uniform3fv(sun, sunDirection);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  }

  // Orthographic CPU projection supports devices without WebGL.
  function softwareTerrain(canvas, map) {
    const source = document.createElement("canvas");
    source.width = map.naturalWidth;
    source.height = map.naturalHeight;
    const mx = source.getContext("2d", { willReadFrequently: true });
    mx.drawImage(map, 0, 0);
    const pixels = mx.getImageData(0, 0, source.width, source.height).data;
    const surface = canvas.getContext("2d");
    let img;
    return (l, b, sunDirection) => {
      const scale = Math.min(l.dpr, (pointerMap.size ? 430 : 660) / Math.max(l.width, l.height));
      const width = Math.max(1, Math.round(l.width * scale)), height = Math.max(1, Math.round(l.height * scale));
      if (!img || img.width !== width || img.height !== height) {
        canvas.width = width;
        canvas.height = height;
        img = surface.createImageData(width, height);
      } else img.data.fill(0);
      const r = l.radius * scale, w = source.width, h = source.height;
      const dest = img.data;
      const [sunX, sunY, sunZ] = sunDirection;
      for (let j = 0; j < height; j++) {
        const sy = (height / 2 - (j + .5)) / r;
        const row = 1 - sy * sy;
        if (row < 0) continue;
        const dx = Math.sqrt(row) * r;
        const start = Math.max(0, Math.ceil(width / 2 - dx - .5));
        const end = Math.min(width - 1, Math.floor(width / 2 + dx - .5));
        for (let i = start; i <= end; i++) {
          const sx = (i + .5 - width / 2) / r;
          const sz = Math.sqrt(Math.max(0, row - sx * sx));
          const x = sx * b.right[0] + sy * b.up[0] + sz * b.front[0];
          const y = sx * b.right[1] + sy * b.up[1] + sz * b.front[1];
          const z = sy * b.up[2] + sz * b.front[2];
          const u = (Math.floor(w * (.5 + Math.atan2(y, x) / (2 * Math.PI))) + w) % w;
          const v = clamp(Math.floor(h * (.5 - Math.asin(clamp(z, -1, 1)) / Math.PI)), 0, h - 1);
          const s = 4 * (v * w + u), d = 4 * (j * width + i);
          const sunlight = Math.sqrt(Math.max(0, x * sunX + y * sunY + z * sunZ));
          const brightness = .4 + .6 * sunlight;
          dest[d] = pixels[s] * brightness;
          dest[d + 1] = pixels[s + 1] * brightness;
          dest[d + 2] = pixels[s + 2] * brightness;
          dest[d + 3] = 255;
        }
      }
      surface.putImageData(img, 0, 0);
    };
  }

  function bindTerrain(map) {
    // A canvas cannot change rendering contexts. Replace it when falling back.
    try {
      drawTerrain = webGLTerrain(terrain, map);
      terrain.addEventListener("webglcontextlost", evt => { evt.preventDefault(); bindSoftware(map); }, { once: true });
    } catch { bindSoftware(map); }
    if (drawTerrain) { get(".lg-loading").hidden = true; requestDraw(); }
  }
  function bindSoftware(map) {
    const fresh = terrain.cloneNode(false);
    terrain.replaceWith(fresh);
    terrain = fresh;
    try {
      drawTerrain = softwareTerrain(terrain, map);
      get(".lg-loading").hidden = true;
      requestDraw();
    } catch {
      get(".lg-loading").textContent = "This browser could not display the lunar texture. Open the standalone HTML or use the image search.";
    }
  }

  function zoom(factor) {
    view.zoom = clamp(view.zoom * factor, .82, 3.1);
    hideHover();
    requestDraw();
  }
  function requestDraw() {
    if (!drawRequest) drawRequest = window.requestAnimationFrame(render);
  }

  function render() {
    drawRequest = 0;
    const width = canvasWrap.clientWidth, height = canvasWrap.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const radius = Math.min(width, height) * .427 * view.zoom;
    const phase = rows[lightingIndex][5].phase;
    const newLayout = { width, height, dpr, radius, phase };
    const terrainDirty = !layout || layout.width !== width || layout.height !== height || layout.dpr !== dpr ||
      layout.radius !== radius || layout.lat !== view.lat || layout.lon !== view.lon ||
      layout.ready !== drawTerrain || layout.dragging !== Boolean(pointerMap.size) || layout.phase !== phase;
    basis = axes();
    layout = { ...newLayout, lat: view.lat, lon: view.lon, ready: drawTerrain, dragging: Boolean(pointerMap.size) };
    if (drawTerrain && terrainDirty) drawTerrain(layout, basis, catalog.phases[phase].sun);
    const backingWidth = Math.round(width * dpr), backingHeight = Math.round(height * dpr);
    if (markerCanvas.width !== backingWidth || markerCanvas.height !== backingHeight) {
      markerCanvas.width = backingWidth;
      markerCanvas.height = backingHeight;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = "rgba(220,231,222,.45)";
    ctx.lineWidth = .7;
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, radius, 0, Math.PI * 2);
    ctx.stroke();
    const active = [];
    displayed = [];
    ctx.lineWidth = .72;
    ctx.fillStyle = "rgba(169,244,199,.88)";
    ctx.strokeStyle = "#23443a";
    ctx.beginPath();
    for (let i = 0; i < orientations.length; i++) {
      const unit = orientations[i];
      const scale = 1 + rows[i][3] / lunarRadiusKm;
      const east = dot(unit, basis.right), north = dot(unit, basis.up), front = dot(unit, basis.front);
      const x = scale * east, y = scale * north;
      // The lunar disc occludes far-side markers, except when their altitude carries them past the limb.
      if (front < 0 && x*x + y*y <= 1) continue;
      const px = width / 2 + x * radius, py = height / 2 - y * radius;
      if (px < -8 || py < -8 || px > width + 8 || py > height + 8) continue;
      const level = (rows[i][3] - lowest) / Math.max(1, highest - lowest);
      const size = (1.55 + level * 2.15) * Math.min(1.35, Math.sqrt(view.zoom));
      const point = { i, px, py, size, depth: front * scale, east, north, front };
      displayed.push(point);
      if (i === selected || i === hover) { active.push(point); continue; }
      ctx.moveTo(px + size, py);
      ctx.arc(px, py, size, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();
    for (const p of active) {
      const isSelected = p.i === selected;
      const highlight = isSelected ? "#ffb05e" : "#f7fffa";
      ctx.strokeStyle = "#263a32"; ctx.lineWidth = 2;
      if (p.front >= 0) {
        ctx.beginPath(); ctx.moveTo(width / 2 + p.east * radius, height / 2 - p.north * radius);
        ctx.lineTo(p.px,p.py); ctx.stroke();
        ctx.strokeStyle = highlight; ctx.lineWidth = 1; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(p.px, p.py, p.size + 4, 0, Math.PI * 2);
      ctx.lineWidth = 3; ctx.strokeStyle = "#1e2e28"; ctx.stroke();
      ctx.lineWidth = 1.6; ctx.strokeStyle = highlight; ctx.stroke();
      ctx.beginPath(); ctx.arc(p.px, p.py, p.size + .8, 0, Math.PI * 2);
      ctx.fillStyle = highlight; ctx.fill();
    }
  }

  const formatCoordinate = (value, positive, negative) =>
    Math.abs(value).toFixed(2) + "° " + (value < 0 ? negative : positive);

  function showIllumination(index) {
    if (lightingIndex === index && lightTime.dateTime) return;
    lightingIndex = index;
    const light = rows[index][5];
    const phase = catalog.phases[light.phase];
    get("#lg-light-title").textContent = "Phase " + light.phase + " illumination";
    lightTime.dateTime = phase.utc;
    lightTime.textContent = phase.utc.replace("T", " ").replace("Z", " UTC");
    get(".lg-light-id").textContent = compactId(rows[index][0]);
    get(".lg-light-elevation").textContent = light.elevation.toFixed(2) + "°";
    get(".lg-light-azimuth").textContent = (Number(light.azimuth.toFixed(2)) % 360).toFixed(2) + "°";
    requestDraw();
  }

  function showPhoto(index) {
    if (photoIndex === index) return;
    photoIndex = index;
    const id = rows[index][0];
    photo = document.createElement("img");
    photo.className = "lg-photo";
    photo.width = photo.height = 480;
    photo.alt = "Lunar surface in orbital photograph " + id;
    photo.src = typeof window.lunarGlocPhotoSource === "function"
      ? window.lunarGlocPhotoSource(index)
      : "assets/globe/photos/" + String(index + 1).padStart(4, "0") + ".webp";
    (viewer.open ? fullFrame : photoFrame).replaceChildren(photo);
    openPhoto.setAttribute("aria-label", "View orbital image " + id + " at full size");
    get("#lg-viewer-title").textContent = compactId(id) + " · 480 × 480";
  }

  openPhoto.addEventListener("click", () => {
    fullFrame.append(photo);
    viewer.showModal();
    viewer.scrollTop = 0;
  });
  get(".lg-close-photo").addEventListener("click", () => viewer.close());
  viewer.addEventListener("close", () => {
    photoFrame.append(photo);
    openPhoto.focus({preventScroll: true});
  });

  function pick(index, center = false, maintainNeighbors = false) {
    selected = index;
    const [id, lat, lon, alt] = rows[index];
    if (center) { view.lon = wrapLon(lon); view.lat = lat; }
    showPhoto(index);
    get(".lg-id").textContent = id;
    get(".lg-alt").textContent = alt.toFixed(1) + " km";
    get(".lg-coordinates").textContent = formatCoordinate(lat, "N", "S") + " · " + formatCoordinate(wrapLon(lon), "E", "W");
    get(".lg-image-number").textContent = number(index + 1) + " / " + number(rows.length);
    if (!maintainNeighbors || !selectMemo.includes(index)) {
      // Include every sample in the six-degree cap, including acquisitions on coincident ground tracks.
      const threshold = Math.cos(6 * radians);
      selectMemo = orientations.map((u, i) => [dot(u, orientations[index]), i])
        .filter(([s]) => s >= threshold)
        .sort((a,b) => b[0] - a[0] || a[1] - b[1]).map(([,i]) => i);
      neighbors.replaceChildren();
      for (const n of selectMemo) {
        const option = document.createElement("option");
        option.value = n;
        option.textContent = compactId(rows[n][0]) + " · " + rows[n][3].toFixed(1) + " km";
        neighbors.append(option);
      }
    }
    neighbors.value = index;
    feedback.textContent = "";
    hideHover();
    showIllumination(selected);
    requestDraw();
  }
  function pointUnder(x, y) {
    let best;
    let score = Infinity;
    for (const p of displayed) {
      const dist = Math.hypot(p.px - x,p.py - y);
      if (dist > p.size + 3.5) continue;
      // Prefer a direct hit, then the nearest marker center. Use depth for coincident markers.
      const tie = dist / p.size + (1 - p.depth) * .0001;
      if (tie < score) { score = tie; best = p; }
    }
    return best;
  }
  function chooseAt(x, y) {
    if (!layout) return;
    const point = pointUnder(x, y);
    if (point) { pick(point.i); return; }
    const sx = (x - layout.width / 2) / layout.radius, sy = (layout.height / 2 - y) / layout.radius;
    const z2 = 1 - sx*sx - sy*sy;
    if (z2 < 0) return;
    const z = Math.sqrt(z2);
    const surfaceVector = basis.right.map((v,j) => v*sx + basis.up[j]*sy + basis.front[j]*z);
    let best = -Infinity, bestIndex = 0;
    for (let i=0; i<orientations.length; i++) {
      const similarity = dot(surfaceVector, orientations[i]);
      if (similarity > best) { best=similarity; bestIndex=i; }
    }
    pick(bestIndex);
  }
  function hideHover() {
    clearTimeout(hoverTimer);
    if (hover !== -1) { hover = -1; requestDraw(); }
    if (lightingIndex !== selected) showIllumination(selected);
    tooltip.hidden = true;
    markerCanvas.classList.remove("lg-over-dot");
  }
  function localPoint(e) {
    const rect = markerCanvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
  function pinchDistance() {
    const [a, b] = [...pointerMap.values()];
    return Math.max(1, Math.hypot(a.x-b.x, a.y-b.y));
  }

  markerCanvas.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    const p = localPoint(e);
    markerCanvas.setPointerCapture(e.pointerId);
    pointerMap.set(e.pointerId, p);
    if (pointerMap.size === 1) drag = { start:p, last:p, moved:false };
    else if (pointerMap.size === 2) drag = { moved:true, span:pinchDistance(), zoom:view.zoom };
    markerCanvas.classList.add("lg-dragging");
    hideHover();
  });
  markerCanvas.addEventListener("pointermove", e => {
    const p = localPoint(e);
    if (!pointerMap.has(e.pointerId)) {
      if (pointerMap.size || e.pointerType === "touch" || !layout) return;
      const hit = pointUnder(p.x,p.y);
      if (!hit) { hideHover(); return; }
      if (hover !== hit.i) {
        clearTimeout(hoverTimer);
        hover = hit.i;
        hoverTimer = setTimeout(() => showIllumination(hit.i), 180);
        tooltip.textContent = compactId(rows[hover][0]) + " · " + rows[hover][3].toFixed(1) + " km";
        tooltip.hidden = false;
        markerCanvas.classList.add("lg-over-dot");
        requestDraw();
      }
      tooltip.style.left = clamp(p.x + 12, 4, layout.width - tooltip.offsetWidth - 4) + "px";
      tooltip.style.top = clamp(p.y - tooltip.offsetHeight - 8, 4, layout.height-tooltip.offsetHeight-4) + "px";
      return;
    }
    pointerMap.set(e.pointerId,p);
    if (!layout || !drag) return;
    if (pointerMap.size === 2 && drag.span) {
      view.zoom = clamp(drag.zoom * pinchDistance() / drag.span, .82, 3.1);
      requestDraw(); return;
    }
    if (pointerMap.size !== 1 || !drag.start) return;
    if (!drag.moved && Math.hypot(p.x-drag.start.x, p.y-drag.start.y) < 4) return;
    drag.moved = true;
    const ratio = 1 / (layout.radius * radians);
    view.lon = wrapLon(view.lon - (p.x - drag.last.x) * ratio / Math.max(.42, Math.cos(view.lat*radians)));
    view.lat = clamp(view.lat + (p.y - drag.last.y) * ratio, -90, 90);
    drag.last = p;
    requestDraw();
  });
  function release(e) {
    if (!pointerMap.has(e.pointerId)) return;
    const p = localPoint(e);
    if (e.type === "pointerup" && pointerMap.size === 1 && drag && !drag.moved) {
      chooseAt(p.x,p.y);
    }
    pointerMap.delete(e.pointerId);
    if (pointerMap.size === 1) {
      const last = [...pointerMap.values()][0];
      drag = { start:last, last, moved:true };
    } else if (!pointerMap.size) {
      markerCanvas.classList.remove("lg-dragging");
      drag = null;
    }
    requestDraw();
  }
  markerCanvas.addEventListener("pointerup", release);
  markerCanvas.addEventListener("pointercancel", release);
  markerCanvas.addEventListener("lostpointercapture", release);
  markerCanvas.addEventListener("pointerleave", hideHover);
  markerCanvas.addEventListener("keydown", e => {
    const step = (e.shiftKey ? 24 : 8) / view.zoom;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (move) { view.lon = wrapLon(view.lon + move[0]); view.lat = clamp(view.lat + move[1], -90, 90); }
    else if (e.key === "+" || e.key === "=") zoom(1.25);
    else if (e.key === "-") zoom(1/1.25);
    else if (e.key === "Enter" && layout) chooseAt(layout.width/2, layout.height/2);
    else return;
    e.preventDefault(); hideHover(); requestDraw();
  });

  for (const button of root.querySelectorAll("[data-view]")) {
    button.addEventListener("click", () => {
      if (button.dataset.view === "reset") {
        Object.assign(view,initialView); pick(idToIndex.get("global_A_WAC643_M1339036948CC_F0722") ?? 0);
      } else zoom(button.dataset.view === "plus" ? 1.3 : 1/1.3);
    });
  }
  get(".lg-return").addEventListener("click", () => {
    get(".lg-stage").scrollIntoView({block: "start", behavior: "instant"});
    markerCanvas.focus({preventScroll: true});
  });
  neighbors.addEventListener("change", () => pick(Number(neighbors.value), false, true));
  const searchRows = rows.map(row => row[0].toLowerCase());
  function searchMatches(query) {
    const numeric = query.replace(/,/g, "");
    if (/^\d{1,4}$/.test(numeric) && +numeric > 0 && +numeric <= rows.length) return [+numeric-1];
    if (query.length < 3) return [];
    const found = [];
    for (let i=0; i<searchRows.length && found.length<25; i++) {
      if (searchRows[i].includes(query)) found.push(i);
    }
    return found;
  }
  search.addEventListener("input", () => {
    const query = search.value.trim();
    suggestions.replaceChildren();
    feedback.textContent = "";
    const exact = idToIndex.get(query);
    if (exact !== undefined) { pick(exact, true); return; }
    for (const i of searchMatches(query.toLowerCase())) {
      const opt = document.createElement("option"); opt.value=rows[i][0]; suggestions.append(opt);
    }
  });
  get(".lg-search").addEventListener("submit", e => {
    e.preventDefault();
    const results = searchMatches(search.value.trim().toLowerCase());
    if (results.length) { pick(results[0],true); search.value=rows[results[0]][0]; }
    else feedback.textContent = "Use a number from 1 to 5,000 or at least three characters of an image ID.";
  });

  textureImage = new Image();
  textureImage.onload = () => bindTerrain(textureImage);
  textureImage.onerror = () => { get(".lg-loading").textContent = "The lunar texture could not load. The image search is available."; };
  textureImage.src = catalog.map;
  if ("ResizeObserver" in window) new ResizeObserver(requestDraw).observe(canvasWrap);
  else window.addEventListener("resize", requestDraw);
  pick(selected);
})();
