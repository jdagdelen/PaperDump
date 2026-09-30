declare module '../lib/citations.mjs' {
 export const normalizeLabel:(value:unknown)=>string;
 export const normalizeTitle:(value:unknown)=>string;
 export const referencesForMarker:(marker:string,references:any[])=>any[];
 export const citationText:(reference:any)=>string;
}
