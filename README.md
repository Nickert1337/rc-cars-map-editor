# RC Cars Map Editor

Fly through the ten original **RC Cars** tracks and [Canal Loop](#amsterdam--canal-loop), sculpt the road, move checkpoints and place world objects in one 3D editor for Windows.

**Bring your own game.** You need a purchased, installed copy of RC Cars. This project targets the Steam edition. The editor reads the scenes, textures and baked lighting from your installation. The repository includes editor code and interface screenshots. It contains no game binaries, scene files or standalone textures.

![The Scene workspace with the Country 1 wagon selected and transform handles visible](docs/screenshots/scene-tree.png)

## Install

1. Install RC Cars through Steam and run it once. Quit the game.
2. Install 64-bit Python 3.11 or newer with Tk and the Windows Python launcher, plus Node.js with npm. Use Chrome or Edge with WebGL 2.
3. For game textures, also install **32-bit Python 3.10** alongside your main Python. The game library is 32-bit. Only the texture helper uses this interpreter. Without it, you can edit the scene using fallback colors.
4. Run these commands in PowerShell.

```powershell
git clone https://github.com/Nickert1337/rc-cars-map-editor.git
Set-Location rc-cars-map-editor
python -m pip install -r requirements.txt
npm.cmd ci
py -3.10-32 -c "import struct; print(struct.calcsize('P') * 8)"
python fly.py
```

The check should print `32`. If you skip textures, omit the `py -3.10-32` check. For later sessions, double-click [Editor 3D.cmd](./Editor%203D.cmd). The editor opens a browser window and serves the scene locally on the loopback interface. Closing the window lets the server expire after ten idle minutes.

The default location is `C:\Program Files (x86)\Steam\steamapps\common\RCCars`. If your Steam library is elsewhere, set `RCCARS_DIR` to the directory containing `RCCars.exe` and launch from the same shell.

```powershell
$env:RCCARS_DIR = 'D:\SteamLibrary\steamapps\common\RCCars'
python fly.py
```

### Camera performance

The launcher uses a dedicated Chrome or Edge profile under `%LOCALAPPDATA%\RC Cars Map Editor` and requests Direct3D 11. Your everyday browser can keep its own settings. Press **F3** while flying or click the graphics adapter in the header to inspect frame times, render resolution, visible triangles and draw calls. The editor stops rendering when idle.

**Auto** reduces the pixel count on a software renderer. **Performance** limits the resolution on any adapter. **Full resolution** uses the normal device scale up to 1.7. These settings affect only the viewport. The exported mesh stays the same.

## Amsterdam · Canal Loop

Select **City 1 · Canal Loop**. Layout 15 opens above the city park. Use **City views** at the bottom right to jump to any of 27 camera positions. **Go to start** looks down the starting street. **Top view** shows the route from above. Changing the camera leaves the starting grid and project data untouched.

![The park, bandstand and streets around the station](docs/screenshots/city-1.png)

Follow the paths around the [bandstand](docs/screenshots/canal-bandstand.png), cross [station square](docs/screenshots/canal-square.png) above the metro or visit the [mill gardens](docs/screenshots/canal-gardens.png). In the scene tree, **Streets and parks** contains the lawns, paving and quays. **Tree-lined streets** and **Music gardens** let you move individual trees, benches and the bandstand.

The [outer streets](docs/screenshots/canal-skyline.png) enclose the district on all four sides. The free camera stays inside these streets. Select **Outer streets** in the scene tree to edit the houses. They have collision and travel with the exported track. The distant blocks beyond the rooftops appear only in the editor.

The [district generator](web/city/district.js) builds a 447-unit loop through nine gates. The track descends into a bicycle cellar and underground station, then crosses its own route on a garden bridge above the café. The highest and lowest road sections are about nine game units apart. The [material loader](web/city/city-art.js) reads local game textures alongside the [Canal material atlas](art/README.md).

![The canal district from above](docs/screenshots/canal-aerial.png)

The main route is continuous. The six orange lines on the minimap mark optional cuts. The [automated driving test](e2e/district-laps.js) steers both lines through the same gates and checks four airborne launches on the faster lap.

| District | Main route | Alternative |
| --- | --- | --- |
| [Fish market](docs/screenshots/canal-fish-market.png) | Pass the van on the right. | Straighten up before the ice and duck between the wheels. |
| [Brown café](docs/screenshots/canal-cafe.png) | Keep left through the kitchen door. | Jump the serving hatch and land on the board inside the [kitchen](docs/screenshots/canal-kitchen.png). |
| [Bicycle cellar](docs/screenshots/canal-cellar.png) | Follow the ramp on the right. | Take the stairs and [jump the fallen bicycle](docs/screenshots/canal-bikejump.png). |
| [Metro](docs/screenshots/canal-metro.png) | Stay on the smooth slope beside the escalator. | Head straight up the [escalator](docs/screenshots/canal-escalator.png) to the [roof gardens](docs/screenshots/canal-rooftop.png). |
| [Tram depot](docs/screenshots/canal-depot.png) | Cross the rails near the right wall. | Dive into the [inspection pit](docs/screenshots/canal-pit.png) below the parked tram. |
| [Harbour](docs/screenshots/canal-quay.png) | Climb around the clock tower. | Take the loading ramp and jump between the [two barges](docs/screenshots/canal-barge.png). |

Between the station and depot the racing line runs past a [windmill](docs/screenshots/canal-mill.png), hay bales and flower beds. The [dry dock](docs/screenshots/canal-docks.png) and quayside repairs lead back to the harbour. Four pedestrians use the installed character library. Trams and the escalator are stationary. The browser test models reduced grip on spilled ice. The export keeps the original paving surface.

**Test in RC Cars** starts a minimized race at the first gate. Open the game from the taskbar and drive straight ahead to knock the first cans down the street. Quit to restore Urban 2. Save your project separately to keep your edits. The export retains all 75 route points and groups them under seven native gates.

Choose [Dynamic → Dynamic objects](docs/screenshots/canal-dynamic.png) to reposition ten cans, three traffic cones and two balls. Drag a pin horizontally or Shift-click the road to place the object on the surface. The browser uses simple stand-ins. An export uses the game's own movable objects.

Previous projects retain their saved layout. Select City 1 from the circuit list to load the latest version.

### Driving controls

**Drive in browser** on the original installed tracks starts at Player. It uses your current terrain and markers, including unsaved edits, without launching Steam or changing the installed scene.

| Key | Action |
| --- | --- |
| W / S or ↑ / ↓ | Accelerate, brake and reverse |
| A / D or ← / → | Steer |
| Space | Handbrake and slide |
| C | Switch between chase and hood views |
| Backspace | Recover at the last gate during a timed run |
| R | Restart at Player |
| Esc | Return to your editing view |

![Driving an installed course in the browser](docs/screenshots/browser-drive.png)

The browser runs its own vehicle model at 120 simulation steps per second. It samples four wheel heights, models sideways grip, follows slopes and carries launch velocity across gaps. The readout shows speed in scene units per second, jump time and collisions. The driver checks edited solid meshes, collision shapes and City shoppers. Installed tracks' dynamic instances remain editor markers. Handling, contacts and timing can differ from RC Cars. Use the installed game for final validation.

### Testing Canal Loop

Back up Urban 2 and quit RC Cars before testing. With the slot free, **Test in RC Cars** temporarily exports the current City project, including unsaved edits. Quitting restores Urban 2. Keep `active-variant.json` until the original has been restored.

If a previous City export is still installed, the button tests that export and restores its previous start on exit. Choose **Restore Urban 2** first to test the current project instead. The editor adapts legacy gates for the race to avoid the old `ACP10` and checkpoint limit errors.

**If the car keeps bouncing on flat ground or barely accelerates**, set the frame rate limit in RC Cars to **60 FPS** and restart the race. In a native test on a flat concrete surface made of two triangles, changing `FPS_Limit` from 0 to 60 stopped the bouncing. The editor uses the installed game's settings for native races. This limit does not affect the browser preview.

Enable **Route and gates** to see where to adjust the route after moving a mesh. **Save as…** stores your edits in a JSON project. Older projects reopen with their original layout.

The export includes solid meshes, the collision grid, game material references, lighting, Player and the route. Current City layouts reference the installed `Man` and `Woman` actors. The editor loads their beach outfits from `RCCarsDB/people.sb` and the local texture library. The in-editor walk and collision bounds are approximations. The export only places native instances. Older saved layouts keep their original static figures. The original slot supplies sounds and shortcut metadata. The exporter does not rebuild AI splines or the minimap. Lighting and signs can look different in RC Cars. The automated checks verify the scene file and recovery. Confirm driving and appearance in the game before relying on an export.

## Make a track variant

1. Select **Beach 1**. The editor opens in **Scene**, the main workspace for static scenery. Right-drag to look around. Fly with **WASD**, descend with **Q**, ascend with **E** and hold **Shift** to move faster. Press **F** to center the selection or approach the surface under the pointer. Click the minimap to jump to a location.
2. On **Terrain**, enable **Wireframe**. Choose **Raise** and briefly hold the left mouse button over the road. **Lower**, **Level**, **Move** and **Reset** change existing vertices. Increase the brush radius if the nearest vertices are outside the brush.
3. On **Dynamic**, select a pin or use the lists. Choose **Go to** for a close view. Drag a pin to move it horizontally at its current height. **Shift-click** a surface to place the selection at the hit point, including its height. Edit X, Y, Z and yaw in degrees, then choose **Apply values**. **Reset** restores the selected marker.
4. Use **Ctrl+Z** and **Ctrl+Y** to undo and redo terrain, mesh and marker changes together. **Save as…** downloads a JSON project. **Open project** reloads it against the same source track. Saving leaves the installed track untouched.

![Beach 1 with terrain brushes and game lighting](docs/screenshots/terrain.png)

![Editing checkpoint cp_1 on Beach 1 with coordinate and yaw controls](docs/screenshots/checkpoints.png)

**Top view** gives you a map overview inside the same editor. Filter the list to isolate checkpoints (gold), waypoints (teal), the player start (orange) or world objects (purple). Pins remain visible through nearby scenery. Use the list to pick overlapping pins.

![Urban 1 from above with the world object filter and Banka1 selected](docs/screenshots/objects.png)

## Inspect scenery and collision shapes

Hover over scenery to see the mesh name, parent group, ID and triangle count. Use **Find mesh** to search these details and fly to a part. Static scenery can consist of multiple meshes. **Dynamic** contains movable instances, the player start and race markers.

On **Country 1**, search for `group107` and choose **Go to mesh**. The wooden wagon has a detailed visible mesh and a simpler collision shape. The two hay bales belong to another group. The cyan overlay starts at 20% opacity. Use **Shape opacity** to adjust it or turn off **Collision shapes** to hide these surfaces and exclude them from brush edits. **Collision meshes only** filters out decorative meshes. Normal textured surfaces such as roads can also be solid.

![The visible wagon and its translucent cyan collision shape on Country 1](docs/screenshots/collision.png)

## Edit groups and meshes

In **Scene**, expand groups with their arrows or search for a name or ID such as `#1185`. Solid diamonds indicate meshes and cyan outlines indicate separate collision shapes. One click on a row highlights and centers the selection. Clicking an arrow only expands or collapses the branch.

In the viewport, **Pick → Auto** selects a mesh together with its paired collision shape when the parent contains exactly that pair. Use **Mesh** for a single part or **Group** for the enclosing group. The footer lists the main shortcuts.

| Control | Action |
|---|---|
| Left-drag an object or the center handle | Move horizontally |
| Drag a corner | Scale uniformly around the selection center |
| Drag the round arrow above the selection | Rotate around Y. Hold Shift to snap to 15° |
| Drag the blue side handle | Change height |
| Shift-drag | Move the current selection even with the pointer away from it |
| Esc | Cancel the current drag or clear the selection |
| F2 or Rename | Set a project display name for one group or mesh |
| F | Center the selection |

Names are saved in the project JSON. Search accepts original names, custom names and IDs. Leave the name blank to restore the original label. Renaming leaves the installed scene and the game's own object references unchanged.

To move the wagon on Country 1, select **group107**. This includes the visible body and its collision shape. To take the hay bales along, search for `SENO95` and `SENO96` and **Ctrl-click** each one. The selection survives search changes. Use **Clear** to deselect everything.

- To make precise adjustments, enter relative X, Y and Z offsets, a Y rotation in degrees or a uniform scale percentage. Choose **Apply transform**. Rotation and scale use the center of the combined bounding box. The fields then return to their defaults.
- Selecting a group includes all its descendants, even hidden collision shapes. A mesh selected twice through different groups moves only once. Selecting an individual mesh leaves its siblings in place.
- **Reset** restores all selected vertices to their original positions, including any previous brush edits. Use **Ctrl+Z** to reverse just the last change. A transform that exceeds the 12-unit displacement limit for even one vertex is rejected as a whole.

The minimap and **Top view** share the same orientation. X increases to the right and Z increases downward. Projects saved with the older mirrored viewport open with their original game coordinates. No conversion is needed.

## Play and restore

**Back up your original track before experimenting.** Both quick tests and manual application can change an installed track on disk. They require write access to the game directory.

### Start a race at the camera target

1. Leave Steam running, quit RC Cars and restore any applied variant. Aim the center of the view at an open stretch of road.
2. Hover over **Test quick** on the right. The gold target shows where the car will start. If a fence or other obstacle is too close, the target can move back up to three game units in half-unit steps. Red means no suitable start was found. Aim at open ground or turn away from the obstruction.
3. Click **Test quick**. The editor uses your current changes, including unsaved edits, and temporarily sets the player start half a unit above the target, facing the camera's horizontal direction. The project keeps its original start and undo history.
4. Open RC Cars from the taskbar to drive. Quit the game to restore the installed track automatically. Save your project separately to keep the edits.

The editor requests a minimized window without activation. The game or Steam can still take focus. The placement check samples ground under four wheel positions and checks a box around the car extending 2.25 units ahead. It includes edited collidable meshes and hidden collision shapes. These dimensions are estimates. Dynamic objects and the rest of the driving route are outside the check.

![Test quick with a target on Beach 1 and the projected start coordinates](docs/screenshots/quick-test.png)

![The adjusted quick start in front of the metal fence on Urban 2](docs/screenshots/fence-clearance.png)

### Apply a variant manually

1. Save your project, quit RC Cars and choose **Apply to game**. Confirm the track name.
2. Start a normal race on that track, or follow the [Steam playtest setup](e2e/README.md) and choose **Watch Steam launch**. Click **Play** yourself when prompted. The editor waits in the background.
3. Quit RC Cars through its menu and choose **Restore original**. Restore before editing another variant, updating the game or verifying files through Steam.

Keep `active-variant.json` in the editor directory until restoration succeeds. It contains the recovery data for the one active variant. Closing the editor leaves that variant installed. Reopen the same editor folder to restore it. If the scene has changed externally, keep your backup and recovery file and investigate before applying anything else.

## Scope and limits

- For installed tracks, editing is limited to existing geometry and markers. City generates its own geometry and reuses an existing slot.
- **Game textures** and **Baked lighting** are independent view controls when textures are available. The preview uses a procedural sky, static water and simplified transparency. Movable instances appear as pins. The game renders their actual models.
- The dotted route and gate outlines are guides. Changing a checkpoint does not move separately modeled decorations or rebuild AI paths, shortcut zones or lighting.
- Terrain editing is experimental. Applying changes updates triangle normals, bounds and the collision index. Large deformations can still cause gaps, overlaps and incorrect collisions. Each vertex can move up to 12 game units. **Selected mesh only** can open seams. **Collidable meshes only** filters whole meshes and cannot guarantee that a particular face is drivable.

See [scene format notes](docs/scene-format.md) for the track structure and [testing instructions](e2e/README.md) for race checks.

## Development

### Repository layout

| Location | Purpose |
| --- | --- |
| [fly.py](fly.py) and [Editor 3D.cmd](Editor%203D.cmd) | Start the editor from the repository root. |
| [rccars/](rccars/) | Python server, scene files, texture reader, game launch, export and recovery. |
| [web/](web/) | Browser entry points and the main editor workspace. |
| [web/scene/](web/scene/) | Scene tree, transform handles, picking, rendering and NPCs. |
| [web/city/](web/city/) | Canal Loop geometry, materials and scenery, including older project layouts. |
| [web/drive/](web/drive/) | Vehicle simulation, collision checks, dynamic props and starting positions. |
| [art/](art/) | Original Canal Loop material atlas and creation notes. |
| [tests/](tests/) | Python tests, browser checks and the [screenshot script](tests/screenshots.py). |
| [e2e/](e2e/) | Race checks, Steam watch mode and automated City laps. |
| [docs/](docs/) | Scene format notes and editor screenshots. |

Keep browser imports relative to the importing module. Register new JavaScript files in the asset list in [rccars/server.py](rccars/server.py). The server exposes them at their path relative to `web/`.

### Checks

Use English for documentation, interface text and commit messages. Run the tests and refresh the screenshots after changes. The screenshot script uses a headless browser, blocks write requests and leaves the game closed.

```powershell
python -m pip install -r requirements-dev.txt
python -m playwright install chromium
python -m unittest discover -v
npm.cmd run screenshots
```

The full suite needs the local game and the 32-bit texture helper. The City round-trip test uses a temporary copy of Urban 2 and a private recovery journal. Review the images in `docs/screenshots` and commit updated images with the change. Keep local projects, recovery files, Steam configuration, game data and run reports out of Git.
