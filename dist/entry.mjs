const main = document.querySelector('#workspace')
const home = location.pathname === '/' && (!location.hash || location.hash === '#home')
if (home) {
  document.title = 'Chainova · MergePay Agent'
  document.querySelector('nav a[href="/"]').setAttribute('aria-current','page')
  main.id = 'main'
  main.tabIndex = -1
  main.dataset.localHome = ''
  window.addEventListener('hashchange', event => {
    if (!location.hash || location.hash === '#home') return
    event.stopImmediatePropagation()
    location.replace('/local.html'+location.hash)
  })
  await import('./app.mjs')
  main.querySelector('.receipt')?.setAttribute('href','/prototype.html#bounty/7')
} else {
  if (location.pathname === '/') history.replaceState(null,'','/local.html'+location.hash)
  const style = document.createElement('link')
  style.rel = 'stylesheet'
  style.href = '/local.css'
  document.head.append(style)
  await import('./local.mjs')
}
