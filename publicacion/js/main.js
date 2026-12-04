/* Scrollytelling Alerta Rosa · D3 v7 */
(() => {
  "use strict";

  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const C = {
    rosa: css("--rosa"), fgn: css("--fgn"), icbf: css("--icbf"), resto: css("--resto"),
    critical: css("--critical"), ink: css("--ink"), ink2: css("--ink-2"), ink3: css("--ink-3"),
    grid: css("--grid"), axis: css("--axis"), surface: css("--surface"), surface2: css("--surface-2"),
  };
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const DUR = reduceMotion ? 0 : 900;

  const loc = d3.formatLocale({ decimal: ",", thousands: ".", grouping: [3], currency: ["$", ""] });
  const fInt = loc.format(",.0f");
  const f1 = loc.format(",.1f");
  const fmt = {
    int: (v) => fInt(v),
    pct: (v) => `${f1(v)} %`,
    "pct+": (v) => `${v >= 0 ? "+" : "−"}${fInt(Math.abs(v))} %`,
  };
  const monthFmt = (d) => {
    const m = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
    return `${m[d.getMonth()]} ${d.getFullYear()}`;
  };

  // RNG determinista
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- Tooltip ----------
  const tip = document.getElementById("tooltip");
  function showTip(html, ev) {
    tip.innerHTML = html;
    tip.style.opacity = 1;
    const pad = 14, r = tip.getBoundingClientRect();
    let x = ev.clientX + pad, y = ev.clientY + pad;
    if (x + r.width > window.innerWidth - 8) x = ev.clientX - r.width - pad;
    if (y + r.height > window.innerHeight - 8) y = ev.clientY - r.height - pad;
    tip.style.left = `${x}px`; tip.style.top = `${y}px`;
  }
  const hideTip = () => (tip.style.opacity = 0);
  const row = (color, label, val) =>
    `<div class="tt-row"><span><span class="sw" style="background:${color}"></span>${label}</span><b>${val}</b></div>`;

  // Separa etiquetas verticalmente para que no se encimen
  function dodge(items, minGap, lo, hi) {
    items.sort((a, b) => a.y - b.y);
    for (let i = 1; i < items.length; i++) {
      if (items[i].y - items[i - 1].y < minGap) items[i].y = items[i - 1].y + minGap;
    }
    const over = items.length ? items[items.length - 1].y - hi : 0;
    if (over > 0) {
      items[items.length - 1].y -= over;
      for (let i = items.length - 2; i >= 0; i--) {
        if (items[i + 1].y - items[i].y < minGap) items[i].y = items[i + 1].y - minGap;
      }
    }
    if (items.length && items[0].y < lo) items.forEach((d) => (d.y += lo - items[0].y));
    return items;
  }

  function sizeOf(el) {
    const r = el.getBoundingClientRect();
    return { W: Math.max(320, r.width), H: Math.max(320, r.height) };
  }

  function getPath(obj, path) {
    // permite claves con espacios y paréntesis; separa por "."
    return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
  }

  // =========================================================
  // 1 · LÍNEA DE TIEMPO
  // =========================================================
  function timelineChart(el, data) {
    const cut = new Date(2026, 3, 29);
    const rows = data.mensual.map((d) => {
      const [y, m] = d.mes.split("-").map(Number);
      return { ...d, date: new Date(y, m - 1, 15), start: new Date(y, m - 1, 1) };
    });
    const avgPre = data.kpi.mensual_pre;
    let step = 0, api = {};

    function render() {
      el.innerHTML = "";
      const { W, H } = sizeOf(el);
      const narrow = W < 640;
      const m = { t: narrow ? 96 : 70, r: narrow ? 86 : 160, b: 42, l: 52 };
      const iw = W - m.l - m.r, ih = H - m.t - m.b;

      d3.select(el).append("div").attr("class", "fig-title")
        .html(narrow ? `<b>Registros por mes</b> · ene 2024 – sep 2026` : `<b>Registros de desaparición por mes</b> · Colombia, ene 2024 – sep 2026`);

      const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`)
        .attr("role", "img").attr("aria-label", "Serie mensual de registros de desaparición 2024 a 2026");
      const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);

      const x = d3.scaleTime().domain([new Date(2024, 0, 1), new Date(2026, 9, 1)]).range([0, iw]);
      const y = d3.scaleLinear().domain([0, 1450]).range([ih, 0]);

      g.append("g").attr("class", "grid").call(d3.axisLeft(y).ticks(6).tickSize(-iw).tickFormat(""));
      g.append("g").attr("class", "axis").call(d3.axisLeft(y).ticks(6).tickFormat(fInt).tickSize(0).tickPadding(8))
        .call((s) => s.select(".domain").remove());
      g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`)
        .call(d3.axisBottom(x).ticks(d3.timeMonth.every(narrow ? 12 : 6)).tickFormat((d) => monthFmt(d)).tickSizeOuter(0));

      const clipId = "clip-tl";
      const clip = svg.append("clipPath").attr("id", clipId).append("rect")
        .attr("x", -2).attr("y", -10).attr("height", ih + 20).attr("width", x(cut));
      const body = g.append("g").attr("clip-path", `url(#${clipId})`);

      // pila resto / fgn / icbf
      const keys = ["resto", "fgn", "icbf"];
      const colors = { resto: C.resto, fgn: C.fgn, icbf: C.icbf };
      const names = { resto: "Demás entidades", fgn: "Fiscalía (FGN)", icbf: "ICBF" };
      const stack = d3.stack().keys(keys)(rows);
      const area = d3.area().x((d) => x(d.data.date)).y0((d) => y(d[0])).y1((d) => y(d[1])).curve(d3.curveMonotoneX);
      const gStack = body.append("g").attr("opacity", 0);
      gStack.selectAll("path").data(stack).join("path")
        .attr("d", area).attr("fill", (d) => colors[d.key])
        .attr("stroke", C.surface).attr("stroke-width", 1.5);

      const totArea = body.append("path").datum(rows)
        .attr("d", d3.area().x((d) => x(d.date)).y0(ih).y1((d) => y(d.total)).curve(d3.curveMonotoneX))
        .attr("fill", C.ink).attr("opacity", 0.07);
      const totLine = body.append("path").datum(rows)
        .attr("d", d3.line().x((d) => x(d.date)).y((d) => y(d.total)).curve(d3.curveMonotoneX))
        .attr("fill", "none").attr("stroke", C.ink).attr("stroke-width", 2);

      const focoArea = body.append("path").datum(rows)
        .attr("d", d3.area().x((d) => x(d.date)).y0(ih).y1((d) => y(d.foco)).curve(d3.curveMonotoneX))
        .attr("fill", C.rosa).attr("opacity", 0);
      const focoLine = body.append("path").datum(rows)
        .attr("d", d3.line().x((d) => x(d.date)).y((d) => y(d.foco)).curve(d3.curveMonotoneX))
        .attr("fill", "none").attr("stroke", C.rosa).attr("stroke-width", 2).attr("opacity", 0);

      // promedio previo
      const avg = g.append("g");
      avg.append("line").attr("x1", 0).attr("x2", x(cut)).attr("y1", y(avgPre)).attr("y2", y(avgPre))
        .attr("stroke", C.ink2).attr("stroke-width", 1);
      avg.append("text").attr("class", "label-2").attr("x", 4).attr("y", y(avgPre) - 8)
        .text(`Promedio ≈ ${fInt(avgPre)} al mes`);

      // corte Alerta Rosa
      const cutG = g.append("g").attr("opacity", 0);
      cutG.append("line").attr("x1", x(cut)).attr("x2", x(cut)).attr("y1", -18).attr("y2", ih)
        .attr("stroke", C.rosa).attr("stroke-width", 2);
      cutG.append("circle").attr("cx", x(cut)).attr("cy", -18).attr("r", 5).attr("fill", C.rosa);
      cutG.append("text").attr("class", "anno").attr("x", x(cut) - 10).attr("y", -14).attr("text-anchor", "end")
        .attr("fill", C.rosa).text("Alerta Rosa · 29 abr 2026");

      // pico
      const peak = rows.reduce((a, b) => (b.total > a.total ? b : a));
      const peakG = g.append("g").attr("opacity", 0);
      peakG.append("circle").attr("cx", x(peak.date)).attr("cy", y(peak.total)).attr("r", 5)
        .attr("fill", C.ink).attr("stroke", C.surface).attr("stroke-width", 2);
      peakG.append("text").attr("class", "anno").attr("x", x(peak.date) - 10).attr("y", y(peak.total) - 12)
        .attr("text-anchor", "end").text(`${monthFmt(peak.start)}: ${fInt(peak.total)}`);

      // etiquetas directas (pila)
      const last = rows[rows.length - 1];
      const lx = x(last.date) + 10;
      let stackLabels = keys.map((k, i) => {
        const s = stack[i][stack[i].length - 1];
        return { k, y: y((s[0] + s[1]) / 2), text: names[k], val: last[k] };
      });
      stackLabels = dodge(stackLabels, 34, 0, ih);
      const gStackLab = g.append("g").attr("opacity", 0);
      stackLabels.forEach((d) => {
        const t = gStackLab.append("text").attr("x", lx).attr("y", d.y).attr("class", "label");
        t.append("tspan").attr("x", lx).attr("dy", "-0.2em").attr("font-weight", 650).text(narrow ? d.text.replace("Demás entidades", "Demás").replace("Fiscalía (FGN)", "FGN") : d.text);
        t.append("tspan").attr("x", lx).attr("dy", "1.2em").attr("class", "label-2").text(`${fInt(d.val)} en sep`);
        gStackLab.append("rect").attr("x", lx - 8).attr("y", d.y - 14).attr("width", 4).attr("height", 28).attr("rx", 2)
          .attr("fill", colors[d.k]);
      });

      const gFocoLab = g.append("g").attr("opacity", 0);
      const fy = y(last.foco);
      gFocoLab.append("text").attr("class", "label").attr("x", lx).attr("y", fy - 6).attr("font-weight", 650)
        .attr("fill", C.ink).text(narrow ? "Foco" : "Grupo foco");
      gFocoLab.append("text").attr("class", "label-2").attr("x", lx).attr("y", fy + 12).text(`${fInt(last.foco)} en sep`);
      gFocoLab.append("rect").attr("x", lx - 8).attr("y", fy - 20).attr("width", 4).attr("height", 36).attr("rx", 2).attr("fill", C.rosa);
      const mult = data.kpi.foco_post_mes / data.kpi.foco_pre_mes;
      gFocoLab.append("text").attr("class", "anno").attr("x", x(cut) - 10).attr("y", y(last.foco))
        .attr("text-anchor", "end").attr("fill", C.rosa).text(`×${Math.round(mult)} en registros al mes`);

      const totLab = g.append("g").attr("opacity", 0);
      totLab.append("text").attr("class", "label").attr("x", lx).attr("y", y(last.total) + 4).attr("font-weight", 650)
        .text(`Total ${fInt(last.total)}`);

      // hover
      const hover = g.append("g").attr("opacity", 0).attr("pointer-events", "none");
      hover.append("line").attr("y1", 0).attr("y2", ih).attr("stroke", C.ink3).attr("stroke-width", 1);
      const hdot = hover.append("circle").attr("r", 4.5).attr("fill", C.ink).attr("stroke", C.surface).attr("stroke-width", 2);
      g.append("rect").attr("width", iw).attr("height", ih).attr("fill", "transparent")
        .on("pointermove", (ev) => {
          const [mx] = d3.pointer(ev);
          const limit = step === 0 ? x(cut) : iw;
          if (mx > limit) { hover.attr("opacity", 0); hideTip(); return; }
          const dt = x.invert(mx);
          const i = d3.bisector((d) => d.date).center(rows, dt);
          const d = rows[i];
          hover.attr("opacity", 1).attr("transform", `translate(${x(d.date)},0)`);
          let html = `<div class="tt-title">${monthFmt(d.start)}</div>`;
          if (step === 2) {
            html += row(C.icbf, "ICBF", fInt(d.icbf)) + row(C.fgn, "Fiscalía (FGN)", fInt(d.fgn)) + row(C.resto, "Demás", fInt(d.resto));
          }
          if (step === 3) html += row(C.rosa, "Grupo foco", fInt(d.foco));
          html += row(C.ink, "Total", fInt(d.total));
          hdot.attr("cy", y(step === 3 ? d.foco : d.total));
          showTip(html, ev);
        })
        .on("pointerleave", () => { hover.attr("opacity", 0); hideTip(); });

      api = { clip, x, cut, iw, gStack, totArea, totLine, focoArea, focoLine, avg, cutG, peakG, gStackLab, gFocoLab, totLab };
      update(step, true);
    }

    function update(s, instant) {
      step = s;
      const t = (sel) => (instant ? sel : sel.transition().duration(DUR));
      const a = api;
      t(a.clip).attr("width", s === 0 ? a.x(a.cut) : a.iw + 4);
      t(a.cutG).attr("opacity", s >= 1 ? 1 : 0);
      t(a.peakG).attr("opacity", s === 1 ? 1 : 0);
      t(a.avg).attr("opacity", s <= 1 ? 1 : 0);
      t(a.gStack).attr("opacity", s === 2 ? 1 : s === 3 ? 0.16 : 0);
      t(a.gStackLab).attr("opacity", s === 2 ? 1 : 0);
      t(a.totArea).attr("opacity", s <= 1 ? 0.07 : 0);
      t(a.totLine).attr("stroke-width", s >= 2 ? 1 : 2).attr("opacity", s === 3 ? 0.5 : 1);
      t(a.totLab).attr("opacity", s === 1 || s === 3 ? 1 : 0);
      t(a.focoArea).attr("opacity", s === 3 ? 0.85 : 0);
      t(a.focoLine).attr("opacity", s === 3 ? 1 : 0);
      t(a.gFocoLab).attr("opacity", s === 3 ? 1 : 0);
    }
    render();
    return { render, update };
  }

  // =========================================================
  // INTERLUDIO · SLOPE
  // =========================================================
  function slopeChart(el, data) {
    const main = ["Fiscalía (FGN)", "ICBF", "Medicina Legal", "Fiscalía – CTI", "Policía Nacional"];
    const rows = data.entidades.filter((d) => main.includes(d.ent));
    const others = data.entidades.filter((d) => !main.includes(d.ent));
    rows.push({
      ent: `Otras ${others.length} entidades`,
      mes_pre: d3.sum(others, (d) => d.mes_pre),
      mes_post: d3.sum(others, (d) => d.mes_post),
    });
    const color = (e) => (e === "Fiscalía (FGN)" ? C.fgn : e === "ICBF" ? C.icbf : C.resto);
    const down = ["Medicina Legal", "Fiscalía – CTI"];
    let step = 0, api = {};

    function render() {
      el.innerHTML = "";
      const { W, H } = sizeOf(el);
      const narrow = W < 640;
      const m = { t: narrow ? 92 : 86, r: narrow ? 92 : 210, b: 40, l: narrow ? 112 : 200 };
      const iw = W - m.l - m.r, ih = H - m.t - m.b;
      d3.select(el).append("div").attr("class", "fig-title")
        .html(`<b>Registros al mes por entidad</b> · promedio antes y después del 29 abr 2026`);
      const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`)
        .attr("role", "img").attr("aria-label", "Comparación de registros mensuales por entidad antes y después de la Alerta Rosa");
      const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
      const y = d3.scaleLinear().domain([0, 560]).range([ih, 0]);
      const x0 = 0, x1 = iw;

      g.append("g").attr("class", "grid").call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(""));
      [[x0, "Ene 2024 – abr 2026"], [x1, "29 abr – sep 2026"]].forEach(([xx, t]) => {
        g.append("line").attr("x1", xx).attr("x2", xx).attr("y1", -6).attr("y2", ih).attr("stroke", C.axis);
        g.append("text").attr("class", "label-2").attr("x", xx).attr("y", -18).attr("text-anchor", "middle").text(t);
      });

      const lines = g.append("g").selectAll("g").data(rows).join("g").attr("class", "sl");
      lines.append("line").attr("x1", x0).attr("x2", x1)
        .attr("y1", (d) => y(d.mes_pre)).attr("y2", (d) => y(d.mes_post))
        .attr("stroke", (d) => color(d.ent)).attr("stroke-width", 2.5).attr("stroke-linecap", "round");
      lines.append("circle").attr("cx", x0).attr("cy", (d) => y(d.mes_pre)).attr("r", 5).attr("fill", (d) => color(d.ent))
        .attr("stroke", C.surface).attr("stroke-width", 2);
      lines.append("circle").attr("cx", x1).attr("cy", (d) => y(d.mes_post)).attr("r", 5).attr("fill", (d) => color(d.ent))
        .attr("stroke", C.surface).attr("stroke-width", 2);
      lines.append("line").attr("x1", x0).attr("x2", x1)
        .attr("y1", (d) => y(d.mes_pre)).attr("y2", (d) => y(d.mes_post))
        .attr("stroke", "transparent").attr("stroke-width", 22)
        .on("pointermove", (ev, d) => {
          const v = (d.mes_post / d.mes_pre - 1) * 100;
          showTip(`<div class="tt-title">${d.ent}</div>` + row(color(d.ent), "Antes", `${fInt(d.mes_pre)} / mes`) +
            row(color(d.ent), "Después", `${fInt(d.mes_post)} / mes`) + row(C.ink3, "Variación", fmt["pct+"](v)), ev);
        })
        .on("pointerleave", hideTip);

      const short = (e) => (narrow ? e.replace("Fiscalía (FGN)", "FGN").replace("Fiscalía – CTI", "CTI").replace("Policía Nacional", "Policía").replace("Medicina Legal", "Med. Legal").replace(/Otras (\d+) entidades/, "Otras $1") : e);
      const L = dodge(rows.map((d) => ({ d, y: y(d.mes_pre) })), 17, 0, ih);
      const R = dodge(rows.map((d) => ({ d, y: y(d.mes_post) })), 17, 0, ih);
      const gl = g.append("g");
      gl.selectAll("text.l").data(L).join("text").attr("class", "label sl-lab").attr("x", x0 - 12).attr("y", (d) => d.y + 4)
        .attr("text-anchor", "end").text((d) => `${short(d.d.ent)}  ${fInt(d.d.mes_pre)}`);
      gl.selectAll("text.r").data(R).join("text").attr("class", "label sl-lab").attr("x", x1 + 12).attr("y", (d) => d.y + 4)
        .text((d) => {
          const v = (d.d.mes_post / d.d.mes_pre - 1) * 100;
          const mult = d.d.mes_post / d.d.mes_pre;
          return `${fInt(d.d.mes_post)}  ${mult >= 3 ? "×" + fInt(mult) : fmt["pct+"](v)}${narrow ? "" : "  " + short(d.d.ent)}`;
        });
      api = { lines, gl };
      update(step, true);
    }

    function update(s, instant) {
      step = s;
      const t = (sel) => (instant ? sel : sel.transition().duration(DUR));
      const on = (e) => (s === 0 ? ["Fiscalía (FGN)", "ICBF"].includes(e) : down.includes(e) || ["Fiscalía (FGN)", "ICBF"].includes(e));
      t(api.lines).attr("opacity", (d) => (on(d.ent) ? 1 : 0.3));
      api.lines.select("line").transition().duration(instant ? 0 : DUR)
        .attr("stroke", (d) => (s === 1 && down.includes(d.ent) ? C.ink : color(d.ent)));
      api.lines.selectAll("circle").transition().duration(instant ? 0 : DUR)
        .attr("fill", (d) => (s === 1 && down.includes(d.ent) ? C.ink : color(d.ent)));
      t(api.gl.selectAll("text")).attr("opacity", (d) => (on(d.d.ent) ? 1 : 0.45));
    }
    render();
    return { render, update };
  }

  // =========================================================
  // 2 · BEESWARM (ilustrativo)
  // =========================================================
  function swarmChart(el, data) {
    const N = 220;
    const rnd = mulberry32(7);
    const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    const nodes = d3.range(N).map((i) => {
      const promise = 0.4 + rnd() * 2.5;
      const r = rnd();
      let real;
      if (r < 0.14) real = 1 + rnd() * 2;
      else if (r < 0.44) real = Math.max(4, 12 * Math.exp(gauss() * 0.28));
      else if (r < 0.74) real = Math.max(8, 24 * Math.exp(gauss() * 0.18));
      else real = Math.min(84, 56 + Math.abs(gauss()) * 12);
      return { i, promise, real };
    });
    let step = 0, api = {}, sim;

    function render() {
      el.innerHTML = "";
      if (sim) sim.stop();
      const { W, H } = sizeOf(el);
      const m = { t: 80, r: 34, b: 56, l: 34 };
      const iw = W - m.l - m.r, ih = H - m.t - m.b;
      const rad = Math.max(3.5, Math.min(6, iw / 150));
      const title = d3.select(el).append("div").attr("class", "fig-title");
      const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`)
        .attr("role", "img").attr("aria-label", "Distribución ilustrativa de horas entre el reporte y la activación de la alerta");
      const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
      const x = d3.scalePow().exponent(0.5).domain([0, 84]).range([0, iw]);
      const cy = ih / 2;

      const axisG = g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`)
        .call(d3.axisBottom(x).tickValues([0, 1, 3, 6, 12, 24, 48, 72]).tickFormat((d) => `${d} h`).tickSizeOuter(0));
      axisG.append("text").attr("x", iw).attr("y", 38).attr("text-anchor", "end").attr("fill", C.ink2)
        .text("Horas entre el reporte y la activación");

      const late = g.append("rect").attr("x", x(3)).attr("width", iw - x(3)).attr("y", 0).attr("height", ih)
        .attr("fill", C.critical).attr("opacity", 0);
      const limit = g.append("g");
      limit.append("line").attr("x1", x(3)).attr("x2", x(3)).attr("y1", -10).attr("y2", ih).attr("stroke", C.critical).attr("stroke-width", 2);
      limit.append("text").attr("class", "anno").attr("x", x(3) + 8).attr("y", 2).attr("fill", C.critical).text("Límite del protocolo · 3 h");

      const marks = g.append("g").attr("opacity", 0);
      [[12, "≈12 h"], [24, "≈24 h"], [58, "56 h +"]].forEach(([h, t]) => {
        marks.append("text").attr("class", "label-2").attr("x", x(h)).attr("y", 20).attr("text-anchor", "middle").text(t);
      });

      const block = g.append("g").attr("opacity", 0);
      block.append("text").attr("class", "anno").attr("x", iw / 2).attr("y", 18).attr("text-anchor", "middle")
        .attr("font-size", 15).text("Hora registrada en el dato abierto");
      block.append("text").attr("x", iw / 2).attr("y", ih - 6).attr("text-anchor", "middle").attr("fill", C.rosa)
        .attr("font-size", Math.min(56, iw / 9)).attr("font-weight", 800).text("00:00");
      block.append("text").attr("class", "label-2").attr("x", iw / 2).attr("y", ih + 30).attr("text-anchor", "middle")
        .text(`${fInt(data.anomalias.hora_cero)} de ${fInt(data.anomalias.hora_cero)} registros con fecha válida · 100 %`);

      const cols = Math.ceil(Math.sqrt(N * 2.2));
      const gap = rad * 2 + 2;
      nodes.forEach((d, i) => {
        d.gx = iw / 2 + ((i % cols) - cols / 2) * gap;
        d.gy = cy - 10 + (Math.floor(i / cols) - N / cols / 2) * gap;
        if (d.x == null) { d.x = x(d.promise); d.y = cy + (rnd() - 0.5) * 40; }
      });

      const dots = g.append("g").selectAll("circle").data(nodes).join("circle")
        .attr("r", rad).attr("fill", C.rosa).attr("stroke", C.surface).attr("stroke-width", 1.5)
        .on("pointermove", (ev, d) => {
          if (step === 2) showTip(`<div class="tt-title">Registro sin hora</div>La fecha se publica a las 00:00`, ev);
          else {
            const h = step === 0 ? d.promise : d.real;
            showTip(`<div class="tt-title">Caso hipotético #${d.i + 1}</div>${row(C.rosa, "Activación", `${f1(h)} h`)}` +
              `<div style="margin-top:4px;color:${C.ink2}">${h <= 3 ? "Dentro del límite" : `${f1(h - 3)} h por fuera del límite`}</div>`, ev);
          }
        })
        .on("pointerleave", hideTip);

      sim = d3.forceSimulation(nodes)
        .force("x", d3.forceX().strength(0.18))
        .force("y", d3.forceY(cy).strength(0.05))
        .force("c", d3.forceCollide(rad + 0.8))
        .on("tick", () => dots.attr("cx", (d) => d.x).attr("cy", (d) => d.y));

      api = { x, title, axisG, late, limit, marks, block, dots, cy };
      update(step, true);
    }

    function update(s, instant) {
      step = s;
      const t = (sel) => (instant ? sel : sel.transition().duration(DUR));
      const a = api;
      a.title.html(s === 2
        ? `<b>Hora del hecho en el registro público</b> <span class="badge dato">Dato observado</span>`
        : `<b>Horas hasta la activación de la alerta</b> <span class="badge ilus">${s === 0 ? "Promesa del protocolo" : "Escenario ilustrativo"}</span>`);
      t(a.axisG).attr("opacity", s === 2 ? 0 : 1);
      t(a.limit).attr("opacity", s === 2 ? 0 : 1);
      t(a.late).attr("opacity", s === 1 ? 0.06 : 0);
      t(a.marks).attr("opacity", s === 1 ? 1 : 0);
      t(a.block).attr("opacity", s === 2 ? 1 : 0);
      if (s === 2) {
        sim.force("x", d3.forceX((d) => d.gx).strength(0.25)).force("y", d3.forceY((d) => d.gy).strength(0.25));
      } else {
        sim.force("x", d3.forceX((d) => a.x(s === 0 ? d.promise : d.real)).strength(0.2)).force("y", d3.forceY(a.cy).strength(0.05));
      }
      if (reduceMotion || instant) { sim.alpha(1); for (let i = 0; i < 220; i++) sim.tick(); a.dots.attr("cx", (d) => d.x).attr("cy", (d) => d.y); sim.alpha(0.05).restart(); }
      else sim.alpha(0.9).restart();
    }
    render();
    return { render, update };
  }

  // =========================================================
  // 3 · HEATMAP DE CALIDAD
  // =========================================================
  function heatChart(el, data) {
    const H = data.heatmap;
    const filas = H.filas, cols = H.columnas;
    const steps = [
      ["Hora del hecho", "Localidad / comuna fuera de Bogotá", "UPZ / barrio / cuadrante"],
      ["Clasificación del hecho"],
      ["Escolaridad: «Sin información»", "Escolaridad: «Sin escolaridad»"],
    ];
    const nByCol = {};
    H.celdas.filter((c) => c.campo === "Hora del hecho").forEach((c) => (nByCol[c.entidad] = c.n));
    let step = 0, api = {};
    const color = d3.scaleLinear().domain([0, 50, 100]).range(["#f8eef2", "#e38fb2", "#9e1249"]).interpolate(d3.interpolateRgb).clamp(true);

    function render() {
      el.innerHTML = "";
      const { W, H: Hh } = sizeOf(el);
      const narrow = W < 640;
      const m = { t: narrow ? 92 : 108, r: narrow ? 8 : 18, b: 58, l: narrow ? 112 : 250 };
      const iw = W - m.l - m.r, ih = Hh - m.t - m.b;
      d3.select(el).append("div").attr("class", "fig-title")
        .html(`<b>% de registros sin dato útil</b> · por campo y entidad, desde el 29 abr 2026`);
      const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${Hh}`)
        .attr("role", "img").attr("aria-label", "Mapa de calor del porcentaje de registros sin información por campo y entidad");
      const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
      const x = d3.scaleBand().domain(cols).range([0, iw]).paddingInner(0.06);
      const y = d3.scaleBand().domain(filas).range([0, ih]).paddingInner(0.08);

      const shortCol = (c) => (narrow ? c.replace("Fiscalía (FGN)", "FGN").replace("Medicina Legal", "ML").replace("Fiscalía – CTI", "CTI").replace("Policía Nacional", "Pol.") : c);
      const colG = g.append("g");
      cols.forEach((c) => {
        const words = shortCol(c).split(" ");
        const lines = words.length > 1 && !narrow ? [words.slice(0, Math.ceil(words.length / 2)).join(" "), words.slice(Math.ceil(words.length / 2)).join(" ")] : [shortCol(c)];
        const t = colG.append("text").attr("class", "label").attr("text-anchor", "middle")
          .attr("x", x(c) + x.bandwidth() / 2).attr("y", -40 + (lines.length === 1 ? 14 : 0)).attr("font-size", narrow ? 11 : 13);
        lines.forEach((l, i) => t.append("tspan").attr("x", x(c) + x.bandwidth() / 2).attr("dy", i ? "1.15em" : 0).text(l));
        if (!narrow) colG.append("text").attr("class", "label-2").attr("text-anchor", "middle").attr("x", x(c) + x.bandwidth() / 2).attr("y", -6)
          .attr("font-size", 11).text(`n = ${fInt(nByCol[c] || 0)}`);
      });
      const shortRow = (r) => (narrow ? r.replace("Hora del hecho", "Hora").replace("Localidad / comuna fuera de Bogotá", "Loc. (fuera)").replace("Localidad en Bogotá", "Loc. (Bogotá)").replace("UPZ / barrio / cuadrante", "UPZ / cuadrante").replace("Escolaridad: «Sin información»", "Escol. sin info").replace("Escolaridad: «Sin escolaridad»", "Sin escolaridad").replace("Clasificación del hecho", "Clasificación").replace("Identidad de género", "Ident. género").replace("Pertenencia grupal", "Pert. grupal").replace("Zona urbana / rural", "Zona").replace("País de nacimiento", "País nac.") : r);
      const rowG = g.append("g").selectAll("text").data(filas).join("text").attr("class", "label")
        .attr("x", -12).attr("y", (d) => y(d) + y.bandwidth() / 2 + 4).attr("text-anchor", "end")
        .attr("font-size", narrow ? 11 : 13).text(shortRow);

      const cells = g.append("g").selectAll("g").data(H.celdas).join("g")
        .attr("transform", (d) => `translate(${x(d.entidad)},${y(d.campo)})`);
      cells.append("rect").attr("width", x.bandwidth()).attr("height", y.bandwidth()).attr("rx", 4)
        .attr("fill", (d) => (d.pct == null ? C.surface2 : color(d.pct)));
      cells.append("text").attr("x", x.bandwidth() / 2).attr("y", y.bandwidth() / 2 + 4).attr("text-anchor", "middle")
        .attr("font-size", narrow ? 10 : 12).attr("font-variant-numeric", "tabular-nums")
        .attr("fill", (d) => (d.pct != null && d.pct >= 65 ? "#fff" : C.ink2))
        .text((d) => (d.pct == null ? "–" : d.pct >= 99.95 ? "100" : fInt(d.pct)));
      cells.on("pointermove", (ev, d) => {
        showTip(`<div class="tt-title">${d.campo}</div>${d.entidad}<br>` + row(color(d.pct ?? 0), "Sin dato útil", d.pct == null ? "sin casos" : `${f1(d.pct)} %`) +
          row(C.ink3, "Registros", fInt(d.n)) + (d.nota ? `<div style="margin-top:4px;color:${C.ink2}">${d.nota}</div>` : ""), ev);
      }).on("pointerleave", hideTip);

      // leyenda
      const lg = g.append("g").attr("transform", `translate(0,${ih + 22})`);
      const lw = Math.min(220, iw * 0.6);
      const gid = "heat-grad";
      const grad = svg.append("defs").append("linearGradient").attr("id", gid);
      [0, 50, 100].forEach((v) => grad.append("stop").attr("offset", `${v}%`).attr("stop-color", color(v)));
      lg.append("rect").attr("width", lw).attr("height", 8).attr("rx", 4).attr("fill", `url(#${gid})`);
      lg.append("text").attr("class", "label-2").attr("y", 24).text("0 %");
      lg.append("text").attr("class", "label-2").attr("x", lw).attr("y", 24).attr("text-anchor", "end").text("100 % sin dato");

      api = { cells, rowG };
      update(step, true);
    }
    function update(s, instant) {
      step = s;
      const on = steps[s] || [];
      const t = (sel) => (instant ? sel : sel.transition().duration(DUR * 0.6));
      t(api.cells).attr("opacity", (d) => (on.includes(d.campo) ? 1 : 0.22));
      t(api.rowG).attr("opacity", (d) => (on.includes(d) ? 1 : 0.4)).attr("font-weight", (d) => (on.includes(d) ? 650 : 400));
    }
    render();
    return { render, update };
  }

  // =========================================================
  // 4 · SANKEY
  // =========================================================
  function sankeyChart(el, data) {
    const small = new Set(data.entidades.filter((d) => d.post < 10).map((d) => d.ent));
    const estadoName = { "Desaparecido": "Sigue desaparecido", "Aparecio vivo": "Apareció con vida", "Aparecio muerto": "Apareció sin vida" };
    const links0 = [];
    const map = new Map();
    data.sankey.forEach((l) => {
      let s = l.source, t = l.target;
      if (small.has(s)) s = "Otras entidades";
      if (small.has(t)) { t = "Otras entidades"; s = "Otros sistemas"; }
      s = estadoName[s] || s; t = estadoName[t] || t;
      const k = s + "→" + t;
      map.set(k, (map.get(k) || 0) + l.value);
    });
    map.forEach((v, k) => { const [s, t] = k.split("→"); links0.push({ source: s, target: t, value: v }); });
    const names = Array.from(new Set(links0.flatMap((l) => [l.source, l.target])));
    const entColor = (n) => (n === "Fiscalía (FGN)" ? C.fgn : n === "ICBF" ? C.icbf : null);
    let step = 0, api = {};

    function render() {
      el.innerHTML = "";
      const { W, H } = sizeOf(el);
      const narrow = W < 640;
      const m = { t: 60, r: narrow ? 118 : 190, b: 22, l: narrow ? 8 : 12 };
      const iw = W - m.l - m.r, ih = H - m.t - m.b;
      d3.select(el).append("div").attr("class", "fig-title")
        .html(`<b>Sistema → entidad registradora → estado del caso</b> · registros desde el 29 abr 2026`);
      const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`)
        .attr("role", "img").attr("aria-label", "Diagrama de flujo de registros desde los sistemas de información hasta el estado del caso");
      const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
      const sk = d3.sankey().nodeId((d) => d.name).nodeWidth(12).nodePadding(narrow ? 10 : 14)
        .nodeSort(null).extent([[0, 0], [iw, ih]]);
      const graph = sk({ nodes: names.map((n) => ({ name: n })), links: links0.map((l) => ({ ...l })) });

      const linkColor = (l) => entColor(l.source.name) || entColor(l.target.name) || C.resto;
      const links = g.append("g").attr("fill", "none").selectAll("path").data(graph.links).join("path")
        .attr("d", d3.sankeyLinkHorizontal()).attr("stroke", linkColor)
        .attr("stroke-width", (d) => Math.max(1, d.width)).attr("stroke-opacity", 0.45)
        .on("pointermove", (ev, d) => showTip(`<div class="tt-title">${d.source.name} → ${d.target.name}</div>` +
          row(linkColor(d), "Registros", fInt(d.value)) + row(C.ink3, "Del origen", `${f1((d.value / d.source.value) * 100)} %`), ev))
        .on("pointerleave", hideTip);

      const nodes = g.append("g").selectAll("g").data(graph.nodes).join("g");
      nodes.append("rect").attr("x", (d) => d.x0).attr("y", (d) => d.y0).attr("height", (d) => Math.max(1, d.y1 - d.y0))
        .attr("width", (d) => d.x1 - d.x0).attr("rx", 3)
        .attr("fill", (d) => entColor(d.name) || (d.name === "Sigue desaparecido" ? C.rosa : d.depth === 2 ? C.ink2 : C.axis));
      nodes.append("text").attr("class", "label")
        .attr("x", (d) => (d.depth === 2 ? d.x1 + 8 : d.x1 + 6))
        .attr("y", (d) => (d.y0 + d.y1) / 2 + 4)
        .attr("font-size", narrow ? 10.5 : 12.5)
        .attr("display", (d) => (d.y1 - d.y0 < 7 && d.depth === 1 ? "none" : null))
        .text((d) => {
          let n = d.name;
          if (narrow) n = n.replace("Sigue desaparecido", "Desaparecido").replace("Apareció con vida", "Con vida").replace("Apareció sin vida", "Sin vida").replace("Fiscalía (FGN)", "FGN").replace("Fiscalía – ", "").replace("Centro de Identificación Humana", "CIH").replace("Policía Nacional", "Policía").replace("Búsqueda humanitaria", "Búsqueda").replace("Medicina Legal", "M. Legal");
          return d.depth === 2 ? `${n} · ${fInt(d.value)}` : n;
        });
      nodes.on("pointermove", (ev, d) => showTip(`<div class="tt-title">${d.name}</div>` + row(C.ink3, "Registros", fInt(d.value)), ev))
        .on("pointerleave", hideTip);

      // anotación ICBF
      const icbf = graph.nodes.find((n) => n.name === "ICBF");
      const pct = data.desaparecido_por_entidad.find((d) => d.ent === "ICBF").pct;
      const annoI = g.append("g").attr("opacity", 0);
      const lk = graph.links.find((l) => l.source.name === "ICBF" && l.target.name === "Sigue desaparecido");
      if (icbf && lk) {
        annoI.append("text").attr("class", "anno").attr("x", lk.target.x0 - 10).attr("y", lk.y1 + 6).attr("text-anchor", "end")
          .attr("font-size", narrow ? 13 : 17).attr("fill", "#fff").text(`${f1(pct)} % sigue «desaparecido»`);
      }

      // arcos de posibles duplicados entre entidades
      const annoD = g.append("g").attr("opacity", 0);
      const ents = ["Fiscalía (FGN)", "ICBF", "Medicina Legal", "Policía Nacional"].map((n) => graph.nodes.find((d) => d.name === n)).filter(Boolean);
      const cx = ents[0] ? ents[0].x0 - 4 : 0;
      for (let i = 0; i < ents.length; i++) {
        for (let j = i + 1; j < ents.length; j++) {
          const a = ents[i], b = ents[j];
          const ya = (a.y0 + a.y1) / 2, yb = (b.y0 + b.y1) / 2;
          const bend = Math.min(160, 30 + Math.abs(yb - ya) * 0.45);
          annoD.append("path").attr("d", `M${cx},${ya} C${cx - bend},${ya} ${cx - bend},${yb} ${cx},${yb}`)
            .attr("fill", "none").attr("stroke", C.rosa).attr("stroke-width", 1.5).attr("opacity", 0.8);
        }
      }
      const boxX = narrow ? 6 : Math.max(6, cx - 300);
      const bx = annoD.append("g").attr("transform", `translate(${boxX},8)`);
      bx.append("rect").attr("width", narrow ? 190 : 250).attr("height", 58).attr("rx", 10).attr("fill", C.surface2).attr("stroke", C.rosa);
      bx.append("text").attr("class", "anno").attr("x", 14).attr("y", 24).attr("fill", C.rosa)
        .text(`${fInt(data.anomalias.dup_grupos)} posibles duplicados`);
      bx.append("text").attr("class", "label-2").attr("x", 14).attr("y", 44)
        .text(`${fInt(data.anomalias.dup_registros)} registros · entidades distintas`);

      api = { links, nodes, annoI, annoD };
      update(step, true);
    }
    function update(s, instant) {
      step = s;
      const t = (sel) => (instant ? sel : sel.transition().duration(DUR * 0.7));
      t(api.links).attr("stroke-opacity", (d) => {
        if (s === 1) return d.source.name === "ICBF" || d.target.name === "ICBF" ? 0.75 : 0.08;
        if (s === 2) return 0.12;
        return 0.45;
      });
      t(api.nodes).attr("opacity", (d) => (s === 1 ? (["ICBF", "Protección · SIM", "Sigue desaparecido", "Apareció con vida", "Apareció sin vida"].includes(d.name) ? 1 : 0.35) : 1));
      t(api.annoI).attr("opacity", s === 1 ? 1 : 0);
      t(api.annoD).attr("opacity", s === 2 ? 1 : 0);
    }
    render();
    return { render, update };
  }

  // =========================================================
  // 5 · SIMULADOR
  // =========================================================
  function simulator(data) {
    const stage = document.getElementById("sim-stage");
    const state = { geo: "muni", time: false, link: false };
    const AREA = { muni: 380, loc: 380 / 19, upz: 380 / 112 };
    let api = {};

    function build() {
      stage.innerHTML = "";
      const { W } = sizeOf(stage);
      const H = Math.max(380, stage.getBoundingClientRect().height || 560);
      const svg = d3.select(stage).append("svg").attr("viewBox", `0 0 ${W} ${H}`)
        .attr("role", "img").attr("aria-label", "Ciudad esquemática que muestra cómo se reduce el área de búsqueda");
      const rnd = mulberry32(42);
      const cx = W / 2, cy = H / 2 + 34;
      const R = Math.min(W * 0.62, H * 0.36);
      const inBlob = (px, py) => {
        const dx = (px - cx) / 0.62, dy = py - cy;
        const th = Math.atan2(dy, dx), r = Math.hypot(dx, dy);
        return r < R * (1 + 0.14 * Math.sin(3 * th + 1) + 0.08 * Math.cos(5 * th + 0.4));
      };
      const s = Math.max(5, Math.min(8, W / 110));
      const hw = Math.sqrt(3) * s, hh = 1.5 * s;
      const pts = [];
      for (let yy = cy - R * 1.3, r = 0; yy < cy + R * 1.3; yy += hh, r++) {
        for (let xx = cx - R; xx < cx + R; xx += hw) {
          const px = xx + (r % 2 ? hw / 2 : 0);
          if (inBlob(px, yy)) pts.push({ x: px, y: yy });
        }
      }
      // 19 localidades (Lloyd) y UPZ dentro de cada una
      const lloyd = (P, k, iters, seed) => {
        const rr = mulberry32(seed);
        let S = d3.range(k).map(() => P[Math.floor(rr() * P.length)]).map((p) => ({ ...p }));
        for (let it = 0; it < iters; it++) {
          const del = d3.Delaunay.from(S, (d) => d.x, (d) => d.y);
          const acc = S.map(() => ({ x: 0, y: 0, n: 0 }));
          P.forEach((p) => { const i = del.find(p.x, p.y); acc[i].x += p.x; acc[i].y += p.y; acc[i].n++; });
          S = acc.map((a, i) => (a.n ? { x: a.x / a.n, y: a.y / a.n } : S[i]));
        }
        const del = d3.Delaunay.from(S, (d) => d.x, (d) => d.y);
        return { S, del };
      };
      const L = lloyd(pts, 19, 6, 3);
      pts.forEach((p) => (p.loc = L.del.find(p.x, p.y)));
      const pin = { x: cx - R * 0.12, y: cy + R * 0.08 };
      const pinLoc = L.del.find(pin.x, pin.y);
      const locPts = pts.filter((p) => p.loc === pinLoc);
      const U = lloyd(locPts, 6, 6, 9);
      locPts.forEach((p) => (p.upz = U.del.find(p.x, p.y)));
      const pinUpz = U.del.find(pin.x, pin.y);

      const hex = (r) => d3.range(6).map((i) => {
        const a = (Math.PI / 3) * i + Math.PI / 6;
        return [r * Math.cos(a), r * Math.sin(a)];
      });
      const hexPath = "M" + hex(s - 0.8).join("L") + "Z";
      const cells = svg.append("g").selectAll("path").data(pts).join("path")
        .attr("d", hexPath).attr("transform", (d) => `translate(${d.x},${d.y})`)
        .attr("fill", (d) => (d.loc % 2 ? "#ebe8e3" : "#e2ded7"));

      // línea de tiempo 24 h
      const tl = svg.append("g").attr("transform", `translate(24,24)`);
      const tw = Math.min(360, W - 48);
      tl.append("text").attr("class", "label-2").attr("y", 0).text("Ventana temporal de búsqueda");
      tl.append("rect").attr("y", 10).attr("width", tw).attr("height", 10).attr("rx", 5).attr("fill", C.surface2);
      const tbar = tl.append("rect").attr("y", 10).attr("height", 10).attr("rx", 5).attr("fill", C.rosa).attr("width", tw);
      tl.append("text").attr("class", "label-2").attr("y", 38).text("0 h");
      tl.append("text").attr("class", "label-2").attr("x", tw).attr("y", 38).attr("text-anchor", "end").text("24 h");

      // pines: tres entidades, el mismo caso
      const off = [
        { e: "Fiscalía (FGN)", c: C.fgn, dx: -R * 0.42, dy: -R * 0.35 },
        { e: "ICBF", c: C.icbf, dx: R * 0.3, dy: R * 0.42 },
        { e: "Policía", c: C.ink, dx: 0, dy: 0 },
      ];
      const pins = svg.append("g").selectAll("g").data(off).join("g");
      pins.append("circle").attr("r", 16).attr("fill", (d) => d.c).attr("opacity", 0.18);
      pins.append("circle").attr("r", 7).attr("fill", (d) => d.c).attr("stroke", C.surface).attr("stroke-width", 2);
      pins.append("text").attr("class", "label").attr("x", 14).attr("y", 4).attr("font-size", 12).text((d) => d.e);
      const merged = svg.append("text").attr("class", "anno").attr("x", pin.x + 16).attr("y", pin.y + 26)
        .attr("fill", C.rosa).attr("opacity", 0).text("1 caso único");

      api = { svg, cells, pinLoc, pinUpz, tbar, tw, pins, pin, off, merged };
      update(true);
    }

    function update(instant) {
      const a = api;
      const t = (sel) => (instant || reduceMotion ? sel : sel.transition().duration(600));
      t(a.cells).attr("fill", (d) => {
        const base = d.loc % 2 ? "#ebe8e3" : "#e2ded7";
        if (state.geo === "muni") return d3.interpolateRgb(base, C.rosa)(0.55);
        if (state.geo === "loc") return d.loc === a.pinLoc ? C.rosa : base;
        return d.loc === a.pinLoc && d.upz === a.pinUpz ? C.rosa : d.loc === a.pinLoc ? "#f3c9da" : base;
      });
      t(a.tbar).attr("width", a.tw * (state.time ? 3 / 24 : 1));
      t(a.pins).attr("transform", (d) => (state.link ? `translate(${a.pin.x},${a.pin.y})` : `translate(${a.pin.x + d.dx},${a.pin.y + d.dy})`))
        .attr("opacity", (d, i) => (state.link && i < 2 ? 0 : 1));
      t(a.merged).attr("opacity", state.link ? 1 : 0);

      const area = AREA[state.geo], hrs = state.time ? 3 : 24;
      const idx = (area * hrs) / (380 * 24) * 100;
      document.getElementById("k-area").textContent = `${area >= 10 ? fInt(area) : f1(area)} km²`;
      document.getElementById("k-time").textContent = `${hrs} h`;
      document.getElementById("k-idx").textContent = idx >= 10 ? fInt(idx) : idx >= 1 ? f1(idx) : loc.format(",.2f")(idx);

      const D = data.anomalias;
      document.getElementById("hash-demo").innerHTML = state.link
        ? `huella = SHA-256(sal‖fecha‖DANE‖sexo‖edad)<br>FGN&nbsp;&nbsp;→ <b>7f3a…c21e</b><br>ICBF → <b>7f3a…c21e</b><br>Policía → <b>7f3a…c21e</b> ⇒ mismo caso<br>${fInt(D.dup_registros)} registros → ${fInt(D.dup_grupos)} casos únicos`
        : `FGN&nbsp;&nbsp;→ caso 2026-FGN-48213<br>ICBF → SIM-11-09382<br>Policía → SIEDCO-77310<br>Tres registros, ninguna llave común`;
    }

    document.querySelectorAll("[data-geo]").forEach((b) => b.addEventListener("click", () => {
      state.geo = b.dataset.geo;
      document.querySelectorAll("[data-geo]").forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
      update();
    }));
    document.getElementById("sw-time").addEventListener("change", (e) => { state.time = e.target.checked; update(); });
    document.getElementById("sw-link").addEventListener("change", (e) => { state.link = e.target.checked; update(); });
    build();
    return { render: build };
  }

  // =========================================================
  // HERO
  // =========================================================
  function hero(data) {
    const cv = document.getElementById("hero-canvas");
    const ctx = cv.getContext("2d");
    const rnd = mulberry32(11);
    const nFoco = data.kpi.foco_post_n, nRest = Math.min(2200, data.kpi.post_n - nFoco);
    let W, H, dots, raf, visible = true;
    function size() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      dots = d3.range(nRest + nFoco).map((i) => ({
        x: rnd() * W, y: rnd() * H, r: i < nRest ? 1.1 : 1.9, foco: i >= nRest,
        vx: (rnd() - 0.5) * 0.12, vy: (rnd() - 0.5) * 0.12, ph: rnd() * Math.PI * 2,
      }));
    }
    function draw(tm) {
      ctx.clearRect(0, 0, W, H);
      for (const d of dots) {
        if (!reduceMotion) {
          d.x += d.vx; d.y += d.vy;
          if (d.x < 0) d.x += W; if (d.x > W) d.x -= W; if (d.y < 0) d.y += H; if (d.y > H) d.y -= H;
        }
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        if (d.foco) { ctx.fillStyle = C.rosa; ctx.globalAlpha = 0.45 + 0.4 * Math.sin((tm || 0) / 900 + d.ph); }
        else { ctx.fillStyle = "#9a978f"; ctx.globalAlpha = 0.35; }
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (!reduceMotion && visible) raf = requestAnimationFrame(draw);
    }
    size(); draw(0);
    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !reduceMotion) { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }
    }).observe(cv);
    window.addEventListener("resize", () => { size(); if (reduceMotion) draw(0); });
  }

  // =========================================================
  // TABLAS
  // =========================================================
  function tables(data) {
    const t1 = document.getElementById("tbl-mensual");
    t1.innerHTML = `<table><thead><tr><th>Mes</th><th>Total</th><th>Fiscalía (FGN)</th><th>ICBF</th><th>Demás</th><th>Grupo foco</th></tr></thead><tbody>${
      data.mensual.map((d) => {
        const [y, m] = d.mes.split("-").map(Number);
        return `<tr><td>${monthFmt(new Date(y, m - 1, 1))}</td><td>${fInt(d.total)}</td><td>${fInt(d.fgn)}</td><td>${fInt(d.icbf)}</td><td>${fInt(d.resto)}</td><td>${fInt(d.foco)}</td></tr>`;
      }).join("")}</tbody></table>`;
    const t2 = document.getElementById("tbl-ent");
    t2.innerHTML = `<table><thead><tr><th>Entidad</th><th>Al mes antes</th><th>Al mes después</th><th>Registros antes</th><th>Registros después</th></tr></thead><tbody>${
      data.entidades.map((d) => `<tr><td>${d.ent}</td><td>${f1(d.mes_pre)}</td><td>${f1(d.mes_post)}</td><td>${fInt(d.pre)}</td><td>${fInt(d.post)}</td></tr>`).join("")}</tbody></table>`;
  }

  // =========================================================
  // VERIFICACIÓN · niñas y adolescentes por mes, 2025 vs 2026
  // =========================================================
  function verifChart(el, data) {
    const rows = data.verificacion.ninas_mes;
    const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
    const series = [2025, 2026].map((a) => ({ anio: a, vals: rows.filter((d) => d.anio === a) }));
    const color = { 2025: C.ink3, 2026: C.rosa };
    function render() {
      el.innerHTML = "";
      const { W, H } = sizeOf(el);
      const narrow = W < 520;
      const m = { t: 64, r: narrow ? 56 : 70, b: 36, l: 46 };
      const iw = W - m.l - m.r, ih = H - m.t - m.b;
      d3.select(el).append("div").attr("class", "fig-title")
        .html(`<b>Niñas y adolescentes registradas por mes</b> · 2025 frente a 2026`);
      const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`)
        .attr("role", "img").attr("aria-label", "Registros mensuales de niñas y adolescentes desaparecidas en 2025 y 2026");
      const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
      const maxMes = d3.max(rows, (d) => d.mes);
      const x = d3.scalePoint().domain(d3.range(1, maxMes + 1)).range([0, iw]).padding(0.3);
      const y = d3.scaleLinear().domain([0, d3.max(rows, (d) => d.n) * 1.1]).nice().range([ih, 0]);
      g.append("g").attr("class", "grid").call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(""));
      g.append("g").attr("class", "axis").call(d3.axisLeft(y).ticks(5).tickFormat(fInt).tickSize(0).tickPadding(8)).call((s) => s.select(".domain").remove());
      g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`).call(d3.axisBottom(x).tickFormat((d) => meses[d - 1]).tickSizeOuter(0));
      // corte Alerta Rosa (entre abril y mayo)
      const xc = (x(4) + x(5)) / 2;
      g.append("rect").attr("x", xc).attr("width", iw - xc).attr("y", 0).attr("height", ih).attr("fill", C.rosa).attr("opacity", 0.05);
      g.append("line").attr("x1", xc).attr("x2", xc).attr("y1", -8).attr("y2", ih).attr("stroke", C.rosa).attr("stroke-width", 1.5);
      g.append("text").attr("class", "label-2").attr("x", xc + 6).attr("y", 4).attr("fill", C.rosa).text("Alerta Rosa (29 abr)");
      const line = d3.line().x((d) => x(d.mes)).y((d) => y(d.n)).curve(d3.curveMonotoneX);
      series.forEach((s) => {
        g.append("path").datum(s.vals).attr("d", line).attr("fill", "none").attr("stroke", color[s.anio]).attr("stroke-width", s.anio === 2026 ? 2.5 : 2);
        g.selectAll(null).data(s.vals).join("circle").attr("cx", (d) => x(d.mes)).attr("cy", (d) => y(d.n)).attr("r", 4)
          .attr("fill", color[s.anio]).attr("stroke", C.surface).attr("stroke-width", 2);
        const last = s.vals[s.vals.length - 1];
        g.append("text").attr("class", "label").attr("x", x(last.mes) + 10).attr("y", y(last.n) + 4).attr("font-weight", 700)
          .attr("fill", s.anio === 2026 ? C.rosa : C.ink2).text(s.anio);
      });
      // hover por mes
      const hover = g.append("line").attr("y1", 0).attr("y2", ih).attr("stroke", C.axis).attr("opacity", 0);
      g.append("rect").attr("width", iw).attr("height", ih).attr("fill", "transparent")
        .on("pointermove", (ev) => {
          const [mx] = d3.pointer(ev);
          const mes = x.domain().reduce((a, b) => (Math.abs(x(b) - mx) < Math.abs(x(a) - mx) ? b : a));
          const a = rows.find((d) => d.anio === 2025 && d.mes === mes), b = rows.find((d) => d.anio === 2026 && d.mes === mes);
          hover.attr("x1", x(mes)).attr("x2", x(mes)).attr("opacity", 1);
          showTip(`<div class="tt-title">${meses[mes - 1]}</div>` + row(C.ink3, "2025", fInt(a ? a.n : 0)) + row(C.rosa, "2026", fInt(b ? b.n : 0)) +
            (a && b ? row(C.surface2, "Variación", fmt["pct+"]((b.n / a.n - 1) * 100)) : ""), ev);
        })
        .on("pointerleave", () => { hover.attr("opacity", 0); hideTip(); });
    }
    render();
    return { render, update() {} };
  }

  // =========================================================
  // PERSONAS · tarjetas por ciclo vital
  // =========================================================
  function ciclosTiles(el, data) {
    const etiquetas = {
      "Primera Infancia": ["Bebés y primera infancia", "0 a 5 años"],
      "Infancia": ["Niñas y niños", "6 a 11 años"],
      "Adolescencia": ["Adolescentes", "12 a 17 años"],
      "Juventud": ["Jóvenes", "18 a 28 años"],
      "Adultez": ["Adultos", "29 a 59 años"],
      "Adulto Mayor": ["Adultos mayores", "60 años o más"],
    };
    const orden = Object.keys(etiquetas);
    const nombre = (c) => orden.find((k) => c.includes(k));
    const agg = d3.rollup(data.personas.ciclo, (v) => ({
      total: d3.sum(v, (d) => d.n),
      desap: d3.sum(v.filter((d) => d.estado === "Desaparecido"), (d) => d.n),
    }), (d) => nombre(d.ciclo));
    el.innerHTML = orden.filter((k) => agg.has(k)).map((k) => {
      const a = agg.get(k), [t, r] = etiquetas[k];
      return `<div class="tile"><span class="tile-k">${t}</span><b>${fInt(a.total)}</b>` +
        `<span class="tile-r">${r}</span><span class="tile-d"><b>${fInt(a.desap)}</b> siguen sin aparecer</span></div>`;
    }).join("");
    return { render() {}, update() {} };
  }

  // =========================================================
  // PERSONAS · pirámide por edad, sexo y estado
  // =========================================================
  function piramideChart(el, data) {
    const rows = data.personas.piramide;
    const edades = Array.from(new Set(rows.map((d) => d.edad))).sort().reverse();
    const estados = ["Desaparecido", "Aparecio vivo", "Aparecio muerto"];
    const nombreEstado = { "Desaparecido": "Sigue desaparecida", "Aparecio vivo": "Apareció con vida", "Aparecio muerto": "Apareció sin vida" };
    const color = { "Desaparecido": C.rosa, "Aparecio vivo": "#e9b3c8", "Aparecio muerto": C.ink2 };
    const val = (e, s, st) => { const r = rows.find((d) => d.edad === e && d.sexo === s && d.estado === st); return r ? r.n : 0; };
    const lbl = (e) => e.replace(/[()]/g, "").replace(" a ", "–").replace(/^0/, "").replace("–0", "–");
    function render() {
      el.innerHTML = "";
      const { W, H } = sizeOf(el);
      const narrow = W < 520;
      const m = { t: narrow ? 146 : 92, r: 22, b: 30, l: 22 }, mid = narrow ? 44 : 56;
      const iw = W - m.l - m.r, ih = H - m.t - m.b, half = (iw - mid) / 2;
      d3.select(el).append("div").attr("class", "fig-title")
        .html(`<b>Registros de desaparición por edad, sexo y estado</b> · enero – septiembre 2026`);
      const leg = d3.select(el).append("div").attr("class", "legend").style("top", narrow ? "60px" : null);
      estados.forEach((s) => leg.append("span").html(`<i style="background:${color[s]}"></i>${nombreEstado[s]}`));
      const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`)
        .attr("role", "img").attr("aria-label", "Pirámide de registros de desaparición en 2026 por grupo de edad y sexo, según estado actual");
      const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
      const y = d3.scaleBand().domain(edades).range([0, ih]).paddingInner(0.18);
      const max = d3.max(edades, (e) => Math.max(...["Mujer", "Hombre"].map((s) => d3.sum(estados, (st) => val(e, s, st)))));
      const x = d3.scaleLinear().domain([0, max * (narrow ? 1.22 : 1.12)]).range([0, half]);
      const lados = [{ s: "Hombre", t: "Hombres", dir: -1, x0: half }, { s: "Mujer", t: "Mujeres", dir: 1, x0: half + mid }];
      lados.forEach((L) => {
        const gx = g.append("g");
        x.ticks(narrow ? 3 : 4).forEach((tk) => {
          const px = L.x0 + L.dir * x(tk);
          gx.append("line").attr("x1", px).attr("x2", px).attr("y1", 0).attr("y2", ih).attr("stroke", C.grid);
          gx.append("text").attr("class", "label-2").attr("x", px).attr("y", ih + 18).attr("text-anchor", "middle").text(fInt(tk));
        });
        g.append("text").attr("class", "label").attr("font-weight", 700).attr("x", L.x0 + L.dir * 4)
          .attr("y", -12).attr("text-anchor", L.dir < 0 ? "end" : "start").attr("fill", C.ink).text(L.t);
        edades.forEach((e) => {
          let acc = 0;
          const tot = d3.sum(estados, (st) => val(e, L.s, st));
          estados.forEach((st) => {
            const n = val(e, L.s, st); if (!n) return;
            const w = Math.max(0, x(n) - (acc > 0 ? 1 : 0));
            const px = L.dir > 0 ? L.x0 + x(acc) + (acc > 0 ? 1 : 0) : L.x0 - x(acc) - w;
            acc += n;
            g.append("rect").attr("x", px).attr("y", y(e)).attr("width", w).attr("height", y.bandwidth())
              .attr("fill", color[st]).attr("rx", 1.5)
              .on("pointermove", (ev) => showTip(`<div class="tt-title">${L.t} · ${lbl(e)} años</div>` +
                estados.map((s2) => row(color[s2], nombreEstado[s2], fInt(val(e, L.s, s2)))).join("") +
                row(C.surface2, "Total", fInt(tot)), ev))
              .on("pointerleave", hideTip);
          });
          if (!narrow || tot > 600) {
            g.append("text").attr("class", "label-2").attr("y", y(e) + y.bandwidth() / 2 + 4)
              .attr("x", L.x0 + L.dir * (x(tot) + 5)).attr("text-anchor", L.dir < 0 ? "end" : "start").text(fInt(tot));
          }
        });
      });
      edades.forEach((e) => g.append("text").attr("class", "label-2").attr("x", half + mid / 2)
        .attr("y", y(e) + y.bandwidth() / 2 + 4).attr("text-anchor", "middle").attr("fill", C.ink2)
        .text(narrow ? lbl(e).replace(" y más", "+") : lbl(e)));
      g.append("text").attr("class", "label-2").attr("x", half + mid / 2).attr("y", -12).attr("text-anchor", "middle").text("Edad");
    }
    render();
    return { render, update() {} };
  }

  // =========================================================
  // ORQUESTACIÓN
  // =========================================================
  // Datos embebidos (data/story.js) para que funcione también con doble clic; si no, se piden por red
  const cargar = window.STORY ? Promise.resolve(window.STORY) : d3.json("data/story.json");
  // Si un gráfico falla, los demás siguen funcionando
  const seguro = (nombre, fn) => {
    try { return fn(); } catch (e) { console.error(`Error en el gráfico «${nombre}»`, e); return { render() {}, update() {} }; }
  };
  cargar.then((data) => {
    document.querySelectorAll("[data-k]").forEach((n) => {
      // "v.<clave>": variación 2025 → 2026 de data.verificacion[clave]
      if (n.dataset.k.startsWith("v.")) {
        const p = data.verificacion[n.dataset.k.slice(2)];
        if (p) n.textContent = fmt["pct+"]((p.y2026 / p.y2025 - 1) * 100);
        return;
      }
      const v = getPath(data, n.dataset.k);
      if (v == null) return;
      const f = fmt[n.dataset.fmt];
      n.textContent = f ? f(v) : v;
    });

    seguro("hero", () => hero(data));
    seguro("tablas", () => tables(data));

    const charts = {
      timeline: seguro("timeline", () => timelineChart(document.getElementById("fig-timeline"), data)),
      slope: seguro("slope", () => slopeChart(document.getElementById("fig-slope"), data)),
      swarm: seguro("swarm", () => swarmChart(document.getElementById("fig-swarm"), data)),
      heat: seguro("heat", () => heatChart(document.getElementById("fig-heat"), data)),
      sankey: seguro("sankey", () => sankeyChart(document.getElementById("fig-sankey"), data)),
      verif: seguro("verificación", () => verifChart(document.getElementById("fig-verif"), data)),
      piramide: seguro("pirámide", () => piramideChart(document.getElementById("fig-piramide"), data)),
    };
    seguro("ciclos", () => ciclosTiles(document.getElementById("tiles-ciclo"), data));
    const sim = seguro("simulador", () => simulator(data));

    document.querySelectorAll(".scrolly").forEach((sc) => {
      const chart = charts[sc.dataset.chart];
      const steps = sc.querySelectorAll(".step");
      const io = new IntersectionObserver((entries) => {
        entries.forEach((e) => {
          if (!e.isIntersecting) return;
          steps.forEach((s) => s.classList.toggle("is-active", s === e.target));
          try { chart.update(+e.target.dataset.step); } catch (err) { console.error(err); }
        });
      }, { rootMargin: "-48% 0px -48% 0px" });
      steps.forEach((s) => io.observe(s));
      steps[0].classList.add("is-active");
    });

    // navegación y progreso
    const navLinks = document.querySelectorAll(".scene-nav a");
    const scenes = document.querySelectorAll("[data-scene]");
    const io2 = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        const i = Array.from(scenes).indexOf(e.target);
        navLinks.forEach((a, j) => a.classList.toggle("on", j === i));
      });
    }, { rootMargin: "-50% 0px -50% 0px" });
    scenes.forEach((s) => io2.observe(s));
    const bar = document.getElementById("progress");
    const onScroll = () => {
      const h = document.documentElement;
      bar.style.width = `${(h.scrollTop / (h.scrollHeight - h.clientHeight)) * 100}%`;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    let rt;
    let lastW = window.innerWidth;
    window.addEventListener("resize", () => {
      clearTimeout(rt);
      rt = setTimeout(() => {
        if (Math.abs(window.innerWidth - lastW) < 2 && window.innerWidth < 900) return; // barra de URL móvil
        lastW = window.innerWidth;
        Object.values(charts).forEach((c) => c.render());
        sim.render();
      }, 200);
    });
  }).catch((err) => {
    console.error(err);
    document.body.insertAdjacentHTML("afterbegin", `<p style="padding:20px;color:#c62828">No se pudieron cargar los datos. Verifica que exista la carpeta <code>data</code> junto a index.html (story.js y story.json).</p>`);
  });
})();
