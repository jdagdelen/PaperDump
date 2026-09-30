export const emptyTabs={papers:[],active:null};
export function paperTabs(state,action){
 switch(action.type){
  case 'open':return {papers:state.papers.some(p=>p.id===action.paper.id)?state.papers:[...state.papers,action.paper],active:action.paper.id};
  case 'select':return action.id===null||state.papers.some(p=>p.id===action.id)?{...state,active:action.id}:state;
  case 'update':return {...state,papers:state.papers.map(p=>p.id===action.paper.id?action.paper:p)};
  case 'close':{const index=state.papers.findIndex(p=>p.id===action.id);if(index<0)return state;const papers=state.papers.filter(p=>p.id!==action.id);return {papers,active:state.active===action.id?(papers[Math.min(index,papers.length-1)]?.id||null):state.active};}
  default:return state;
 }
}
