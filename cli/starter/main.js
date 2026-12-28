const count = document.querySelector('output');
document.querySelector('#add').onclick = () => { count.value = Number(count.value) + 1; };
document.querySelector('#reset').onclick = () => { count.value = 0; };
