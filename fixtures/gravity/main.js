const radius = document.querySelector('#radius');
const context = document.querySelector('canvas').getContext('2d');
function render() {
  const r = Number(radius.value);
  const g = 6.67430e-11 * 5.972e24 / (6371000 * r) ** 2;
  document.querySelector('output').textContent = r.toFixed(1) + ' × Earth radius · ' + g.toFixed(2) + ' m/s²';
  context.clearRect(0,0,620,270);
  for (const [size, color] of [[120,'#204357'],[60,'#46677f'],[60*r,'#6ae3ce']]) {
    context.beginPath();
    context.arc(310,135,size,0,2*Math.PI);
    context.strokeStyle = color;
    context.lineWidth = size === 60*r ? 4 : 1;
    context.stroke();
  }
}
radius.addEventListener('input',render);
render();
