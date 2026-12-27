import { hill } from '../hill.ts';
import { index, data, WEST, NORTH, CELL, COLS, ROWS } from '../road/network.ts';
import { season } from '../autumn.ts';
import { roadDistance } from '../valley.ts';
import { inWheat } from './atlas.ts';
import { useTracks } from './riding.ts';

// Guide a moving horse towards a nearby aligned track. At crossings prefer
// continuing forward. Either rein takes priority over guidance.
export function riding() {
  useTracks((p,horse) => {
    const wheat = inWheat(p.x,p.z);
    // (27.8 metres or more: no road here, or none yet in the year on the slider)
    const road = roadDistance(p.x,p.z)<20;
    const x = p.x+hill.at[0], z = p.z+hill.at[1];
    const i = Math.floor((x-WEST)/CELL), j = Math.floor((z-NORTH)/CELL);
    const header = road && i>=0 && i<COLS && j>=0 && j<ROWS ? index[j*COLS+i] : 0;
    const u = -Math.sin(p.yaw), v = -Math.cos(p.yaw);
    let score = 0, heading = 0, onRoad = false;
    for (let n=0; n<(header>>>24); n++) {
      const a = index[(header&0xffffff)+n]*4;
      const dx = data[a+2], dz = data[a+3], qx = x-data[a], qz = z-data[a+1];
      const along = Math.max(0,Math.min(data[a+4],qx*dx+qz*dz));
      const rx = dx*along-qx, rz = dz*along-qz;
      const distance = Math.hypot(rx,rz);
      if (distance<data[a+7]) onRoad = true;
      if (!horse || data[a+6] === 3 || distance>3.6) continue;
      const dot = u*dx+v*dz;
      const weight = (Math.abs(dot)-.84)*(1-distance/3.6);
      if (weight<=score) continue;
      const tx = rx+dx*Math.sign(dot)*5, tz = rz+dz*Math.sign(dot)*5;
      const error = Math.atan2(v*tx-u*tz,u*tx+v*tz);
      score = weight;
      heading = error*Math.min(1,weight*12);
    }
    return { speed: wheat && !onRoad ? .57+.43*season.value : 1, heading };
  });
}
