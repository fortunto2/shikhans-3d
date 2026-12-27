// An inferred approach from the south-west yard to the Belaya. Its bed is
// lost. Use the same centreline when reserving the track in a plant worker.
export const east=-2170,west=-6540;
export const trackZ=(x:number)=>-9570+(x-east)*150/(west-east);
export const onRail=(x:number,z:number)=>x<=east && x>=west && Math.abs(z-trackZ(x))<3;
