/* The site's only HTML-escaping helper. Every page loads it before any script that builds markup;
 * tests/escape-contracts.mjs fails if another site script defines its own copy.
 * null and undefined become an empty string. */
(function (root) {
  'use strict';
  var ENTITY = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  root.EE_ESC = function (value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) { return ENTITY[c]; });
  };
})(typeof window !== 'undefined' ? window : globalThis);
