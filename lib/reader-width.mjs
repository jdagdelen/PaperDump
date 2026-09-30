export const DEFAULT_PAPER_WIDTH=1000;
export function normalizePaperWidth(value){const width=Number(value);return width===0?0:Number.isFinite(width)&&width>=400&&width<=10000?Math.round(width):DEFAULT_PAPER_WIDTH;}
export function paperWidthScale(availableWidth,pageWidth,pageScale,preferredWidth){
 if(availableWidth<=0||pageWidth<=0||pageScale<=0)return null;
 const target=preferredWidth===0?availableWidth:Math.min(availableWidth,preferredWidth);
 return target/pageWidth*pageScale;
}
