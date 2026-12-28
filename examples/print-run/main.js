"use strict";
// Only text and bounded numbers from the data file enter the document.
async function start() {
  const request = await fetch("values.json");
  if (!request.ok) throw Error("Missing calculator data");
  const {title,description,output,display,controls} = await request.json();
  document.querySelector("h1").textContent = title;
  document.querySelector("p").textContent = description;
  document.querySelector("span").textContent = output;
  const form = document.querySelector("form");
  form.onsubmit = event => event.preventDefault();
  const inputs = controls.map(c => {
    const label = document.createElement("label");
    label.textContent = c.label;
    const input = document.createElement("input");
    input.type = c.kind === "stepper" ? "number" : "range";
    input.min = c.min;
    input.max = c.max;
    input.defaultValue = c.initial;
    label.append(input, document.createElement("b"));
    form.append(label);
    return input;
  });
  const canvas = document.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const colors = ["#77f8d3","#b8a2ff","#ffb27b","#eeeaff"];
  function draw() {
    const values = inputs.map((input,i) => {
      const field = controls[i];
      const v = Math.max(field.min,Math.min(field.max,Math.round(Number(input.value))));
      input.nextSibling.textContent = v;
      return v;
    });
    let total = values[0];
    for (let i=1;i<values.length;i++) {
      const op = controls[i].op;
      total = op === "multiply" ? total*values[i] : op === "subtract" ? total-values[i] : total+values[i];
    }
    document.querySelector("output").value = String(total);
    ctx.clearRect(0,0,960,210);
    if (display === "grid") {
      const [x,y] = values;
      for(let i=0;i<x*y;i++){
        ctx.fillStyle=colors[Math.floor(i/x)%4];
        ctx.fillRect(i%x*960/x,Math.floor(i/x)*210/y,940/x,185/y);
      }
    } else {
      values.forEach((v,i)=>{
        ctx.fillStyle=colors[i];
        const c = controls[i];
        ctx.fillRect(0, i*210/values.length, 8+952*(v-c.min)/(c.max-c.min), 160/values.length);
      });
    }
  }
  form.oninput=draw;
  form.onchange=() => { for(const input of inputs) input.value=input.nextSibling.textContent; draw(); };
  document.querySelector("#reset").onclick=()=>{form.reset();draw();};
  draw();
}
start().catch(()=>{document.querySelector("p").textContent="Unable to load calculator data.";});
