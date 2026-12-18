/* tf-motion.js - lightweight, dependency-free motion layer.
   Adds entrance animations, scroll-triggered reveals, subtle parallax, animated counters,
   tap feedback and optional CSS 3D tilt. Honours prefers-reduced-motion and never changes layout. */
(function () {
  'use strict';
  var doc = document;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var root = doc.documentElement;
  root.classList.add('tf-js');
  if (reduce) { root.classList.add('tf-reduced'); }

  function ready(fn) { if (doc.readyState !== 'loading') fn(); else doc.addEventListener('DOMContentLoaded', fn); }

  ready(function () {
    // Scroll progress bar (decorative, pointer-events none)
    var bar = doc.createElement('div');
    bar.className = 'tf-progress';
    bar.setAttribute('aria-hidden', 'true');
    doc.body.appendChild(bar);
    var ticking = false;
    var parallax = [].slice.call(doc.querySelectorAll('[data-tf-parallax]'));
    function onScroll() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        var h = root.scrollHeight - root.clientHeight;
        var p = h > 0 ? (window.scrollY || root.scrollTop) / h : 0;
        bar.style.transform = 'scaleX(' + Math.max(0, Math.min(1, p)).toFixed(4) + ')';
        if (!reduce) {
          var vh = window.innerHeight;
          parallax.forEach(function (el) {
            var r = el.getBoundingClientRect();
            var speed = parseFloat(el.getAttribute('data-tf-parallax')) || 0.12;
            var mid = r.top + r.height / 2 - vh / 2;
            el.style.setProperty('--tf-py', (-mid * speed).toFixed(1) + 'px');
          });
        }
        ticking = false;
      });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    onScroll();

    // Tap feedback ripple on buttons
    if (!reduce) {
      doc.addEventListener('pointerdown', function (e) {
        var b = e.target.closest && e.target.closest('button, .btn, [role=button], [role=tab]');
        if (!b || b.disabled) return;
        var cs = getComputedStyle(b);
        if (cs.position === 'static') b.style.position = 'relative';
        var r = b.getBoundingClientRect();
        var s = doc.createElement('span');
        s.className = 'tf-ripple';
        var size = Math.max(r.width, r.height);
        s.style.width = s.style.height = size + 'px';
        s.style.left = (e.clientX - r.left - size / 2) + 'px';
        s.style.top = (e.clientY - r.top - size / 2) + 'px';
        b.appendChild(s);
        setTimeout(function () { s.remove(); }, 650);
      }, { passive: true });
    }

    // Scroll-triggered reveals
    var revealSel = 'main section, main article, main aside, body > section, footer, .tf-reveal';
    var items = [].slice.call(doc.querySelectorAll(revealSel)).filter(function (el) {
      if (el.closest('[hidden]')) return false;
      if (el.parentElement && el.parentElement.closest('main section, main article')) return false;
      var cs = getComputedStyle(el);
      if (cs.position === 'fixed' || cs.position === 'sticky' || cs.display === 'none') return false;
      if (el.querySelector('canvas, .leaflet-container, .maplibregl-map')) return false; // never transform map/canvas hosts
      return true;
    });
    function countUp(scope) {
      if (reduce) return;
      var nums = [].slice.call(scope.querySelectorAll('[data-tf-count], .tf-count'));
      nums.forEach(function (el) {
        if (el.__tfCounted) return;
        var raw = el.textContent.trim();
        var m = raw.match(/^([^\d-]*)(-?[\d,]+(?:\.\d+)?)(.*)$/);
        if (!m) return;
        el.__tfCounted = true;
        var target = parseFloat(m[2].replace(/,/g, ''));
        if (!isFinite(target)) return;
        var decimals = (m[2].split('.')[1] || '').length;
        var grouped = m[2].indexOf(',') !== -1;
        var start = performance.now(), dur = 1100;
        function step(now) {
          var t = Math.min(1, (now - start) / dur);
          var e = 1 - Math.pow(1 - t, 3);
          var v = target * e;
          var txt = grouped ? v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : v.toFixed(decimals);
          el.textContent = m[1] + txt + m[3];
          if (t < 1) requestAnimationFrame(step); else el.textContent = raw;
        }
        requestAnimationFrame(step);
      });
    }
    if ('IntersectionObserver' in window && !reduce) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) {
            en.target.classList.add('tf-in');
            countUp(en.target);
            io.unobserve(en.target);
          }
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
      items.forEach(function (el, i) {
        var r = el.getBoundingClientRect();
        el.classList.add('tf-reveal');
        el.style.setProperty('--tf-delay', Math.min(i, 4) * 60 + 'ms');
        if (r.top < window.innerHeight * 0.92) {
          // already visible: play an entrance animation instead of hiding
          el.classList.add('tf-enter');
          el.classList.add('tf-in');
          countUp(el);
        } else {
          io.observe(el);
        }
      });
      // elements that never intersect (e.g. hidden tabs) should not stay invisible
      setTimeout(function () { items.forEach(function (el) { if (el.offsetParent === null) el.classList.add('tf-in'); }); }, 4000);
    } else {
      items.forEach(function (el) { el.classList.add('tf-in'); });
    }

    // CSS 3D tilt for elements marked data-tf-tilt (pointer devices only)
    if (!reduce && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      [].slice.call(doc.querySelectorAll('[data-tf-tilt]')).forEach(function (el) {
        el.classList.add('tf-tilt');
        el.addEventListener('pointermove', function (e) {
          var r = el.getBoundingClientRect();
          var x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
          el.style.setProperty('--tf-rx', (-y * 8).toFixed(2) + 'deg');
          el.style.setProperty('--tf-ry', (x * 10).toFixed(2) + 'deg');
        });
        el.addEventListener('pointerleave', function () { el.style.setProperty('--tf-rx', '0deg'); el.style.setProperty('--tf-ry', '0deg'); });
      });
    }
  });
})();
