export function windowBounds(saved,areas){
 const primary=areas[0];const valid=saved&&['x','y','width','height'].every(k=>Number.isFinite(saved[k]))&&saved.width>0&&saved.height>0;
 const area=valid?areas.find(a=>saved.x<a.x+a.width&&saved.x+saved.width>a.x&&saved.y<a.y+a.height&&saved.y+saved.height>a.y)||primary:primary;
 const width=Math.min(area.width,Math.max(850,Math.round(valid?saved.width:area.width*.9)));
 const height=Math.min(area.height,Math.max(600,Math.round(valid?saved.height:area.height*.9)));
 return {width,height,x:valid?Math.min(Math.max(saved.x,area.x),area.x+area.width-width):Math.round(area.x+(area.width-width)/2),y:valid?Math.min(Math.max(saved.y,area.y),area.y+area.height-height):Math.round(area.y+(area.height-height)/2)};
}
