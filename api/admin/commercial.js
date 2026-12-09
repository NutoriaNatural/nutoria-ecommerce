import { isAdminRequest } from "../../lib/admin-auth.mjs";
import { commercialData, remissionOrder } from "../../lib/commercial-data.mjs";
import { salesReport, customerGroups } from "../../lib/commercial-metrics.mjs";

export default async function handler(request,response){
  response.setHeader("Cache-Control","no-store");response.setHeader("X-Content-Type-Options","nosniff");response.setHeader("X-Robots-Tag","noindex, nofollow");
  const json=(status,body)=>response.status(status).json(body);
  if(!isAdminRequest(request))return json(401,{error:"Acceso no autorizado."});
  const {report,from,to,status,q,page="1",id}=request.query||{};
  try{
    if(report==="remission"){
      if(request.method!=="POST"){response.setHeader("Allow","POST");return json(405,{error:"Método no permitido."});}
      if(request.headers?.origin&&new URL(request.headers.origin).host!==request.headers.host)return json(403,{error:"Origen no autorizado."});
      const orderId=request.body?.id;if(typeof orderId!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(orderId))throw new TypeError("Pedido inválido.");
      const order=await remissionOrder(orderId);
      if(request.body?.prepare===true)return json(200,{ready:true});
      const {remissionPdf}=await import("../../lib/commercial-documents.mjs");
      response.setHeader("Content-Type","application/pdf");response.setHeader("Content-Disposition",`inline; filename="Nutoria-remision-${order.remission.number}.pdf"`);
      return response.status(200).send(await remissionPdf(order));
    }
    if(request.method!=="GET"){response.setHeader("Allow","GET");return json(405,{error:"Método no permitido."});}
    if(report==="print"){
      if(typeof id!=="string"||!/^[a-f0-9-]{36}$/i.test(id))throw new TypeError("Pedido inválido.");
      const order=await remissionOrder(id,undefined,{create:false});const {remissionPrintHtml}=await import("../../lib/commercial-documents.mjs");response.setHeader("Content-Type","text/html; charset=utf-8");return response.status(200).send(remissionPrintHtml(order));
    }
    if(report==="export"){
      const data=await commercialData({status,q,from,to});const {ordersWorkbook}=await import("../../lib/commercial-documents.mjs");
      response.setHeader("Content-Type","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");response.setHeader("Content-Disposition",'attachment; filename="Nutoria-pedidos.xlsx"');return response.status(200).send(await ordersWorkbook(data));
    }
    if(!["sales","clients","client"].includes(report))throw new TypeError("Reporte inválido.");
    // Validate dates and client paging BEFORE any database work.
    if(report==="sales")salesReport([],[],{from,to});
    if(report!=="sales"&&(typeof(q??"")!=="string"||(q||"").length>200||!/^[1-9]\d{0,5}$/.test(String(page))))throw new TypeError("Búsqueda o página inválida.");
    if(report==="client"&&(typeof id!=="string"||!/^[a-f0-9]{64}$/.test(id)))throw new TypeError("Cliente inválido.");
    const data=await commercialData();
    if(report==="sales")return json(200,salesReport(data.orders,data.items,{from,to}));
    const groups=customerGroups(data.orders,data.items);
    if(report==="client"){const customer=groups.find(c=>c.id===id);return customer?json(200,{customer}):json(404,{error:"Cliente no encontrado."});}
    const search=(q||"").trim().toLocaleLowerCase("es-CO");const found=groups.filter(c=>[c.name,c.document,c.phone,c.email].some(v=>String(v||"").toLocaleLowerCase("es-CO").includes(search))).sort((a,b)=>new Date(b.lastPurchase||b.orders[0].created_at)-new Date(a.lastPurchase||a.orders[0].created_at));
    const pages=Math.max(1,Math.ceil(found.length/20)),current=Math.min(Number(page),pages);
    return json(200,{total:found.length,page:current,pages,customers:found.slice((current-1)*20,current*20).map(({orders,products,...c})=>c)});
  }catch(error){
    if(error instanceof TypeError)return json(400,{error:error.message});
    if(error.status)return json(error.status,{error:error.message});
    if(error.code==="42P01")return json(503,{error:"Falta aplicar la migración 007 de remisiones en este entorno."});
    console.error("No fue posible generar el reporte administrativo.",{code:error.code});return json(500,{error:"No fue posible generar el reporte. Inténtalo de nuevo."});
  }
}
