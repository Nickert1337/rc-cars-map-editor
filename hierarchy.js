import * as T from './three.module.min.js';

const $=id=>document.getElementById(id);
const tree=$('sceneTree'), search=$('sceneSearch');
const number=n=>n.toLocaleString('en-US');

export function createHierarchy(scene,focus,commit,notice){
  const bounds=new T.Box3(), box=new T.Box3Helper(bounds,0xffcb58);
  box.material.depthTest=false;
  box.material.transparent=true;
  box.material.opacity=.85;
  box.renderOrder=6;
  const highlight=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({
    color:0xffbe40,transparent:true,opacity:.2,depthWrite:false,side:T.DoubleSide,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,forceSinglePass:true
  }));
  highlight.frustumCulled=false;
  highlight.renderOrder=3;
  box.visible=highlight.visible=false;
  scene.add(box,highlight);

  let nodes=[],roots=[],shown=[],parts=[],positions,original,model;
  let active=false,locked=false,cursor=-1,filter=null;
  const selection=new Set(),expanded=new Set(),folded=new Set();

  function load(data,attribute,source){
    model=data;positions=attribute.array;original=source;
    nodes=data.tree.map(([name,parent],id)=>({name,id,parent,children:[],meshes:[],depth:0}));
    roots=[];
    for(const node of nodes){
      if(node.parent<0)roots.push(node.id);
      else{
        const parent=nodes[node.parent];
        parent.children.push(node.id);
        node.depth=parent.depth+1;
      }
    }
    for(const part of data.parts){
      const leaf=nodes[part[8]];
      leaf.part=part;
      for(let node=leaf;node;node=nodes[node.parent])node.meshes.push(part);
    }
    highlight.geometry.dispose();
    highlight.geometry=new T.BufferGeometry();
    highlight.geometry.setAttribute('position',attribute);
    highlight.geometry.setIndex(new T.BufferAttribute(new Uint32Array(model.triangles.length),1));
    expanded.clear();folded.clear();selection.clear();
    for(const root of roots)expanded.add(root);
    search.value='';filter=null;cursor=roots[0];
    updateSelection();render();tree.scrollTop=0;
  }
  function filtering(){
    const term=search.value.trim().toLowerCase();
    folded.clear();filter=null;
    if(term){
      filter=new Set();
      for(const node of nodes){
        if(!node.name.toLowerCase().includes(term)&&!('#'+node.id).startsWith(term))continue;
        for(let n=node;n&&!filter.has(n.id);n=nodes[n.parent])filter.add(n.id);
        for(const part of node.meshes){
          for(let n=nodes[part[8]];n&&!filter.has(n.id);n=nodes[n.parent])filter.add(n.id);
        }
      }
    }
    if(!filter&&selection.size&&cursor>=0)reveal(cursor,true);
    else{render();tree.scrollTop=0}
  }
  function isOpen(id){return filter?!folded.has(id):expanded.has(id)}
  function expand(id,open){
    if(filter){if(open)folded.delete(id);else folded.add(id)}
    else if(open)expanded.add(id);else expanded.delete(id);
  }
  function render(){
    const rows=document.createDocumentFragment();
    shown=[];
    function append(id){
      if(filter&&!filter.has(id))return;
      const n=nodes[id],group=n.children.length>0,shape=n.part?.[6];
      shown.push(id);
      const row=document.createElement('div');
      row.id='mesh-node-'+id;row.dataset.id=id;
      row.className='node '+(group?'group':shape?'shape':'mesh');
      row.setAttribute('role','treeitem');
      row.setAttribute('aria-level',n.depth+1);
      row.setAttribute('aria-selected',selection.has(id));
      row.style.paddingLeft=(6+Math.min(n.depth,9)*13)+'px';
      if(group)row.setAttribute('aria-expanded',isOpen(id));
      row.title=(group?'Group':shape?'Collision shape':'Mesh')+' · '+n.name+' #'+id;
      for(const [cls,text] of [['symbol',group?(isOpen(id)?'▾':'▸'):shape?'◇':'◆'],['label',n.name||'(unnamed)'],['id','#'+id]]){
        const span=document.createElement('span');
        span.className=cls;span.textContent=text;row.append(span);
      }
      rows.append(row);
      if(group&&isOpen(id))n.children.forEach(append);
    }
    roots.forEach(append);
    tree.replaceChildren(rows);
    if(!shown.length)tree.textContent='No matches';
    if(!shown.includes(cursor))cursor=shown[0]??-1;
    tree.setAttribute('aria-activedescendant',cursor<0?'':'mesh-node-'+cursor);
    $('treeCount').textContent=number(shown.length)+' / '+number(nodes.length);
  }
  function reveal(id,redraw=false){
    const visible=$('mesh-node-'+id);
    if(filter&&!filter.has(id)){search.value='';filter=null}
    for(let n=nodes[nodes[id].parent];n;n=nodes[n.parent])expand(n.id,true);
    if(!visible||redraw)render();
    else{
      for(const row of tree.querySelectorAll('[aria-selected=true]'))row.setAttribute('aria-selected',false);
      for(const key of selection)$('mesh-node-'+key)?.setAttribute('aria-selected',true);
      tree.setAttribute('aria-activedescendant',visible.id);
    }
    const row=$('mesh-node-'+id);
    if(row){
      const r=row.getBoundingClientRect(),t=tree.getBoundingClientRect();
      if(r.top<t.top||r.bottom>t.bottom)tree.scrollTop+=r.top-t.top-tree.clientHeight/2;
    }
  }
  function select(id,add=false){
    if(!nodes[id])return;
    if(!add)selection.clear();
    if(add&&selection.has(id))selection.delete(id);else selection.add(id);
    cursor=id;updateSelection();reveal(id);
  }
  function clear(){
    selection.clear();updateSelection();render();
  }
  function visibility(){
    box.visible=highlight.visible=active&&parts.length>0;
    $('meshTools').disabled=locked||!parts.length;
  }
  function updateBounds(){
    bounds.makeEmpty();
    const p=new T.Vector3();
    for(const [,first,count] of parts){
      for(let i=first;i<first+count;i++)bounds.expandByPoint(p.fromArray(positions,i*3));
    }
  }
  function updateSelection(){
    // A group and one of its descendants can both be selected.
    const distinct=new Set();
    for(const id of selection)for(const part of nodes[id].meshes)distinct.add(part);
    parts=[...distinct];
    const index=highlight.geometry.index;
    let shapes=0,offset=0;
    for(const [,,,,start,count,shape] of parts){
      if(shape)shapes++;
      for(let i=start*3;i<(start+count)*3;i++)index.array[offset++]=model.triangles[i];
    }
    index.needsUpdate=true;
    highlight.geometry.setDrawRange(0,offset);
    const single=selection.size===1?nodes[[...selection][0]]:null;
    $('changeMesh').reset();
    $('meshSummary').textContent=single?single.name+'  #'+single.id:selection.size?selection.size+' nodes selected':'Select a group or mesh';
    $('meshDetails').textContent=selection.size?
      number(parts.length)+(parts.length===1?' mesh':' meshes')+' · '+number(shapes)+' collision · '+number(offset/3)+' triangles':
      'Choose a row or click a surface in the world.';
    $('treeFocus').disabled=!parts.length;
    $('treeParent').disabled=!single||single.parent<0;
    $('treeClear').disabled=!selection.size;
    updateBounds();visibility();
  }
  function goTo(){
    if(parts.length)focus(bounds,parts);
  }
  function handleClick(e){
    const row=e.target.closest('.node');
    if(!row)return;
    const id=Number(row.dataset.id);
    if(e.target.classList.contains('symbol')&&nodes[id].children.length){
      cursor=id;expand(id,!isOpen(id));render();
    }else{
      select(id,e.ctrlKey||e.metaKey);
      if(e.detail===2)goTo();
    }
  }
  tree.onclick=handleClick;
  tree.onkeydown=e=>{
    if(cursor<0)return;
    const n=nodes[cursor],i=shown.indexOf(cursor);
    if(e.key==='ArrowDown'||e.key==='ArrowUp')select(shown[i+(e.key==='ArrowDown'?1:-1)]);
    else if(e.key==='ArrowRight'&&n.children.length){
      if(isOpen(cursor))select(shown[i+1]);else{expand(cursor,true);render()}
    }else if(e.key==='ArrowLeft'){
      if(n.children.length&&isOpen(cursor)){expand(cursor,false);render()}
      else select(n.parent);
    }else if(e.key==='Enter')goTo();
    else if(e.key===' ')select(cursor,e.ctrlKey||e.metaKey);
    else return;
    e.preventDefault();e.stopPropagation();
  };
  search.oninput=filtering;
  search.onkeydown=e=>{
    if(e.key==='ArrowDown'||e.key==='Enter'){
      e.preventDefault();
      const term=search.value.trim().toLowerCase();
      const match=shown.find(id=>nodes[id].name.toLowerCase()===term||'#'+id===term)
        ??shown.find(id=>nodes[id].name.toLowerCase().includes(term));
      if(match!==undefined){select(match);tree.focus();if(e.key==='Enter')goTo()}
    }
  };
  $('treeClear').onclick=clear;
  $('treeParent').onclick=()=>select(nodes[[...selection][0]].parent);
  $('treeFocus').onclick=goTo;

  function snapshot(){
    if(locked||!parts.length)return null;
    const before=new Map();
    for(const [,first,count] of parts){
      for(let i=first;i<first+count;i++)before.set(i,positions.slice(i*3,i*3+3));
    }
    return before;
  }
  function apply(before,delta,angle=0,scale=1,reset=false){
    if(!before||locked)return false;
    const pivot=bounds.getCenter(new T.Vector3()),p=new T.Vector3(),axis=new T.Vector3(0,1,0);
    const values=new Float32Array(before.size*3);
    let offset=0;
    for(const [i,v] of before){
      const j=i*3;
      if(reset)p.fromArray(original,j);
      else{
        p.fromArray(v);
        if(angle||scale!==1)p.sub(pivot).multiplyScalar(scale).applyAxisAngle(axis,-angle).add(pivot);
        p.add(delta);
      }
      const distance=Math.hypot(p.x-original[j],p.y-original[j+1],p.z-original[j+2]);
      if(!Number.isFinite(distance)||distance>12.0001){
        notice('The selection would exceed the 12-unit limit. Try a smaller change.');
        return false;
      }
      p.toArray(values,offset);offset+=3;
    }
    // Only modify the live buffers after every vertex has passed validation.
    commit(before,values);
    return true;
  }
  $('changeMesh').onsubmit=e=>{
    e.preventDefault();
    const delta=new T.Vector3($('moveX').valueAsNumber,$('moveY').valueAsNumber,-$('moveZ').valueAsNumber);
    if(apply(snapshot(),delta,T.MathUtils.degToRad($('turnY').valueAsNumber),$('meshScale').valueAsNumber/100)){
      $('changeMesh').reset();
    }
  };
  $('treeReset').onclick=()=>{
    if(apply(snapshot(),null,0,1,true))$('changeMesh').reset();
  };
  return {
    load,select,clear,updateBounds,
    setActive(value){active=value;visibility()},
    setLocked(value){locked=value;visibility()},
    beginMove(){return snapshot()},
    move(before,delta){return apply(before,delta)}
  };
}
