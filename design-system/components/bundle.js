/* @ds-bundle: {"format":4,"namespace":"Dash","components":[{"name":"BrandProvider"},{"name":"Brand"},{"name":"Sidebar"},{"name":"PageHeader"},{"name":"FocusFilter"},{"name":"Chip"},{"name":"SegmentedControl"},{"name":"Section"},{"name":"Card"},{"name":"Button"},{"name":"IconButton"},{"name":"Badge"},{"name":"Tag"},{"name":"TaskRow"},{"name":"EventRow"},{"name":"CalendarDay"},{"name":"StatGrid"},{"name":"Composer"},{"name":"SearchField"},{"name":"EmptyState"},{"name":"CaptureItem"},{"name":"PortalTile"},{"name":"Switch"},{"name":"SettingRow"},{"name":"HoldToConfirm"},{"name":"Icon"}]} */
(function () {
  var React = window.React, h = React.createElement;
  function cx() { return Array.prototype.filter.call(arguments, Boolean).join(" "); }

  /* ---------- Icons: 24-grid, 1.6 stroke, currentColor ---------- */
  var P = {
    today: "M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8z",
    tasks: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM8 12.5l2.8 2.8L16.5 9.5",
    brain: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.9 10.6c.6.6.9 1.3.9 2.1V16h6v-.3c0-.8.3-1.5.9-2.1A6 6 0 0 0 12 3z",
    life: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM15.5 8.5l-2 5-5 2 2-5z",
    agents: "M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5zM5 3.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3zM19 3.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3zM5 17.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3zM19 17.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3zM6.1 6.1l4.1 4.1M17.9 6.1l-4.1 4.1M6.1 17.9l4.1-4.1M17.9 17.9l-4.1-4.1",
    search: "M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14zM16.2 16.2L21 21",
    settings: "M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1",
    sliders: "M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4",
    apps: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
    help: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM9.6 9.2a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.5M12 17h.01",
    moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
    sun: "M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2",
    chevron: "M6 9l6 6 6-6",
    "chevron-right": "M9 6l6 6-6 6",
    mic: "M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21",
    attach: "M20.5 11.5l-8.4 8.4a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9",
    send: "M12 19V5M5.5 11.5L12 5l6.5 6.5",
    arrow: "M5 12h14M13 6l6 6-6 6",
    route: "M5 12h12M13 8l4 4-4 4",
    lock: "M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11",
    check: "M5 12.5l4.5 4.5L19 7.5",
    plus: "M12 5v14M5 12h14",
    talk: "M4 5h16v11H10l-5 4v-4H4z",
    keyboard: "M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10",
    plug: "M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4",
    close: "M6 6l12 12M18 6L6 18"
  };
  function Icon(p) {
    return h("svg", { className: cx("pd-icon", p.size === "sm" && "pd-icon-sm", p.className), viewBox: "0 0 24 24", "aria-hidden": p.label ? undefined : "true", role: p.label ? "img" : undefined, "aria-label": p.label },
      h("path", { d: P[p.name] || P.plus }));
  }
  Icon.names = Object.keys(P);

  /* ---------- Brand (white-label) ---------- */
  var BrandCtx = React.createContext({ ownerName: "", productName: "" });
  function BrandProvider(p) {
    var v = { ownerName: (p.ownerName || "").trim(), productName: (p.productName || "").trim() };
    return h(BrandCtx.Provider, { value: v }, p.children);
  }
  function useBrand() {
    var b = React.useContext(BrandCtx);
    var owner = b.ownerName || "Your dashboard";
    var initials = b.ownerName ? b.ownerName.split(/\s+/).map(function (s) { return s[0]; }).join("").slice(0, 2).toUpperCase() : "·";
    return { ownerName: owner, productName: b.productName || (b.ownerName ? b.ownerName : "Dashboard"), initials: initials, hasOwner: !!b.ownerName };
  }
  function Brand(p) {
    var b = useBrand();
    return h("div", { className: "pd-brand" },
      h("span", { className: "pd-monogram", "aria-hidden": "true" }, b.initials),
      p.collapsed ? null : h("span", { className: "pd-brand-text" },
        h("span", { className: "pd-brand-name" }, b.ownerName),
        p.subtitle === false ? null : h("span", { className: "pd-brand-sub" }, p.subtitle || "Personal dashboard")));
  }

  /* ---------- Primitives ---------- */
  function Button(p) {
    var variant = p.variant || "secondary";
    var rest = Object.assign({}, p); ["variant", "size", "icon", "iconRight", "block", "className", "children"].forEach(function (k) { delete rest[k]; });
    return h("button", Object.assign({ type: "button" }, rest, { className: cx("pd-btn", "pd-btn-" + variant, p.size === "sm" && "pd-btn-sm", p.block && "pd-btn-block", p.className) }),
      p.icon ? h(Icon, { name: p.icon, size: p.size === "sm" ? "sm" : undefined }) : null, p.children,
      p.iconRight ? h(Icon, { name: p.iconRight, size: "sm" }) : null);
  }
  function IconButton(p) {
    var rest = Object.assign({}, p); ["icon", "label", "variant", "size", "className"].forEach(function (k) { delete rest[k]; });
    return h("button", Object.assign({ type: "button", "aria-label": p.label, title: p.label }, rest, { className: cx("pd-btn pd-iconbtn", "pd-btn-" + (p.variant || "ghost"), p.size === "sm" && "pd-btn-sm", p.className) }),
      h(Icon, { name: p.icon, size: p.size === "sm" ? "sm" : undefined }));
  }
  function Badge(p) { return h("span", { className: cx("pd-badge", p.tone && "pd-badge-" + p.tone), "aria-label": p.label }, p.children); }
  function Tag(p) {
    var tone = p.tone || "neutral";
    return h("span", { className: cx("pd-tag", "pd-tag-" + tone) }, p.dot ? h("span", { className: "pd-tag-dot" }) : null, p.children);
  }
  function Card(p) {
    var rest = Object.assign({}, p); ["padded", "tone", "list", "className", "children", "as"].forEach(function (k) { delete rest[k]; });
    return h(p.as || "div", Object.assign({}, rest, { className: cx("pd-card", p.padded && "pd-card-pad", p.tone === "danger" && "pd-card-danger", p.list && "pd-list", p.className) }), p.children);
  }

  function Chip(p) {
    return h("button", { type: "button", className: "pd-chip", "aria-pressed": p.selected ? "true" : "false", onClick: p.onClick },
      p.dot ? h("span", { className: cx("pd-tag-dot", "pd-chip-dot-" + p.dot) }) : null,
      p.children, p.count != null ? h("span", { className: "pd-chip-count" }, p.count) : null);
  }
  var FOCI = [{ id: "everything", label: "Everything" }, { id: "personal", label: "Personal", dot: "personal" }, { id: "family", label: "Family", dot: "family" }, { id: "work", label: "Work", dot: "work" }];
  function FocusFilter(p) {
    var opts = p.options || FOCI;
    var _s = React.useState(p.defaultValue || opts[0].id), val = p.value != null ? p.value : _s[0];
    function set(v) { _s[1](v); p.onChange && p.onChange(v); }
    return h("div", { className: "pd-chips", role: "group", "aria-label": p.label || "Focus" },
      opts.map(function (o) { return h(Chip, { key: o.id, selected: val === o.id, dot: o.dot, count: o.count, onClick: function () { set(o.id); } }, o.label); }),
      p.onSlicers ? h(IconButton, { icon: "sliders", label: "Slicers", size: "sm", variant: "ghost", onClick: p.onSlicers }) : null);
  }
  function SegmentedControl(p) {
    var opts = p.options.map(function (o) { return typeof o === "string" ? { id: o, label: o } : o; });
    var _s = React.useState(p.defaultValue || opts[0].id), val = p.value != null ? p.value : _s[0];
    return h("div", { className: cx("pd-seg", p.block && "pd-seg-block", p.size === "sm" && "pd-seg-sm"), role: "radiogroup", "aria-label": p.label },
      opts.map(function (o) {
        return h("button", { key: o.id, type: "button", role: "radio", className: "pd-seg-item", "aria-checked": val === o.id ? "true" : "false",
          onClick: function () { _s[1](o.id); p.onChange && p.onChange(o.id); } }, o.label);
      }));
  }
  function Section(p) {
    var _o = React.useState(p.defaultOpen !== false), open = _o[0];
    return h("section", { className: "pd-section", "data-open": open ? "true" : "false" },
      h("div", { className: "pd-section-head" },
        h("button", { type: "button", className: "pd-section-toggle", "aria-expanded": open, onClick: function () { _o[1](!open); } },
          h(Icon, { name: "chevron" }), h("span", { className: "pd-section-label" }, p.title)),
        p.count != null ? h(Badge, { tone: p.count > 0 ? "accent" : undefined }, p.count) : null,
        p.hint ? h("span", { className: "pd-section-hint" }, p.hint) : null,
        p.actions ? h("div", { className: "pd-section-actions" }, p.actions) : null),
      open ? p.children : null);
  }

  /* ---------- Rows ---------- */
  function Meta(parts) {
    var out = [];
    parts.filter(Boolean).forEach(function (m, i) { if (i) out.push(h("span", { key: "s" + i, className: "pd-rowmeta-sep", "aria-hidden": "true" })); out.push(h("span", { key: i }, m)); });
    return out;
  }
  function TaskRow(p) {
    var _d = React.useState(!!p.done), done = p.done != null && p.onToggle ? p.done : _d[0];
    return h("div", { className: "pd-taskrow", "data-done": done ? "true" : "false" },
      h("button", { type: "button", role: "checkbox", className: "pd-check", "aria-checked": done ? "true" : "false", "aria-label": "Complete " + p.title,
        onClick: function () { _d[1](!done); p.onToggle && p.onToggle(!done); } }, done ? h(Icon, { name: "check" }) : null),
      h("div", { className: "pd-rowtext" },
        h("div", { className: "pd-rowtitle" }, p.title),
        h("div", { className: "pd-rowmeta" }, p.focus ? h(Tag, { tone: p.focus, dot: true }, p.focus[0].toUpperCase() + p.focus.slice(1)) : null,
          Meta([p.source, p.due ? h("span", { className: p.overdue ? "pd-overdue" : undefined }, p.due) : null]))),
      p.trailing || null);
  }
  function EventRow(p) {
    return h("div", { className: "pd-eventrow" },
      h("span", { className: "pd-eventtime" }, p.time || "all day"),
      h("span", { className: cx("pd-eventbar", p.focus && "pd-cat-" + p.focus) }),
      h("div", { className: "pd-rowtext" }, h("div", { className: "pd-rowtitle" }, p.title), p.meta ? h("div", { className: "pd-rowmeta" }, Meta([].concat(p.meta))) : null));
  }

  /* ---------- Calendar day ---------- */
  function CalendarDay(p) {
    var start = p.startHour != null ? p.startHour : 6, end = p.endHour != null ? p.endHour : 20, px = 48;
    var hours = []; for (var i = start; i < end; i++) hours.push(i);
    function y(t) { var a = t.split(":"); return ((+a[0] - start) + (+a[1] || 0) / 60) * px; }
    return h("div", { className: "pd-stack" },
      h("div", { className: "pd-cal", style: { height: (end - start) * px } },
        h("div", { className: "pd-cal-hours" }, hours.map(function (hr) { return h("div", { key: hr, className: "pd-cal-hour" }, (hr < 10 ? "0" : "") + hr + ":00"); })),
        h("div", { className: "pd-cal-grid" },
          (p.events || []).map(function (e, i) {
            var top = y(e.start), ht = Math.max(y(e.end) - top - 2, 22);
            return h("div", { key: i, className: cx("pd-cal-event", e.focus || "personal", e.protected && "protected"), style: { top: top + 1, height: ht } },
              e.title, ht > 34 ? h("small", null, e.start + "–" + e.end) : null);
          }),
          p.now ? h("div", { className: "pd-cal-now", style: { top: y(p.now) }, "aria-label": "Now " + p.now }) : null)),
      p.legend === false ? null : h("div", { className: "pd-legend" },
        h("span", null, h("i", { className: "pd-cat-personal" }), "Personal"),
        h("span", null, h("i", { className: "pd-cat-work" }), "Work"),
        h("span", null, h("i", { className: "pd-cat-family" }), "Family · shared"),
        h("span", null, h("i", { style: { border: "1px dashed var(--ink-3)" } }), "EA protects"),
        h("span", null, h("i", { style: { background: "var(--accent)", height: 2 } }), "Now")));
  }

  /* ---------- Stats ---------- */
  function StatGrid(p) {
    return h("div", { className: "pd-stats" }, p.items.map(function (s, i) {
      var empty = s.value == null || s.value === "";
      return h("div", { key: i, className: "pd-stat" },
        h("span", { className: "pd-stat-label" }, s.label),
        h("span", { className: cx("pd-stat-value", empty && "empty") }, empty ? "—" : s.value),
        s.note ? h("span", { className: "pd-stat-delta" }, s.note) : null);
    }));
  }

  /* ---------- Inputs ---------- */
  function Composer(p) {
    var _v = React.useState(""), v = _v[0];
    function submit() { if (!v.trim()) return; p.onSubmit && p.onSubmit(v); _v[1](""); }
    return h("div", { className: "pd-composer" },
      h("textarea", { rows: p.rows || 2, placeholder: p.placeholder || "Write anything…", value: v, "aria-label": p.label || p.placeholder,
        onChange: function (e) { _v[1](e.target.value); },
        onKeyDown: function (e) { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(); } }),
      h("div", { className: "pd-composer-bar" },
        h("span", { className: "pd-hintline" }, p.hint || ""),
        p.onAttach !== false ? h(IconButton, { icon: "attach", label: "Attach", size: "sm" }) : null,
        h(IconButton, { icon: "mic", label: "Dictate", size: "sm", onClick: p.onDictate }),
        h(IconButton, { icon: "send", label: "Send", size: "sm", variant: v.trim() ? "primary" : "secondary", disabled: !v.trim(), onClick: submit })));
  }
  function SearchField(p) {
    return h("label", { className: "pd-search" },
      h(Icon, { name: "search", size: "sm" }),
      h("input", { type: "search", placeholder: p.placeholder || "Find anything", "aria-label": p.label || "Find", defaultValue: p.defaultValue, onChange: p.onChange }),
      p.shortcut ? h("span", { className: "pd-kbd" }, p.shortcut) : null);
  }
  function Switch(p) {
    var _c = React.useState(!!p.defaultChecked), c = p.checked != null ? p.checked : _c[0];
    return h("button", { type: "button", role: "switch", className: "pd-switch", "aria-checked": c ? "true" : "false", "aria-label": p.label,
      onClick: function () { _c[1](!c); p.onChange && p.onChange(!c); } });
  }
  function SettingRow(p) {
    return h("div", { className: "pd-setting" },
      h("div", { className: "pd-setting-text" }, h("div", { className: "pd-rowtitle" }, p.title), p.description ? h("div", { className: "pd-setting-desc" }, p.description) : null),
      p.control);
  }

  /* ---------- Feedback & content ---------- */
  function EmptyState(p) {
    return h("div", { className: cx("pd-empty", p.dashed && "pd-empty-dashed") },
      h(Icon, { name: p.icon || "plug" }),
      h("div", null, h("div", { className: "pd-empty-title" }, p.title || "Not connected yet"), p.description ? h("div", null, p.description) : null),
      p.action ? h(Button, { size: "sm", variant: "secondary", onClick: p.onAction }, p.action) : null);
  }
  function CaptureItem(p) {
    return h("div", { className: "pd-capture" },
      h("div", { className: "pd-rowtitle" }, p.text),
      h("div", { className: "pd-rowmeta" },
        p.routedTo ? h("span", { className: "pd-capture-route" }, h(Icon, { name: "route" }), p.routedTo) : null,
        Meta([p.via, p.when]), p.onEdit ? h("button", { className: "pd-link", type: "button", onClick: p.onEdit }, "Edit") : null),
      p.tags && p.tags.length ? h("div", { className: "pd-row", style: { gap: 6 } }, p.tags.map(function (t, i) {
        return typeof t === "string" ? h(Tag, { key: i, tone: t === "unlabelled" ? "outline" : t }, t) : h(Tag, Object.assign({ key: i }, t), t.label);
      })) : null);
  }
  function PortalTile(p) {
    return h("button", { type: "button", className: "pd-portal", onClick: p.onClick },
      h("span", { className: "pd-portal-mark", "aria-hidden": "true" }, p.mark || p.name.slice(0, 2)),
      h("span", null, h("span", { className: "pd-portal-name", style: { display: "block" } }, p.name),
        h("span", { className: "pd-portal-sub" }, h("span", { className: cx("pd-portal-status", p.connected && "on") }), p.connected ? (p.detail || "Connected") : "Not connected")));
  }
  function HoldToConfirm(p) {
    var ms = p.duration || 1200, _h = React.useState(false), _t = React.useRef();
    function start() { _h[1](true); _t.current = setTimeout(function () { _h[1](false); p.onConfirm && p.onConfirm(); }, ms); }
    function stop() { clearTimeout(_t.current); _h[1](false); }
    return h("button", { type: "button", className: "pd-btn pd-btn-danger pd-hold", "data-holding": _h[0] ? "true" : "false", style: { "--hold-ms": ms + "ms" },
      onPointerDown: start, onPointerUp: stop, onPointerLeave: stop,
      onKeyDown: function (e) { if ((e.key === " " || e.key === "Enter") && !e.repeat) start(); }, onKeyUp: stop },
      h("span", { className: "pd-hold-fill", "aria-hidden": "true" }), h(Icon, { name: "lock", size: "sm" }), h("span", null, p.children || "Hold to lock"));
  }

  /* ---------- Shell ---------- */
  var NAV = [{ id: "today", label: "Today", icon: "today" }, { id: "tasks", label: "Tasks", icon: "tasks" }, { id: "brain", label: "Brain", icon: "brain" }, { id: "life", label: "Life", icon: "life" }, { id: "agents", label: "Agents", icon: "agents" }];
  var NAV2 = [{ id: "find", label: "Find", icon: "search" }, { id: "settings", label: "Settings", icon: "settings" }];
  function Sidebar(p) {
    var _a = React.useState(p.defaultActive || "today"), act = p.active || _a[0];
    function item(n) {
      return h("button", { key: n.id, type: "button", className: "pd-nav-item", "aria-current": act === n.id ? "page" : undefined,
        onClick: function () { _a[1](n.id); p.onNavigate && p.onNavigate(n.id); } },
        h(Icon, { name: n.icon }), n.label, n.badge ? h(Badge, { tone: "accent" }, n.badge) : null);
    }
    return h("aside", { className: "pd-sidebar" },
      h(Brand, null),
      h("nav", { className: "pd-nav", "aria-label": "Main" }, (p.items || NAV).map(item)),
      h("nav", { className: "pd-nav pd-sidebar-foot", "aria-label": "Utility" }, (p.utility || NAV2).map(item)));
  }
  function PageHeader(p) {
    return h("header", { className: "pd-pagehead" },
      h("div", { className: "pd-pagehead-titles" },
        p.eyebrow ? h("span", { className: "pd-pagehead-eyebrow" }, p.eyebrow) : null,
        h("h1", { className: cx("pd-pagehead-title", p.hero && "hero") }, p.title, p.meta ? h("span", { className: "pd-pagehead-meta" }, p.meta) : null)),
      h("div", { className: "pd-pagehead-actions" }, p.actions !== undefined ? p.actions : [
        h(IconButton, { key: "a", icon: "apps", label: "Widgets", variant: "secondary" }),
        h(IconButton, { key: "h", icon: "help", label: "Help", variant: "secondary" }),
        h(IconButton, { key: "t", icon: "moon", label: "Theme", variant: "secondary", onClick: p.onToggleTheme })]));
  }

  var api = { BrandProvider: BrandProvider, useBrand: useBrand, Brand: Brand, Sidebar: Sidebar, PageHeader: PageHeader, FocusFilter: FocusFilter, Chip: Chip,
    SegmentedControl: SegmentedControl, Section: Section, Card: Card, Button: Button, IconButton: IconButton, Badge: Badge, Tag: Tag,
    TaskRow: TaskRow, EventRow: EventRow, CalendarDay: CalendarDay, StatGrid: StatGrid, Composer: Composer, SearchField: SearchField,
    EmptyState: EmptyState, CaptureItem: CaptureItem, PortalTile: PortalTile, Switch: Switch, SettingRow: SettingRow, HoldToConfirm: HoldToConfirm, Icon: Icon };
  window.Dash = Object.assign(window.Dash || {}, api);
})();
