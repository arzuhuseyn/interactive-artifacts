const score = document.querySelector("output");
function change(points) {
  score.value = Math.max(0, Math.min(21, Number(score.value) + points));
}
document.querySelector("#one").onclick = () => change(1);
document.querySelector("#three").onclick = () => change(3);
document.querySelector("#undo").onclick = () => change(-1);
document.querySelector("#reset").onclick = () => { score.value = 0; };
