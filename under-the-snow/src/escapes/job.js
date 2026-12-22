// A JOB: the loud piece of work that an escape needs (fixing the helicopter). It takes `total`
// seconds in all, makes a noise monsters hear from `hear` away, and stops while a monster is
// within `guard` of it. Progress is kept while it's stopped. An escape makes one with makeJob()
// and steps it with runJob().
import { G } from '../core/state.js';
import { dist, rand } from '../core/util.js';
import { runSelfJob } from './minigame.js';
export function makeJob(spec, site) {
  return {
    label: spec.label,          // what the bar on the screen says
    total: spec.total,          // seconds of work it takes in all
    hear: spec.hear,            // how far off a monster hears it
    guard: spec.guard,          // a monster this close stops the work
    performer: spec.performer,  // the id of the person who does it
    x: site.x, y: site.y,       // where the noise comes from
    started: false,             // the performer has gone to it
    on: false,                  // they're working right now
    paused: false,              // a monster is too close
    ready: false,               // done
    done: 0, tick: 0, pauses: 0, pauseTold: false,
    // doing it yourself when the performer has been taken (minigame.js): the game's data, how much worse you are, and its state
    minigame: spec.minigame || null, selfHarder: spec.selfHarder || 0, self: false, mini: null, loudT: 0, hearFull: spec.hear
  };
}
// One frame of a job that has started. h: { inPlace(): the performer is there; onPause(first); onTick(); onDone() }
export function runJob(job, dt, h) {
  if (job.self) return runSelfJob(job, dt, h);   // the performer has been taken: you're doing it (minigame.js)
  const was = job.paused;
  const by = G.beasts.find(b => !b.fed && dist(b, job) < job.guard);   // the monster stopping the work (handed to onPause so the card can name it)
  job.paused = !!by;
  if (job.paused && !was) { job.pauses++; if (h.onPause) h.onPause(!job.pauseTold, by); job.pauseTold = true; }
  job.on = h.inPlace() && !job.paused;
  if (job.on) {
    job.done += dt; job.tick -= dt;
    if (job.tick <= 0) { job.tick = rand(0.22, 0.4); if (h.onTick) h.onTick(); }
    if (job.done >= job.total) {
      job.done = job.total; job.on = false; job.paused = false; job.ready = true;
      if (h.onDone) h.onDone();
    }
  }
}
