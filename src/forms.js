/*
 * Book-a-demo forms.
 *
 * NOT CONNECTED YET: submitLead() below only logs the enquiry. To go live,
 * send `data` somewhere (a Cloudflare Pages Function at /api/lead, a CRM
 * form endpoint, etc.) and return a promise that rejects on failure.
 */
(function () {
  'use strict';

  function submitLead(data) {
    console.info('[demo form] not connected yet, nothing sent:', data);
    return Promise.resolve();
  }

  function collect(form) {
    var data = {};
    var fd = new FormData(form);
    fd.forEach(function (v, k) {
      if (k in data) data[k] = [].concat(data[k], v);
      else data[k] = v;
    });
    data.page = location.pathname;
    return data;
  }

  document.querySelectorAll('form[data-lead-form]').forEach(function (form) {
    var status = form.parentNode.querySelector('[data-lead-status]');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var button = form.querySelector('button[type="submit"]');
      if (button) button.disabled = true;
      submitLead(collect(form)).then(function () {
        form.hidden = true;
        if (status) {
          status.hidden = false;
          status.focus();
        }
      }, function () {
        if (button) button.disabled = false;
        alert('Sorry, that didn’t send. Please call us on 01954 233 232.');
      });
    });
  });
})();
