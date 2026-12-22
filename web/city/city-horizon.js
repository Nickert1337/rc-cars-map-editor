import * as T from '../three.module.min.js';

// The editable terraces close the playable district. Beyond them a single
// unpickable mesh suggests surrounding city blocks in high editor views.
// Positions and the shader's window spacing are in district coordinates.
export function cityHorizon(scale){
  const vertices=[],colors=[],faces=[];
  function quad(a,b,c,d,rgb){
    const i=vertices.length/3;
    vertices.push(...a,...b,...c,...d);
    for(let n=0;n<4;n++)colors.push(...rgb);
    faces.push(i,i+1,i+2,i,i+2,i+3);
  }
  const ground=[.36,.45,.27];
  function land(x0,z0,x1,z1){
    quad([x0,1,z0],[x1,1,z0],[x1,1,z1],[x0,1,z1],ground);
  }
  land(-420,-420,420,-108);
  land(-420,106,420,420);
  land(-420,-108,-119,106);
  land(121,-108,420,106);
  const brick=[[.55,.32,.23],[.69,.55,.44],[.48,.29,.26],[.53,.42,.33],[.64,.39,.27]];
  const tiles=[[.39,.29,.24],[.61,.28,.18],[.28,.27,.25],[.53,.23,.16]];
  function house(x,z,w,d,y,k){
    const front=brick[k%brick.length],roof=tiles[(k>>3)%tiles.length];
    const a=[x,y,z],b=[x+w,y,z],c=[x+w,y,z+d],e=[x,y,z+d];
    for(const [p,q] of [[a,b],[b,c],[c,e],[e,a]])
      quad(p,q,[q[0],1,q[2]],[p[0],1,p[2]],front);
    const l=[x,y+3,z+d*.5],r=[x+w,y+3,z+d*.5];
    quad(a,b,r,l,roof);
    quad(l,r,c,e,roof.map(value=>value*.78));
    const i=vertices.length/3;
    vertices.push(...a,...l,...e,...b,...r,...c);
    faces.push(i,i+1,i+2,i+3,i+4,i+5);
    for(let j=0;j<6;j++)colors.push(...front);
  }
  for(let i=-6;i<6;i++)for(let j=-7;j<7;j++){
    if(i>=-2&&i<2&&j>=-2&&j<2)continue;
    const seed=Math.abs((i+13)*79+(j+31)*173);
    if(seed%8===0)continue;
    for(const offset of [4,35])for(let n=0;n<3;n++){
      const k=seed+offset*11+n*53;
      if(k%11===1)continue;
      house(i*64+5+n*18,j*57+offset,17.94,13+k%5,9+k%12,k);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(faces);
  // Blend to the exact lower sky colour well before the last street.
  const material=new T.ShaderMaterial({
    side:T.DoubleSide,vertexColors:true,
    vertexShader:`
      varying vec3 place,paint;
      void main(){
        place=position;
        paint=color;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 place,paint;
      void main(){
        vec3 surface=paint;
        vec3 normal=normalize(cross(dFdx(place),dFdy(place)));
        if(place.y<1.01){
          vec2 block=abs(fract(place.xz/vec2(64.,57.)+.5)-.5);
          if(min(block.x,block.y)<.055)surface=vec3(.39,.38,.35);
          else surface*=.91+.08*sin(place.x*.25)*cos(place.z*.17);
        }else if(abs(normal.y)<.1){
          vec2 pane=fract(vec2(place.x+place.z,place.y)/3.7);
          vec2 mask=smoothstep(vec2(.20,.11),vec2(.31,.22),abs(pane-.5));
          surface=mix(vec3(.26,.31,.33),surface,max(mask.x,mask.y))*(1.-abs(normal.x)*.24);
        }
        float distanceFromTown=length(max(abs(place.xz)-vec2(118.,106.),vec2(0.)));
        float haze=.32+.68*smoothstep(0.,190.,distanceFromTown);
        gl_FragColor=vec4(mix(surface,vec3(.86,.91,.94),haze),1.);
      }`
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.scale.setScalar(scale);
  return mesh;
}
