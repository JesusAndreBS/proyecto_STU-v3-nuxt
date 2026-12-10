;(function () {
  'use strict'

  // Resalta en el menú lateral la sección visible mientras se hace scroll
  var links = Array.prototype.slice.call(document.querySelectorAll('.sidebar nav a[href^="#"]'))
  var targets = links
    .map(function (link) {
      var id = link.getAttribute('href').slice(1)
      var el = document.getElementById(id)
      return el ? { link: link, el: el } : null
    })
    .filter(Boolean)

  function setActive(link) {
    links.forEach(function (l) {
      l.classList.toggle('active', l === link)
    })
  }

  if ('IntersectionObserver' in window && targets.length) {
    var visible = new Map()
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          visible.set(entry.target, entry.isIntersecting ? entry.intersectionRatio : 0)
        })
        var best = null
        var bestRatio = 0
        visible.forEach(function (ratio, el) {
          if (ratio > bestRatio) {
            bestRatio = ratio
            best = el
          }
        })
        if (best) {
          var match = targets.find(function (t) {
            return t.el === best
          })
          if (match) setActive(match.link)
        }
      },
      { rootMargin: '0px 0px -60% 0px', threshold: [0, 0.25, 0.5, 0.75, 1] }
    )
    targets.forEach(function (t) {
      observer.observe(t.el)
    })
  }

  // Copiar bloques de código al hacer clic
  document.querySelectorAll('pre').forEach(function (block) {
    block.title = 'Clic para copiar'
    block.addEventListener('click', function () {
      var text = block.innerText
      if (!navigator.clipboard) return
      navigator.clipboard.writeText(text).then(function () {
        var original = block.style.outline
        block.style.outline = '2px solid #22c55e'
        setTimeout(function () {
          block.style.outline = original
        }, 450)
      })
    })
  })
})()
