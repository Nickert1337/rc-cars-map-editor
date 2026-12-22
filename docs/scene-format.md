# RC Cars scene format notes

These observations describe the tested Steam build. They are intended to help maintain the editor.

## Scene catalog

The Scenes group in `RCCars.sb` contains ten `MODL` references under `RCCarsDB`. The scene header identifies **CREAT Studio Scene Project 6.0**. Each record starts with a little-endian 16-bit type and a 32-bit absolute end offset. A `0x9200` node begins with a reversed four-character type.

| Scene | Triangles | Checkpoints | Waypoints | World objects |
|---|---:|---:|---:|---:|
| beach_1.sb | 52,358 | 4 | 15 | 15 |
| beach_2.sb | 38,340 | 4 | 10 | 15 |
| beach_3.sb | 43,917 | 5 | 14 | 17 |
| beach_4.sb | 32,712 | 5 | 13 | 14 |
| country_1.sb | 42,990 | 7 | 33 | 11 |
| country_2.sb | 40,344 | 6 | 28 | 8 |
| country_3.sb | 45,310 | 4 | 22 | 12 |
| country_4.sb | 40,116 | 5 | 19 | 9 |
| urban_1.sb | 34,291 | 5 | 14 | 15 |
| urban_2.sb | 40,316 | 5 | 17 | 13 |

Counts include scene triangles that the viewport can hide, such as sky geometry. Each scene also has one player start.

## Markers and terrain

The Checkpoints group contains `MARK` nodes. The editor orders `cp_1`, `cp_1_1` and related names numerically. The Player start and individual entries in Stones are `INST` nodes. Field `0x540B` holds nine floats after a count. The editor changes the first three floats and the eighth for position and yaw.

The renderer uses the scene's XYZ positions, triangle winding and UV corner order directly. In the overhead view and minimap, positive X points right and positive Z points down. A player yaw of 0° points along positive Z and 90° points along positive X. Reflecting Z would put the concrete pillar on the wrong side of the Urban 2 starting fence. Earlier releases reflected Z in the viewport and reversed that operation on save. Their project files already use game coordinates and need no conversion.

`MESH` contains positions in `0x7411` and face records in `0x0617`. The separate `COLL` structure provides scene bounds and a collision grid. Terrain edits keep previous collision candidates and add candidates for new triangle bounds. The editor updates affected normals and bounds and adjusts absolute end offsets if the grid expands.

## Collision shapes

The spatial grid includes visual meshes as well as dedicated collision geometry. The editor uses the fifth 32-bit word of each mesh descriptor (`0x3408`, including the leading count) to distinguish them. In the ten tested scenes, bit `0x0800` identifies untextured collision shapes. Bit `0x20000` occurs on meshes with the `NC_` naming convention and the editor excludes these from collidable mesh filters. These interpretations are inferred from the files. A mesh without a texture alone is insufficient evidence of a collision shape.

Country 1 contains 1,068 meshes with vertices. Of those, 121 are collision shapes comprising 4,291 triangles. Group `group107` contains the visible wagon `NC_telega` (888 triangles) and `CONSTR_telaga` (232 triangles). The two hay bales `SENO95` and `SENO96` belong to `group102`. Editing the visual mesh alone does not update the shape's vertices. The editor draws both from a shared position buffer with separate triangle lists.

## Scene tree

The scene exports all `MESH` nodes in file order, including empty group nodes. Each entry contains the original name and the ID of its enclosing mesh, with `-1` for the root. The array index is the descriptor ID. Names can repeat, so the editor follows the nesting of the records when assigning parents. Country 1 has 1,359 nodes in total, including 291 groups.

Each selected group expands to its descendant geometry. The editor combines these sets before transforming vertices, then stores the result in the existing version 2 terrain dictionary. Node IDs, parent relationships and scene topology stay unchanged. Separately placed markers, baked shadows and AI paths do not follow a mesh transform.

## Preview and projects

Canal Loop is generated in the browser. Each object owns a contiguous range in the editable position buffer, and the renderer groups triangle indices by material. Editing a vertex therefore updates the textured view, picking and wireframe together. The example's project key uses the same naming convention as an installed scene. For example, `City_1.sb` identifies the Canal Loop generator and has no corresponding file on disk. The editor retains separate generators for older projects. Increment the layout version whenever changes affect geometry, vertex order, marker names or tree IDs. Keep generation deterministic.

Layout 3 adds a jump, two market counters, a bike shop and shoppers. The lap camera follows a closed Catmull-Rom curve. The browser samples at least 1,600 points per route at intervals of at most 0.05 units and checks the driving surface, bridge heights and obstacle clearance. The driving preview indexes solid triangles in two-unit cells, casts downward for the floor and tests the chassis against nearby faces. Short steps prevent tunneling through fences. Ramp velocity carries the car over open water. Walking shoppers use separate pose buffers and moving bounds. Editing and export read the original pose plus project edits.

[Canal Loop layout 4](../web/city/canal.js) uses a closed 3D spline through 56 controls. Each control stores X, Z, road elevation and half-width. The generator samples cross sections along the spline and joins them into editable road, coping and wall meshes. The lower wharf and warehouse floor are separate surfaces at the same horizontal location. Three physical shortcuts bypass waypoints while preserving gate order. The minimap hints and practice starts are fixed to the generated layout. A terrain edit does not move them.

Canal Loop uses installed civilian actors from layout 5 onwards. [The preview loader](../rccars/surfaces.py) resolves the two model-local material tables in `people.sb` and reads the bind transforms and UVs in memory. [The viewer](../web/scene/people.js) animates the small figure buffers independently of the track. Only the actor identifier, position and heading go into an exported `INST` record. Stock Urban 2 guard and mechanic placements are omitted for these layouts. Preview movement and bounds do not define native AI behavior.

The Canal Loop generator samples the nearest road level below or above a proposed support. It moves rigid props as a unit and fits each foot of a stall or sign independently. Intentional suspended loads are attached to the crane and warehouse hoists.

[The mesh index](../web/scene/mesh-index.js) rejects parts outside the picking ray using per-part bounding boxes. Moving or undoing a part refits its box. City geometry uses disjoint vertex ranges, so the editor can recompute and upload normals for just those ranges. The renderer reuses static shadows while dragging and stops drawing when idle. Hovering in Scene mode updates the tooltip without a new WebGL frame.

[Textured view batches](../web/scene/view-batches.js) use the same boxes to reject parts outside the camera frustum. Each material has a fixed index range. Only materials whose visible parts changed need their ranges repacked. The original vertex, UV and face order stay intact for selection, collision and export. The shadow pass includes off-camera casters. Stock tracks also reuse the material ranges to refresh UV seam duplicates during edits.

Canal Loop layout 6 uses a closed uniform cubic B-spline. The generator relaxes the open corners, holds the fork approaches and the warehouse crossing in place, then solves a periodic interpolation system for the control polygon. Width follows the same spline as position. The ground UVs use accumulated centerline distance across strips, transverse distance from the racing line and a fixed plank direction inside the warehouse. Tests inspect the top faces for inverted triangles and check every heading change, including the closing seam.

The [original atlas](../art/README.md) supplies four 512 × 512 materials. The editor reads RGBA data from the local server. The game writer stores the same pixels as BGR inside embedded GLTX records. The round-trip test decodes those records and compares all pixels. Other materials can still reference the installed texture library. The editor draws additional surface relief and low and high contact shadows with separate height ranges for the wharf and loft.

Canal Loop layout 7 samples 24 intervals along each of the 56 strips and 12 across. The surface adds camber, localized ridges, drainage channels and ruts with a fade at the edges. Markers and practice starts sample the nearest road level. A height probe uses each edited strip's bounding box to exclude distant triangles when moving the pedestrians. The preview treats gentle connected road faces as ground while keeping walls, props and upper decks in the collision test. The export writes all solid road faces to the game collision grid.

Canal Loop layout 8 fits the run-up, barge exit and eastern pier to the banks. At each shore, 17 samples trace the boundary of the road triangles. Each deck extends 0.028 units into the bank, with a 0.007-unit height allowance under the metal sill. The final curved surface, fascia and supporting beams are solid editable geometry. The loading quay sits between the crane and the setback houses. Each terrace varies gable profile, height, windows and ground floor by address. Projects saved with layout 7 retain the previous meshes and vertex indices.

Canal Loop layout 9 extends both retaining walls down to the canal bed outside the underpass. The two edges of the curved bridge cross each pier at different points. Only the span between the piers stops at the underside of the deck. The browser checks the solid triangles from both sides of the crossing and captures the approach at 36 units from the start (M013). Layout 8 projects keep their original mesh indices.

Layout 10 applies a uniform factor of 0.6 to the district, including its practice starts, shortcut lines, pedestrian paths and road sampling bounds. The gate offset remains 0.08 and the vehicle pivot remains 0.48 above the road. The counters have extra vertical clearance for the car. The street clutter consists of 25 drink cans, six cones and eight parcels. Each mesh is fitted to the banked road and can be edited separately. Opening a saved layout 9 project keeps its original size.

Layout 11 replaces the static street clutter with 15 movable objects. The scene uses the same `stones` folder and `INST` structure as the installed tracks. The names `Cola`, `Tonic`, `Conus` and `Ball_CB` in field `0x4072` reference the game's object library. Each placement uses a separate Object marker and a model-specific height above the road. No duplicate static mesh is exported. The browser applies impulses and gravity at the vehicle simulation rate. The start positions and heading remain editable while race poses are transient.

Opening an explicit City project while an export of that same example occupies Urban 2 shows the requested project in the editor. The existing game slot stays locked until restored. The preview may differ from the installed export.

The editor times simulated seconds and checks gates in sequence with a 1.9-unit horizontal radius and a 1.3-unit height tolerance. The headless browser drives the main route and a line using all three shortcuts with the same vehicle integrator, steering toward a point ahead of the car. It checks that both laps finish and that the shortcut lap is faster. These times describe the preview physics only.

Layout 12 adds the [fish market](../web/city/fish-market.js) between the start and the first downhill bend. The van, counter, crates and tub are solid. The scattered ice and fish have no collision. The two movable cans at the start keep their original positions. A third can and a cone move to the sides of the market.

The generator tags triangles on the first two road strips using their unscaled centroids in the van's local coordinates. The renderer interpolates a vertex mask over the existing paving. The vehicle uses the closest supporting triangle to select braking and lateral grip. Moving the van does not move the spill. Terrain edits move the affected triangles and their grip together. The game export keeps the original paving material. Headless checks drive both lines to the same exit and verify that the outer line stays dry.

Layout 13 uses a separate [district generator](../web/city/district.js). The periodic spline has 75 controls. The solver constrains the tangents at the entrance and exit of straight sections. The inspection pit has steep walls built into the road cross sections. On the cycle and metro stairs the road supplies the suspension profile and the separate tread meshes are visual. The high bridge has a thin underside above the kitchen. The two launches in the harbour cross real gaps.

The default waypoint line follows the bypasses. [District laps](../e2e/district-laps.js) substitutes alternative waypoints in reverse index order to drive all six cuts. Both runs use the same vehicle, pedestrian simulation, speed target and gate timer. The checks reject solid contacts, a missed gate, a jump or ice on the main line, or a shortcut lap without four launches. Pedestrian contacts are reported separately. The camera bookmarks in City views use unscaled design coordinates and do not change the export.

Layout 14 adds a [terrain grid](../web/city/city-land.js) to the same race course. Grid lines follow the quays, streets and stairwells. The surface spans the metro roof and leaves openings for the bicycle ramp and station stairs. At each above-ground road vertex, the generator lowers the supporting terrain triangle as needed, distributing the adjustment by barycentric weight. Tree trunks sample the resulting triangle heights. Planters rest on masonry or timber bases that extend into the ground.

The terrain has one finish per grid cell. Water occupies about 6.2% of its horizontal area, including areas under boats and bridges. Quay walls separate the solid ground from the non-solid water. The browser checks coverage, material placement, collision flags and unchanged race markers. The export test verifies collision flags again in the generated scene. Layout 13 projects retain their original mesh ranges.

Layout 15 extends the terrain into four paved streets. Solid terraced houses overlap at the corners and extend below the lowest camera position. Their collision flags survive export. The browser test casts horizontal rays every quarter degree at two heights against these meshes alone. Layout 14 projects retain their original open perimeter.

The free camera uses the district's horizontal bounds, with vertical room for the underground station and the overhead view. At higher elevations, a [background mesh](../web/city/city-horizon.js) extends the streets beyond the playable area and fades into the lower sky colour. The viewer keeps this mesh outside the picking index, project data and export. Switching tracks hides it.

## City export

[city_export.py](../rccars/city_export.py) validates buffers, per-object vertex and face ranges, material references and ordered markers. It builds an Urban 2 scene using the installed slot header and local texture references. It splits meshes into batches of at most 384 triangles, stores normals, base UVs and lighting UVs, and separates alpha foliage. Each mesh keeps its collision flags. The exporter creates conservative per-cell face masks and a visibility table, then reads the scene and collision grid back before installation.

The single active variant journal records the original file, City key and before/after digests. Restore checks the installed digest before replacing the slot. The browser integration test uses a private slot copy, checks the route and verifies the mask bit at each triangle centroid except the sky. It compares all restored bytes with the original. No game process is started.

## Materials and project data

`GLTX` nodes describe embedded or named textures. A separate 32-bit helper uses the installed game library for named images. The editor transfers pixels to the browser in memory. Each face can reference separate UVs for the base layer, baked lighting, mask and second base layer. Render vertices split at UV seams and retain their original position indices so the brush and undo history can update every occurrence.

Version 1 JSON stores marker changes, the scene filename and the SHA-256 digest of the source scene. Version 2 also supports a terrain dictionary keyed by original vertex index and an optional `labels` dictionary keyed by mesh descriptor ID. These display names are editor metadata. Applying a variant preserves the original game names. The editor validates coordinates and checks the source digest before applying a variant. The recovery journal is separate from the shareable project.
