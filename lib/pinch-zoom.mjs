export class PinchZoom {
 constructor(){this.active=false;this.stick=false;}
 begin(scale,fit){this.active=true;this.stick=scale>fit+.005;}
 end(){this.active=false;}
 target(scale,proposed,fit){if(!this.active)this.begin(scale,fit);return this.stick&&proposed<fit?fit:proposed;}
}
