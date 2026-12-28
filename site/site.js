const inputs = [...document.querySelectorAll("input[type=range]")];
const canvas = document.querySelector("canvas");
const ctx = canvas.getContext("2d");
function draw() {
  const [a,b] = inputs.map(el => Number(el.value));
  inputs.forEach(el => el.nextElementSibling.textContent = el.value);
  document.querySelector("output").value = a*b;
  const cols = Math.ceil(Math.sqrt(a*b*2.15));
  const rows = Math.ceil(a*b/cols);
  const size = Math.min(880/cols,390/rows);
  ctx.fillStyle = "#191919";
  ctx.fillRect(0,0,920,430);
  for(let i=0;i<a*b;i++){
    ctx.save();
    ctx.translate(460+((i%cols)-(cols-1)/2)*size,215+(Math.floor(i/cols)-(rows-1)/2)*size);
    ctx.scale(size*.95,size*.95);
    ctx.rotate((i*b+Math.floor(i/cols)+a)*Math.PI/2);
    ctx.fillStyle = ["#78f8d4","#b49aff","#ff8067","#ffde83"][(i+Math.floor(i/cols)+a)%4];
    ctx.fillRect(-.5,-.5,1,1);
    ctx.fillStyle="#191919";
    ctx.beginPath();
    if(i%3===0) ctx.arc(0,0,.37,0,2*Math.PI);
    else {ctx.moveTo(-.5,-.5);ctx.arc(-.5,-.5,1,0,Math.PI/2);}
    ctx.fill();
    ctx.restore();
  }
}
inputs.forEach(el => el.addEventListener("input", draw));
document.querySelector("#reset").onclick = () => {
  inputs.forEach(el => el.value = el.defaultValue);
  draw();
};
draw();
document.querySelector("#values").textContent = "{\n  \"title\": \"Print run\",\n  \"description\": \"Plan the number of prints in an edition.\",\n  \"display\": \"number\",\n  \"output\": \"Total prints\",\n  \"controls\": [\n    {\n      \"label\": \"Editions\",\n      \"kind\": \"slider\",\n      \"min\": 1,\n      \"max\": 12,\n      \"initial\": 4,\n      \"op\": \"start\"\n    },\n    {\n      \"label\": \"Prints each\",\n      \"kind\": \"stepper\",\n      \"min\": 1,\n      \"max\": 50,\n      \"initial\": 10,\n      \"op\": \"multiply\"\n    }\n  ]\n}";
