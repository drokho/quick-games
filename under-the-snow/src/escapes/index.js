// THE ESCAPE REGISTRY (ESCAPES in registry.js): the ways out of a level. To add one: write
// escapes/<name>.js with an object like helicopter.js has, ending `ESCAPES.<id> = <object>;`, and
// import it below. A level picks one (levels/index.js). Fields:
//   id, name, winText
//   requires            ids of the people who must be there for it to work
//   job                 { label, total, hear, guard, performer }: its loud job, made into G.fix by makeJob (job.js)
//   place(start)        where it goes on the map: { x, y } (becomes G.pad)
//   workSpot()          where the performer stands to do the job
//   update(dt)          every frame: arriving, starting and running the job; return 'ending' when the way out begins
//   ending              { start(), update(dt) }: the animation once it's done; it must call finish(true) at the end
//   visible(), marker(), drawFlat(), drawUpright(put)
import './helicopter.js';
