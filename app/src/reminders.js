// Calendar scheduling only; never determines medication ingestion or recommends a dose.
export function validZone(zone){
 if(typeof zone!=='string'||zone.length>80||!(/^(UTC|[A-Za-z_+-]+(?:\/[A-Za-z0-9_+-]+)+)$/.test(zone)))return false;
 try{new Intl.DateTimeFormat('en',{timeZone:zone});return true;}catch{return false;}
}
export function localClock(ms,zone){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ms)).map(p=>[p.type,p.value]));
 return {date:parts.year+'-'+parts.month+'-'+parts.day,time:parts.hour+':'+parts.minute};
}
export function nextDate(date){
 const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);
}
export function firstDate(ms,zone,labelTime){
 const current=localClock(ms,zone);
 // Explicitly enabling after today's scheduled minute starts tomorrow.
 return current.time>labelTime?nextDate(current.date):current.date;
}
export function isDue(ms,zone,starts,labelTime){
 const current=localClock(ms,zone);
 return current.date>=starts&&current.time>=labelTime?current.date:null;
}
