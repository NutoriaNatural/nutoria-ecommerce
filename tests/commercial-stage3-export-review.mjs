// Inspect saved exports only. No credentials, network, or database access.
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
const paths=process.argv.slice(2);
assert.ok(paths.length,'Supply saved fictional XLSX exports');
for(const path of paths){
  const book=new ExcelJS.Workbook();await book.xlsx.readFile(path);
  assert.deepEqual(book.worksheets.map(s=>s.name),['Pedidos','Detalle de productos']);
  const [orders,items]=book.worksheets,refs=new Map();let orderCount=0,itemCount=0;
  for(let row=6;row<=orders.rowCount;row++){
    const ref=orders.getCell(row,2).value;assert.equal(typeof ref,'string');
    assert.match(String(orders.getCell(row,4).value),/ficticio|prueba sandbox/i);
    assert.ok(orders.getCell(row,3).value instanceof Date);
    for(const col of [5,6,17]){const cell=orders.getCell(row,col);if(cell.value!==null)assert.equal(typeof cell.value,'string');}
    for(const col of [11,12,13])assert.equal(typeof orders.getCell(row,col).value,'number');
    assert.equal(orders.getCell(row,13).value,orders.getCell(row,11).value+orders.getCell(row,12).value);
    assert.ok(!refs.has(ref));refs.set(ref,{subtotal:orders.getCell(row,11).value,lines:0});orderCount++;
  }
  for(let row=6;row<=items.rowCount;row++){
    const ref=items.getCell(row,2).value,quantity=items.getCell(row,6).value,unit=items.getCell(row,7).value,total=items.getCell(row,8).value;
    assert.ok(refs.has(ref));assert.ok(items.getCell(row,3).value instanceof Date);
    assert.equal(typeof quantity,'number');assert.equal(typeof unit,'number');assert.equal(total,quantity*unit);
    refs.get(ref).lines+=total;itemCount++;
  }
  for(const value of refs.values())assert.equal(value.lines,value.subtotal);
  for(const sheet of book.worksheets)sheet.eachRow(row=>row.eachCell(cell=>assert.notEqual(cell.type,ExcelJS.ValueType.Formula)));
  console.log(JSON.stringify({file:path.split(/[\\/]/).at(-1),orders:orderCount,items:itemCount,referencesAndTotals:'matched',dates:'native',money:'numeric COP',identifiers:'text',formulas:0}));
}
