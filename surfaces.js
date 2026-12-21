import * as T from './three.module.min.js';

const vertexShader=`
attribute vec2 bakedUV;
attribute vec2 maskUV;
attribute vec2 layerUV;
varying vec2 vBase,vLight,vMask,vLayer;
varying vec3 worldPos;
void main(){
  vBase=uv; vLight=bakedUV; vMask=maskUV; vLayer=layerUV;
  worldPos=position;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const fragmentShader=`
uniform sampler2D diffuseMap, lightMap, alphaMap, otherMap;
uniform bool hasLight, hasMask, hasOther;
uniform float bakedStrength;
varying vec2 vBase,vLight,vMask,vLayer;
varying vec3 worldPos;
void main(){
  vec4 source=texture2D(diffuseMap,vBase);
  if(hasMask){
    float mask=texture2D(alphaMap,vMask).r;
    if(hasOther)source=mix(texture2D(otherMap,vLayer),source,mask);
    else source.a*=mask;
  }
  if(source.a<.42) discard;
  vec3 norm=normalize(cross(dFdx(worldPos),dFdy(worldPos)));
  float diffuse=abs(dot(norm,normalize(vec3(-.5,1.,.4))));
  vec3 color=source.rgb;
  if(hasLight){
    vec3 light=texture2D(lightMap,vLight).rgb;
    color*=mix(vec3(1.),light,bakedStrength);
  }else{
    color*=.85+.17*diffuse;
  }
  float fog=smoothstep(42.,230.,distance(cameraPosition,worldPos));
  gl_FragColor=vec4(mix(color,vec3(.76,.86,.92),fog*.78),1.);
}`;

export async function fetchSurfaces(key,model,xyz,renderer,signal){
  const res=await fetch('surfaces/'+key,{headers:{'If-Match':model.source},signal});
  if(!res.ok)throw Error(res.status===412?'The track has changed. Reload it.':'Check that Python 3.10 (32-bit) and CRSGame20.dll are available.');
  const bytes=await res.arrayBuffer();
  const [count,total,expected]=new Uint32Array(bytes,0,3);
  if(count*3!==model.triangles.length)throw Error('Face count mismatch.');
  const ids=new Int16Array(bytes,12,count*4);
  const coords=new Float32Array(bytes,12+ids.byteLength,count*24);
  let offset=12+ids.byteLength+coords.byteLength;
  const textures=new Map();
  const anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  for(let i=0;i<total;i++){
    const [id,w,h]=new Uint32Array(bytes,offset,3);
    offset+=12;
    const pixels=new Uint8Array(bytes,offset,w*h*4);
    offset+=pixels.byteLength;
    const tex=new T.DataTexture(pixels,w,h);
    tex.wrapS=tex.wrapT=/^lightmap/i.test(model.palette[id])?T.ClampToEdgeWrapping:T.RepeatWrapping;
    // The blend ramp tiles along the road but runs from layer 2 to layer 1 across it.
    if(/^alpha$/i.test(model.palette[id]))tex.wrapT=T.ClampToEdgeWrapping;
    tex.magFilter=T.LinearFilter;
    tex.minFilter=T.LinearMipmapLinearFilter;
    tex.generateMipmaps=true;
    tex.anisotropy=anisotropy;
    tex.needsUpdate=true;
    textures.set(id,tex);
  }
  if(offset!==bytes.byteLength||!textures.size)throw Error('Incomplete texture data.');
  const fallback=new T.DataTexture(new Uint8Array([184,173,149,255]),1,1);
  fallback.needsUpdate=true;
  const batches=new Map();
  for(const [,,,solid,begin,length,shape] of model.parts){
    if(shape)continue;
    for(let i=begin;i<begin+length;i++){
      const [base,lm,alpha,layer]=ids.subarray(i*4,i*4+4);
      if(/^sky_up/i.test(model.palette[base]||''))continue;
      const key=[base,lm,alpha,layer,solid].join('/');
      if(!batches.has(key))batches.set(key,{base,lm,alpha,layer,solid,faces:[]});
      batches.get(key).faces.push(i);
    }
  }
  // The rendered vertices are split at UV seams. Keep a reference to the original
  // position index so sculpting and undo can update every occurrence together.
  const geom=new T.BufferGeometry(), materials=[];
  const uv=Array.from({length:4},()=>new Float32Array(count*6));
  const refs=new Uint32Array(count*3);
  let n=0;
  const strength={value:1};
  for(const {base,lm,alpha,layer,solid,faces} of batches.values()){
    const begin=n;
    for(const f of faces){
      for(let corner=0;corner<3;corner++){
        refs[n]=model.triangles[3*f+corner];
        for(let l=0;l<4;l++){
          const src=f*24+l*6+corner*2;
          uv[l][n*2]=coords[src];uv[l][n*2+1]=coords[src+1];
        }
        n++;
      }
    }
    const tex=id=>({value:textures.get(id)||fallback});
    const mat=new T.ShaderMaterial({
      vertexShader,fragmentShader,side:T.DoubleSide,
      uniforms:{diffuseMap:tex(base),lightMap:tex(lm),alphaMap:tex(alpha),otherMap:tex(layer),
        hasLight:{value:textures.has(lm)},hasMask:{value:textures.has(alpha)},hasOther:{value:textures.has(layer)},
        bakedStrength:strength}
    });
    mat.userData.solid=solid;
    geom.addGroup(begin,n-begin,materials.length);materials.push(mat);
  }
  ['uv','bakedUV','maskUV','layerUV'].forEach((a,i)=>geom.setAttribute(a,new T.BufferAttribute(uv[i].subarray(0,n*2),2)));
  const pos=new T.BufferAttribute(new Float32Array(n*3),3).setUsage(T.DynamicDrawUsage);
  geom.setAttribute('position',pos);
  const mesh=new T.Mesh(geom,materials);
  mesh.frustumCulled=false;
  function refresh(){
    for(let i=0;i<n;i++){
      const j=refs[i]*3;
      pos.array[3*i]=xyz[j];pos.array[3*i+1]=xyz[j+1];pos.array[3*i+2]=xyz[j+2];
    }
    pos.needsUpdate=true;
  }
  refresh();
  return {mesh,refresh,total,expected,
    update(solid,light){
      strength.value=light?1:0;
      for(const mat of materials)mat.visible=!solid||mat.userData.solid;
    },
    dispose(){
      mesh.removeFromParent();geom.dispose();
      for(const mat of materials)mat.dispose();
      for(const tex of textures.values())tex.dispose();
      fallback.dispose();
    }
  };
}
