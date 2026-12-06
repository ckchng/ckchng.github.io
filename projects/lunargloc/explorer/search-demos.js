(() => {
  "use strict";
  const host = document.getElementById("search-demos");
  if (!host) return;

  const regional = [
    { file: "r17.html", name: "Southern high latitudes", guided: 9, unguided: 68, accepted: 8, error: 96.8 },
    { file: "r38.html", name: "Equatorial terrain", guided: 10, unguided: 72, accepted: 9, error: 38.4 }
  ];
  const hemisphere = [
    { file: "hemisphere-1.html", name: "Southern low latitudes", id: "F0319", guided: 10, accepted: 9, error: 227.3 },
    { file: "hemisphere-3.html", name: "Southern midlatitudes", id: "F0344", guided: 15, accepted: 14, error: 55.3 },
    { file: "hemisphere-5.html", name: "Northern midlatitudes", id: "F0070", guided: 24, accepted: 23, error: 112.2 }
  ];

  host.innerHTML = `
    <div class="demo-examples">
      <fieldset><legend>Choose a search area</legend>
        <div class="demo-areas">
          <button type="button" data-area="regional" aria-pressed="true"><strong>45° × 45°</strong><span>Compare guided and unguided search · 2 examples</span></button>
          <button type="button" data-area="hemisphere" aria-pressed="false"><strong>180° × 180°</strong><span>Explore guided search · 3 examples</span></button>
        </div>
      </fieldset>
      <fieldset><legend>Choose an orbital image</legend><div class="demo-options" data-group="regional"></div><div class="demo-options" data-group="hemisphere" hidden></div></fieldset>
    </div>
    <div class="demo-summary">
      <div class="demo-heading"><h3 data-search-title></h3><p data-search-description></p></div>
      <dl class="demo-outcomes">
        <div><dt data-first-label></dt><dd data-guided></dd></div>
        <div><dt data-second-label></dt><dd data-second-value></dd></div>
        <div><dt data-error-label></dt><dd data-error></dd></div>
      </dl>
    </div>
    <div class="demo-player"></div>
    <div class="demo-footer"><p>The slider advances one render at a time. After a method’s last render, its panel shows the accepted pose and SIFT/PnP matches.</p><a data-open-replay target="_blank" rel="noopener">Open full-size replay</a></div>`;

  const field = name => host.querySelector("[data-" + name + "]");
  const player = host.querySelector(".demo-player");
  const expand = field("open-replay");
  const buttons = new Map();
  let currentExample;
  let currentFrame;
  let fullSizeUrl;

  function switchExample(example) {
    if (example === currentExample) return;
    currentExample = example;
    for (const [choice, button] of buttons) {
      button.setAttribute("aria-pressed", String(choice === example));
    }
    const paired = "unguided" in example;
    field("search-title").textContent = example.id ? example.name + " · " + example.id : example.name;
    field("search-description").textContent = paired
      ? "Both runs start from the same reference images. Step through them together to compare where each method renders next."
      : "Follow the proposal density across a 180° × 180° search region. The red circle marks the true camera location.";
    field("first-label").textContent = paired ? "Guided renders" : "Online renders";
    field("guided").textContent = example.guided;
    field("second-label").textContent = paired ? "Unguided renders" : "Accepted render";
    field("second-value").textContent = paired ? example.unguided : example.accepted;
    field("error-label").textContent = paired ? "Guided position error" : "Position error";
    field("error").textContent = example.error.toFixed(1) + " m";

    const frame = document.createElement("iframe");
    frame.title = example.name + " — " + (paired ? "guided and unguided search comparison" : "180° × 180° guided search replay");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.loading = "lazy";
    if (fullSizeUrl) URL.revokeObjectURL(fullSizeUrl);
    fullSizeUrl = null;
    // The downloaded one-file edition supplies each complete, offline replay here.
    const embedded = window.LunarGlocDemoFiles?.[example.file];
    if (embedded) {
      frame.srcdoc = embedded;
      fullSizeUrl = URL.createObjectURL(new Blob([embedded], {type: "text/html;charset=utf-8"}));
      expand.href = fullSizeUrl;
    } else {
      const url = "assets/demos/" + example.file + (paired ? "?v=terrain-titles" : "?v=dark-1");
      frame.src = url;
      expand.href = url;
    }
    currentFrame = frame;
    player.replaceChildren(frame);
  }

  function addChoices(group, examples) {
    const options = host.querySelector('[data-group="' + group + '"]');
    for (const example of examples) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = example.name;
      button.setAttribute("aria-pressed", "false");
      button.addEventListener("click", () => switchExample(example));
      buttons.set(example, button);
      options.append(button);
    }
  }

  window.addEventListener("message", event => {
    if (!currentFrame || event.source !== currentFrame.contentWindow ||
        event.data?.type !== "lunargloc-replay-height") return;
    const height = event.data.height;
    if (!Number.isFinite(height) || height < 100 || height > 5500) return;
    currentFrame.style.height = Math.ceil(height) + 2 + "px";
  });
  addChoices("regional", regional);
  addChoices("hemisphere", hemisphere);
  const lastSelected = { regional: regional[0], hemisphere: hemisphere[0] };
  let activeArea = "regional";
  const areaButtons = host.querySelectorAll("[data-area]");
  for (const button of areaButtons) {
    button.addEventListener("click", () => {
      const area = button.dataset.area;
      if (area === activeArea) return;
      lastSelected[activeArea] = currentExample;
      activeArea = area;
      for (const choice of areaButtons) {
        choice.setAttribute("aria-pressed", String(choice === button));
      }
      for (const group of host.querySelectorAll("[data-group]")) {
        group.hidden = group.dataset.group !== area;
      }
      switchExample(lastSelected[area]);
    });
  }
  switchExample(regional[0]);
})();
