import { validIsoDate } from "/lib/order-search.mjs";

export const bogotaDay = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone:"America/Bogota", year:"numeric", month:"2-digit", day:"2-digit" }).format(now);
export const displayDay = iso => iso ? iso.split("-").reverse().join("/") : "";
export function inputDay(text) {
  if (!text.trim()) return "";
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(text.trim())) throw new TypeError("Fecha inválida. Utiliza DD/MM/AAAA.");
  const iso = text.trim().split("/").reverse().join("-");
  if (!validIsoDate(iso)) throw new TypeError("Fecha inválida. Utiliza DD/MM/AAAA.");
  return iso;
}
export function monthDays(year, month) {
  return { offset:(new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7, days:new Date(Date.UTC(year, month + 1, 0)).getUTCDate() };
}
export function shippingText(order) {
  return [["Nombre",order.customer_name],["Documento",order.document_number],["Teléfono",order.customer_phone],["Correo",order.customer_email],["Dirección",order.shipping_address],["Complementos o indicaciones",order.shipping_address_detail],["Departamento",order.shipping_region],["Ciudad",order.shipping_city]].map(([label,value]) => `${label}: ${value || "No registrado"}`).join("\n");
}

export function attachCalendar(root, onChange) {
  const input = root.querySelector("input"), toggle = root.querySelector("button"), popup = root.querySelector(".calendar-popover");
  let year, month;
  const create = (tag, text) => { const e=document.createElement(tag); if(text!=null)e.textContent=text; return e; };
  const close = () => { popup.hidden=true; toggle.setAttribute("aria-expanded","false"); };
  function render() {
    popup.replaceChildren();
    const nav=create("div"); nav.className="calendar-nav";
    const previous=create("button","‹"), next=create("button","›");
    previous.type=next.type="button"; previous.setAttribute("aria-label","Mes anterior"); next.setAttribute("aria-label","Mes siguiente");
    const months=create("select"), years=create("select"); months.setAttribute("aria-label","Mes"); years.setAttribute("aria-label","Año");
    for(let m=0;m<12;m++){const o=create("option",new Intl.DateTimeFormat("es-CO",{month:"long",timeZone:"UTC"}).format(new Date(Date.UTC(2026,m,1))));o.value=m;months.append(o);}
    for(let y=1900;y<=Math.max(Number(bogotaDay().slice(0,4))+1,year);y++){const o=create("option",String(y));o.value=y;years.append(o);}
    months.value=month;years.value=year;
    const move = delta => { const d=new Date(Date.UTC(year,month+delta,1)); if(d.getUTCFullYear()<1900||d.getUTCFullYear()>9999)return;year=d.getUTCFullYear();month=d.getUTCMonth();render();popup.querySelector(delta<0?'.calendar-nav button:first-child':'.calendar-nav button:last-child').focus(); };
    previous.addEventListener("click",()=>move(-1));next.addEventListener("click",()=>move(1));
    months.addEventListener("change",()=>{month=Number(months.value);render();popup.querySelector('select[aria-label="Mes"]').focus();});years.addEventListener("change",()=>{year=Number(years.value);render();popup.querySelector('select[aria-label="Año"]').focus();});
    nav.append(previous,months,years,next);popup.append(nav);
    const grid=create("div");grid.className="calendar-grid";
    for(const day of ["L","M","X","J","V","S","D"])grid.append(create("span",day));
    const {offset,days}=monthDays(year,month);for(let i=0;i<offset;i++)grid.append(create("span",""));
    for(let d=1;d<=days;d++){
      const iso=`${year}-${String(month+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
      const button=create("button",String(d));button.type="button";button.setAttribute("aria-label",displayDay(iso));button.setAttribute("aria-pressed",String(input.value===displayDay(iso)));
      if(iso===bogotaDay())button.setAttribute("aria-current","date");
      button.addEventListener("click",()=>{input.value=displayDay(iso);close();toggle.focus();onChange();});grid.append(button);
    }
    popup.append(grid);
  }
  function open(focusCalendar = true) {
    document.querySelectorAll(".calendar-popover").forEach(p=>{p.hidden=true;});
    document.querySelectorAll(".calendar-toggle").forEach(b=>b.setAttribute("aria-expanded","false"));
    let iso=bogotaDay();try{iso=inputDay(input.value)||iso;}catch{}
    [year,month]=iso.split("-").map(Number);month-=1;render();popup.hidden=false;toggle.setAttribute("aria-expanded","true");if(focusCalendar)popup.querySelector("select").focus();
  }
  toggle.addEventListener("click",()=>{if(popup.hidden)open();else close();});
  root.querySelector(".date-control").addEventListener("click",event=>{
    if(!event.target.closest("button")&&popup.hidden)open(false);
  });
  input.addEventListener("keydown",event=>{if(event.key==="ArrowDown"){event.preventDefault();open();}});
  root.addEventListener("keydown",event=>{if(event.key==="Escape"){close();toggle.focus();}});
  // The clicked arrow may have been replaced during render; use its original event path.
  document.addEventListener("click",event=>{if(!event.composedPath().includes(root))close();});
  return close;
}
