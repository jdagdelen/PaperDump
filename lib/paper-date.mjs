export function paperDate(value,now=Date.now()){
 if(!value)return '—';
 const date=new Date(value),today=new Date(now);
 if(!Number.isFinite(date.getTime()))return '—';
 // Compare local calendar dates without daylight-saving transitions changing
 // the day count.
 const day=d=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate());
 const days=(day(today)-day(date))/86400000;
 if(days===0)return 'Today';
 if(days===1)return 'Yesterday';
 if(days>1&&days<7)return `${days} days ago`;
 return date.toLocaleDateString('en-US',{year:'numeric',month:'2-digit',day:'2-digit'});
}
