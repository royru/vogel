const load = async f => (await fetch(f)).json();
const [birds, saved] = await Promise.all([load('../birds.json'), load('rejected.json')]);
const rejected = new Set(saved);
const out = document.getElementById('out');
const update = () => { out.value = JSON.stringify([...rejected], null, 1); };
for (const b of birds) {
  const h = document.createElement('h2');
  h.textContent = `${b.de} (${b.la})`;
  document.getElementById('sheet').append(h, ...b.images.map(i => {
    const img = new Image();
    img.loading = 'lazy';
    img.src = i.url.replace('/1920px-', '/330px-').replace('/original.', '/medium.');
    img.title = i.page;
    img.onclick = () => {
      if (img.classList.toggle('no')) rejected.add(i.page); else rejected.delete(i.page);
      update();
    };
    return img;
  }));
}
update();
