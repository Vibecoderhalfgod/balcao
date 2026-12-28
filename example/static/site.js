// The clinic website. Everything about bookings and questions is in the Balcão widget.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const body = document.body;
const head = $('.head');
const burger = $('.burger');
const nav = $('.nav');

// The header hides on scroll down and comes back on scroll up.
let last = 0;
let waiting = false;
addEventListener('scroll', () => {
  if (waiting) return;
  waiting = true;
  requestAnimationFrame(() => {
    waiting = false;
    const y = scrollY;
    if (body.classList.contains('open')) return;
    head.classList.toggle('up', y > 500 && y > last + 4 && !head.contains(document.activeElement));
    if (Math.abs(y - last) > 4) last = y;
  });
}, { passive: true });

const menu = (open) => {
  body.classList.toggle('open', open);
  burger.setAttribute('aria-expanded', open);
  burger.textContent = open ? 'Fechar' : 'Menu';
};
burger.addEventListener('click', () => menu(!body.classList.contains('open')));
nav.addEventListener('click', (e) => e.target.closest('a, button') && menu(false));
document.addEventListener('keydown', (e) => {
  if (!body.classList.contains('open')) return;
  if (e.key === 'Escape') {
    menu(false);
    burger.focus();
  }
  if (e.key === 'Tab') {
    const stops = [burger, ...$$('a, button', nav)];
    e.preventDefault();
    stops[(stops.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
  }
});

// The picture follows the treatment under the pointer.
for (const list of $$('.tx')) {
  const pictures = $$('.stack img', list);
  const follow = (e) => {
    const i = $$('.rows a', list).indexOf(e.target.closest('a'));
    if (i >= 0) pictures.forEach((p, j) => p.classList.toggle('on', i === j));
  };
  list.addEventListener('pointerover', follow);
  list.addEventListener('focusin', follow);
}

// Two attributes connect any element to the widget: data-ask and data-book.
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-ask], [data-book]');
  if (!el || !window.Balcao) return;
  if (el.dataset.ask !== undefined) window.Balcao.open(el.dataset.ask || undefined);
  else window.Balcao.book(el.dataset.book || undefined);
});
$('.ask')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('.ask input');
  window.Balcao?.open(input.value.trim() || undefined);
  input.value = '';
});

// The floating button hides where the page already has a way to ask.
const seen = new Set();
const watch = new IntersectionObserver((entries) => {
  for (const x of entries) x.isIntersecting ? seen.add(x.target) : seen.delete(x.target);
  body.classList.toggle('has-ask', seen.size > 0);
}, { rootMargin: '0px 0px -30% 0px' });
$$('.hero, footer .btn').forEach((x) => watch.observe(x));
for (const y of $$('.year')) y.textContent = new Date().getFullYear();
