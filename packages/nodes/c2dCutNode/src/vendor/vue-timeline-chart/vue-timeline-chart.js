import { Fragment as e, computed as t, createCommentVNode as n, createElementBlock as r, createElementVNode as i, createTextVNode as a, defineComponent as o, getCurrentInstance as s, getCurrentScope as c, nextTick as l, normalizeClass as u, normalizeStyle as d, onMounted as f, onScopeDispose as p, openBlock as m, renderList as h, renderSlot as g, shallowRef as _, toDisplayString as ee, toValue as v, unref as y, useTemplateRef as te, watch as b, watchEffect as ne, withModifiers as x } from "vue";
// src/composables/useElementSize.ts
var re = (e) => {
	let t = _(0), n = _(0), r;
	function i(e) {
		r = new ResizeObserver(([e]) => {
			let r = e?.contentRect;
			r && ([t.value, n.value] = [r.width, r.height]);
		}), r.observe(e);
	}
	return b(e, (e) => {
		e ? i(e) : r?.disconnect();
	}), {
		width: t,
		height: n
	};
}, S = function(e) {
	return `${e}`.trim().padStart(2, "0");
}, ie = 6048e5, C = 6e4, w = Symbol.for("constructDateFrom");
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/constructFrom.js
function T(e, t) {
	return typeof e == "function" ? e(t) : e && typeof e == "object" && w in e ? e[w](t) : e instanceof Date ? new e.constructor(t) : new Date(t);
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/toDate.js
function E(e, t) {
	return T(t || e, e);
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/addDays.js
function ae(e, t, n) {
	let r = E(e, n?.in);
	return isNaN(t) ? T(n?.in || e, NaN) : (t && r.setDate(r.getDate() + t), r);
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/_lib/defaultOptions.js
var D = {};
function O() {
	return D;
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/startOfWeek.js
function k(e, t) {
	let n = O(), r = t?.weekStartsOn ?? t?.locale?.options?.weekStartsOn ?? n.weekStartsOn ?? n.locale?.options?.weekStartsOn ?? 0, i = E(e, t?.in), a = i.getDay(), o = (a < r ? 7 : 0) + a - r;
	return i.setDate(i.getDate() - o), i.setHours(0, 0, 0, 0), i;
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/_lib/normalizeDates.js
function oe(e, ...t) {
	let n = T.bind(null, e || t.find((e) => typeof e == "object"));
	return t.map(n);
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/startOfDay.js
function A(e, t) {
	let n = E(e, t?.in);
	return n.setHours(0, 0, 0, 0), n;
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/addMinutes.js
function j(e, t, n) {
	let r = E(e, n?.in);
	return r.setTime(r.getTime() + t * C), r;
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/addWeeks.js
function se(e, t, n) {
	return ae(e, t * 7, n);
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/_lib/normalizeInterval.js
function M(e, t) {
	let [n, r] = oe(e, t.start, t.end);
	return {
		start: n,
		end: r
	};
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/eachDayOfInterval.js
function ce(e, t) {
	let { start: n, end: r } = M(t?.in, e), i = +n > +r, a = i ? +n : +r, o = i ? r : n;
	o.setHours(0, 0, 0, 0);
	let s = t?.step ?? 1;
	if (!s) return [];
	s < 0 && (s = -s, i = !i);
	let c = [];
	for (; +o <= a;) c.push(T(n, o)), o.setDate(o.getDate() + s), o.setHours(0, 0, 0, 0);
	return i ? c.reverse() : c;
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/eachHourOfInterval.js
function N(e, t) {
	let { start: n, end: r } = M(t?.in, e), i = +n > +r, a = i ? +n : +r, o = i ? r : n;
	o.setMinutes(0, 0, 0);
	let s = t?.step ?? 1;
	if (!s) return [];
	s < 0 && (s = -s, i = !i);
	let c = [];
	for (; +o <= a;) c.push(T(n, o)), o.setHours(o.getHours() + s);
	return i ? c.reverse() : c;
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/eachMinuteOfInterval.js
function le(e, t) {
	let { start: n, end: r } = M(t?.in, e);
	n.setSeconds(0, 0);
	let i = +n > +r, a = i ? +n : +r, o = i ? r : n, s = t?.step ?? 1;
	if (!s) return [];
	s < 0 && (s = -s, i = !i);
	let c = [];
	for (; +o <= a;) c.push(T(n, o)), o = j(o, s);
	return i ? c.reverse() : c;
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/eachMonthOfInterval.js
function ue(e, t) {
	let { start: n, end: r } = M(t?.in, e), i = +n > +r, a = i ? +n : +r, o = i ? r : n;
	o.setHours(0, 0, 0, 0), o.setDate(1);
	let s = t?.step ?? 1;
	if (!s) return [];
	s < 0 && (s = -s, i = !i);
	let c = [];
	for (; +o <= a;) c.push(T(n, o)), o.setMonth(o.getMonth() + s);
	return i ? c.reverse() : c;
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/eachWeekOfInterval.js
function P(e, t) {
	let { start: n, end: r } = M(t?.in, e), i = +n > +r, a = k(i ? r : n, t), o = k(i ? n : r, t);
	a.setHours(15), o.setHours(15);
	let s = +o.getTime(), c = a, l = t?.step ?? 1;
	if (!l) return [];
	l < 0 && (l = -l, i = !i);
	let u = [];
	for (; +c <= s;) c.setHours(0), u.push(T(n, c)), c = se(c, l), c.setHours(15);
	return i ? u.reverse() : u;
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/startOfMonth.js
function F(e, t) {
	let n = E(e, t?.in);
	return n.setDate(1), n.setHours(0, 0, 0, 0), n;
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/startOfYear.js
function I(e, t) {
	let n = E(e, t?.in);
	return n.setFullYear(n.getFullYear(), 0, 1), n.setHours(0, 0, 0, 0), n;
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/eachYearOfInterval.js
function de(e, t) {
	let { start: n, end: r } = M(t?.in, e), i = +n > +r, a = i ? +n : +r, o = i ? r : n;
	o.setHours(0, 0, 0, 0), o.setMonth(0, 1);
	let s = t?.step ?? 1;
	if (!s) return [];
	s < 0 && (s = -s, i = !i);
	let c = [];
	for (; +o <= a;) c.push(T(n, o)), o.setFullYear(o.getFullYear() + s);
	return i ? c.reverse() : c;
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/getWeekYear.js
function L(e, t) {
	let n = E(e, t?.in), r = n.getFullYear(), i = O(), a = t?.firstWeekContainsDate ?? t?.locale?.options?.firstWeekContainsDate ?? i.firstWeekContainsDate ?? i.locale?.options?.firstWeekContainsDate ?? 1, o = T(t?.in || e, 0);
	o.setFullYear(r + 1, 0, a), o.setHours(0, 0, 0, 0);
	let s = k(o, t), c = T(t?.in || e, 0);
	c.setFullYear(r, 0, a), c.setHours(0, 0, 0, 0);
	let l = k(c, t);
	return +n >= +s ? r + 1 : +n >= +l ? r : r - 1;
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/startOfWeekYear.js
function fe(e, t) {
	let n = O(), r = t?.firstWeekContainsDate ?? t?.locale?.options?.firstWeekContainsDate ?? n.firstWeekContainsDate ?? n.locale?.options?.firstWeekContainsDate ?? 1, i = L(e, t), a = T(t?.in || e, 0);
	return a.setFullYear(i, 0, r), a.setHours(0, 0, 0, 0), k(a, t);
}
// node_modules/.pnpm/date-fns@4.4.0/node_modules/date-fns/getWeek.js
function R(e, t) {
	let n = E(e, t?.in), r = +k(n, t) - fe(n, t);
	return Math.round(r / ie) + 1;
}
// src/composables/useScale.ts
var z = {
	ms: 1,
	seconds: 1e3,
	minutes: 6e4,
	hours: 36e5,
	days: 864e5,
	weeks: 6048e5,
	months: 24192e5,
	years: 290304e5
}, pe = (e) => Object.keys(z).indexOf(e), me = (e, n, r, i, a, o) => {
	let s = _(r.value), c = _(i.value), l = [
		{
			unit: "seconds",
			steps: [
				.1,
				1,
				2,
				5,
				10
			]
		},
		{
			unit: "minutes",
			steps: [
				.25,
				.5,
				1,
				2,
				5,
				10
			]
		},
		{
			unit: "hours",
			steps: [
				.25,
				.5,
				1,
				2,
				4,
				6,
				12
			]
		},
		{
			unit: "days",
			steps: [1]
		},
		{
			unit: "weeks",
			steps: [1]
		},
		{
			unit: "months",
			steps: [1, 2]
		},
		{
			unit: "years",
			steps: [
				1,
				5,
				10,
				25,
				50,
				100,
				250,
				500,
				1e3
			]
		}
	], u = t(() => (a.value?.length ? a.value : l).toSorted((e, t) => pe(e.unit) - pe(t.unit)).flatMap((e) => e.steps.toSorted((e, t) => e - t).map((t) => ({
		unit: e.unit,
		step: t
	}))));
	b(r, () => {
		s.value = r.value;
	}), b(i, () => {
		c.value = i.value;
	});
	let d = t(() => {
		let [e] = u.value;
		for (let [t, n] of u.value.entries()) {
			let r = s.value / (z[n.unit] * (n.step ?? 1));
			if (r >= 1 && r <= c.value) {
				e = n;
				break;
			}
			if (r < 1) {
				e = u.value[t - 1] ?? n;
				break;
			}
			r >= 1 && t === u.value.length - 1 && (e = n);
		}
		return {
			unit: e.unit,
			step: e.step ?? 1
		};
	});
	function f(e) {
		switch (d.value.unit) {
			case "years": return e.getFullYear() % d.value.step === 0;
			case "months": return e.getMonth() % d.value.step === 0;
			case "weeks": return R(e, { weekStartsOn: o.value }) % d.value.step === 0;
			case "days": return e.getDate() % d.value.step === 0;
			case "hours": return e.getHours() % d.value.step === 0;
			case "minutes": return e.getMinutes() % d.value.step === 0;
			case "seconds": return e.getSeconds() % d.value.step === 0;
			case "ms": return e.getMilliseconds() % d.value.step === 0;
		}
	}
	return {
		scale: d,
		baseDividers: z,
		visibleTimestamps: t(() => {
			let t = [], r = e.value, i = n.value, { unit: a, step: s } = d.value;
			if (a === "ms") {
				let e = Math.max(1, s), n = Math.ceil(r / e) * e;
				for (let r = n; r < i; r += e) t.push(r);
				return t;
			}
			let c = [];
			switch (a) {
				case "seconds":
					c = le({
						start: r,
						end: i
					}).flatMap((e) => {
						let t = [];
						for (let n = 0; n < 60; n++) t.push(new Date(e.valueOf() + n * z.seconds));
						return t;
					});
					break;
				case "minutes":
					c = le({
						start: r,
						end: i
					});
					break;
				case "hours":
					c = N({
						start: r,
						end: i
					});
					break;
				case "days":
					c = ce({
						start: r,
						end: i
					});
					break;
				case "weeks":
					c = P({
						start: r,
						end: i
					}, { weekStartsOn: o.value });
					break;
				case "months":
					c = ue({
						start: r,
						end: i
					});
					break;
				case "years": c = de({
					start: r,
					end: i
				});
			}
			for (let e of c) if (!(s > 1 && !f(e)) && (t.push(e.valueOf()), s < 1)) for (let n = 1; n < 1 / s; n++) t.push(e.valueOf() + n * s * z[a]);
			return t;
		})
	};
};
// node_modules/.pnpm/@vueuse+shared@15.0.0_vue@3.5.44_typescript@6.0.3_/node_modules/@vueuse/shared/dist/index.js
function B(e, t) {
	return c() ? (p(e, t), !0) : !1;
}
var V = typeof window < "u" && typeof document < "u";
typeof WorkerGlobalScope < "u" && globalThis instanceof WorkerGlobalScope;
var he = (e) => e != null, ge = Object.prototype.toString, H = (e) => ge.call(e) === "[object Object]";
function U(e) {
	return Array.isArray(e) ? e : [e];
}
function W(e) {
	return e || s();
}
function _e(e, t = !0, n) {
	W(n) ? f(e, n) : t ? e() : l(e);
}
function ve(e, t, n) {
	return b(e, t, {
		...n,
		immediate: !0
	});
}
// node_modules/.pnpm/@vueuse+core@15.0.0_vue@3.5.44_typescript@6.0.3_/node_modules/@vueuse/core/dist/index.js
var G = V ? window : void 0;
V && window.document, V && window.navigator, V && window.location;
function K(e) {
	let t = v(e);
	return t?.$el ?? t;
}
function q(...e) {
	let n = (e, t, n, r) => (e.addEventListener(t, n, r), () => e.removeEventListener(t, n, r)), r = t(() => {
		let t = U(v(e[0])).filter((e) => e != null);
		return t.every((e) => typeof e != "string") ? t : void 0;
	});
	return ve(() => [
		r.value?.map((e) => K(e)) ?? [G].filter((e) => e != null),
		U(v(r.value ? e[1] : e[0])),
		U(y(r.value ? e[2] : e[1])),
		v(r.value ? e[3] : e[2])
	], ([e, t, r, i], a, o) => {
		if (!e?.length || !t?.length || !r?.length) return;
		let s = H(i) ? { ...i } : i, c = e.flatMap((e) => t.flatMap((t) => r.map((r) => n(e, t, r, s))));
		o(() => {
			c.forEach((e) => e());
		});
	}, { flush: "post" });
}
function ye() {
	let e = _(!1), t = s();
	return t && f(() => {
		e.value = !0;
	}, t), e;
}
/* @__NO_SIDE_EFFECTS__ */
function be(e) {
	let n = ye();
	return t(() => (n.value, !!e()));
}
function J(e, n, r = {}) {
	let { window: i = G, ...a } = r, o, s = /* @__PURE__ */ be(() => i && "MutationObserver" in i), c = () => {
		o &&= (o.disconnect(), void 0);
	}, l = t(() => {
		let t = U(v(e)).map(K).filter(he);
		return new Set(t);
	}), u = b(l, (e) => {
		c(), s.value && e.size && (o = new MutationObserver(n), e.forEach((e) => o.observe(e, a)));
	}, {
		immediate: !0,
		flush: "post"
	}), d = () => o?.takeRecords(), f = () => {
		u(), c();
	};
	return B(f), {
		isSupported: s,
		stop: f,
		takeRecords: d
	};
}
function xe(e, n, r = {}) {
	let { window: i = G, ...a } = r, o, s = /* @__PURE__ */ be(() => i && "ResizeObserver" in i), c = () => {
		o &&= (o.disconnect(), void 0);
	}, l = t(() => {
		let t = v(e);
		return Array.isArray(t) ? t.map((e) => K(e)) : [K(t)];
	}), u = b(l, (e) => {
		if (c(), s.value && i) {
			o = new ResizeObserver(n);
			for (let t of e) t instanceof Element && o.observe(t, a);
		}
	}, {
		immediate: !0,
		flush: "post"
	}), d = () => {
		c(), u();
	};
	return B(d), {
		isSupported: s,
		stop: d
	};
}
function Se(e, t = {}) {
	let { reset: n = !0, windowResize: r = !0, windowScroll: i = !0, immediate: a = !0, updateTiming: o = "sync" } = t, s = _(0), c = _(0), l = _(0), u = _(0), d = _(0), f = _(0), p = _(0), m = _(0);
	function h() {
		let t = K(e);
		if (!t) {
			n && (s.value = 0, c.value = 0, l.value = 0, u.value = 0, d.value = 0, f.value = 0, p.value = 0, m.value = 0);
			return;
		}
		let r = t.getBoundingClientRect();
		s.value = r.height, c.value = r.bottom, l.value = r.left, u.value = r.right, d.value = r.top, f.value = r.width, p.value = r.x, m.value = r.y;
	}
	function g() {
		o === "sync" ? h() : o === "next-frame" && requestAnimationFrame(() => h());
	}
	return xe(e, g), b(() => K(e), (e) => !e && g()), J(e, g, { attributeFilter: ["style", "class"] }), i && q("scroll", g, {
		capture: !0,
		passive: !0
	}), r && q("resize", g, { passive: !0 }), _e(() => {
		a && g();
	}), {
		height: s,
		bottom: c,
		left: l,
		right: u,
		top: d,
		width: f,
		x: p,
		y: m,
		update: g
	};
}
// src/helpers/getDistance.ts
function Ce(e, t) {
	return Math.hypot(t.clientX - e.clientX, t.clientY - e.clientY);
}
// src/helpers/findRowIndexAtPoint.ts
function we(e, t, n) {
	let r = 0, i = t - 1;
	for (; r <= i;) {
		let t = Math.floor((r + i) / 2), a = t, o = e[a].getBoundingClientRect();
		for (; o.height === 0 && a < i;) a++, o = e[a].getBoundingClientRect();
		if (o.height === 0 || n.clientY < o.top) i = t - 1;
		else if (n.clientY >= o.bottom) r = a + 1;
		else return n.clientX >= o.left && n.clientX < o.right ? a : -1;
	}
	return -1;
}
// src/composables/useTouchEvents.ts
function Te({ viewportStart: e, viewportEnd: t }) {
	let n = null, r = null, i = null, a = null, o = null;
	function s(e) {
		if (e.touches.length < 2) {
			let [t] = Array.from(e.touches);
			n = t?.clientX || null;
		}
	}
	function c(n) {
		l.initialTouchList = n.touches;
		let [r, i] = Array.from(n.touches);
		l.initialTouchViewportStart = e.value, l.initialTouchViewportEnd = t.value, l.initialPinchDistance = r && i ? Ce(r, i) : null;
	}
	let l = {
		get lastTouchX() {
			return n;
		},
		set lastTouchX(e) {
			n = e;
		},
		get initialTouchList() {
			return r;
		},
		set initialTouchList(e) {
			r = e;
		},
		get initialTouchViewportStart() {
			return i;
		},
		set initialTouchViewportStart(e) {
			i = e;
		},
		get initialTouchViewportEnd() {
			return a;
		},
		set initialTouchViewportEnd(e) {
			a = e;
		},
		get initialPinchDistance() {
			return o;
		},
		set initialPinchDistance(e) {
			o = e;
		}
	};
	return {
		setLastTouchX: s,
		setInitialTouchList: c,
		state: l
	};
}
// src/composables/useMomentum.ts
var Ee = 200, De = .05, Oe = .02, ke = 8, Y = 100, X = 50;
function Ae({ onFling: e, config: t }) {
	let n = [], r = null, i = 0, a = Ee, o = 0, s = 0, c = 0;
	function l() {
		r !== null && (cancelAnimationFrame(r), r = null), n = [];
	}
	function u(e, t) {
		s = r === null ? 0 : i, c = t, l(), n = [{
			x: e,
			t
		}];
	}
	function d(e, t) {
		for (n.push({
			x: e,
			t
		}); n[0].t < t - Y;) n.shift();
	}
	function f(e) {
		let l = n.filter((t) => e - t.t <= Y);
		n = [];
		let { enabled: u = !0, timeConstant: d = Ee } = t();
		if (!u) return;
		a = Number.isFinite(d) ? Math.max(1, d) : Ee;
		let [f] = l, p = l[l.length - 1];
		if (!f || f === p || e - p.t > X) return;
		let g = p.t - f.t;
		if (g <= 0) return;
		let _ = -(p.x - f.x) / g;
		if (Math.abs(_) < De) return;
		let ee = Math.sign(s) === Math.sign(_) ? s * Math.exp(-(e - c) / a) : 0;
		s = 0, i = h(_ + ee), o = e, r = requestAnimationFrame(m);
	}
	function m(t) {
		let n = t - o;
		o = t, i *= Math.exp(-n / a), Math.abs(i) < Oe || e(i * n) === !1 ? l() : r = requestAnimationFrame(m);
	}
	function h(e) {
		return Math.max(-8, Math.min(ke, e));
	}
	return p(l), {
		track: d,
		reset: u,
		release: f,
		stop: l
	};
}
// src/helpers/stacking.ts
var Z = {
	enabled: !1,
	strategy: "dataset",
	compare: void 0,
	collisionWidth: 0,
	maxLanes: 5
};
function Q(e, t) {
	return {
		...Z,
		...e,
		...t
	};
}
function $(e) {
	return e.type === "range" || e.type === "point";
}
function je(e, t) {
	if (e.type === "point") return {
		start: e.start - t / 2,
		end: e.start + t / 2
	};
	let n = e.end ?? e.start;
	return {
		start: e.start,
		end: Math.max(n, e.start + t)
	};
}
function Me(e, t = {}) {
	let n = t.minSpanMs ?? 0, r = Math.max(1, Math.floor(t.maxLanes ?? Infinity)), i = e.map((e) => ({
		item: e,
		...je(e, n),
		lane: 0
	}));
	i.sort((e, n) => t.compare ? t.compare(e.item, n.item) : e.start - n.start);
	let a = [];
	for (let e of i) {
		let t = !1;
		for (let n = 0; n < a.length; n++) if (a[n] <= e.start) {
			a[n] = e.end, e.lane = n, t = !0;
			break;
		}
		if (t) continue;
		let n = a.length;
		if (n < r) e.lane = n, a.push(e.end);
		else {
			let t = 0;
			for (let e = 1; e < a.length; e++) a[e] < a[t] && (t = e);
			e.lane = t, a[t] = Math.max(a[t], e.end);
		}
	}
	let o = i.toSorted((e, t) => e.start - t.start), s = /* @__PURE__ */ new Map(), c = [], l = -Infinity, u = 0, d = () => {
		let e = u + 1;
		for (let t of c) s.set(t.item.id, {
			lane: t.lane,
			stackSize: e,
			isStacked: e > 1
		});
		c = [], l = -Infinity, u = 0;
	};
	for (let e of o) c.length && e.start >= l && d(), c.push(e), l = Math.max(l, e.end), u = Math.max(u, e.lane);
	return c.length && d(), {
		laneAssignmentsByItem: s,
		laneCount: a.length
	};
}
// src/composables/useStacking.ts
function Ne(e, t) {
	let n = Object.keys(e);
	return n.length === Object.keys(t).length && n.every((n) => e[n]?.laneCount === t[n]?.laneCount);
}
function Pe(e) {
	let n = t(() => {
		let t = /* @__PURE__ */ new Map(), n = v(e.stacking);
		for (let r of v(e.groups)) {
			let i = Q(n, r.stacking);
			if (!i.enabled) continue;
			let a = v(i.strategy === "viewport" ? e.visibleItems : e.items).filter((e) => e.group === r.id && $(e)), o = 0;
			if (i.collisionWidth > 0) {
				let t = v(e.pxPerMs);
				t > 0 && (o = i.collisionWidth / t);
			}
			t.set(r.id, Me(a, {
				compare: i.compare,
				minSpanMs: o,
				maxLanes: i.maxLanes
			}));
		}
		return t;
	}), r = _({});
	return b(n, (e) => {
		let t = {};
		for (let [n, { laneCount: r }] of e) t[n] = { laneCount: r };
		Ne(r.value, t) || (r.value = t);
	}, { immediate: !0 }), {
		stackingByGroup: n,
		laneCountsByGroup: r,
		groupStyles: t(() => {
			let t = /* @__PURE__ */ new Map();
			for (let r of v(e.groups)) {
				let e = n.value.get(r.id)?.laneCount ?? 0;
				t.set(r.id, {
					...r.cssVariables,
					...e > 0 ? { "--_lane-count": e } : {}
				});
			}
			return t;
		})
	};
}
// src/components/Timeline.vue?vue&type=script&setup=true&lang.ts
var Fe = { class: "timeline-wrapper" }, Ie = { class: "timestamps" }, Le = ["data-item-id"], Re = ["data-item-id"], ze = ["data-group-id"], Be = [
	"data-item-id",
	"onClick",
	"onPointermove",
	"onPointerdown",
	"onPointerup",
	"onContextmenu"
], Ve = [
	"data-item-id",
	"onClick",
	"onPointermove",
	"onPointerdown",
	"onPointerup",
	"onContextmenu"
], He = ["data-item-id"], Ue = {
	key: 0,
	class: "backgrounds"
}, We = [
	"data-item-id",
	"onClick",
	"onPointermove",
	"onPointerdown",
	"onPointerup",
	"onContextmenu"
], Ge = {
	key: 1,
	class: "markers"
}, Ke = ["data-item-id"], qe = /*#__PURE__*/ ((e, t) => {
	let n = e.__vccOpts || e;
	for (let [e, r] of t) n[e] = r;
	return n;
})(/* @__PURE__ */ o({
	__name: "Timeline",
	props: {
		groups: { default: () => [] },
		items: { default: () => [] },
		markers: { default: () => [] },
		viewportMin: { default: void 0 },
		viewportMax: { default: void 0 },
		minViewportDuration: { default: 1e3 },
		maxViewportDuration: { default: void 0 },
		initialViewportStart: { default: void 0 },
		initialViewportEnd: { default: void 0 },
		renderTimestampLabel: {
			type: Function,
			default: (e, t) => {
				let n = new Date(e), r = "";
				return [
					"hours",
					"minutes",
					"seconds",
					"ms"
				].includes(t.unit) && A(n).valueOf() !== e || (r += `${n.toLocaleString("default", {
					month: t.unit !== "years" && (F(n).valueOf() === e || t.unit === "days" || A(n).valueOf() === e && (t.unit !== "months" || t.step !== .25)) ? "short" : void 0,
					year: I(n).valueOf() === e ? "numeric" : void 0,
					era: I(n).valueOf() === e && I(n).getFullYear() <= 0 ? "short" : void 0,
					day: t.unit !== "years" && !(t.unit === "months" && t.step >= 1) && A(n).valueOf() === e ? "numeric" : void 0
				})} `), [
					"hours",
					"minutes",
					"seconds",
					"ms"
				].includes(t.unit) && (r += `${S(n.getHours())}:${S(n.getMinutes())}${n.getSeconds() > 0 ? `:${S(n.getSeconds())}` : ""}${n.getMilliseconds() > 0 ? `.${S(n.getMilliseconds())}` : ""}`), r;
			}
		},
		fixedLabels: {
			type: Boolean,
			default: !1
		},
		minTimestampWidth: { default: 100 },
		maxZoomSpeed: { default: 60 },
		momentum: { default: () => ({}) },
		activeItems: { default: () => [] },
		maxOffsetOutsideViewport: { default: 50 },
		scales: { default: () => [] },
		weekStartsOn: { default: 0 },
		stacking: { default: void 0 }
	},
	emits: [
		"pointermove",
		"pointerdown",
		"pointerup",
		"wheel",
		"click",
		"contextmenu",
		"touchmove",
		"touchstart",
		"touchend",
		"mousemoveTimeline",
		"mouseleaveTimeline",
		"changeViewport",
		"changeScale",
		"changeStacking"
	],
	setup(o, { expose: s, emit: c }) {
		let p = o, v = c;
		s({
			setViewport: W,
			onWheel: _e,
			clearCache: I
		});
		let S = te("timelineEl"), ie = te("groupsEl"), { width: C } = re(S), w = _(0), T = _(1e4), E = t(() => T.value - w.value), ae = t(() => C.value / E.value);
		b([w, T], ([e, t]) => {
			v("changeViewport", {
				start: e,
				end: t
			});
		}), b(() => p.items, (e) => {
			e.some((e) => e.id === void 0) && console.error("[vue-timeline-chart] Some items are missing an `id` property. Please provide a unique ID for each item.");
		}, { immediate: !0 }), b(() => p.markers, (e) => {
			e.some((e) => e.id === void 0) && console.error("[vue-timeline-chart] Some markers are missing an `id` property. Please provide a unique ID for each marker.");
		}, { immediate: !0 }), ne(() => {
			try {
				U();
			} catch (e) {
				console.error(e);
			}
		});
		let { left: D } = Se(S);
		function O() {
			return p.items?.reduce((e, t) => t.start < e ? t.start : e, Infinity);
		}
		function k() {
			return p.items?.reduce((e, t) => t.end !== void 0 && t.end > e || t.start > e ? t.end ?? t.start : e, -Infinity);
		}
		function oe() {
			W(p.initialViewportStart ?? p.viewportMin ?? O() ?? 0, p.initialViewportEnd ?? p.viewportMax ?? k() ?? 1e4);
		}
		b([() => p.viewportMin, () => p.viewportMax], () => {
			W(w.value, T.value);
		}), b([() => p.initialViewportStart, () => p.initialViewportEnd], () => {
			W(p.initialViewportStart, p.initialViewportEnd);
		});
		let A = t(() => p.items.filter((e) => e.start < T.value && (e.end ?? e.start) > w.value).sort((e, t) => e.start - t.start) || []), j = t(() => p.markers.filter((e) => e.start < T.value && e.start > w.value).sort((e, t) => e.start - t.start) || []), se = t(() => j.value.filter((e) => !e.group)), M = t(() => A.value.filter((e) => e.type === "background" && !e.group)), { groupStyles: ce, stackingByGroup: N, laneCountsByGroup: le } = Pe({
			groups: () => p.groups,
			items: () => p.items,
			visibleItems: A,
			stacking: () => p.stacking,
			pxPerMs: ae
		});
		b(le, (e) => v("changeStacking", e), { immediate: !0 });
		let ue = t(() => {
			let e = /* @__PURE__ */ new Map();
			for (let t of p.groups) {
				let n = N.value.get(t.id), r = A.value.filter((e) => e.group === t.id && e.type !== "background");
				e.set(t.id, r.map((e) => ({
					item: e,
					laneAssignment: n?.laneAssignmentsByItem.get(e.id)
				})));
			}
			return e;
		}), P = /* @__PURE__ */ new Map(), F = /* @__PURE__ */ new Map();
		function I() {
			P.clear(), F.clear();
		}
		b([
			w,
			T,
			C,
			() => p.stacking,
			() => p.groups
		], () => {
			I();
		}, { deep: !0 }), b(A, () => {
			P.clear();
		}), b(j, () => {
			F.clear();
		}), f(() => {
			oe(), l(() => {
				I();
			});
		});
		function de(e) {
			let t = e.group ? N.value.get(e.group)?.laneAssignmentsByItem.get(e.id) : void 0;
			return {
				"--_left": `${he(e.start, e.end)}px`,
				"--_width": e.end === void 0 ? void 0 : `${ge(e.start, e.end)}px`,
				...t ? {
					"--_lane": t.lane,
					"--_stack-count": t.stackSize
				} : {},
				...e.cssVariables
			};
		}
		function L(e, t = !1) {
			let n = t ? F : P, r = n.get(e.id);
			if (r) return r;
			let i = de(e);
			return n.set(e.id, i), i;
		}
		let { visibleTimestamps: fe, scale: R } = me(w, T, E, t(() => C.value / p.minTimestampWidth), t(() => p.scales), t(() => p.weekStartsOn)), z = t(() => fe.value.map((e) => he(e)));
		b(R, (e, t) => {
			(e.step !== t?.step || e.unit !== t?.unit) && v("changeScale", e);
		}, { immediate: !0 });
		function pe(e) {
			let t = new Date(e), n = t.getMilliseconds() === 0, r = n && t.getSeconds() === 0, i = r && t.getMinutes() === 0, a = i && t.getHours() === 0, o = a && t.getDay() === p.weekStartsOn, s = a && t.getDate() === 1;
			return {
				"is-second": n,
				"is-minute": r,
				"is-hour": i,
				"is-day": a,
				"is-week": o,
				"is-month": s,
				"is-year": s && t.getMonth() === 0
			};
		}
		let B = t(() => p.maxOffsetOutsideViewport / C.value * E.value), V = t(() => C.value + 2 * (B.value / E.value) * C.value);
		function he(e, t) {
			if (t !== void 0 && e < w.value - B.value && (t - e) / E.value * C.value > V.value) {
				let e = -B.value / E.value * C.value, n = T.value + B.value;
				return t > n ? e : e - (n - t) / E.value * C.value;
			}
			return (e - w.value) / E.value * C.value;
		}
		function ge(e, t) {
			let n = (t - e) / E.value * C.value;
			return Math.min(n, V.value);
		}
		function H(e, t) {
			let n = e / C.value * E.value;
			if (e > 0 && p.viewportMax !== void 0 && T.value >= p.viewportMax || e < 0 && p.viewportMin !== void 0 && w.value <= p.viewportMin) return !1;
			let r = w.value + n, i = T.value + n;
			if (p.viewportMax !== void 0 && i > p.viewportMax) {
				let e = i - p.viewportMax;
				r -= e, i = p.viewportMax;
			}
			if (p.viewportMin !== void 0 && r < p.viewportMin) {
				let e = p.viewportMin - r;
				i += e, r = p.viewportMin;
			}
			return W(r, i), t?.type === "wheel" && je(t), !0;
		}
		function U() {
			if (p.initialViewportStart !== void 0 && p.initialViewportEnd !== void 0 && p.initialViewportStart >= p.initialViewportEnd) throw Error("[vue-timeline-chart] Invalid props: initialViewportStart must be smaller than initialViewportEnd");
			if (p.viewportMin !== void 0 && p.viewportMax !== void 0 && p.viewportMin >= p.viewportMax) throw Error("[vue-timeline-chart] Invalid props: viewportMin must be smaller than viewportMax");
		}
		function W(e, t) {
			if (e === void 0 && t === void 0) {
				console.warn("[vue-timeline-chart] setViewport: both start and end are undefined. No viewport will be set.");
				return;
			}
			let n = e === void 0 ? w.value : p.viewportMin === void 0 ? e : Math.max(e, p.viewportMin), r = t === void 0 ? T.value : p.viewportMax === void 0 ? t : Math.min(t, p.viewportMax), i = r - n;
			if (p.minViewportDuration !== void 0 && i < p.minViewportDuration) {
				let e = p.minViewportDuration - i;
				n -= e * .5, r += e * .5;
			} else if (p.maxViewportDuration !== void 0 && i > p.maxViewportDuration) {
				let e = p.maxViewportDuration - i;
				n -= e * .5, r += e * .5;
			}
			w.value = Math.round(n), T.value = Math.round(r);
		}
		function _e(e) {
			if (U(), J.stop(), v("wheel", e), e.deltaY === 0 && e.preventDefault(), e.shiftKey) {
				e.preventDefault(), H((e.deltaY === 0 && e.deltaX !== 0 ? e.deltaX : e.deltaY) * (e.deltaMode === 0 ? 1 : 18), e);
				return;
			}
			if (e.deltaX !== 0) {
				H(e.deltaX * (e.deltaMode === 0 ? 1 : 18), e);
				return;
			}
			if (!(e.metaKey || e.ctrlKey)) return;
			e.preventDefault();
			let t = (e.clientX - D.value) / C.value, n = p.maxZoomSpeed ? Math.max(-p.maxZoomSpeed, Math.min(p.maxZoomSpeed, e.deltaY * (e.deltaMode === 0 ? 1 : 10))) : e.deltaY * (e.deltaMode === 0 ? 1 : 10);
			ve(Math.round(-E.value * .01 * n), t, e);
		}
		function ve(e, t = .5, n) {
			e > 0 ? e = E.value - e < p.minViewportDuration ? E.value - p.minViewportDuration : e : p.maxViewportDuration && (e = E.value - e > p.maxViewportDuration ? -(p.maxViewportDuration - E.value) : e);
			let r = e * t, i = e - r, a = w.value + r, o = T.value - i;
			a >= o ? console.error("Rounding issue probably occured while zooming.\n\nSetting different values for minViewportDuration and maxViewportDuration might help.") : (W(a, o), je(n));
		}
		function G(e) {
			let t;
			t = "touches" in e ? Array.from(e.touches).reduce((e, t) => e + t.clientX, 0) / e.touches.length : e.clientX;
			let n = (t - D.value) / C.value;
			return w.value + E.value * n;
		}
		function K(e) {
			let t;
			if ("touches" in e) {
				let n = e.type === "touchend", r = n ? e.changedTouches : e.touches;
				if (r.length !== 1 || n && e.touches.length > 0) return null;
				t = r[0];
			} else t = e;
			if (!ie.value) return null;
			let n = we(ie.value.children, p.groups.length, t);
			return p.groups[n] ?? null;
		}
		let { state: q, setLastTouchX: ye, setInitialTouchList: be } = Te({
			viewportStart: w,
			viewportEnd: T
		}), J = Ae({
			onFling: H,
			config: () => p.momentum
		});
		function xe(e) {
			if (e.touches.length === 2 && q.initialPinchDistance !== null && q.initialTouchViewportStart !== null && q.initialTouchViewportEnd !== null) {
				let [t, n] = [...e.touches].sort((e, t) => e.clientX - t.clientX), [r, i] = [t, n].map((e) => [...q.initialTouchList].find((t) => t.identifier === e.identifier)), a = Ce(t, n) / q.initialPinchDistance, o = (r.screenX + i.screenX) / 2, s = -((t.screenX + n.screenX) / 2 - o) / ae.value, c = (o - D.value) / C.value, l = q.initialTouchViewportEnd - q.initialTouchViewportStart, u = l / a, d = u - l, f = q.initialTouchViewportStart - d * c + s;
				W(f, f + u);
			} else if (e.touches.length === 1) {
				let [t] = e.touches;
				q.lastTouchX === null ? q.lastTouchX = t.clientX : (H(q.lastTouchX - t.clientX, e), ye(e)), J.track(t.clientX, e.timeStamp);
			}
			v("touchmove", {
				time: G(e),
				event: e,
				group: K(e)
			});
		}
		function Ee(e) {
			e.touches.length === 1 ? J.reset(e.touches[0].clientX, e.timeStamp) : J.stop(), be(e), ye(e), v("touchstart", {
				time: G(e),
				event: e,
				group: K(e)
			});
		}
		function De(e) {
			e.touches.length === 0 && J.release(e.timeStamp), ke(e), v("touchend", {
				event: e,
				group: K(e)
			});
		}
		function Oe(e) {
			J.stop(), ke(e);
		}
		function ke(e) {
			e.touches.length === 1 && J.reset(e.touches[0].clientX, e.timeStamp), ye(e), be(e);
		}
		function Y(e, t = null) {
			v("pointerdown", {
				time: G(e),
				event: e,
				item: t,
				group: K(e)
			});
		}
		function X(e, t = null) {
			v("pointermove", {
				time: G(e),
				event: e,
				item: t,
				group: K(e)
			});
		}
		function Z(e, t = null) {
			v("pointerup", {
				time: G(e),
				event: e,
				item: t,
				group: K(e)
			});
		}
		function Q(e, t = null) {
			v("click", {
				time: G(e),
				event: e,
				item: t,
				group: K(e)
			});
		}
		function $(e, t = null) {
			v("contextmenu", {
				time: G(e),
				event: e,
				item: t,
				group: K(e)
			});
		}
		function je(e) {
			v("mousemoveTimeline", {
				time: G(e),
				event: e,
				group: K(e)
			});
		}
		function Me(e) {
			v("mouseleaveTimeline", { event: e });
		}
		return (t, s) => (m(), r("div", Fe, [i("div", {
			ref_key: "timelineEl",
			ref: S,
			class: "timeline",
			onWheel: _e,
			onClick: Q,
			onTouchmove: xe,
			onTouchstart: Ee,
			onTouchend: De,
			onTouchcancel: Oe,
			onPointermove: X,
			onPointerdown: Y,
			onPointerup: Z,
			onContextmenu: x($, ["prevent"]),
			onMousemove: je,
			onMouseleave: Me
		}, [i("div", Ie, [
			g(t.$slots, "timestamps-before", { scale: y(R) }, void 0, !0),
			(m(!0), r(e, null, h(y(fe), (e, n) => (m(), r("div", {
				key: e,
				class: u(["timestamp", pe(e)]),
				style: d({ "--_left": `${z.value[n]}px` })
			}, [g(t.$slots, "timestamp", {
				timestamp: e,
				scale: y(R)
			}, () => [a(ee(o.renderTimestampLabel(e, y(R))), 1)], !0)], 6))), 128)),
			g(t.$slots, "timestamps-after", { scale: y(R) }, void 0, !0),
			(m(!0), r(e, null, h(j.value.filter((e) => e.group === "_timestamps"), (e) => (m(), r("div", {
				key: e.id,
				"data-item-id": e.id,
				style: d(L(e, !0)),
				class: u([e.type, e.className])
			}, [g(t.$slots, "marker", { item: e }, void 0, !0)], 14, Le))), 128)),
			(m(!0), r(e, null, h(A.value.filter((e) => e.group === "_timestamps" && e.type === "marker"), (e) => (m(), r("div", {
				key: e.id,
				"data-item-id": e.id,
				style: d(L(e)),
				class: u([e.type, e.className])
			}, [g(t.$slots, "marker", { item: e }, void 0, !0)], 14, Re))), 128))
		]), i("div", {
			ref_key: "groupsEl",
			ref: ie,
			class: "groups"
		}, [
			(m(!0), r(e, null, h(o.groups, (n) => (m(), r("div", {
				key: n.id,
				class: u(["group", n.className]),
				style: d(y(ce).get(n.id)),
				"data-group-id": n.id
			}, [
				i("div", { class: u(["group-label", { fixed: o.fixedLabels }]) }, [g(t.$slots, "group-label", { group: n }, () => [a(ee(n.label), 1)], !0)], 2),
				i("div", { class: u(["group-items", { stacked: (y(N).get(n.id)?.laneCount ?? 0) > 0 }]) }, [g(t.$slots, `items-${n.id}`, {
					group: n,
					itemsInViewport: A.value.filter((e) => e.group === n.id),
					viewportStart: w.value,
					viewportEnd: T.value,
					stacking: y(N).get(n.id)
				}, () => [(m(!0), r(e, null, h(ue.value.get(n.id) ?? [], ({ item: e, laneAssignment: n }) => (m(), r("div", {
					key: e.id,
					"data-item-id": e.id,
					style: d(L(e)),
					class: u([
						"item",
						e.type,
						e.className,
						{
							active: o.activeItems.includes(e.id),
							stacked: !!n,
							overlapping: !!n?.isStacked
						}
					]),
					onClick: x((t) => Q(t, e), ["stop"]),
					onPointermove: x((t) => X(t, e), ["stop"]),
					onPointerdown: x((t) => Y(t, e), ["stop"]),
					onPointerup: x((t) => Z(t, e), ["stop"]),
					onContextmenu: x((t) => $(t, e), ["prevent", "stop"])
				}, [g(t.$slots, "item", {
					item: e,
					lane: n?.lane ?? 0,
					stackSize: n?.stackSize ?? 1,
					isStacked: !!n?.isStacked
				}, void 0, !0)], 46, Be))), 128))], !0)], 2),
				(m(!0), r(e, null, h(A.value.filter((e) => e.group === n.id && e.type === "background"), (e) => (m(), r("div", {
					key: e.id,
					"data-item-id": e.id,
					style: d(L(e)),
					class: u([e.type, e.className]),
					onClick: x((t) => Q(t, e), ["stop"]),
					onPointermove: x((t) => X(t, e), ["stop"]),
					onPointerdown: x((t) => Y(t, e), ["stop"]),
					onPointerup: x((t) => Z(t, e), ["stop"]),
					onContextmenu: x((t) => $(t, e), ["prevent", "stop"])
				}, null, 46, Ve))), 128)),
				(m(!0), r(e, null, h(j.value.filter((e) => e.group === n.id), (e) => (m(), r("div", {
					key: e.id,
					"data-item-id": e.id,
					style: d(L(e, !0)),
					class: u([e.type, e.className])
				}, [g(t.$slots, "marker", { item: e }, void 0, !0)], 14, He))), 128))
			], 14, ze))), 128)),
			M.value.length > 0 ? (m(), r("div", Ue, [(m(!0), r(e, null, h(M.value, (e) => (m(), r("div", {
				key: e.id,
				"data-item-id": e.id,
				style: d(L(e)),
				class: u([e.type, e.className]),
				onClick: x((t) => Q(t, e), ["stop"]),
				onPointermove: x((t) => X(t, e), ["stop"]),
				onPointerdown: x((t) => Y(t, e), ["stop"]),
				onPointerup: x((t) => Z(t, e), ["stop"]),
				onContextmenu: x((t) => $(t, e), ["prevent", "stop"])
			}, null, 46, We))), 128))])) : n("", !0),
			se.value.length > 0 ? (m(), r("div", Ge, [(m(!0), r(e, null, h(se.value, (e) => (m(), r("div", {
				key: e.id,
				"data-item-id": e.id,
				style: d(L(e, !0)),
				class: u([e.type, e.className])
			}, [g(t.$slots, "marker", { item: e }, void 0, !0)], 14, Ke))), 128))])) : n("", !0)
		], 512)], 544)]));
	}
}), [["__scopeId", "data-v-157817fb"]]);
export { qe as Timeline };
