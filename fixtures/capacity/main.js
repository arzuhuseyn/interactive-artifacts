const launches = document.querySelector('#launches');
const size = document.querySelector('#size');
function render() {
  const n = Number(launches.value), m = Number(size.value);
  const valid = launches.value !== '' && size.value !== '' && Number.isInteger(n) &&
    n >= 0 && n <= 1e9 && m >= 0 && m <= 16;
  document.querySelector('output').textContent = valid ?
    (n*m/1024).toFixed(2) + ' GiB/day' : 'Enter a whole launch count and a size from 0 to 16 MiB.';
}
for (const field of [launches,size]) field.addEventListener('input',render);
render();
