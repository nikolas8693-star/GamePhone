/* Polyfill per Safari/iOS datati (iOS 9-12) */
(function () {
  var T = [Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array];
  T.forEach(function (C) {
    if (!C) return;
    var P = C.prototype;
    if (!P.slice) P.slice = function (a, b) { var s = Array.prototype.slice.call(this, a, b); return new C(s); };
    if (!P.fill) P.fill = function (v, a, b) { var l = this.length; a = a == null ? 0 : (a < 0 ? Math.max(l + a, 0) : Math.min(a, l)); b = b == null ? l : (b < 0 ? Math.max(l + b, 0) : Math.min(b, l)); for (var i = a; i < b; i++) this[i] = v; return this; };
    if (!P.forEach) P.forEach = Array.prototype.forEach;
  });
  if (!String.prototype.padStart) String.prototype.padStart = function (n, c) { var s = String(this); c = c == null ? ' ' : String(c); while (s.length < n) s = c + s; return s.slice(s.length - Math.max(n, String(this).length)); };
  if (!Math.imul) Math.imul = function (a, b) { var ah = (a >>> 16) & 0xffff, al = a & 0xffff, bh = (b >>> 16) & 0xffff, bl = b & 0xffff; return ((al * bl) + (((ah * bl + al * bh) << 16) >>> 0) | 0); };
  if (!Object.assign) Object.assign = function (t) { for (var i = 1; i < arguments.length; i++) { var s = arguments[i]; if (s) for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k)) t[k] = s[k]; } return t; };
  if (!Array.from) Array.from = function (a) { return Array.prototype.slice.call(a); };
  if (window.Element && !Element.prototype.matches) Element.prototype.matches = Element.prototype.webkitMatchesSelector || Element.prototype.msMatchesSelector;
  if (window.Element && !Element.prototype.closest) Element.prototype.closest = function (s) { var e = this; while (e && e.nodeType === 1) { if (e.matches(s)) return e; e = e.parentNode; } return null; };
  if (window.Element && !Element.prototype.remove) Element.prototype.remove = function () { if (this.parentNode) this.parentNode.removeChild(this); };
  if (!window.requestAnimationFrame) { window.requestAnimationFrame = window.webkitRequestAnimationFrame || function (f) { return setTimeout(function () { f(Date.now()); }, 16); }; window.cancelAnimationFrame = window.webkitCancelAnimationFrame || clearTimeout; }
  if (!window.performance) window.performance = {};
  if (!performance.now) { var t0 = Date.now(); performance.now = function () { return Date.now() - t0; }; }
  if (!ArrayBuffer.prototype.slice) ArrayBuffer.prototype.slice = function (a, b) { var u = new Uint8Array(this); var r = Array.prototype.slice.call(u, a, b); return new Uint8Array(r).buffer; };
  if (!window.Promise) document.documentElement.className += ' no-promise';
})();
