// Store jump origins; manual scrolling updates the return point when Back/Forward is used.
export class ReadingHistory {
 constructor(limit=100){this.limit=limit;this.past=[];this.future=[];}
 push(position){this.past.push(position);if(this.past.length>this.limit)this.past.shift();this.future=[];}
 back(current){if(!this.past.length)return null;this.future.push(current);return this.past.pop();}
 forward(current){if(!this.future.length)return null;this.past.push(current);return this.future.pop();}
 get state(){return {back:this.past.length>0,forward:this.future.length>0};}
}
