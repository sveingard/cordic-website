/*
 * dc-lite — a tiny renderer for the Cordic design-canvas components.
 *
 * The build (tools/build.mjs) uses it to pre-render every page to plain HTML.
 * In the browser it keeps the interactive parts working: each component's
 * renderVals() is re-run on setState() and only the marked "islands" of the
 * page are patched in place, so CSS animations and focus are left alone.
 *
 * Supported template syntax (a subset of the canvas format):
 *   {{a.b}}                        text and attribute holes
 *   <sc-for list="{{xs}}" as="x">  repeat children for each item
 *   <sc-if value="{{flag}}">       render children when truthy
 *   onClick="{{fn}}"               event handlers (any on* attribute)
 */
(function (root) {
  'use strict';

  var HOLE = /\{\{\s*([^{}]+?)\s*\}\}/g;
  var ONLY = /^\s*\{\{\s*([^{}]+?)\s*\}\}\s*$/;

  function lookup(scope, path) {
    if (path === 'true') return true;
    if (path === 'false') return false;
    var parts = path.split('.'), v = scope;
    for (var i = 0; i < parts.length; i++) {
      if (v == null) return undefined;
      v = v[parts[i]];
    }
    return v;
  }
  function str(v) { return v == null ? '' : String(v); }
  function interp(text, scope) {
    return text.replace(HOLE, function (_, p) { return str(lookup(scope, p)); });
  }
  function truthy(v) { return !!v && v !== 'false'; }
  function kids(n) {
    return Array.prototype.slice.call(n.localName === 'template' && n.content ? n.content.childNodes : n.childNodes);
  }

  function renderNodes(list, scope, out, ctx) {
    for (var i = 0; i < list.length; i++) renderNode(list[i], scope, out, ctx);
  }

  function renderNode(n, scope, out, ctx) {
    if (n.nodeType === 3) { out.push(ctx.doc.createTextNode(interp(n.nodeValue, scope))); return; }
    if (n.nodeType !== 1) return; // comments and the rest are dropped
    var tag = n.localName, m;

    if (tag === 'sc-for') {
      m = ONLY.exec(n.getAttribute('list') || '');
      var items = m ? lookup(scope, m[1]) : null;
      var as = n.getAttribute('as') || 'item';
      if (items && items.length) {
        for (var i = 0; i < items.length; i++) {
          var s = Object.create(scope);
          s[as] = items[i];
          renderNodes(kids(n), s, out, ctx);
        }
      }
      return;
    }
    if (tag === 'sc-if') {
      m = ONLY.exec(n.getAttribute('value') || '');
      if (m && truthy(lookup(scope, m[1]))) renderNodes(kids(n), scope, out, ctx);
      return;
    }

    var el = n.cloneNode(false);
    var attrs = Array.prototype.slice.call(n.attributes);
    for (var a = 0; a < attrs.length; a++) {
      var name = attrs[a].name, val = attrs[a].value;
      if (/^hint-/.test(name)) { el.removeAttribute(name); continue; }
      if (/^on[a-z]+$/i.test(name) && ONLY.test(val)) {
        el.removeAttribute(name);
        if (ctx.live) {
          var fn = lookup(scope, ONLY.exec(val)[1]);
          if (typeof fn === 'function') (el.__dcOn || (el.__dcOn = {}))[name.slice(2).toLowerCase()] = fn;
        }
        continue;
      }
      if (val.indexOf('{{') !== -1) el.setAttribute(name, interp(val, scope));
    }
    var children = [];
    renderNodes(kids(n), scope, children, ctx);
    for (var c = 0; c < children.length; c++) el.appendChild(children[c]);
    out.push(el);
  }

  /* Patch `a` (live) to look like `b` (freshly rendered), keeping nodes where possible. */
  function morph(a, b) {
    if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.parentNode.replaceChild(b, a); return; }
    if (a.nodeType === 3) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
    if (a.nodeType !== 1) return;
    var i, aa = a.attributes, ba = b.attributes;
    for (i = aa.length - 1; i >= 0; i--) if (!b.hasAttribute(aa[i].name)) a.removeAttribute(aa[i].name);
    for (i = 0; i < ba.length; i++) if (a.getAttribute(ba[i].name) !== ba[i].value) a.setAttribute(ba[i].name, ba[i].value);
    a.__dcOn = b.__dcOn;
    var ac = a.childNodes, bc = Array.prototype.slice.call(b.childNodes);
    for (i = 0; i < bc.length; i++) {
      if (i < ac.length) morph(ac[i], bc[i]);
      else a.appendChild(bc[i]);
    }
    while (ac.length > bc.length) a.removeChild(a.lastChild);
  }

  /* Base class the canvas components extend. */
  function DCLogic(props) { this.props = props || {}; this.state = {}; }
  DCLogic.prototype.setState = function (patch) {
    var p = typeof patch === 'function' ? patch(this.state) : patch;
    for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) this.state[k] = p[k];
    if (this.__update) this.__update();
  };
  DCLogic.prototype.componentDidMount = function () {};
  DCLogic.prototype.componentWillUnmount = function () {};
  DCLogic.prototype.renderVals = function () { return {}; };

  /* Browser: wire up one component by id. Its island templates sit in <template data-dc-tpl="id:n">. */
  var delegated = {};
  function delegate(type) {
    if (delegated[type]) return;
    delegated[type] = true;
    document.addEventListener(type, function (e) {
      for (var el = e.target; el && el !== document; el = el.parentNode) {
        if (el.__dcOn && el.__dcOn[type]) { el.__dcOn[type].call(el, e); return; }
      }
    });
  }
  function mount(id, factory) {
    var tpls = document.querySelectorAll('template[data-dc-tpl^="' + id + ':"]');
    var islands = [];
    for (var i = 0; i < tpls.length; i++) {
      var key = tpls[i].getAttribute('data-dc-tpl');
      var live = document.querySelector('[data-dc-island="' + key + '"]');
      if (live) islands.push({ tpl: tpls[i].content.firstElementChild, live: live });
    }
    if (!islands.length) return null;
    var Component = factory(DCLogic);
    var c = new Component({});
    var ctx = { doc: document, live: true };
    c.__update = function () {
      var vals = c.renderVals();
      for (var j = 0; j < islands.length; j++) {
        var out = [];
        renderNode(islands[j].tpl, vals, out, ctx);
        morph(islands[j].live, out[0]);
      }
    };
    ['click', 'change', 'input'].forEach(delegate);
    c.__update();
    c.componentDidMount();
    return c;
  }

  var api = { render: renderNode, morph: morph, DCLogic: DCLogic, mount: mount, interp: interp, HOLE: HOLE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DCLite = api;
})(this);
