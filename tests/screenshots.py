"""Exercise the actual editor in headless Chromium and update the README images."""
import json
import threading

from playwright.sync_api import sync_playwright
from rccars.circuits import JOURNAL, ROOT, catalog
from rccars.server import server
from rccars.terrain import World

OUT = ROOT / "docs" / "screenshots"


def exercise_quick(page):
    # Intercept the request locally. Never apply the scene or run RC Cars.
    requests = []

    def intercept(route):
        requests.append(route.request.post_data_json)
        route.fulfill(json=dict(quick=True, watching=True))

    page.route("**/quick", intercept)
    page.hover("#quick")
    assert page.is_visible("#target") and not page.is_visible("#target.invalid"), page.inner_text("#quickHint")
    page.screenshot(path=OUT / "quick-test.png")
    with page.expect_response("**/quick"):
        page.click("#quick")
    page.wait_for_function("() => !document.querySelector('#quick').disabled")
    assert len(requests) == 1
    data = requests[0]
    assert data["key"] == "Beach_1" and data["project"]["terrain"]
    assert set(data["project"]["changes"]) == {"cp_1", "Tonic2"}
    x, y, z, yaw = data["spawn"]
    assert -8 < x < -5 and -2 < y < 2 and -50 < z < -44 and 16 < yaw < 18, data["spawn"]
    assert page.is_disabled("#apply") and "2 markers" in page.inner_text("#dirty")
    page.mouse.move(720, 500)
    page.mouse.down(button="right")
    page.mouse.move(720, 240, steps=3)
    page.mouse.up(button="right")
    page.hover("#quick")
    assert page.is_visible("#target.invalid")
    page.click("#quick")
    assert "Aim the center" in page.inner_text("#toast") and len(requests) == 1
    page.click("#spawn")
    return data["project"]


def exercise_fence(page):
    # Reproduce both reported starts with the installed Urban 2 mesh.
    results = page.evaluate("""async () => {
        const {clearStart}=await import('./drive/spawn.js');
        const {Vector3}=await import('./three.module.min.js');
        const model=await (await fetch('scene/Urban_2')).json();
        const xyz=Float32Array.from(model.xyz);
        function tryStart(x,y,z,yaw) {
            const a=yaw*Math.PI/180;
            return clearStart(model,xyz,new Vector3(x,y-.5,z),new Vector3(Math.sin(a),0,Math.cos(a)));
        }
        return [
            tryStart(7.67196,-.690187,.55143,81.031433),
            tryStart(9.267503,-.651206,-.529069,87.21938),
            tryStart(7.67196,-.690187,.55143,261.031433),
            tryStart(7.67196,3,.55143,81.031433)
        ];
    }""")
    for placement in results[:2]:
        assert placement and 0 < placement["back"] <= 3, results
        assert placement["point"]["x"] < 6.7 and -1.2 < placement["point"]["y"] < -1, results
    assert results[2]["back"] == 0 and results[3] is None


def exercise_tree(page):
    page.click("#sceneMode")
    page.mouse.click(720, 460)
    assert "group107" in page.inner_text("#meshSummary")
    page.select_option("#pickMode", "mesh")
    page.wait_for_selector("#frame", state="hidden")
    page.mouse.click(720, 460)
    page.wait_for_function("() => /#118[67]/.test(document.querySelector('#meshSummary').textContent)")
    page.click("#treeParent")
    assert "group107" in page.inner_text("#meshSummary")
    page.select_option("#pickMode", "auto")
    page.fill("#sceneSearch", "group107")
    assert page.locator("#sceneTree .node").count() == 4
    page.click("#spawn")
    page.click("#mesh-node-1185 .symbol")
    assert page.locator("#sceneTree .node").count() == 2
    page.click("#mesh-node-1185 .symbol")
    page.click("#mesh-node-1185 .label")
    page.wait_for_selector("#moveGrip")
    grip=page.locator("#moveGrip").bounding_box()
    assert abs(grip["x"]+grip["width"]/2-720)<2 and abs(grip["y"]+grip["height"]/2-461)<2
    page.keyboard.press("F2")
    page.fill("#renameText","Hay wagon")
    page.press("#renameText","Enter")
    assert "Hay wagon" in page.inner_text("#meshSummary")
    page.click("#undo")
    assert "group107" in page.inner_text("#meshSummary")
    page.click("#redo")
    page.fill("#sceneSearch", "Hay wagon")
    assert page.locator("#sceneTree .node").count() == 4
    page.fill("#sceneSearch", "")
    assert page.locator("#sceneTree").evaluate("el => el.scrollTop > 0")
    page.mouse.move(10, 10)
    page.wait_for_timeout(450)
    page.screenshot(path=OUT / "scene-tree.png")

    for selector, dx, dy in [("#moveGrip",40,6),("#liftGrip",0,-36),("#turnGrip",40,12),
                             ('[aria-label="Scale bottom right"]',40,20)]:
        handle=page.locator(selector)
        handle.hover()
        rect=handle.bounding_box()
        page.mouse.down()
        page.mouse.move(rect["x"]+rect["width"]/2+dx,rect["y"]+rect["height"]/2+dy,steps=3)
        assert page.inner_text("#frameValue")
        page.mouse.up()
        assert "680 vertices" in page.inner_text("#dirty")
        page.keyboard.press("Control+z")
        assert "0 vertices" in page.inner_text("#dirty")
    page.mouse.move(784, 466)
    page.mouse.down()
    page.mouse.move(700, 468, steps=3)
    assert "680 vertices" in page.inner_text("#dirty")
    page.keyboard.press("Escape")
    page.mouse.up()
    assert "0 vertices" in page.inner_text("#dirty")

    def apply_delta(value):
        page.fill("#moveX", value)
        page.click("#changeMesh button[type=submit]")

    # A selected descendant must not be transformed twice.
    page.click("#mesh-node-1186", modifiers=["Control"])
    assert "2 meshes" in page.inner_text("#meshDetails")
    apply_delta("14")
    assert "0 vertices" in page.inner_text("#dirty")
    assert "12-unit limit" in page.inner_text("#toast")
    page.fill("#moveZ", "0.25")
    apply_delta("0.5")
    assert "680 vertices" in page.inner_text("#dirty")
    page.click("#undo")
    assert "0 vertices" in page.inner_text("#dirty")
    page.click("#redo")
    with page.expect_download() as downloaded:
        page.click("#save")
    project = json.loads(downloaded.value.path().read_bytes())
    assert len(project["terrain"]) == 680
    assert project["labels"] == {"1185":"Hay wagon"}
    world = World(catalog()["Country_1"].read_bytes())
    for mid in (1186, 1187):
        _, _, first, points = world.parts[mid]
        for i, original in enumerate(points):
            saved = project["terrain"][str(first+i)]
            assert abs(saved[0]-original[0]-.5) < 1e-5 and abs(saved[2]-original[2]-.25) < 1e-5
    page.set_input_files("#file", downloaded.value.path())
    page.wait_for_function("() => document.querySelector('#toast').hidden")
    assert "680 vertices" in page.inner_text("#dirty")
    page.fill("#sceneSearch", "#1185")
    page.click("#mesh-node-1185 .label")
    assert "Hay wagon" in page.inner_text("#meshSummary")
    page.click("#treeReset")
    assert "0 vertices" in page.inner_text("#dirty")
    page.click("#mesh-node-1186")
    page.fill("#turnY", "10")
    page.fill("#meshScale", "95")
    apply_delta("0.1")
    assert "144 vertices" in page.inner_text("#dirty")
    page.click("#undo")
    page.click("#treeParent")
    page.keyboard.down("Shift")
    page.mouse.move(720, 460)
    page.mouse.down()
    page.mouse.move(766, 482, steps=4)
    page.mouse.up()
    page.keyboard.up("Shift")
    assert "680 vertices" in page.inner_text("#dirty")
    page.keyboard.press("Control+z")
    assert "0 vertices" in page.inner_text("#dirty")


def exercise_city(page, ready, capture):
    # Exercise the new route before checking older saved projects.
    laps = page.evaluate("(" + (ROOT / "e2e" / "district-laps.js").read_text(encoding="utf-8") + ")")
    print("District laps", laps, flush=True)
    # Layout 12 keeps its original shortcuts, chicane tests and warehouse crossing.
    conflicts = page.evaluate("""async()=>{
      const {makeCity,examples}=await import('./city/city.js');
      const T=await import('./three.module.min.js');
      const {cityCollision,driver,suspension,shoppers,lapClock}=await import('./drive/city-drive.js');
      const results=[];
      for(const key of Object.keys(examples)){
        const m=makeCity(key,'City_1-layout-12');
        const curve=new T.CatmullRomCurve3(m.route.map(n=>new T.Vector3(...m.markers[n].slice(0,3))),true);
        const p=new T.Vector3(),probe=cityCollision(m,m.xyz),conflicts=new Set();
        const step=suspension(probe);
        let y=m.markers.cp_1[1]-.08,flight=0;
        // Use the same small steps as the lap camera on the rougher surface.
        const samples=Math.max(1600,Math.ceil(curve.getLength()/.05));
        for(let i=0;i<samples;i++){
          curve.getPointAt(i/samples,p);
          const n=step(p.x,y,p.z,curve.getLength()/(samples*5.5));
          if(n.airborne)flight++;
          if(n.hit||Math.abs(n.floor-(p.y-.08))>.23){
            conflicts.add((n.hit||'height')+' '+Math.round(p.x)+' '+Math.round(p.z));
            y=p.y-.08;
          }else y=n.floor;
        }
        if(key==='City_1'){
          if(makeCity(key,'City_1-layout-4').parts.length!==455)results.push('Canal layout 4 changed');
          if(makeCity(key,'City_1-layout-5').xyz.length!==283422*3)results.push('Canal layout 5 changed');
          // Check the actual road surface, including both inside edges of each turn.
          const previous=makeCity(key,'City_1-layout-6');
          if(previous.xyz.length!==300538*3||previous.relief)results.push('Canal layout 6 changed');
          const relief=makeCity(key,'City_1-layout-7');
          if(relief.xyz.length!==315610*3||!relief.relief||relief.waterfront)results.push('Canal layout 7 changed');
          const previousSpan=makeCity(key,'City_1-layout-9');
          if(previousSpan.xyz.length!==330253*3||previousSpan.cityScale!==1)results.push('Canal layout 9 changed');
          const staticStreet=makeCity(key,'City_1-layout-10');
          if(staticStreet.triangles.length!==236864*3||staticStreet.objects)results.push('Canal layout 10 changed');
          const oldStreet=makeCity(key,'City_1-layout-11');
          if(oldStreet.xyz.length!==330253*3||oldStreet.triangles.length!==231044*3||
             !oldStreet.parts.some(([name])=>name==='Chicane barrier')||oldStreet.iceFaces)
            results.push('Canal layout 11 changed');
          const scale=m.cityScale;
          if(scale!==.6||Object.keys(m.objects).length!==15||m.parts.some(([n])=>n.startsWith('Soda can')))
            results.push('Missing dynamic street objects or duplicate static geometry');
          // Drive both market lines from the same spawn at the same target speed.
          function marketRun(bypass){
            const via=m.route.slice(0,5).map(n=>new T.Vector3().fromArray(m.markers[n]));
            if(bypass){
              const points=[[26.85,26.8],[27.83,22.9],[27.62,18],[25,14.4]];
              via.splice(1,2,...points.map(([x,z])=>
                new T.Vector3(x*scale,m.ground(x*scale,z*scale,2.4),z*scale)));
            }
            const line=new T.CatmullRomCurve3(via).getSpacedPoints(400);
            const car=driver(m,m.xyz,m.markers.Player);
            let pos=0,wet=0;
            for(let frame=0;frame<300;frame++){
              const distance=k=>car.position.distanceToSquared(line[k]);
              while(pos<399&&distance(pos+1)<distance(pos))pos++;
              const target=line[Math.min(400,pos+29)];
              const angle=Math.atan2(target.x-car.position.x,target.z-car.position.z)-car.yaw;
              const steering=-T.MathUtils.clamp(Math.atan2(Math.sin(angle),Math.cos(angle))*6,-1,1);
              const hit=car.advance(1/60,car.speed>6?0:1,steering);
              const {x,y,z}=car.position;
              if(hit||car.airborne)throw Error('Market contact at '+frame+': '+(hit||'jump'));
              if(probe(x,y,z).icy)wet++;
              if(z<13*scale){
                if(bypass?wet!==0:wet<15)results.push(['Market ice coverage',bypass,wet]);
                return frame;
              }
            }
            throw Error('Market run timed out');
          }
          if(marketRun(false)>=marketRun(true))results.push('Market shortcut should save time');
          const firstCan=new T.Vector3().fromArray(m.markers.Cola1);
          const testCar=driver(m,m.xyz,m.markers.Player);
          const can=testCar.motion.bodies.find(b=>b.name==='Cola1');
          const originalAngle=can.rotation.clone();
          for(let frame=0;frame<90;frame++){
            if(testCar.advance(1/60,1,0))results.push('Can blocked the car');
          }
          if(can.position.distanceTo(firstCan)<1||originalAngle.angleTo(can.rotation)<.01||
              testCar.speed<5||!firstCan.equals(new T.Vector3().fromArray(m.markers.Cola1)))
            results.push('Missing impact, rotation or persistent marker changed');
          const movedCan=[firstCan.x+1,firstCan.y,firstCan.z,55];
          const repeat=driver(m,m.xyz,m.markers.Player,null,{Cola1:movedCan});
          if(!repeat.motion.bodies[0].position.equals(new T.Vector3().fromArray(movedCan)))
            results.push('Moved object ignored');
          const oldWharf=makeCity(key,'City_1-layout-8');
          if(oldWharf.xyz.length!==330153*3||oldWharf.abutments)results.push('Canal layout 8 changed');
          // Check both faces of the bridge, including the line of sight from M013.
          const span=new T.BufferGeometry(),faces=[];
          span.setAttribute('position',new T.Float32BufferAttribute(m.xyz,3));
          for(const [name,,,solid,offset,n] of m.parts){
            if(solid&&/^Warehouse floor [12]$/.test(name))
              faces.push(...m.triangles.slice(offset*3,(offset+n)*3));
          }
          span.setIndex(faces);
          const bridge=new T.Mesh(span,new T.MeshBasicMaterial({side:T.DoubleSide}));
          const ray=new T.Raycaster();
          for(const side of [-1,1]){
            for(const z of [-5.2,5.25,6,7,8]){
              for(const y of [.35,3,7.5]){
                ray.set(new T.Vector3(-14+side*7,y,z).multiplyScalar(scale),new T.Vector3(-side,0,0));
                if((ray.intersectObject(bridge)[0]?.distance??Infinity)>5*scale)results.push(['Open abutment',side,z,y]);
              }
            }
          }
          ray.set(new T.Vector3(-14,1,0).multiplyScalar(scale),new T.Vector3(0,1,0));
          if(Math.abs((ray.intersectObject(bridge)[0]?.point.y??0)-7.62*scale)>.001)
            results.push('Missing bridge soffit');
          bridge.material.dispose();span.dispose();
          const boxes=m.parts.map(([name,first,num])=>[name,
            new T.Box3().setFromArray(m.xyz.slice(3*first,3*(first+num)))]);
          const {objectHeight}=await import('./drive/street-props.js');
          for(const [name,kind] of Object.entries(m.objects)){
            const [x,y,z]=m.markers[name],ground=m.ground(x,z,y);
            if(!Number.isFinite(ground)||Math.abs(y-ground-objectHeight(kind))>.001||probe(x,ground,z).hit)
              results.push(['Blocked or floating dynamic object',name]);
          }
          const houses=boxes.filter(([n])=>n.startsWith('Canal house'));
          for(const [name,box] of boxes){
            if(!/^(Harbour crane|Houseboat|Quay lamp|Elm )/.test(name))continue;
            // Keep the trunk clear of the building. A canopy may overhang the pavement.
            if(name.startsWith('Elm ')){
              const first=m.parts.find(part=>part[0]===name)[1];
              box.setFromArray(m.xyz.slice(3*first,3*(first+52)));
            }
            for(const [house,wall] of houses)if(box.intersectsBox(wall))
              results.push(['Facade overlap',name,house]);
          }
          for(const [name,ends] of [['Run-up',[0]],['Hinged linkspan',[12]],['Timber pier',[0,12]]]){
            const first=m.parts.find(part=>part[0]===name)[1];
            for(const end of ends)for(let i=0;i<17;i++){
              const v=(first+end*17+i)*3,[x,y,z]=m.xyz.slice(v,v+3);
              const h=m.ground(x,z,y);
              if(h===undefined||Math.abs(y-h)>.012)results.push(['Quay seam',name,i]);
            }
          }
          for(const [name,start] of m.starts){
            const car=driver(m,m.xyz,start),point=car.spawn();
            if(!point||Math.abs(point[1]-.48-car.position.y)>.001||
              Math.abs(Math.sin((point[3]-start[3])*Math.PI/360))>.001)results.push(['Spawn',name]);
          }
          // Curvature in a two-unit window ignores the overall climb and banking.
          const along=[],across=[];
          for(let i=0;i<142;i++){
            const t=(i+.33)/142,mid=curve.getPointAt(t),d=curve.getTangentAt(t).setY(0).normalize();
            const floor=(x,z)=>m.ground(x,z,mid.y),h=floor(mid.x,mid.z);
            for(const [vx,vz,out] of [[d.x,d.z,along],[-d.z,d.x,across]]){
              const left=floor(mid.x-vx,mid.z-vz),right=floor(mid.x+vx,mid.z+vz);
              if(Math.max(Math.abs(left-h),Math.abs(right-h))<.32)out.push(Math.abs(h-(left+right)/2));
            }
          }
          for(const data of [along,across]){
            if(data.length<120||data.sort((a,b)=>a-b)[Math.floor(data.length*.8)]<.012)
              results.push('Missing road relief');
          }
          const steps=m.roadSteps;
          const strips=m.parts.filter(part=>m.roadOffsets.has(part[4]));
          const centerline=[],a=new T.Vector3(),b=a.clone(),c=a.clone(),normalAt=a.clone();
          if(strips.length!==56)results.push('Missing district road segments');
          for(const [name,first,,,offset] of strips){
            for(let f=offset*3;f<(offset+steps*24)*3;f+=3){
              a.fromArray(m.xyz,m.triangles[f]*3);
              b.fromArray(m.xyz,m.triangles[f+1]*3);
              c.fromArray(m.xyz,m.triangles[f+2]*3);
              if(T.Triangle.getNormal(a,b,c,normalAt).y<.7)results.push('Folded road at '+name);
            }
            for(let i=0;i<steps;i++)centerline.push(new T.Vector3().fromArray(m.xyz,(first+13*i+6)*3));
          }
          centerline.forEach((v,i)=>{
            a.subVectors(v,centerline.at(i-1));b.subVectors(centerline[(i+1)%centerline.length],v);
            a.y=b.y=0;
            if(a.angleTo(b)>T.MathUtils.degToRad(8))results.push('Abrupt heading change at '+i);
          });
          for(const name of ['canal_setts','canal_brick','canal_oak','canal_stone'])
            if(!m.stock.includes(name))results.push('Missing material '+name);
          // Check for actual contact with the banked road, including both sign legs.
          for(const [name,first,num] of m.parts){
            if(!/^(Bend chevrons|Loose bricks|Quay lamp|Produce crate|Tulip stall|Canal bicycle|Spilled tulips|Quayside shipment)| direction$/.test(name))continue;
            const feet=name==='Bend chevrons'?[1,2]:name==='Tulip stall'?[0,1,2,3]:
              name==='Loose bricks'?[0,1,2]:null;
            for(const foot of feet||[0]){
              const begin=(first+foot*24)*3,end=begin+(feet?24:num)*3;
              let gap=Infinity;
              for(let j=begin;j<end;j+=3){
                const y=m.xyz[j+1],floor=m.ground(m.xyz[j],m.xyz[j+2],y);
                if(floor!==undefined)gap=Math.min(gap,y-floor);
              }
              if(gap>.01||gap<-.04)results.push(['Ground contact',name,foot,gap]);
            }
          }
          if(flight||curve.getLength()<350||curve.getLength()>360)results.push('Main route must be long and jump-free');
          if(!(Math.abs(probe(-14*scale,.22*scale,0).floor-.22*scale)<.1&&Math.abs(probe(-14*scale,8.2*scale,0).floor-8.2*scale)<.1))
            results.push('Warehouse crossing');
          if(makeCity(key,'City_1-layout-3').route.length!==35)results.push('Old project layout');
          for(let k=0;k<m.xyz.length;k++){
            if(m.xyz[k]<m.bounds[0][k%3]||m.xyz[k]>m.bounds[1][k%3]){
              results.push(['Out of bounds',k,m.xyz[k]]);break;
            }
          }
          const gates=m.route.filter(n=>m.types[n]==='Gate').map(n=>m.markers[n]);
          for(const [x,y,z,angle] of gates)driver(m,m.xyz,[x,y+.4,z,angle]);
          function simulate(short){
            const via=m.route.map(n=>new T.Vector3().fromArray(m.markers[n]));
            if(short){
              // Flatten the run-up, inject two pier alignment points and drive the bore.
              via.splice(44,4,new T.Vector3(-50,4,30).multiplyScalar(scale),new T.Vector3(-50,2.4,46).multiplyScalar(scale));
              via.splice(26,5,new T.Vector3(32,1.4,-32.1).multiplyScalar(scale),new T.Vector3(46,2,-28.91).multiplyScalar(scale));
              via.splice(15,9,new T.Vector3(-26,.5,-29).multiplyScalar(scale),new T.Vector3(-17,.5,-29).multiplyScalar(scale),new T.Vector3(-6,1,-29).multiplyScalar(scale),new T.Vector3(6,.5,-29).multiplyScalar(scale));
            }
            const line=new T.CatmullRomCurve3(via,true).getSpacedPoints(4000);
            const car=driver(m,m.xyz,m.markers.Player,shoppers(m,m.xyz)),tick=lapClock(gates),camera=new T.PerspectiveCamera();
            let pos=0;
            for(let i=0;i<12000;i++){
              const dist=k=>car.position.distanceToSquared(line[k%4000]);
              while(pos<4000&&dist(pos+1)<dist(pos))pos++;
              const goal=line[(pos+16)%4000];
              car.view(camera);
              const delta=Math.atan2(goal.x-car.position.x,goal.z-car.position.z)-camera.rotation.y+Math.PI;
              // Use the same cruising speed for both laps. Full throttle overshoots the tight pier exit.
              const hit=car.advance(1/60,car.speed>6?0:1,-T.MathUtils.clamp(Math.atan2(Math.sin(delta),Math.cos(delta))*6,-1,1));
              const lap=tick(car.position,1/60);
              if(lap.previous)return lap.previous;
              if((hit&&!hit.startsWith('Shopper'))||pos>=4000)return [short,pos,hit,car.position,lap];
            }
            return 'timeout';
          }
          // Same inputs at different render rates must yield the same drive.
          function steering(hz){
            const car=driver(m,m.xyz,m.markers.Player);
            for(let i=0;i<hz;i++)car.advance(1/hz,1,.12);
            const before=car.speed;
            for(let i=0;i<hz/2;i++)car.advance(1/hz,0,.7,true);
            if(car.speed>=before||!car.braking||car.yaw>=Math.PI)results.push('Handbrake or steering');
            for(let i=0;i<hz;i++)car.advance(1/hz,-1,0);
            if(car.speed>=0)results.push('Reverse');
            return car.position;
          }
          if(steering(30).distanceTo(steering(144))>1e-6)results.push('Frame-dependent handling');
          const normal=simulate(false),fast=simulate(true);
          if(!(fast>0&&fast<normal))results.push([normal,fast]);
        }
        if(!m.nativePeople||!m.shoppers.length||m.parts.some(([name])=>name.startsWith('Shopper')))
          results.push('Expected installed pedestrians');
        if(m.shoppers.length){
          const crowd=shoppers(m,m.xyz),a=crowd.actors[0];
          const test=cityCollision(m,m.xyz,crowd);
          const center=a.home.getCenter(new T.Vector3());
          const ground=a.home.min.y;
          if(test(center.x,ground,center.z).hit!==a.name)results.push('Shopper missing');
          crowd.walk(2.9);
          const moved=a.bounds.getCenter(new T.Vector3());
          if(test(moved.x,a.bounds.min.y,moved.z).hit!==a.name||test(center.x,ground,center.z).hit===a.name)
            results.push('Shopper did not cross');
        }
        if(conflicts.size)results.push([key,...conflicts]);
        const stunt=driver(m,m.xyz,m.practice.start);
        if(key==='City_1'){
          let peak=0,airborne=false;
          for(let tick=0;tick<350&&stunt.position.x<6*m.cityScale;tick++){
            const hit=stunt.advance(1/60,1,0);
            if(!stunt.spawn())airborne=true;
            peak=Math.max(peak,stunt.position.y);
            if(hit){results.push('Could not land '+hit);break}
          }
          if(!airborne||stunt.lastJump<=0||stunt.airborne||peak<2*m.cityScale||stunt.position.x<6*m.cityScale||stunt.position.y>.62*m.cityScale)results.push('Jump short');
        }
        const start=m.markers.Player;
        function drive(xyz){
          const car=driver(m,xyz,start);
          let hit;
          for(let j=0;j<600&&!hit;j++)hit=car.advance(.05,1,0);
          if(hit!=='Fish delivery van')results.push([key,hit]);
          return start[2]-car.position.z;
        }
        const moved=m.xyz.slice();
        const [,first,count]=m.parts.find(([name])=>name==='Fish delivery van');
        const center=new T.Box3().setFromArray(moved.slice(3*first,3*(first+count))).getCenter(p);
        for(let i=first;i<first+count;i++){
          moved[i*3]+=start[0]-center.x+1.45*m.cityScale;
          moved[i*3+2]+=start[2]-1.6-2*m.cityScale-center.z;
        }
        if(key==='City_1'){
          const {viewBatches}=await import('./scene/view-batches.js');
          const {meshIndex}=await import('./scene/mesh-index.js');
          const vertices=new Float32Array(m.xyz),index=meshIndex(m,vertices);
          const ray=new T.Ray(new T.Vector3(start[0],12,start[2]-1.6),new T.Vector3(0,-1,0));
          let tested=0;
          const intersect=ray.intersectTriangle.bind(ray);
          ray.intersectTriangle=(...args)=>{tested++;return intersect(...args)};
          const road=index.nearest(ray,true);
          vertices.set(moved.slice(3*first,3*(first+count)),3*first);
          index.refit(m.parts.findIndex(part=>part[1]===first));
          const barrier=index.nearest(ray,true);
          if(!road||!barrier||barrier.point.y<=road.point.y+.2||tested>m.triangles.length/30)
            results.push(['Indexed picking after move',tested]);
          const geo=new T.BufferGeometry(),camera=new T.PerspectiveCamera(65,1.6,.045,1000);
          const owners=new Uint16Array(vertices.length/3);
          m.parts.forEach(([,start,n],id)=>owners.fill(id,start,start+n));
          geo.setIndex(m.triangles);
          geo.addGroup(0,m.triangles.length,0);
          const visible=viewBatches(geo,index.boxes,owners);
          camera.position.set(28,2.4,-33).multiplyScalar(m.cityScale);camera.lookAt(new T.Vector3(50,3,-28).multiplyScalar(m.cityScale));
          visible.cull(camera);
          const draws=geo.groups[0].count,version=geo.index.version;
          if(!draws||draws>=m.triangles.length/2)results.push('Pier frustum');
          visible.cull(camera);
          if(geo.index.version!==version)results.push('Repeated index upload');
          visible.cull(camera,true);
          if(geo.groups[0].count!==m.triangles.length||!geo.index.array.every((id,i)=>id===m.triangles[i]))
            results.push('Missing shadow casters');
          geo.dispose();
        }
        if(!(drive(m.xyz)>5&&drive(moved)<1.2))results.push(key+' barrier did not move');
      }
      return results;
    }""")
    assert not conflicts, conflicts
    def intercept_city(route):
        route.fulfill(json=dict(quick=False, watching=False))

    page.route("**/quick-city", intercept_city)
    key = "City_1"
    assert page.locator("#track optgroup option").all_text_contents() == ["City 1 · Canal Loop"]
    page.click("#sceneMode")
    page.select_option("#track", key)
    ready(key)
    assert page.inner_text("#demoTitle") == "Canal Loop"
    assert page.is_hidden("#playtest") and page.is_disabled("#apply") and page.is_disabled("#quick")
    assert "from RC Cars" in page.inner_text("#textureStatus")
    assert "NPCs" in page.inner_text("#textureStatus") and "unavailable" not in page.inner_text("#textureStatus")
    assert page.locator("#game button:visible").all_text_contents() == ["Test in RC Cars"]
    assert page.locator("#game select:visible").count() == 0
    assert page.is_enabled("#startLine")
    assert page.evaluate("""() => document.querySelector('#game').getBoundingClientRect().bottom
        < document.querySelector('#viewButtons').getBoundingClientRect().top""")
    capture("city-1")
    assert page.is_visible("#districtView")
    # Check out-of-range camera moves at every corner, including diagonals.
    for x in (-1, 1):
        for z in (-1, 1):
            page.evaluate("eye=>window.reviewCamera(eye,[0,3,0])", [x*180, 9, z*180])
            page.wait_for_function("([x,z])=>window.insideDistrict(x,z)", arg=[x,z])
    page.evaluate("window.reviewCamera([39.6,17.4,31.8],[73.8,3,63.6])")
    capture("canal-skyline")
    for view, label in [
        ("bandstand", "Bandstand"),
        ("gardens", "Mill gardens"),
        ("square", "Station square"),
        ("fish-market", "Fish market"),
        ("entry", "Pub entrance"),
        ("cafe", "Brown café"),
        ("kitchen", "Kitchen"),
        ("bikes", "Bicycle ramp"),
        ("bikejump", "Bike jump"),
        ("cellar", "Cycle cellar"),
        ("underground", "Service tunnel"),
        ("metro", "Metro platform"),
        ("escalator", "Escalator"),
        ("rooftop", "Roof gardens"),
        ("bridge", "Sky bridge"),
        ("mill", "Windmill"),
        ("fields", "Bulb fields"),
        ("depot", "Tram depot"),
        ("pit", "Inspection pit"),
        ("tram", "Outer tram lane"),
        ("docks", "Dry dock"),
        ("crane", "Harbour crane"),
        ("quay", "Canal fork"),
        ("barge", "Double barge jump"),
        ("finish", "Finish"),
        ("aerial", "District overview"),
    ]:
        page.select_option("#districtView", label=label)
        capture("canal-" + view)
    page.click("#spawn")
    capture("canal-street")
    page.evaluate("window.reviewCamera([14.5,2.98,20.05],[14.32,2.51,18.3])")
    page.click("#objectMode")
    page.select_option("#category", "Object")
    assert page.locator("#selection option").count() == 15
    page.select_option("#selection", "Cola1")
    capture("canal-dynamic")
    page.click("#sceneMode")
    page.click("#sceneMode")
    page.click("#spawn")
    with page.expect_response("**/quick-city") as grid:
        page.click("#startLine")
    data = grid.value.request.post_data_json
    assert data["key"] == "Urban_2" and data["city"]["track"] == key + ".sb"
    assert [a[0] for a in data["city"]["actors"]] == ["Woman", "Man", "Woman", "Man"]
    assert len(data["city"]["objects"]) == 15
    x, y, z, yaw = data["city"]["markers"]["cp_1"]
    assert data["spawn"] == [x, y + .4, z, yaw]
    page.wait_for_function("() => !document.querySelector('#startLine').disabled")
    page.click("#objectMode")
    page.select_option("#category", "Object")
    page.select_option("#selection", "Cola1")
    page.fill("#yaw", "42")
    page.click("#transform button[type=submit]")
    page.click("#sceneMode")
    page.fill("#sceneSearch", "Fish delivery van")
    page.locator("#sceneTree .label").filter(has_text="Fish delivery van").click()
    page.fill("#moveX", ".3")
    page.click("#changeMesh button[type=submit]")
    with page.expect_download() as downloaded:
        page.click("#save")
    project = json.loads(downloaded.value.path().read_bytes())
    assert project["track"] == "City_1.sb" and project["source"] == "City_1-layout-15" and project["terrain"]
    assert project["changes"]["Cola1"][3] == 42
    page.select_option("#track", "Beach_1")
    ready("Beach_1")
    page.set_input_files("#file", downloaded.value.path())
    ready("City_1")
    assert str(len(project["terrain"])) + " vertices" in page.inner_text("#dirty")
    page.select_option("#track", "Beach_1")
    ready("Beach_1")
    assert page.is_hidden("#districtView")
    assert page.evaluate("window.horizonHidden()")
    assert page.is_visible("#playtest") and page.is_enabled("#quick")


def exercise(page, url):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.on("dialog", lambda dialog: dialog.accept())
    page.set_default_timeout(30000)
    # Fixed camera views belong only to the headless screenshot session.
    camera = """
    window.reviewSection=index=>{
      const [x,y,z,heading]=model.starts[index][1];
      const angle=heading*Math.PI/180;
      camera.position.set(x,y+.28,z);
      camera.lookAt(x+4*Math.sin(angle),y-.24,z+4*Math.cos(angle));
      hot=true;
    };
    window.reviewCamera=(eye,target)=>{
      camera.position.fromArray(eye);
      camera.lookAt(...target);
      hot=true;
    };
    window.insideDistrict=(x,z)=>horizon?.visible &&
      camera.position.x===model.bounds[x>0?1:0][0] &&
      camera.position.z===model.bounds[z>0?1:0][2];
    window.horizonHidden=()=>!horizon.visible;
    """
    page.route("**/world.js", lambda route: route.fulfill(
        content_type="text/javascript", body=(ROOT / "web" / "world.js").read_text(encoding="utf-8") + camera))
    page.goto(url)

    def ready(name):
        page.wait_for_function("""name => {
          const status = document.querySelector('#textureStatus').textContent;
          const [a,b] = status.split(' / ').map(s => parseInt(s));
          return a > 0 && a === b && document.querySelector('#track').value === name &&
            document.querySelector('#toast').hidden;
        }""", arg=name)
        page.wait_for_timeout(450)
        print(name, page.inner_text("#textureStatus"), flush=True)

    def capture(name):
        page.mouse.move(10, 10)
        page.wait_for_timeout(350)
        page.screenshot(path=OUT / (name + ".png"))

    ready("Beach_1")
    assert page.is_visible("#scenePanel") and page.is_visible("#sceneKeys")
    page.keyboard.press("F3")
    page.wait_for_function("() => document.querySelector('#metrics').textContent.includes('triangles')")
    page.select_option("#quality", "fast")
    page.select_option("#quality", "auto")
    page.keyboard.press("F3")
    assert page.is_hidden("#metrics")
    page.click("#stockDrive")
    page.wait_for_function("() => document.querySelector('#cameraMode').textContent.includes('Chase')")
    capture("browser-drive")
    page.keyboard.press("c")
    page.wait_for_function("() => document.querySelector('#cameraMode').textContent.includes('Hood')")
    page.keyboard.down("w")
    page.wait_for_function("() => +document.querySelector('#speed').textContent > 0")
    page.keyboard.up("w")
    page.keyboard.down("Space")
    page.wait_for_function("() => document.querySelector('#traction').textContent === 'Handbrake'")
    page.keyboard.up("Space")
    page.keyboard.press("c")
    page.keyboard.press("Backspace")
    page.wait_for_function("() => +document.querySelector('#speed').textContent === 0")
    assert page.is_hidden("#toast")
    page.keyboard.press("Escape")
    assert page.is_hidden("#telemetry")
    page.click("#terrainMode")
    capture("terrain")
    clip = dict(x=370, y=280, width=660, height=300)
    original = page.screenshot(clip=clip)
    for toggle in ["lights", "textures"]:
        page.uncheck("#" + toggle)
        page.wait_for_timeout(250)
        assert page.screenshot(clip=clip) != original
        page.check("#" + toggle)
        page.wait_for_timeout(250)
        assert page.screenshot(clip=clip) == original

    page.click("#objectMode")
    page.select_option("#selection", "cp_1")
    page.click("#locate")
    capture("checkpoints")
    page.fill("#yaw", "30")
    page.click("#transform button")
    page.select_option("#category", "Object")
    page.select_option("#selection", "Tonic2")
    page.click("#locate")
    page.wait_for_timeout(350)
    pin = page.locator(".pin.selected")
    x, y = float(page.input_value("#posX")), float(page.input_value("#posY"))
    pin.hover()
    page.mouse.down()
    page.mouse.move(840, 480, steps=6)
    page.mouse.up()
    assert float(page.input_value("#posX")) != x and float(page.input_value("#posY")) == y
    page.click("#undo")
    assert float(page.input_value("#posX")) == x
    page.click("#redo")
    assert float(page.input_value("#posX")) != x
    page.click("#terrainMode")
    page.click("#spawn")
    page.click("[data-tool=raise]")
    page.mouse.move(720, 535)
    page.mouse.down()
    page.wait_for_timeout(400)
    page.mouse.up()
    page.mouse.move(10, 10)
    page.wait_for_timeout(250)
    assert page.screenshot(clip=clip) != original
    page.click("#undo")
    assert "0 vertices" in page.inner_text("#dirty")
    page.click("#redo")
    tested = exercise_quick(page)
    with page.expect_download() as downloaded:
        page.click("#save")
    project = json.loads(downloaded.value.path().read_bytes())
    assert project == tested
    assert project["terrain"] and set(project["changes"]) == {"cp_1", "Tonic2"}
    assert project["changes"]["cp_1"][3] == 30
    assert page.is_enabled("#apply")
    page.set_input_files("#file", downloaded.value.path())
    page.wait_for_function("() => document.querySelector('#toast').hidden")
    ready("Beach_1")
    assert "2 markers" in page.inner_text("#dirty")
    exercise_fence(page)
    page.select_option("#track", "Urban_2")
    ready("Urban_2")
    # The game's Urban 2 preview shows the concrete pillar left of the fence
    # when approaching from the starting side. Check picking as well as rendering.
    page.mouse.move(570, 410)
    page.wait_for_function("() => document.querySelector('#meshName').textContent.includes('polySurface4071')")
    page.click("#objectMode")
    can = page.locator('.pin[data-name="Banka1"]')
    page.wait_for_function("""() => {
        const x=document.querySelector('.pin[data-name="Banka1"]').getBoundingClientRect().x;
        return x>0 && x<710;
    }""")
    assert can.is_visible()
    page.click("#terrainMode")
    page.hover("#quick")
    assert "back for clearance" in page.inner_text("#quickHint"), page.inner_text("#quickHint")
    assert page.locator("#target").bounding_box()["y"] > 450
    page.screenshot(path=OUT / "fence-clearance.png")
    # Moving down the overhead map increases raw game Z.
    mini = page.locator("#mini").bounding_box()
    def jump(fraction):
        page.mouse.click(mini["x"]+mini["width"]/2, mini["y"]+mini["height"]*fraction)
        page.wait_for_timeout(300)
        return float(page.inner_text("#coords").split("Z ")[1])
    assert jump(.3) < jump(.7)
    for name in ("Country_3", "Urban_1"):
        with page.expect_response(lambda r: r.url.endswith("/surfaces/" + name)):
            page.select_option("#track", name)
        ready(name)
    page.click("#above")
    page.click("#objectMode")
    page.select_option("#category", "Object")
    capture("objects")

    page.click("#terrainMode")
    with page.expect_response(lambda r: r.url.endswith("/surfaces/Country_1")):
        page.select_option("#track", "Country_1")
    ready("Country_1")
    page.click("#findMesh")
    page.fill("#meshSearch", "group107")
    assert page.locator("#meshList option").count() == 2
    page.click("#goMesh")
    page.mouse.move(720, 460)
    page.wait_for_function("() => document.querySelector('#shapeInfo').textContent.includes('CONSTR_telaga')")
    assert "NC_telega" in page.inner_text("#meshName")
    assert page.inner_text("#shapeCount") == "121"
    page.wait_for_timeout(350)
    page.screenshot(path=OUT / "collision.png")
    shell = page.screenshot(clip=clip)
    page.uncheck("#shapes")
    assert page.is_disabled("#opacity")
    page.mouse.move(720, 460)
    page.wait_for_timeout(350)
    assert not page.inner_text("#shapeInfo")
    assert "NC_telega" in page.inner_text("#meshName")
    assert page.screenshot(clip=clip) != shell
    page.check("#shapes")
    page.locator("#opacity").press("End")
    page.wait_for_timeout(350)
    assert page.inner_text("#opacityValue") == "100%"
    assert page.screenshot(clip=clip) != shell
    page.check("#coll")
    page.uncheck("#textures")
    page.mouse.move(720, 460)
    page.wait_for_timeout(350)
    assert "CONSTR_telaga" in page.inner_text("#shapeInfo")
    assert "NC_telega" not in page.inner_text("#meshName")
    assert "0 vertices" in page.inner_text("#dirty")
    page.uncheck("#coll")
    page.check("#textures")
    page.locator("#opacity").evaluate("el => { el.value = 20; el.dispatchEvent(new Event('input')) }")
    exercise_tree(page)
    exercise_city(page, ready, capture)
    assert not errors, errors


def main():
    if JOURNAL.exists():
        raise SystemExit("Restore the active variant before refreshing screenshots.")
    OUT.mkdir(exist_ok=True, parents=True)
    with server() as httpd, sync_playwright() as pw:
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            browser = pw.chromium.launch(headless=True, args=["--enable-gpu", "--enable-unsafe-swiftshader"])
            page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="en-US", accept_downloads=True)
            page.route("**/*", lambda route: route.continue_() if route.request.method == "GET" else route.abort())
            exercise(page, httpd.url)
        finally:
            httpd.shutdown()
            thread.join()


if __name__ == "__main__":
    main()
