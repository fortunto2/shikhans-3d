// Metres, forward -Z. All styling and motion constants are artistic choices.
export function saucer(T,phone){
  const group=new T.Group(), body=new T.Group(), tau=2*Math.PI
  group.add(body)
  const n=phone?64:112
  const steel=0xabb5b9, graphite=0x34424a, bronze=0xbe8050, ink=0x14232b
  const lathe=(profile,count=n)=>new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),count)
  function mesh(parent,geometry,material,name){
    const m=new T.Mesh(geometry,material)
    m.name=name;parent.add(m)
    return m
  }
  // Batch the stationary fittings and the rotor separately. Surface codes:
  // 1 skin, 2 cabin lamps, 3 induction coil, 4 running lights.
  let positions=[],normals=[],colors=[],codes=[],indices=[]
  function add(g,tint,code=0){
    const base=codes.length,c=new T.Color(tint),a=g.attributes
    positions.push(...a.position.array);normals.push(...a.normal.array)
    for(let i=0;i<a.position.count;i++){colors.push(c.r,c.g,c.b);codes.push(code)}
    for(const i of g.index.array) indices.push(i+base)
    g.dispose()
  }
  function finish(name){
    const g=new T.BufferGeometry()
    for(const [key,data,size] of [['position',positions,3],['normal',normals,3],['color',colors,3],['surface',codes,1]])
      g.setAttribute(key,new T.Float32BufferAttribute(data,size))
    g.setIndex(indices)
    positions=[];normals=[];colors=[];codes=[];indices=[]
    const mat=new T.MeshStandardMaterial({vertexColors:true,metalness:.34,roughness:.38})
    const m=mesh(body,g,mat,name)
    m.castShadow=true
    return m
  }
  const band=(profile,color,code)=>add(lathe(profile),color,code)
  band([[1.12,-1.26],[1.47,-1.11],[2.46,-.83],[3.58,-.49],[4.2,-.27],[4.22,.23],[3.82,.39],[2.73,.69],[1.68,.88]],steel,1)
  band([[0,-1.5],[.51,-1.48],[.93,-1.39],[1.16,-1.26]],ink,3)
  band([[.98,-1.37],[1.04,-1.39],[1.23,-1.29],[1.25,-1.20]],bronze)
  band([[1.32,-1.18],[1.39,-1.19],[1.6,-1.12],[1.66,-1.05]],graphite)
  band([[1.61,-1.08],[1.7,-1.05]],ink,3)
  band([[1.61,.81],[1.8,.86],[1.76,.94],[1.57,.99],[0,.99]],graphite)
  band([[1.755,.94],[1.77,.96],[1.63,.997]],bronze)
  band([[1.41,.995],[1.4,1.018],[1.31,1.018],[1.3,.995]],bronze,2)
  function oval(x,y,z,w,h,d,c,code=0){
    add(new T.SphereGeometry(1,phone?12:22,phone?8:14).scale(w,h,d).translate(x,y,z),c,code)
  }
  // Amber instrument binnacle, seat and a little helmeted navigator.
  oval(0,1,-.65,.68,.16,.29,graphite)
  for(let i=-3;i<=3;i++)add(new T.BoxGeometry(.087,.025,.06).translate(i*.122,1.144-i*i*.005,-.565),bronze,2)
  oval(0,1.1,.34,.33,.27,.15,bronze)
  oval(0,1.1,.08,.266,.22,.19,ink)
  oval(0,1.413,.01,.286,.24,.244,graphite)
  oval(0,1.41,-.136,.258,.173,.148,ink)
  for(const sign of [-1,1]){
    oval(.272*sign,1.399,0,.046,.097,.096,bronze)
    oval(.094*sign,1.417,-.273,.021,.038,.013,bronze,2)
    oval(.25*sign,1.097,-.19,.075,.076,.27,graphite)
  }
  // Flush copper registration marks flank the nose.
  for(let i=0;i<24;i++){
    const a=i*tau/24
    add(new T.BoxGeometry(i===12?.49:.21,.042,.32).rotateX(.267).translate(0,.522,3.37).rotateY(a),i===12?bronze:graphite)
  }
  // Recessed inspection hatches and the copper gasket below the canopy.
  band([[1.83,.862],[1.87,.865],[1.91,.84]],bronze)
  band([[3.79,.409],[3.84,.40],[3.88,.367]],graphite)
  for(let i=0;i<12;i++){
    const a=(i+.5)*tau/12
    for(let j=-2;j<=2;j++){
      add(new T.BoxGeometry(.021,.032,.196).rotateX(.21)
        .translate(.053*j,.733,2.57).rotateY(a),graphite)
    }
    for(const r of [-1,1]){
      add(new T.BoxGeometry(.042,.028,.053).rotateX(.267)
        .translate(.18*r,.733,2.57).rotateY(a),bronze)
    }
  }
  finish('Cabin and hull')
  band([[4.07,-.31],[4.28,-.29],[4.45,-.21],[4.5,-.13],[4.44,-.092]],steel,1)
  band([[4.44,-.092],[4.44,.092]],ink,4)
  band([[4.44,.092],[4.5,.13],[4.45,.21],[4.22,.28],[4.03,.292]],steel,1)
  const rotor=finish('Rotor')
  const canopy=[]
  for(let i=0;i<=12;i++)canopy.push([1.58*Math.cos(i*tau/48),.98+.72*Math.sin(i*tau/48)])
  const glass=mesh(body,lathe(canopy),new T.MeshStandardMaterial({
    transparent:true,opacity:.44,depthWrite:false,roughness:.14,metalness:.2,
    color:0x82b5bf,emissive:0x412a1c
  }),'Canopy')
  glass.renderOrder=1
  return {group,rotor}
}
