'use strict';
function templateFixture(kind){const b=Buffer.alloc(544);b.writeUInt32LE(48);b.write(kind==='entrance'?'Entr':kind==='gfx'?'Movi':'Vict',4);
function table(at,vt,size,fields){b.writeUInt16LE(4+fields.length*2,vt);b.writeUInt16LE(size,vt+2);fields.forEach((v,i)=>b.writeUInt16LE(v,vt+4+i*2));b.writeInt32LE(at-vt,at);}
const root=Array(kind==='entrance'?9:kind==='gfx'?2:1).fill(0);root[root.length-1]=4;table(48,16,8,root);b.writeUInt32LE(80-52,52);table(80,64,8,[4]);b.writeUInt32LE(96-84,84);b.writeUInt32LE(2,96);b.writeUInt32LE(160-100,100);b.writeUInt32LE(240-104,104);
const fields=Array(kind==='entrance'?14:kind==='gfx'?6:11).fill(0);fields[0]=4;fields[1]=8;fields[3]=16;fields[4]=24;if(kind==='entrance')fields[11]=28;
table(160,120,kind==='entrance'?32:28,fields);table(240,200,kind==='entrance'?32:28,fields);
for(const [at,id]of [[160,101],[240,102]]){b.writeUInt16LE(id,at+4);b.writeUInt32LE(1234,at+8);b.writeBigUInt64LE(0xffffffffffffffffn,at+16);b.writeUInt32LE(id+500,at+24);if(kind==='entrance')b.writeUInt32LE(320-(at+28),at+28);}
if(kind==='entrance'){table(320,296,12,[4,0,0,0,8]);b.writeUInt32LE(400-324,324);b.writeUInt32LE(99,328);table(400,376,8,[4]);b.writeUInt32LE(480-404,404);table(480,464,8,[4,5]);b[484]=7;b[485]=8;}
return b;}
function profileFixture(){const b=Buffer.alloc(400);b.writeUInt32LE(16);b.write('Char',4);
function table(at,vt,size,fields){b.writeUInt16LE(4+fields.length*2,vt);b.writeUInt16LE(size,vt+2);fields.forEach((value,i)=>b.writeUInt16LE(value,vt+4+i*2));b.writeInt32LE(at-vt,at);}
table(16,8,8,[4]);b.writeUInt32LE(4,20);b.writeUInt32LE(2,24);b.writeUInt32LE(12,28);b.writeUInt32LE(32,32);
table(40,52,12,[4,8]);b.writeUInt16LE(101,44);b.writeUInt32LE(200-48,48);
table(64,76,12,[4,8]);b.writeUInt16LE(102,68);b.writeUInt32LE(320-72,72);
const fields=Array(47).fill(0);fields[44]=4;fields[46]=6;table(200,96,8,fields);table(320,216,8,fields);
b.writeUInt16LE(100,204);b.writeUInt16LE(110,206);b.writeUInt16LE(200,324);b.writeUInt16LE(210,326);return b;}
module.exports={templateFixture,profileFixture};
