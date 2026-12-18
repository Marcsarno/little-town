// The tennis lesson (docs/places/tennis.md, PLAN.md 4.4). Portrait: the camera stands behind and above
// Arianna looking up the court, so the coach, the far half and the targets fill the play rect and she
// stands in its lower part. One way to play: swipe up anywhere below the top band to swing (the
// angle aims left / middle / right, the speed adds a little power; a tap is a soft swing). She runs
// to the ball by herself. Any swipe from the feed until a moment after the ball reaches her hits it:
// near the right moment it is a clean hit, otherwise a softer one. A ball she lets go by gets a kind
// word and an easier ball. Five steps, always moving forward:
//   1 warm-up forehands, 2 targets (hoops and cans), 3 backhands then volleys at the net,
//   4 five serves, 5 a friendly game to 5 with the coach, then a high five and the lesson card.
// Test hook window.__tennis: state(), boxes(), contacts(), swing(dir, power), skipStep(),
// fastForward(seconds), sizes().
import * as THREE from 'three';
import type { Capture } from '../../core/input';
import { Daylight } from '../../core/lights';
import { modelStatus } from '../../core/models';
import { params } from '../../core/params';
import { save } from '../../core/save';
import { TOP_BAND } from '../../core/stage';
import { packFit } from '../../game/clip-pack';
import { Fx } from '../../game/fx';
import type { GameScene } from '../../game/scene-manager';
import type { PlaceContext } from '../registry';
import { Ball, type Sample } from './ball';
import { loadClub, type Club } from './court';
import { loadArianna, loadCoach, toWorld, type Person, type Stroke } from './people';
import { CourtSpec, GRAVITY, solve, solveThrough, v3, type V3 } from './physics';
import { finishLesson, loadProgress, stickerFor, type TennisSave } from './progress';
import { CLEAN_EARLY, CLEAN_LATE, EASY_WIDEN, LATE_MAX, MISSED, PRAISE, SOFT_EARLY, SOFT_LATE, classifySwipe, timingOf, type Swipe, type Timing } from './shots';
import { played, sfx } from './sfx';
import { moveRacket } from './strokes';
import { Scoreboard } from './scoreboard';
import { Targets, type TargetId } from './targets';
import { TennisUi } from './ui';
import { Cine } from './cine';
import { PlaceHint } from './place-hint';
import { quests } from '../../game/quests/manager';
import './quest';
import type { IpadHost } from '../../game/ipad/host';
import { awayBusy } from '../../game/ipad/data';

type StepId = 'warmup' | 'targets' | 'backhand' | 'serve' | 'rally';
interface StepDef { id: StepId; title: string; icon: string; balls: number; line: string }
const STEPS: StepDef[] = [
  { id: 'warmup', title: 'Warm-up', icon: '🎾', balls: 6, line: 'Swipe up to hit!' },
  { id: 'targets', title: 'Targets', icon: '🎯', balls: 6, line: 'Swipe at the target!' },
  { id: 'backhand', title: 'Backhands', icon: '🔁', balls: 6, line: 'Then volleys at the net!' },
  { id: 'serve', title: 'Serves', icon: '🚀', balls: 4, line: 'Swipe up to serve!' },
  { id: 'rally', title: 'Game to 5', icon: '🏆', balls: 0, line: 'A friendly game with Coach!' },
];
const GAME_TO = 5;
const HER_YAW = Math.PI;      // she faces the net (-Z)
const COACH_YAW = 0;          // the coach faces her (+Z)
const IDLE_HINT = 3;          // seconds without a touch before the hand shows again
const VOLLEYS_AT = 3;         // step 3: backhands for the first balls, then she goes to the net for volleys
const SERVE_WAIT = 12;        // a serve she does not make passes after this long
const UP = new THREE.Vector3(0, 1, 0);
/** Camera height, distance behind her, look-ahead (m); ?cam=h,back,ahead overrides (a debug switch). */
const CAM: [number, number, number] = ((): [number, number, number] => {
  const q = params.raw.get('cam')?.split(',').map(Number);
  return q && q.length === 3 && q.every(Number.isFinite) ? [q[0], q[1], q[2]] : [4.3, 6.4, 9];
})();

/** The far ground point (z) fitted to y1 = play rect top + px, and the one for the game to 5 (the coach
 *  plays from further back); ?fit=z,px,zGame overrides (a debug switch). */
const FIT: [number, number, number] = ((): [number, number, number] => {
  const q = params.raw.get('fit')?.split(',').map(Number);
  return q && q.length === 3 && q.every(Number.isFinite) ? [q[0], q[1], q[2]] : [-5.0, 150, -4.5];
})();

type Phase = 'intro' | 'play' | 'stepEnd' | 'highfive' | 'end' | 'left';
type BallPhase = 'wait' | 'feeding' | 'incoming' | 'outgoing' | 'dead' | 'ready' | 'serving';

/** reach false: the coach's good shot in the game, she runs for it but it goes just past her racket */
interface Plan { tStar: number; stroke: Stroke; stand: THREE.Vector3; hit: THREE.Vector3; widen: number; bounceAt: THREE.Vector3 | null; reach: boolean }
interface Swing { stroke: Stroke; startAt: number; k: number; contactAt: number; tossAt: number; started: boolean; tossed: boolean; done: boolean; timing: Timing; sw: Swipe; ball: boolean }
interface CoachSwing { stroke: Stroke; startAt: number; contactAt: number; dropAt: number; started: boolean; dropped: boolean; done: boolean; miss: boolean; drop: boolean }
interface Box { x: number; y: number; w: number; h: number }
interface ContactShot { who: 'arianna' | 'coach'; step: StepId; stroke: string; time: number; arianna: Box; coach: Box; ball: Box; play: Box }

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const smooth = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
const vec = (p: V3) => new THREE.Vector3(p.x, p.y, p.z);

export class TennisScene implements GameScene {
  readonly id = 'tennis';
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 390 / 844, 0.3, 120);
  private club!: Club;
  private court = new CourtSpec();
  private light!: Daylight;
  private fx!: Fx;
  private ui!: TennisUi;
  private ball!: Ball;
  private targets!: Targets;
  private her!: Person;
  private coach!: Person;
  private usingCoachModel = false;
  private coachModel = 'dad';
  private slice!: TennisSave;
  private board: Scoreboard | null = null;
  private boardTitle = '';   // the step's name on the scoreboard (the volleys half of step 3 renames it)
  private herRing!: THREE.Mesh;
  private landRing!: THREE.Mesh;
  private serveBox!: THREE.Mesh;

  private time = 0;
  private phase: Phase = 'intro';
  private phaseT = 0;
  private step = 0;
  private bp: BallPhase = 'wait';
  private bpT = 0;
  private fed = 0;            // balls done in this step
  private plan: Plan | null = null;
  private swing: Swing | null = null;
  private coachSwing: CoachSwing | null = null;
  private pending: { sw: Swipe; t: number } | null = null;
  private herGoal = new THREE.Vector3();
  private herBy = 0;
  private coachGoal = new THREE.Vector3();
  private coachBy = 0;
  private releaseAt = 0;
  private tipSaid = false;
  private feedTarget = new THREE.Vector3();
  private feedFlight = 1.15;
  private feedVolley = false;
  private easy = false;
  private overGiven = false;
  private targetGiven = false;
  private lastTouch = 0;
  private hintFor = false;     // show the hand for this ball (after a miss)
  private hint!: PlaceHint;     // the ring and the ghost hand on the swipe pad
  private aimHint!: PlaceHint;  // the ring on the target to aim for (targets step)
  private aimAt: TargetId = 'cans';
  private aimOrder: TargetId[] = [];
  private windowCued = false;   // "Swipe!" said for this ball
  private readonly cine = new Cine();
  private frameDt = 0;
  private introPending = false;

  // scores
  private stars = 0;
  private streak = 0;
  private bestStreak = 0;
  private hits = 0;
  private clean = 0;
  private targetsHit = 0;
  private servesIn = 0;
  private score: [number, number] = [0, 0];
  private rallyHits = 0;
  private pointOver = false;
  private coachMisses = false;
  private netClipped = false;     // her late shot in the game hit the tape
  private coachWinner = false;    // the coach's good shot she can't quite reach
  private netShake = 0;
  private finished = false;
  private newBest = false;
  private contactsLog: ContactShot[] = [];
  private stepLog: { id: StepId; balls: number; hits: number; at: number }[] = [];
  private stepHits = 0;

  // camera
  private camX = 0;
  private camZ = 6.3;
  private finger: { id: number; x0: number; y0: number; t0: number; fired: boolean } | null = null;
  private highFive = { slapped: false, started: false, t: 0 };

  // ---- the quests (quest.ts: Coach Theo's runaway balls)
  /** A quest wants the club: no lesson until questRelease() (Coach Theo gives his quest; the basket drill). */
  held = false;
  /** Every swipe while held goes to the quest. */
  questSwipe: ((sw: Swipe) => void) | null = null;
  /** The quest adapter's frame step. */
  questTick: ((dt: number) => void) | null = null;
  /** The quest camera (src/game/quests/camkit.ts): called first each frame with real seconds; returns the scene's time scale (slowmo). */
  questPre: ((realDt: number) => number) | null = null;
  /** A quest camera pose over the play camera (null: the play camera). */
  questView: { pos: THREE.Vector3; look: THREE.Vector3; fov: number; shift?: number } | null = null;
  /** A touch while the quest has the club: true means the quest took it (a camera move skipped). */
  questTap: (() => boolean) | null = null;
  /** Which way she and the coach face while held (null: the usual: she faces the net, he faces her). */
  questFace: { her?: number; coach?: number } | null = null;
  /** The play camera's pose this frame, before questView (the quest camera's normal view). */
  readonly playPose = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 40, shift: 0 };

  constructor(private ctx: PlaceContext) {}

  /** Does the quest on offer or on need the club (then the lesson waits)? */
  private questWants() {
    const a = save.quests.active;
    if (a) return (quests.active?.steps[a.step]?.where ?? 'home') === 'tennis';
    return quests.offered()?.def.giverAt === 'tennis';
  }

  /** What the quest adapter needs of the club. */
  questKit() {
    const self = this;
    return {
      stage: this.ctx.stage, hud: this.ctx.hud, scene: this.scene, fx: this.fx, her: this.her, coach: this.coach,
      screen: (p: THREE.Vector3) => this.screen(p),
      spot: (n: string) => this.spot(n),
      /** Walk her / the coach to a spot (null: stay). */
      place(her: THREE.Vector3 | null, coach: THREE.Vector3 | null) {
        if (her) { self.herGoal.copy(her); self.herBy = self.time + 1.4; }
        if (coach) { self.coachGoal.copy(coach); self.coachBy = self.time + 1.4; }
      },
      /** Put her / the coach at a spot at once (no walk). */
      snap(who: 'her' | 'coach', at: THREE.Vector3, yaw: number) {
        const p = who === 'her' ? self.her : self.coach;
        (who === 'her' ? self.herGoal : self.coachGoal).copy(at).setY(0);
        p.actor.object.position.set(at.x, 0, at.z);
        p.actor.yaw = yaw;
      },
      /** Are they at their spots? */
      settled(who: 'her' | 'coach', r = 0.08) {
        return who === 'her' ? self.near(self.her, self.herGoal, r) : self.near(self.coach, self.coachGoal, r);
      },
      sfx,
      club: self.club,
      camera: self.camera,
    };
  }

  /** The quest is done with the club: the lesson starts. */
  questRelease() {
    if (!this.held) return;
    this.held = false;
    this.startStep(0);
  }

  /** "Back to town" while the quest holds the lesson. */
  questBack() {
    if (this.held) this.back();
  }

  // ------------------------------------------------------------------ load
  async load() {
    const [club, her, coach] = await Promise.all([loadClub(0xd8f23a), loadArianna(), loadCoach()]);
    this.club = club;
    this.her = her;
    this.coach = coach.coach;
    this.usingCoachModel = coach.usingCoachModel;
    this.coachModel = coach.modelId;
    if (!club.real) modelStatus.tennis_court = 'placeholder';
    this.scene.add(club.root);
    if (club.board) this.board = new Scoreboard(club.board);
    this.scene.background = new THREE.Color(0xbfe6ff);
    this.scene.fog = new THREE.Fog(0xbfe6ff, 40, 90);
    this.light = new Daylight(this.scene, 12);
    this.light.follow(new THREE.Vector3(0, 0, 0));
    this.fx = new Fx(this.scene);
    this.targets = new Targets(club.layout);
    this.scene.add(this.targets.root);
    this.ball = new Ball(this.court, this.scene);
    this.ball.onBounce = (p, n) => this.bounced(p, n);
    this.ball.onNet = () => {
      this.netShake = 1;
      sfx.bounce(0.7);
      if (this.netClipped) { const s = this.screen(this.ball.at); this.ui.popWord('Ooh!', s.x, s.y - 30, 'soft'); }
    };

    const ringMat = (c: number, o: number) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false });
    this.herRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.54, 40), ringMat(0xffffff, 0.55));
    this.herRing.rotation.x = -Math.PI / 2;
    this.herRing.position.y = 0.025;
    this.landRing = new THREE.Mesh(new THREE.RingGeometry(0.26, 0.36, 32), ringMat(0xfff27a, 0.9));
    this.landRing.rotation.x = -Math.PI / 2;
    this.landRing.position.y = 0.03;
    this.landRing.visible = false;
    const box = this.court.serveBox(0, true);
    this.serveBox = new THREE.Mesh(new THREE.PlaneGeometry(box[2] - box[0] - 0.12, box[3] - box[1] - 0.12), ringMat(0xfff27a, 0.38));
    this.serveBox.rotation.x = -Math.PI / 2;
    this.serveBox.position.set((box[0] + box[2]) / 2, 0.024, (box[1] + box[3]) / 2);
    this.serveBox.visible = false;
    this.scene.add(this.herRing, this.landRing, this.serveBox);

    const spot = this.spot('player_spot');
    her.actor.object.position.set(spot.x + 2.5, 0, spot.z + 1.5);
    her.actor.yaw = HER_YAW;
    this.scene.add(her.actor.object);
    const cs = this.coachSpot();
    this.coach.actor.object.position.set(cs.x - 1.5, 0, cs.z - 1);
    this.coach.actor.yaw = COACH_YAW;
    this.scene.add(this.coach.actor.object);
    this.herGoal.copy(her.actor.object.position);
    this.coachGoal.copy(this.coach.actor.object.position);
    this.camX = 0;

    this.slice = loadProgress();
    this.ui = new TennisUi(this.ctx.stage.container);
    this.ui.onBack = () => this.back();
    this.hint = new PlaceHint(this.ctx.stage.container);
    this.aimHint = new PlaceHint(this.ctx.stage.container);
    this.placeScoreboard();
  }

  /** The scoreboard stood behind the far fence, right behind the HUD pills and the strip: it now stands on little
   *  legs in the far right corner of the run-off, low enough to sit under the strip and facing her end. */
  private placeScoreboard() {
    const face = this.club.board;
    const sb = this.club.root.getObjectByName('scoreboard') ?? face?.parent ?? null;
    if (!sb || !face) return;
    sb.position.set(3.3, 1.12, -7.7);
    sb.rotation.set(0, -0.16, 0);
    sb.scale.setScalar(0.62);
    const mat = new THREE.MeshStandardMaterial({ color: 0x4a5a8a, roughness: 0.6 });
    for (const x of [-1.25, 1.25]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.25, 10), mat);
      leg.position.set(x, -0.9 - 0.62, -0.08);
      leg.name = 'scoreboard_leg';
      sb.add(leg);
    }
  }

  private spot(name: string) {
    const s = this.club.layout.spots[name] ?? [0, 0, 0, 0];
    return new THREE.Vector3(s[0], 0, s[2]);
  }

  // ------------------------------------------------------------------ enter / exit
  enter() {
    this.ctx.hud.setCounts({ stars: save.stars, squishies: save.squishies, day: save.day });
    this.ctx.hud.setAction(null);
    this.ctx.input.capture = this.capture;
    // a little cinema: from high over her end of the court, a swoop down into the play view (a tap skips it);
    // the step card and the coach's hello wait for it
    this.cine.arrive({ pos: new THREE.Vector3(-3.5, 11, 15), look: new THREE.Vector3(0, 0, -1.5), fov: 48 }, 1.35);
    this.held = this.questWants();
    if (!this.held) this.startStep(0);
    else {
      // Coach Theo waits at the net for her (his quest); no lesson for now
      this.herGoal.copy(this.spot('player_spot'));
      this.herBy = this.time + 1.6;
      this.coachGoal.set(-0.7, 0, -2.6);
      this.coachBy = this.time + 1.6;
      this.coach.actor.play('idle');
    }
    this.frame(true);
    (window as unknown as { __tennis: unknown }).__tennis = this.hooks();
  }

  exit() {
    if (this.ctx.input.capture === this.capture) this.ctx.input.capture = null;
    this.ctx.input.release();
  }

  dispose() {
    this.board?.dispose();
    this.ui.dispose();
    this.hint.dispose();
    this.aimHint.dispose();
    this.fx.dispose();
    this.light.sun.shadow.map?.dispose();
    for (const p of [this.her, this.coach]) p.actor.object.removeFromParent();
    const w = window as unknown as { __tennis?: { scene: unknown } };
    if (w.__tennis && w.__tennis.scene === this) delete w.__tennis;
  }

  // ------------------------------------------------------------------ input: the swipe
  private capture: Capture = {
    down: (id, x, y) => {
      if (this.finger || this.phase === 'left') return;
      const st = this.ctx.stage;
      if (y < st.safe.top + TOP_BAND) return;
      if (this.cine.arriving) { this.cine.skip(); return; }
      if (this.held && this.questTap?.()) return;
      this.finger = { id, x0: x, y0: y, t0: performance.now(), fired: false };
      this.ui.touch(x, y);
      this.touched();
    },
    move: (id, x, y) => {
      const f = this.finger;
      if (!f || f.id !== id) return;
      this.ui.touch(x, y);
      // swing as soon as the finger has clearly gone up (no need to wait for the lift)
      if (!f.fired && (f.y0 - y > 46 || Math.hypot(x - f.x0, y - f.y0) > 80)) {
        f.fired = true;
        this.onSwipe(classifySwipe(f.x0, f.y0, x, y, performance.now() - f.t0));
      }
    },
    up: (id, x, y) => {
      const f = this.finger;
      if (!f || f.id !== id) return;
      if (!f.fired) this.onSwipe(classifySwipe(f.x0, f.y0, x, y, performance.now() - f.t0));
      this.finger = null;
    },
  };

  private touched() {
    this.lastTouch = this.time;
    this.ui.hint(null);
    this.hint.set(null);
    this.hintFor = false;
  }

  /** Every swipe (or tap) lands here; `swing()` in the test hook too. */
  private onSwipe(sw: Swipe) {
    this.touched();
    if (this.held) { this.questSwipe?.(sw); return; }
    if (this.phase !== 'play') { this.shadowSwing(); return; }
    if (this.bp === 'ready') { this.serve(sw); return; }
    if (this.swing) return;
    if (this.bp === 'feeding' || (this.bp === 'wait' && this.coachSwing && !this.coachSwing.done)) {
      this.pending = { sw, t: this.time };   // held until the ball is on its way
      return;
    }
    if (this.bp === 'incoming' && this.plan) { this.arm(sw, this.time); return; }
    this.shadowSwing();
  }

  /** A practice swing with no ball (every touch does something). */
  private shadowSwing() {
    const a = this.her.actor;
    if (a.busy || this.phase === 'end' || this.phase === 'left' || this.phase === 'highfive') return;
    void a.playOnce('tennis_forehand');
    sfx.swing();
  }

  /** Schedule the swing so the contact event lands when the ball is at the racket. */
  private arm(sw: Swipe, ts: number) {
    const plan = this.plan!;
    const timing = timingOf(ts - plan.tStar, plan.widen);
    if (timing === 'miss') { this.shadowSwing(); return; }
    const cT = this.her.contactT[plan.stroke];
    let startAt = plan.tStar - cT, k = 1;
    if (startAt < this.time) {
      // too late for the whole swing: a quicker one, the contact as soon as it can be
      const tc = Math.max(plan.tStar, this.time + 0.12);
      k = Math.min(3, cT / Math.max(0.05, tc - this.time));
      startAt = this.time;
    }
    this.swing = { stroke: plan.stroke, startAt, k, contactAt: startAt + cT / k, tossAt: 0, started: false, tossed: false, done: false, timing, sw, ball: plan.reach };
  }

  // ------------------------------------------------------------------ steps
  private get def() {
    return STEPS[this.step];
  }

  private coachSpot(): THREE.Vector3 {
    switch (STEPS[this.step]?.id) {
      // between the left hoop and the cans, so he never hides a target
      case 'targets': return new THREE.Vector3(-1.1, 0, -1.3);
      case 'serve': return new THREE.Vector3(-1.7, 0, -5.4);
      case 'rally': return new THREE.Vector3(0, 0, -4.0);
      // mini tennis: he feeds from just behind the service line, close enough to see well
      default: return new THREE.Vector3(-0.7, 0, -2.6);
    }
  }

  private herSpot(): THREE.Vector3 {
    const d = this.def;
    if (d.id === 'serve') return this.spot('serve_spot_r');
    if (d.id === 'backhand' && this.fed >= VOLLEYS_AT) return this.spot('volley_spot');
    return this.spot('player_spot');
  }

  private startStep(n: number) {
    this.step = n;
    this.fed = 0;
    this.stepHits = 0;
    this.phase = 'intro';
    this.phaseT = 0;
    this.bp = 'wait';
    this.bpT = 0;
    this.plan = null;
    this.swing = null;
    this.coachSwing = null;
    this.pending = null;
    this.ball.hide();
    const d = this.def;
    this.boardTitle = d.title;
    this.targets.show(d.id === 'targets');
    this.serveBox.visible = d.id === 'serve';
    if (d.id === 'rally') { this.score = [0, 0]; this.ui.setScore(d.title, 0, 0); }
    else this.ui.setStep(n + 1, d.title, d.icon, d.balls);
    this.aimOrder = [];
    this.introPending = true;
    if (!this.cine.arriving) this.showIntro();
    this.ui.setTrack(this.stars);
    sfx.whistle();
    this.herGoal.copy(this.herSpot());
    this.herBy = this.time + 1.6;
    this.coachGoal.copy(this.coachSpot());
    this.coachBy = this.time + 1.6;
    moveRacket(this.coach.racket, this.coach.actor.model, d.id === 'rally' ? 'R' : 'L');
  }

  /** The step card and the coach's line (after the arrival move on the first step). */
  private showIntro() {
    const d = this.def, n = this.step;
    this.introPending = false;
    this.phaseT = 0;
    this.ui.showBanner(n + 1, d.title, d.icon, d.line, 1.5);
    this.coach.actor.play('talk');
    this.say(d.id === 'warmup' ? "Hi Arianna! Let's warm up!" : d.id === 'targets' ? 'Can you hit the targets?' : d.id === 'backhand' ? 'Now backhands!' : d.id === 'serve' ? 'Serve time!' : "Let's play to 5!");
  }

  private endStep() {
    this.phase = 'stepEnd';
    this.phaseT = 0;
    this.ui.hint(null);
    this.landRing.visible = false;
    this.stars++;
    this.stepLog.push({ id: this.def.id, balls: this.fed, hits: this.stepHits, at: this.time });
    sfx.bigStar();
    const st = this.ctx.stage, pr = st.playRect();
    const to = this.ui.trackAt(this.stars - 1);
    if (to) this.ui.flyStar(st.width / 2, pr.y + pr.h * 0.42, to.x, to.y, true);
    setTimeout(() => this.ui.setTrack(this.stars), 1100);
    this.say(pick(['Great job!', 'You did it!', 'Super work!']));
    this.hint.set(null);
    this.aimHint.set(null);
    // the happy finish: a little push in on her cheer
    this.cine.punch(this.her.actor.object.position.clone().setY(0.6), 0.16, 1.1);
    void this.her.actor.playOnce('cheer');
    void this.coach.actor.playOnce('clap');
    this.fx.burst(this.her.actor.object.position.clone().add(new THREE.Vector3(0, 1.2, 0)), 0xfff2a8, 30);
  }

  /** The test hook's skip: finish the current step now. */
  private skipStep() {
    if (this.phase === 'end' || this.phase === 'left' || this.phase === 'highfive') return false;
    if (this.def.id === 'rally') { this.score = [GAME_TO, Math.min(this.score[1], GAME_TO - 1)]; this.ballDone(); this.startHighFive(); return true; }
    this.ballDone();
    this.endStep();
    return true;
  }

  private say(text: string, seconds = 2.6) {
    this.ui.speak(text, seconds);
  }

  // ------------------------------------------------------------------ feeding (coach throws)
  private startFeed() {
    const d = this.def;
    this.bp = 'feeding';
    this.bpT = 0;
    this.overGiven = false;
    this.targetGiven = false;
    const her = this.her.actor.object.position;
    const easy = this.easy;
    this.feedVolley = d.id === 'backhand' && this.fed >= VOLLEYS_AT;
    const ready = this.herSpot();
    if (this.feedVolley) {
      // at her racket, before it bounces: a forehand volley, a little to one side
      const at = toWorld(this.her.contact.tennis_volley, new THREE.Vector3(ready.x + (easy ? 0 : rand(-0.5, 0.5)), 0, ready.z), HER_YAW);
      this.feedTarget.copy(at);
      this.feedFlight = easy ? 1.25 : 1.05;
    } else {
      const back = d.id === 'backhand' && this.fed < VOLLEYS_AT;
      const side = back ? -1 : 1;
      const reach = easy ? 0 : d.id === 'targets' ? rand(-0.3, 0.4) : rand(-0.4, 0.9);
      const x = ready.x + side * (0.55 + reach);
      this.feedTarget.set(THREE.MathUtils.clamp(x, -2.6, 2.6), 0, easy ? 3.4 : rand(2.9, 3.6));
      this.feedFlight = easy ? 1.35 : rand(1.05, 1.2);
      void her;
    }
    const a = this.coach.actor;
    void a.playOnce('throw');
    this.releaseAt = this.time + this.coach.releaseT;
    this.windowCued = false;
    if (d.id === 'targets') {
      // the target to aim for this ball: each one in turn, in a shuffled order (any swipe still hits somewhere)
      if (!this.aimOrder.length) this.aimOrder = (['left', 'cans', 'right'] as TargetId[]).sort(() => Math.random() - 0.5);
      this.aimAt = this.aimOrder.shift()!;
    }
  }

  /** The ball leaves the coach's hand. */
  private release() {
    const from = this.handPos(this.coach, 'R') ?? toWorld(this.coach.releaseHand, this.coach.actor.object.position, COACH_YAW);
    let vel: V3;
    if (this.feedVolley) vel = solveThrough(this.court, vec3(from), vec3(this.feedTarget), this.feedFlight);
    else vel = solve(this.court, vec3(from), vec3(this.feedTarget), this.feedFlight, 0).vel;
    this.ball.launch(vec3(from), vel);
    sfx.swing();
    this.bp = 'incoming';
    this.bpT = 0;
    this.planHer(this.feedVolley);
  }

  /** Where she meets the ball: her stroke, the moment and where she stands. */
  private planHer(volley: boolean) {
    const samples = this.ball.future(4.5);
    const pos = this.her.actor.object.position;
    let best: { s: Sample; stroke: Stroke; stand: THREE.Vector3; cost: number } | null = null;
    const strokes: Stroke[] = volley ? ['tennis_volley'] : ['tennis_forehand', 'tennis_backhand'];
    for (const s of samples) {
      const p = vec(s.p);
      if (volley ? s.bounces !== 0 : s.bounces !== 1) continue;
      if (p.z < 0.6) continue;
      for (const st of strokes) {
        const off = this.her.contact[st].clone().applyAxisAngle(UP, HER_YAW);
        const stand = p.clone().sub(off);
        stand.y = 0;
        let cost = Math.abs(p.y - off.y) * 4;
        if (!volley) cost += Math.max(0, stand.z - 8.0) * 3 + Math.max(0, 4.6 - stand.z) * 2;
        else cost += Math.abs(stand.z - 1.9) * 1.5;
        cost += Math.max(0, Math.abs(stand.x) - 1.8) * 6;
        cost += stand.distanceTo(pos) * 0.35;
        if (s.t < 0.55) cost += 3;
        if (!best || cost < best.cost) best = { s, stroke: st, stand, cost };
      }
    }
    if (!best) { this.plan = null; return; }
    const bounce = samples.find((s) => s.bounces >= 1);
    best.stand.x = THREE.MathUtils.clamp(best.stand.x, -3.6, 3.6);
    best.stand.z = THREE.MathUtils.clamp(best.stand.z, 1.0, 8.2);
    this.plan = {
      tStar: this.time + best.s.t, stroke: best.stroke, stand: best.stand, hit: vec(best.s.p),
      widen: this.easy ? EASY_WIDEN : 1, bounceAt: !volley && bounce ? vec(bounce.p) : null, reach: true,
    };
    this.herGoal.copy(best.stand);
    this.herBy = this.plan.tStar - 0.3;
    if (this.pending) {
      const p = this.pending;
      this.pending = null;
      this.arm(p.sw, p.t);
    }
  }

  // ------------------------------------------------------------------ her contact
  private herContact() {
    const sw = this.swing!;
    const at = this.stringsPos(this.her);
    this.ball.snapTo(at);
    const d = this.def;
    const cleanHit = sw.timing === 'clean' && !sw.sw.tap;
    const p = sw.sw.power;
    // in the game a late swing can clip the tape: a near miss, the coach's point (never while he leads)
    if (d.id === 'rally' && sw.timing === 'late' && this.score[1] <= this.score[0] && Math.random() < 0.6) { this.netClip(sw, at); return; }
    let target: THREE.Vector3;
    let flight = cleanHit ? 1.05 - 0.25 * p : 1.35;
    if (d.id === 'targets') {
      const id: TargetId = sw.sw.lane < 0 ? 'left' : sw.sw.lane > 0 ? 'right' : 'cans';
      target = this.targets.aimPoint(id);
      if (cleanHit) target.add(new THREE.Vector3(rand(-0.12, 0.12), 0, rand(-0.12, 0.12)));
      else { const a = Math.random() * Math.PI * 2, r = rand(0.7, 1.4); target.add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r * 0.6)); }
      flight = cleanHit ? 1.1 : 1.35;
    } else if (d.id === 'rally') {
      const coach = this.coach.actor.object.position;
      target = cleanHit ? new THREE.Vector3(sw.sw.aim * 2.1, 0, -(3.6 + 1.7 * p)) : new THREE.Vector3(coach.x * 0.4 + sw.sw.aim * 1.2 + rand(-0.45, 0.45), 0, -rand(2.7, 3.8));
    } else {
      target = cleanHit ? new THREE.Vector3(sw.sw.aim * 2.0 + rand(-0.25, 0.25), 0, -(3.2 + 2.0 * p)) : new THREE.Vector3(sw.sw.aim * 1.3 + rand(-0.5, 0.5), 0, -rand(2.0, 3.1));
    }
    target.x = THREE.MathUtils.clamp(target.x, -2.7, 2.7);
    target.z = THREE.MathUtils.clamp(target.z, -5.6, -1.0);
    const sol = solve(this.court, vec3(at), vec3(target), flight, cleanHit ? 14 : 6);
    this.ball.launch(vec3(at), sol.vel, sol.spin);
    this.ball.kick(vec(sol.vel), 1);
    sfx.hit(cleanHit);
    this.fx.burst(at.clone(), cleanHit ? 0xfff2a8 : 0xffffff, cleanHit ? 16 : 8);
    this.hits++;
    this.stepHits++;
    if (cleanHit) this.clean++;
    this.streak++;
    if (this.streak > this.bestStreak) this.bestStreak = this.streak;
    this.easy = false;
    const s = this.screen(at);
    this.ui.popWord(cleanHit ? pick(['Nice!', 'Pow!', 'Yes!', 'Wow!']) : 'Good!', s.x, s.y - 40, cleanHit ? '' : 'soft');
    this.hint.good(s.x, s.y - 10);
    if (cleanHit) this.say(pick(PRAISE), 1.6);
    else this.say(sw.timing === 'early' ? pick(SOFT_EARLY) : pick(SOFT_LATE), 2.2);
    this.logContact('arianna', sw.stroke);
    this.plan = null;
    this.landRing.visible = false;
    this.bp = 'outgoing';
    this.bpT = 0;
    if (d.id === 'rally') this.coachRespond(cleanHit);
  }

  /** Her late swing in the game: the ball flies low into the top of the net and drops back. */
  private netClip(sw: Swing, at: THREE.Vector3) {
    const T = 0.34;
    const to = new THREE.Vector3(THREE.MathUtils.clamp(at.x * 0.7 + sw.sw.aim * 0.6, -2.5, 2.5), this.court.netH - 0.04, -0.05);
    const v = to.clone().sub(at).divideScalar(T);
    v.y += 0.5 * GRAVITY * T;
    this.ball.launch(vec3(at), v3(v.x, v.y, v.z));
    this.ball.kick(v, 0.6);
    sfx.hit(false);
    this.hits++;
    this.stepHits++;
    this.streak = 0;
    this.logContact('arianna', sw.stroke);
    this.plan = null;
    this.landRing.visible = false;
    this.bp = 'outgoing';
    this.bpT = 0;
    this.netClipped = true;
    this.rallyHits++;
  }

  /** The ball went over the net: a star for the dot (once per ball). */
  private giveOver() {
    if (this.overGiven || this.def.id === 'rally' || this.def.id === 'serve') return;
    this.overGiven = true;
    const i = this.fed;
    this.ui.setDot(i, 'hit');
    const s = this.screen(this.ball.at);
    const to = this.ui.dotAt(i);
    if (to) this.ui.flyStar(s.x, s.y, to.x, to.y);
    sfx.star(this.hits);
  }

  private bounced(p: THREE.Vector3, n: number) {
    sfx.bounce(n === 1 ? 1 : 0.5);
    if (n === 1 && this.bp === 'incoming' && this.plan?.bounceAt) this.landRing.visible = false;
    if (this.bp !== 'outgoing') return;
    if (p.z < 0 && n === 1) {
      // a target?
      const id = this.targets.bounceHit(p);
      if (id) this.targetHit(id);
      if (this.def.id === 'serve') this.serveIn();
    }
  }

  private targetHit(id: TargetId) {
    if (this.targetGiven) return;
    this.targetGiven = true;
    this.targetsHit++;
    this.targets.hit(id, this.ball.sim.vel.x > 0 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(-1, 0, 0));
    const t = this.targets.get(id);
    this.fx.burst(t.pos.clone().add(new THREE.Vector3(0, 0.5, 0)), id === 'left' ? 0xff6f91 : id === 'right' ? 0xb49bff : 0xffd34d, 40);
    this.fx.confettiAt(t.pos.clone().add(new THREE.Vector3(0, 0.3, 0)), 40);
    if (id === 'cans') sfx.cans(); else sfx.target();
    this.ui.setDot(this.fed, 'gold');
    const s = this.screen(t.pos.clone().add(new THREE.Vector3(0, 0.6, 0)));
    this.ui.popWord(id === 'cans' ? 'Crash!' : 'Bullseye!', s.x, s.y, 'gold');
    this.say(pick(['You got it!', 'Bullseye!', 'Amazing aim!', 'Wow, a target!']), 1.8);
    void this.coach.actor.playOnce('cheer');
    // (no camera move here: she is mid-rally, the court must stay still; the step's end and the game's winning
    // point have their own)
  }

  // ------------------------------------------------------------------ serves
  private readyServe() {
    this.bp = 'ready';
    this.bpT = 0;
    this.lastTouch = this.time;
    this.overGiven = false;
    this.targetGiven = false;
    if (this.fed === 0) this.say('Swipe up to serve!', 3);
  }

  private serve(sw: Swipe) {
    const a = this.her.actor;
    if (a.busy) return;
    const t = this.time;
    this.swing = {
      stroke: 'tennis_serve', startAt: t, k: 1, contactAt: t + this.her.contactT.tennis_serve, tossAt: t + this.her.tossT,
      started: true, tossed: false, done: false, timing: sw.tap ? 'early' : 'clean', sw, ball: true,
    };
    void a.playOnce('tennis_serve');
    this.bp = 'serving';
    this.bpT = 0;
  }

  /** The toss: the ball goes up from her left hand to where the racket will be at contact. */
  private toss() {
    const sw = this.swing!;
    const from = this.handPos(this.her, 'L') ?? toWorld(this.her.tossHand, this.her.actor.object.position, HER_YAW);
    const to = toWorld(this.her.contact.tennis_serve, this.her.actor.object.position, HER_YAW);
    const T = Math.max(0.2, sw.contactAt - this.time);
    const v = to.clone().sub(from).divideScalar(T);
    v.y += 0.5 * GRAVITY * T;
    this.ball.launch(vec3(from), v3(v.x, v.y, v.z));
  }

  private serveContact() {
    const sw = this.swing!;
    const at = this.stringsPos(this.her);
    this.ball.snapTo(at);
    const box = this.court.serveBox(0, true);
    const cleanHit = sw.timing === 'clean';
    const lane = sw.sw.lane;
    const x = lane < 0 ? box[0] + 0.8 : lane > 0 ? box[2] - 0.7 : (box[0] + box[2]) / 2;
    const target = new THREE.Vector3(x + rand(-0.15, 0.15), 0, cleanHit ? box[1] + 1.0 : box[1] + 2.2);
    const sol = solve(this.court, vec3(at), vec3(target), cleanHit ? 0.9 - 0.15 * sw.sw.power : 1.15, 10);
    this.ball.launch(vec3(at), sol.vel, sol.spin);
    this.ball.kick(vec(sol.vel), 1);
    sfx.hit(cleanHit);
    this.fx.burst(at.clone(), 0xfff2a8, 18);
    this.logContact('arianna', 'tennis_serve');
    this.hits++;
    this.stepHits++;
    this.streak++;
    if (this.streak > this.bestStreak) this.bestStreak = this.streak;
    const s = this.screen(at);
    this.ui.popWord(cleanHit ? 'Pow!' : 'Good!', s.x, s.y - 30, cleanHit ? '' : 'soft');
    this.bp = 'outgoing';
    this.bpT = 0;
  }

  private serveIn() {
    if (this.targetGiven) return;
    this.targetGiven = true;
    this.servesIn++;
    this.ui.setDot(this.fed, 'gold');
    const to = this.ui.dotAt(this.fed);
    const s = this.screen(this.ball.at);
    if (to) this.ui.flyStar(s.x, s.y, to.x, to.y);
    this.ui.popWord('In!', s.x, s.y - 20, 'gold');
    sfx.star(this.servesIn);
    this.say(pick(['Great serve!', 'In! Nice one!', 'What a serve!', 'Ace!']), 1.8);
    void this.coach.actor.playOnce('clap');
  }

  // ------------------------------------------------------------------ the game to 5 (coach hits)
  /** The coach starts a point: drops the ball and hits an easy forehand to her. */
  private coachStartPoint() {
    this.pointOver = false;
    this.rallyHits = 0;
    this.netClipped = false;
    this.coachWinner = false;
    this.overGiven = false;
    const cp = this.coach.actor.object.position;
    const cT = this.coach.contactT.tennis_forehand;
    this.coachSwing = { stroke: 'tennis_forehand', startAt: this.time, contactAt: this.time + cT, dropAt: this.time + cT - 0.25, started: false, dropped: false, done: false, miss: false, drop: true };
    this.coachGoal.copy(cp);
    this.bp = 'wait';
    this.bpT = 0;
  }

  /** After her shot in the game: does the kind coach get it back, or let it go? */
  private coachRespond(cleanHit: boolean) {
    this.rallyHits++;
    // a kind coach: he lets the ball go more often the longer the rally and when he is ahead, and plays
    // a proper rally (with his good shot, see coachContact) when she is far ahead: a game ends about 5-2
    const lead = this.score[0] - this.score[1];
    const chances = cleanHit ? [0.25, 0.55, 0.85, 1] : [0.12, 0.4, 0.7, 1];
    let p = chances[Math.min(this.rallyHits - 1, 3)];
    if (lead < 0) p += 0.25;
    if (this.score[0] >= GAME_TO - 1 && lead >= 2) p -= 0.15;   // a little rally before the last point
    if (lead >= 3 && this.score[1] < 3) p = 0;
    this.coachMisses = Math.random() < p;
    // where the coach meets it
    const samples = this.ball.future(4.5);
    const pos = this.coach.actor.object.position;
    let best: { s: Sample; stroke: Stroke; stand: THREE.Vector3; cost: number } | null = null;
    for (const s of samples) {
      if (s.bounces !== 1 || s.p.z > -0.7) continue;
      const p3 = vec(s.p);
      for (const st of ['tennis_forehand', 'tennis_backhand'] as Stroke[]) {
        const off = this.coach.contact[st].clone().applyAxisAngle(UP, COACH_YAW);
        const stand = p3.clone().sub(off);
        stand.y = 0;
        let cost = Math.abs(p3.y - off.y) * 4 + Math.max(0, -stand.z - 7.2) * 3 + Math.max(0, stand.z + 3.4) * 2 + stand.distanceTo(pos) * 0.3;
        if (s.t < 0.5) cost += 3;
        if (!best || cost < best.cost) best = { s, stroke: st, stand, cost };
      }
    }
    if (!best) { this.coachMisses = true; return; }
    const tStar = this.time + best.s.t;
    const cT = this.coach.contactT[best.stroke];
    this.coachGoal.copy(best.stand);
    this.coachBy = tStar - 0.25;
    if (this.coachMisses) {
      // runs for it, but it is too good: the swing comes late and the ball goes by
      this.coachGoal.lerp(pos, 0.45);
      this.coachSwing = { stroke: best.stroke, startAt: tStar - cT + 0.35, contactAt: Infinity, dropAt: Infinity, started: false, dropped: true, done: false, miss: true, drop: false };
    } else {
      this.coachSwing = { stroke: best.stroke, startAt: tStar - cT, contactAt: tStar, dropAt: Infinity, started: false, dropped: true, done: false, miss: false, drop: false };
    }
  }

  private coachContact() {
    const cs = this.coachSwing!;
    const at = this.stringsPos(this.coach);
    this.ball.snapTo(at);
    const her = this.her.actor.object.position;
    const ready = this.spot('player_spot');
    // now and then (only when she is ahead, and only in a rally) his good shot: wide, she can't quite get it
    const lead = this.score[0] - this.score[1];
    const wp = lead >= 3 ? 1 : lead === 2 ? 0.5 : lead === 1 ? 0.2 : 0;
    const winner = this.rallyHits >= 1 && this.score[1] < 3 && Math.random() < wp;
    this.coachWinner = winner;
    let target: THREE.Vector3;
    if (winner) {
      const side = her.x > 0.3 ? -1 : her.x < -0.3 ? 1 : Math.random() < 0.5 ? -1 : 1;
      target = new THREE.Vector3(her.x * 0.3 + side * 1.75, 0, rand(3.3, 4.0));
    } else {
      const x = THREE.MathUtils.clamp(ready.x * 0.6 + her.x * 0.4 + 0.45 + rand(-0.5, 0.6), -1.4, 1.5);
      target = new THREE.Vector3(x, 0, rand(2.8, 3.5));
    }
    const sol = solve(this.court, vec3(at), vec3(target), winner ? 1.15 : this.easy ? 1.4 : 1.25, 6);
    this.ball.launch(vec3(at), sol.vel, sol.spin);
    this.ball.kick(vec(sol.vel), 1);
    sfx.hit(false);
    this.logContact('coach', cs.stroke);
    cs.done = true;
    this.bp = 'incoming';
    this.bpT = 0;
    this.planHer(false);
    if (winner && this.plan) {
      // she runs for it and stretches, a little short: the ball goes just past her racket
      this.plan.reach = false;
      if (this.swing) this.swing.ball = false;
      this.herGoal.lerpVectors(her.clone(), this.plan.stand, 0.62);
      this.herBy = this.plan.tStar - 0.05;
    }
  }

  private pointTo(who: 0 | 1, line?: string) {
    if (this.pointOver) return;
    this.pointOver = true;
    this.score[who]++;
    this.ui.setScore(this.def.title, this.score[0], this.score[1]);
    if (who === 0) {
      sfx.star(this.score[0]);
      this.say(pick(['Your point!', 'Too good for me!', 'Great shot! Your point!']), 2);
      void this.her.actor.playOnce('cheer');
      const s = this.screen(this.her.actor.object.position.clone().add(new THREE.Vector3(0, 1.4, 0)));
      this.ui.popWord('Point!', s.x, s.y, 'gold');
      // her winning shot: a punch-in on the ball going past the coach
      this.cine.punch(this.ball.at.clone().setY(Math.max(0.3, this.ball.at.y)), 0.26, 0.9);
    } else {
      this.streak = 0;
      this.say(line ?? pick(['Ooh, so close!', 'My point! Nice try!', 'So close! You can do it!']), 2.4);
      this.hintFor = true;
      this.easy = true;
    }
    this.bp = 'dead';
    this.bpT = 0;
    this.plan = null;
    this.coachSwing = null;
    this.netClipped = false;
    this.coachWinner = false;
  }

  // ------------------------------------------------------------------ the end
  private startHighFive() {
    this.phase = 'highfive';
    this.phaseT = 0;
    this.ball.hide();
    this.ui.hint(null);
    this.hint.set(null);
    this.aimHint.set(null);
    this.landRing.visible = false;
    this.stars++;
    this.stepLog.push({ id: 'rally', balls: this.score[0] + this.score[1], hits: this.stepHits, at: this.time });
    sfx.bigStar();
    const to = this.ui.trackAt(this.stars - 1);
    const st = this.ctx.stage, pr = st.playRect();
    if (to) this.ui.flyStar(st.width / 2, pr.y + pr.h * 0.42, to.x, to.y, true);
    setTimeout(() => this.ui.setTrack(this.stars), 1100);
    this.say(this.score[0] >= this.score[1] ? 'You won! High five!' : 'Great game! High five!', 3);
    // both on her side of the net, a little on a diagonal, so the camera behind her sees the two hands meet
    // (he comes round to her; nobody leans over the net)
    this.herGoal.set(0.45, 0, 1.7);
    this.herBy = this.time + 2.0;
    this.coachGoal.set(-0.19, 0, 1.08);
    this.coachBy = this.time + 2.0;
    moveRacket(this.coach.racket, this.coach.actor.model, 'L');
    this.highFive = { slapped: false, started: false, t: 0 };
  }

  private showEnd() {
    this.phase = 'end';
    this.phaseT = 0;
    this.finished = true;
    const r = finishLesson(this.slice, { stars: this.stars, bestStreak: this.bestStreak });
    this.newBest = r.newBest;
    this.ui.showEnd({ stars: this.stars, take: this.take, streak: Math.max(this.bestStreak, this.slice.bestStreak), newBest: r.newBest, lessons: this.slice.lessons, sticker: stickerFor(this.slice.lessons), score: this.score });
    // the take-home stars fly to the star counter (the router banks them when she leaves)
    setTimeout(() => {
      if (this.phase !== 'end') return;
      this.ui.flyTake(this.take, () => {
        if (this.phase !== 'end') return;
        sfx.star(3);
        this.ctx.hud.setCounts({ stars: save.stars + this.take, squishies: save.squishies, day: save.day });
      });
    }, 1700);
  }

  /** The stars she takes home (the squishy shop's money; school gives 1-3): 2 for the lesson, +1 for
   *  hitting at least half of the targets. The five step stars on the card are the lesson's progress. */
  get take() {
    const targets = STEPS.find((s) => s.id === 'targets')!.balls;
    return 2 + (this.targetsHit >= Math.ceil(targets / 2) ? 1 : 0);
  }

  private back() {
    if (this.phase !== 'end' && !this.held) return;
    const stars = this.held ? 0 : this.take;
    this.phase = 'left';
    this.ctx.leave({ stars, next: 'town' });
  }

  /** The words on the scoreboard: the step and its count, the score in the game, "Great lesson!" at the end (painted only when they change). */
  private updateBoard() {
    const b = this.board;
    if (!b) return;
    const d = this.def;
    if (this.phase === 'end' || this.phase === 'left') b.set(['Great lesson!']);
    else if (!d || this.held) b.set(['Tennis!']);
    else if (d.id === 'rally') b.set([`Arianna ${this.score[0]} - ${this.score[1]} Coach Theo`]);
    else b.set([this.boardTitle || d.title, `${Math.min(this.fed, d.balls)}/${d.balls}`]);
  }

  // ------------------------------------------------------------------ per frame
  update(dt: number) {
    // a quest camera move may slow the scene down (its own clock runs in real seconds)
    if (this.questPre) dt *= this.questPre(dt);
    this.time += dt;
    this.frameDt = dt;
    this.phaseT += dt;
    this.bpT += dt;
    const d = this.def;
    this.updateBoard();

    if (this.held) { /* the quest has the club: no lesson phases */ }
    else if (this.phase === 'intro' && this.introPending) { if (!this.cine.arriving) this.showIntro(); }
    else if (this.phase === 'intro') {
      const facing = Math.abs(Math.atan2(Math.sin(this.her.actor.yaw - HER_YAW), Math.cos(this.her.actor.yaw - HER_YAW))) < 0.25;
      if (this.phaseT > 1.2 && facing && this.near(this.her, this.herGoal, 0.25) && this.near(this.coach, this.coachGoal, 0.4)) {
        this.phase = 'play';
        this.phaseT = 0;
        this.lastTouch = this.time;
        this.coach.actor.play(this.coach.actor.rest);
        if (d.id === 'serve') this.readyServe();
        else if (d.id === 'rally') this.coachStartPoint();
        else { this.bp = 'wait'; this.bpT = 0.3; }
      } else if (this.phaseT > 5) { this.snapTo(this.her, this.herGoal); this.snapTo(this.coach, this.coachGoal); this.her.actor.yaw = HER_YAW; }
    } else if (this.phase === 'play') this.play(dt);
    else if (this.phase === 'stepEnd') {
      if (this.phaseT > 1.3) {
        if (this.step + 1 < STEPS.length) this.startStep(this.step + 1);
      }
    } else if (this.phase === 'highfive') this.highFiveUpdate();

    // the swing in progress (hers)
    const sw = this.swing;
    let pull: THREE.Vector3 | null = null, pullK = 0;
    if (sw) {
      if (!sw.started && this.time >= sw.startAt) {
        sw.started = true;
        void this.her.actor.playOnce(sw.stroke);
        this.her.actor.play(sw.stroke, sw.k);
        sfx.swing();
      }
      if (sw.stroke === 'tennis_serve' && !sw.tossed && this.time >= sw.tossAt) { sw.tossed = true; this.toss(); }
      if (sw.ball && sw.started && !sw.done) {
        const lead = sw.contactAt - this.time;
        if (lead < 0.16 && (sw.stroke !== 'tennis_serve' || sw.tossed)) { pull = this.stringsPos(this.her); pullK = smooth(1 - lead / 0.16); }
        if (this.time >= sw.contactAt) {
          sw.done = true;
          this.her.actor.play(sw.stroke, 1);
          if (sw.stroke === 'tennis_serve') this.serveContact(); else this.herContact();
        }
      }
      if (!sw.ball && sw.started && !sw.done && this.time >= sw.contactAt) sw.done = true;
      if (sw.done && !this.her.actor.busy) this.swing = null;
    }
    // the coach's swing (game to 5)
    const cs = this.coachSwing;
    if (cs && !cs.done) {
      if (!cs.started && this.time >= cs.startAt) {
        cs.started = true;
        void this.coach.actor.playOnce(cs.stroke);
        if (cs.miss) {
          this.say(pick(['Whoa, too fast!', 'Oh no, missed it!', 'Too good for me!']), 1.8);
          cs.done = true;
        }
      }
      if (cs.drop && cs.started && !cs.dropped && this.time >= cs.dropAt) {
        cs.dropped = true;
        const at = toWorld(this.coach.contact[cs.stroke], this.coach.actor.object.position, COACH_YAW);
        this.ball.launch(v3(at.x, at.y + 0.37, at.z), v3(0, 0, 0));
      }
      if (cs.drop && cs.started && !cs.dropped) {
        const h = this.handPos(this.coach, 'L');
        if (h) this.ball.hold(h);
      }
      if (cs.started && !cs.done && this.time > cs.contactAt - 0.12) { pull = this.stringsPos(this.coach); pullK = smooth(1 - (cs.contactAt - this.time) / 0.12); }
      if (cs.started && !cs.done && this.time >= cs.contactAt) this.coachContact();
    }
    // the ball in the coach's hand while she throws, or in Arianna's before the serve toss
    if (this.bp === 'feeding') {
      const h = this.handPos(this.coach, 'R');
      if (h) this.ball.hold(h);
      if (this.time >= this.releaseAt) this.release();
    } else if (this.bp === 'ready' || (this.bp === 'serving' && sw && !sw.tossed)) {
      const h = this.handPos(this.her, 'L');
      if (h) this.ball.hold(h);
    }

    this.ball.update(dt, pull, pullK);
    if (this.bp === 'outgoing' && this.ball.mode === 'flying' && this.ball.sim.pos.z < -0.2) this.giveOver();
    if (this.bp === 'outgoing' && this.targets.cansHit(this.ball.at)) this.targetHit('cans');

    // people
    // at the high five they turn to each other; otherwise she faces the net and the coach faces her
    const meet = this.phase === 'highfive' || this.phase === 'end';
    const dx = this.coachGoal.x - this.herGoal.x, dz = this.coachGoal.z - this.herGoal.z;
    const qf = this.held ? this.questFace : null;
    this.footwork(this.her, this.herGoal, this.herBy, dt, qf?.her ?? (meet ? Math.atan2(dx, dz) : HER_YAW), 2.6);
    this.footwork(this.coach, this.coachGoal, this.coachBy, dt, qf?.coach ?? (meet ? Math.atan2(-dx, -dz) : COACH_YAW), 3.2);
    this.her.actor.update(dt);
    this.coach.actor.update(dt);
    this.targets.update(dt);
    if (this.netShake > 0 && this.club.net) {
      this.netShake = Math.max(0, this.netShake - dt * 2.5);
      this.club.net.rotation.x = Math.sin(this.time * 42) * 0.06 * this.netShake;
    }
    this.fx.update(dt);
    this.rings(dt);
    this.frame(false);
    // a ball that went past her and out of the picture is done with
    if (this.bp === 'dead' && this.ball.visible && this.ball.mode === 'flying' && !this.ballInView()) this.ball.hide();
    this.ui.update(dt, this.ctx.stage.width, this.ctx.stage.height);
    if (this.hint.current) {
      // the hand swipes toward the target to aim for (targets step), straight up otherwise
      const t = this.def?.id === 'targets' ? this.targetSpot(this.aimAt) : null;
      const p = this.padSpot();
      const h = this.hint.current;
      h.dx = t ? (t.x - p.x) * 0.45 : 0;
      h.dy = -125;
    }
    this.hint.update(dt);
    this.aimHint.update(dt);
    this.questTick?.(dt);
  }

  /** The play phase: feeds, misses, the next ball, the step's end. */
  private play(dt: number) {
    void dt;
    const d = this.def;
    const idle = this.time - this.lastTouch;
    const waiting = this.bp === 'incoming' || this.bp === 'feeding' || this.bp === 'ready';
    // the swipe hand: from the very first ball until her first hit, then after a miss or 6 s idle
    const first = this.hits === 0 && (waiting || this.bp === 'wait') && !this.finger;
    if ((first || (waiting && (this.hintFor || idle > IDLE_HINT))) && !this.hint.current) this.showHint();
    // the target to aim for glows (targets step, while a ball is on its way)
    const aim = d.id === 'targets' && (waiting || this.bp === 'wait');
    if (aim && !this.aimHint.current) this.aimHint.set({ gesture: 'tap', hand: false, at: () => this.targetSpot(this.aimAt) });
    else if (!aim && this.aimHint.current) this.aimHint.set(null);
    // the moment to swipe: "Swipe!" by her, while the hand is still showing her how
    const plan = this.plan;
    if (plan && !this.swing && !this.windowCued && this.bp === 'incoming' && this.hint.current && this.time >= plan.tStar - CLEAN_EARLY * plan.widen) {
      this.windowCued = true;
      const s = this.screen(this.her.actor.object.position.clone().setY(1.5));
      this.ui.popWord('Swipe!', s.x, s.y - 20, 'gold');
    }

    switch (this.bp) {
      case 'wait': {
        if (d.id === 'rally') {
          if (!this.coachSwing && this.bpT > 0.6 && !this.coach.actor.busy) this.coachStartPoint();
          break;
        }
        if (this.fed >= d.balls) { this.endStep(); break; }
        if (d.id === 'serve') { this.readyServe(); break; }
        // the volleys: she walks up to the net first
        if (d.id === 'backhand' && this.fed === VOLLEYS_AT && this.herGoal.distanceTo(this.spot('volley_spot')) > 0.1) {
          this.herGoal.copy(this.spot('volley_spot'));
          this.herBy = this.time + 1.2;
          this.say('Now come to the net! Volleys!', 2.4);
          this.ui.setTitle('Volleys', '🙌');
          this.boardTitle = 'Volleys';
          this.bpT = -0.8;
          break;
        }
        if (this.bpT > 0.3 && !this.coach.actor.busy && this.near(this.her, this.herGoal, 0.6)) this.startFeed();
        break;
      }
      case 'incoming': {
        const plan = this.plan;
        if (!plan) { this.missed(); break; }
        if ((!this.swing || !this.swing.ball) && this.time > plan.tStar + LATE_MAX * plan.widen) this.missed();
        break;
      }
      case 'outgoing': {
        // the ball is on its way to the coach's half
        const b = this.ball;
        const settled = b.sim.bounces >= 1 && (b.sim.pos.z < 0 || b.sim.bounces >= 2);
        if (d.id === 'rally') {
          if (this.netClipped && this.bpT > 1.1) this.pointTo(1, pick(['Ooh, so close! Just the net!', 'Ooh, so close!', 'Almost! It tipped the net!']));
          else if (this.coachMisses && (b.sim.bounces >= 2 || b.sim.pos.z < -8.2 || this.bpT > 3)) this.pointTo(0);
          break;
        }
        if ((settled && this.bpT > 0.4) || this.bpT > 2.6) this.ballDone();
        break;
      }
      case 'dead': {
        const wait = d.id === 'rally' ? 1.0 : 0.9;   // (ballDone starts the clock at 0.6)
        if (this.bpT > wait) {
          if (d.id === 'rally') {
            this.ball.hide();
            if (this.score[0] >= GAME_TO || this.score[1] >= GAME_TO) this.startHighFive();
            else { this.bp = 'wait'; this.bpT = 0; this.herGoal.copy(this.spot('player_spot')); this.herBy = this.time + 1; this.coachGoal.copy(this.coachSpot()); this.coachBy = this.time + 1; }
          } else this.next();
        }
        break;
      }
      case 'ready': {
        if (idle > SERVE_WAIT) {
          // nothing for a long while: that serve passes (the lesson always moves on)
          this.say("That's OK! Let's try the next one.", 2.4);
          this.ui.setDot(this.fed, 'miss');
          this.fed++;
          this.lastTouch = this.time;
          this.hintFor = true;
          if (this.fed >= d.balls) { this.ball.hide(); this.endStep(); }
        }
        break;
      }
      case 'serving': {
        if (this.bpT > 3) this.ballDone();
        break;
      }
    }
  }

  /** The swipe ring (just under her feet) and the ghost hand swiping up from it, toward the target
   *  to aim for in the targets step. */
  private showHint() {
    this.hint.set({
      gesture: 'swipe', now: true, idle: IDLE_HINT,
      at: () => { const p = this.padSpot(); return { x: p.x, y: p.y, r: 44 }; },
    });
  }

  /** Where the swipe starts: just under her feet (she is what the ball is for), the hand then swipes up through her. */
  private padSpot() {
    const st = this.ctx.stage, pr = st.playRect();
    const f = this.screen(this.her.actor.object.position);
    return { x: THREE.MathUtils.clamp(f.x, 60, st.width - 60), y: Math.min(f.y + 66, pr.y + pr.h - 30) };
  }

  /** A target's middle on the screen with a ring round it (column px). */
  private targetSpot(id: TargetId) {
    if (!this.targets.shown) return null;
    const b = this.boxOf(this.targets.outline(id));
    return { x: b.x + b.w / 2, y: b.y + b.h / 2, r: Math.max(34, Math.min(70, b.w * 0.62)) };
  }

  /** She let the ball go by: a kind word, an easier ball next. */
  private missed() {
    const d = this.def;
    const plan = this.plan;
    this.streak = 0;
    this.plan = null;
    this.pending = null;
    this.landRing.visible = false;
    this.easy = true;
    this.hintFor = true;
    if (d.id === 'rally') {
      // a lunge for it, so it reads as a near miss and not as nothing
      const a = this.her.actor;
      if (!this.swing && !a.busy) { void a.playOnce(plan?.stroke ?? 'tennis_forehand'); sfx.swing(); }
      this.pointTo(1, this.coachWinner ? pick(['Ooh, so close!', 'Whoa, almost got it!', 'So close! Great run!']) : undefined);
      return;
    }
    this.ui.setDot(this.fed, 'miss');
    // the "swipe up when the ball bounces" line is said once; after that just the kind word
    this.say(this.tipSaid ? MISSED[1] : MISSED[0], 2.6);
    this.tipSaid = true;
    this.bp = 'dead';
    this.bpT = 0;
  }

  /** The ball is finished with (hit and landed, or served). */
  private ballDone() {
    if (this.def.id !== 'rally' && this.def.id !== 'serve' && !this.overGiven && (this.bp === 'outgoing')) this.giveOver();
    if (this.def.id === 'serve' && this.bp === 'serving') this.ui.setDot(this.fed, 'miss');
    this.bp = 'dead';
    this.bpT = 0.6;
  }

  private next() {
    this.fed++;
    this.ball.hide();
    this.swing = null;
    this.bp = 'wait';
    this.bpT = 0;
    if (this.def.id !== 'backhand' || this.fed !== VOLLEYS_AT) { this.herGoal.copy(this.herSpot()); this.herBy = this.time + 0.9; }
  }

  private highFiveUpdate() {
    const hf = this.highFive;
    if (!hf.started && (this.phaseT > 1.6 && this.near(this.her, this.herGoal, 0.1) && this.near(this.coach, this.coachGoal, 0.1) || this.phaseT > 4)) {
      this.snapTo(this.her, this.herGoal);
      this.snapTo(this.coach, this.coachGoal);
      hf.started = true;
      hf.t = 0;
      const dx = this.coachGoal.x - this.herGoal.x, dz = this.coachGoal.z - this.herGoal.z;
      this.her.actor.yaw = Math.atan2(dx, dz);
      this.coach.actor.yaw = Math.atan2(-dx, -dz);
      // the rackets are tucked away (they would pass through the other's arm), only the hands meet
      this.her.racket.visible = false;
      this.coach.racket.visible = false;
      void this.her.actor.playOnce('high_five');
      void this.coach.actor.playOnce('high_five');
      // the match is over: a short orbit round the two of them at the net
      this.cine.orbit(this.herGoal.clone().lerp(this.coachGoal, 0.5).setY(1.0), 0.5, 2.0);
    }
    if (hf.started) {
      hf.t += 1 / 60;
      const slapAt = this.her.slapT;
      if (!hf.slapped && this.phaseT > 0 && hf.t >= slapAt) {
        hf.slapped = true;
        sfx.slap();
        const mid = this.herGoal.clone().lerp(this.coachGoal, 0.5).setY(1.35);
        this.fx.burst(mid, 0xfff2a8, 40);
        this.fx.confettiAt(mid.clone().setY(1.6), 140);
        const s = this.screen(mid);
        this.ui.popWord('High five!', s.x, s.y - 30, 'gold');
      }
      if (hf.slapped && hf.t > slapAt + 0.9 && !this.her.actor.busy && this.phase === 'highfive' && hf.t < slapAt + 1.0) void this.her.actor.playOnce('cheer');
      if (hf.t > slapAt + 1.6) this.showEnd();
    }
  }

  // ------------------------------------------------------------------ people on the move
  private near(p: Person, goal: THREE.Vector3, r: number) {
    const o = p.actor.object.position;
    return Math.hypot(o.x - goal.x, o.z - goal.z) <= r;
  }

  private snapTo(p: Person, goal: THREE.Vector3) {
    p.actor.object.position.set(goal.x, 0, goal.z);
  }

  /**
   * Auto-footwork: side-steps (the pack's tennis_shuffle, played backwards to go left) for short
   * moves across, a run for longer ones, the ready bounce when there. Never fights a stroke clip.
   */
  private footwork(p: Person, goal: THREE.Vector3, by: number, dt: number, face: number, maxSpeed: number) {
    const a = p.actor;
    const o = a.object.position;
    const dx = goal.x - o.x, dz = goal.z - o.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.03) {
      o.x = goal.x; o.z = goal.z;
      a.turnTo(face, dt, 9);
      if (!a.busy && (a.current === 'tennis_shuffle' || a.current === 'run' || a.current === 'walk')) a.play(a.rest);
      return;
    }
    const left = Math.max(0.15, by - this.time);
    const speed = Math.min(maxSpeed, Math.max(0.9, dist / left));
    const step = Math.min(dist, speed * dt);
    o.x += (dx / dist) * step;
    o.z += (dz / dist) * step;
    if (a.busy) { a.turnTo(face, dt, 9); return; }
    const right = new THREE.Vector3(-Math.cos(a.yaw), 0, Math.sin(a.yaw));
    const across = Math.abs(dx * right.x + dz * right.z) / dist;
    const shuffle = dist < 2.4 && (across > 0.55 || dist < 0.7) && speed < 2.2 && this.phase !== 'highfive' && this.phase !== 'intro';
    if (shuffle && a.has('tennis_shuffle')) {
      a.turnTo(face, dt, 9);
      const sp = packFit(a, 'tennis_shuffle')?.speed ?? 0.367;
      const sign = dx * right.x + dz * right.z >= 0 ? 1 : -1;
      a.play('tennis_shuffle', sign * THREE.MathUtils.clamp(speed / sp, 0.8, 3.4));
    } else {
      a.turnTo(Math.atan2(dx, dz), dt, 10);
      const run = a.clip('run').speed ?? 1.3;
      const walk = a.clip('walk').speed ?? 0.5;
      if (speed < 0.8 && a.has('walk')) a.play('walk', THREE.MathUtils.clamp(speed / walk, 0.6, 1.6));
      else a.play('run', THREE.MathUtils.clamp(speed / run, 0.7, 1.7));
    }
  }

  private handPos(p: Person, side: 'L' | 'R') {
    const s = p.actor.model.getObjectByName('socket_hand_' + side);
    if (!s) return null;
    p.actor.object.updateMatrixWorld(true);
    return s.getWorldPosition(new THREE.Vector3());
  }

  /** The middle of a person's strings now (world). */
  private stringsPos(p: Person) {
    p.actor.object.updateMatrixWorld(true);
    const r = p.racket;
    return r.localToWorld(new THREE.Vector3(0, -0.37, 0));
  }

  // ------------------------------------------------------------------ rings and camera
  private rings(dt: number) {
    const o = this.her.actor.object.position;
    this.herRing.position.set(o.x, 0.025, o.z);
    const plan = this.plan;
    const m = this.herRing.material as THREE.MeshBasicMaterial;
    const inWindow = !!plan && !this.swing && this.bp === 'incoming' && this.time >= plan.tStar - CLEAN_EARLY * plan.widen && this.time <= plan.tStar + CLEAN_LATE * plan.widen;
    m.color.setHex(inWindow ? 0x5fe07a : this.swing ? 0xfff27a : 0xffffff);
    m.opacity = inWindow ? 0.9 : 0.5;
    this.herRing.scale.setScalar(inWindow ? 1 + Math.sin(this.time * 14) * 0.06 : 1);
    this.herRing.visible = this.phase !== 'end' && this.phase !== 'left';
    // where the coach's ball will bounce near her
    if (plan?.bounceAt && this.bp === 'incoming' && this.ball.sim.bounces === 0) {
      this.landRing.visible = true;
      this.landRing.position.set(plan.bounceAt.x, 0.03, plan.bounceAt.z);
      const left = Math.max(0, plan.tStar - this.time);
      this.landRing.scale.setScalar(0.8 + Math.min(1.6, left));
    } else this.landRing.visible = false;
    void dt;
  }

  /** Camera behind and above her looking up the court: the far baseline near the top of the play
   *  rect (under the strip and bubble), her feet near its bottom, wherever she is. */
  private frame(snap: boolean) {
    const st = this.ctx.stage;
    const W = st.width, H = st.height;
    const pr = st.playRect();
    const her = this.her.actor.object.position;
    // between her and where she will meet the ball, so both (and the racket) stay in the picture
    const plan = this.plan && this.bp === 'incoming' ? this.plan : null;
    const midX = plan ? (plan.reach ? (her.x + plan.hit.x) / 2 : her.x * 0.3 + plan.hit.x * 0.7) : her.x;   // the coach's good shot: follow the ball
    const wantX = THREE.MathUtils.clamp(midX, -3.5, 3.5) * 0.85;
    const atNet = this.def?.id === 'backhand' && this.fed >= VOLLEYS_AT;
    const done = this.phase === 'highfive' || this.phase === 'end' || this.phase === 'left';
    const base = this.court.halfLen + 0.3;   // her ready spot behind the baseline
    const wantZ = done ? THREE.MathUtils.clamp(her.z + (this.phase === 'highfive' ? 0.6 : -0.5), -0.5, base + 1.7) : THREE.MathUtils.clamp(Math.max(her.z + (atNet ? 1.6 : 0), atNet ? 2.0 : base - 0.6), 1.4, base + 1.7);
    const k = snap ? 1 : this.phase === 'end' ? 0.12 : 0.06;
    this.camX += (wantX - this.camX) * k;
    this.camZ += (wantZ - this.camZ) * k;
    const fx = this.camX, fz = this.camZ;
    const cam = this.camera;
    const [ch, cb, ct] = CAM;
    cam.position.set(fx * 0.9, ch + (fz - base) * 0.25, fz + cb);
    cam.lookAt(fx * 0.35, 0, fz - ct);
    cam.updateMatrixWorld(true);
    const tan = (p: THREE.Vector3) => { const v = p.applyMatrix4(cam.matrixWorldInverse); return v.y / -v.z; };
    let t1 = tan(new THREE.Vector3(fx * 0.35, 0, this.def?.id === 'rally' ? FIT[2] : FIT[0]));
    let t2 = tan(new THREE.Vector3(fx, 0, fz + 0.4));
    let y1 = pr.y + Math.min(FIT[1], pr.h * 0.3);
    let y2 = pr.y + pr.h - 14;
    if (this.phase === 'end') {
      // the two of them in the gap between the "Great lesson!" card and the big button
      const b = this.ui.boxes();
      if (b.endCard && b.back) {
        const c = this.coach.actor.object.position;
        t1 = tan(new THREE.Vector3(c.x, this.coach.height * 1.04, c.z));
        t2 = tan(new THREE.Vector3(her.x, 0, her.z + 0.3));
        y1 = b.endCard.y + b.endCard.h + 14;
        y2 = b.back.y - 26;
      }
    }
    const T = ((t1 - t2) * H) / (2 * (y2 - y1));
    cam.aspect = W / H;
    cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(T));
    const off = y1 - H / 2 + (t1 / T) * (H / 2);
    cam.setViewOffset(W, H, 0, -off, W, H);
    cam.updateProjectionMatrix();
    if (!snap) this.cine.apply(cam, new THREE.Vector3(fx * 0.35, 0, fz - ct), this.frameDt);
    // the quest camera's normal view is this one; a quest pose (camkit) goes over it
    const pp = this.playPose;
    pp.pos.copy(cam.position);
    pp.look.copy(cam.position).add(cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(10));
    pp.fov = cam.fov;
    pp.shift = cam.view?.enabled ? cam.view.offsetY / H : 0;
    const qv = this.held ? this.questView : null;
    if (qv) {
      cam.position.copy(qv.pos);
      cam.fov = qv.fov;
      cam.setViewOffset(W, H, 0, (qv.shift ?? 0) * H, W, H);
      cam.lookAt(qv.look);
      cam.updateMatrixWorld(true);
      cam.updateProjectionMatrix();
    }
  }

  /** World point -> column px. */
  private screen(p: THREE.Vector3) {
    const st = this.ctx.stage;
    const v = p.clone().project(this.camera);
    return { x: ((v.x + 1) / 2) * st.width, y: ((1 - v.y) / 2) * st.height };
  }

  private personBox(p: Person): Box {
    const o = p.actor.object.position;
    const h = p.height;
    const pts: THREE.Vector3[] = [];
    for (const dx of [-0.35, 0.35]) for (const y of [0, h * 1.05]) for (const dz of [-0.3, 0.3]) pts.push(new THREE.Vector3(o.x + dx, y, o.z + dz));
    return this.boxOf(pts);
  }

  /** A person's screen box from the posed skinned meshes (not counting the racket). */
  private meshBox(p: Person): Box {
    const o = p.actor.object;
    o.updateMatrixWorld(true);
    const pts: THREE.Vector3[] = [];
    const bb = new THREE.Box3();
    o.traverse((m) => {
      const sm = m as THREE.SkinnedMesh;
      if (!sm.isSkinnedMesh || !sm.visible) return;
      sm.computeBoundingBox();
      bb.copy(sm.boundingBox!).applyMatrix4(sm.matrixWorld);
      for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) pts.push(new THREE.Vector3(x, y, z));
    });
    return pts.length ? this.boxOf(pts) : this.personBox(p);
  }

  private boxOf(pts: THREE.Vector3[]): Box {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { const s = this.screen(p); x0 = Math.min(x0, s.x); y0 = Math.min(y0, s.y); x1 = Math.max(x1, s.x); y1 = Math.max(y1, s.y); }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  private ballBox(): Box {
    const s = this.screen(this.ball.at);
    const e = this.screen(this.ball.at.clone().add(new THREE.Vector3(0.12, 0, 0)));
    const r = Math.max(2, Math.abs(e.x - s.x));
    return { x: s.x - r, y: s.y - r, w: r * 2, h: r * 2 };
  }

  private logContact(who: 'arianna' | 'coach', stroke: string) {
    this.camera.updateMatrixWorld(true);
    this.contactsLog.push({ who, step: this.def.id, stroke, time: this.time, arianna: this.personBox(this.her), coach: this.personBox(this.coach), ball: this.ballBox(), play: this.ctx.stage.playRect() });
  }

  // ------------------------------------------------------------------ test hooks + snapshot
  private ballInView() {
    if (!this.ball.visible) return false;
    const b = this.ballBox(), st = this.ctx.stage;
    return b.x + b.w > 0 && b.x < st.width && b.y > st.safe.top + TOP_BAND - b.h && b.y < st.height;
  }

  private window(): 'clean' | 'soft' | null {
    const plan = this.plan;
    if (!plan || this.bp !== 'incoming' || this.swing) return null;
    const t = timingOf(this.time - plan.tStar, plan.widen);
    return t === 'clean' ? 'clean' : t === 'miss' ? null : 'soft';
  }

  // ------------------------------------------------------------------ her iPad (src/game/ipad, docs/IPAD.md)
  private ipadH: IpadHost | null = null;
  /** The club joins the iPad: before the lesson starts, after it ends, or while a quest has the club (never in a rally). */
  ipadHost(): IpadHost {
    return (this.ipadH ??= {
      free: () => !this.cine.busy && !awayBusy() && (this.held || this.phase === 'end' || (this.phase === 'intro' && !this.introPending)),
      body: () => ({ actor: this.her.actor, stands: !this.her.actor.moving }),
      here: () => 'tennis',
      canLeave: () => this.phase === 'end' || this.held,
      go: () => {
        if (this.phase !== 'end' && !this.held) return 'no';
        this.back();
        return 'ok';
      },
      // the racket goes out of her hand while she holds the iPad
      hold: (on) => { this.her.racket.visible = !on; },
    });
  }

  snapshot() {
    const d = this.def;
    return {
      scene: this.id,
      court: this.club.real ? 'tennis_court.glb' : 'greybox',
      phase: this.phase,
      step: this.step + 1,
      stepId: d?.id ?? null,
      stepTitle: d?.title ?? '',
      ballPhase: this.bp,
      ballsLeft: d && d.id !== 'rally' ? Math.max(0, d.balls - this.fed) : null,
      ballsInStep: d?.balls ?? 0,
      stars: this.stars,
      take: this.take,
      streak: this.streak,
      bestStreak: this.bestStreak,
      hits: this.hits,
      clean: this.clean,
      targetsHit: this.targetsHit,
      servesIn: this.servesIn,
      score: [...this.score],
      board: this.board ? { lines: [...this.board.lines], paints: this.board.paints } : null,
      usingCoachModel: this.usingCoachModel,
      coachModel: this.coachModel,
      packHer: this.her.pack,
      packCoach: this.coach.pack,
      ballVisible: this.ball.visible,
      ballInView: this.ballInView(),
      ballMode: this.ball.mode,
      window: this.window(),
      timeToContact: this.plan ? this.plan.tStar - this.time : null,
      swinging: !!this.swing,
      hint: this.hint.describe().hand,
      hintAt: this.hint.describe(),
      aim: this.def?.id === 'targets' ? this.aimAt : null,
      cine: { busy: this.cine.busy, arriving: this.cine.arriving, log: [...this.cine.log] },
      say: this.ui.sayText,
      banner: this.ui.bannerShown,
      finished: this.finished,
      newBest: this.newBest,
      ended: this.ui.endShown,
      clips: { her: this.her.actor.current, coach: this.coach.actor.current },
      steps: this.stepLog.map((s) => ({ ...s })),
      contacts: this.contactsLog.length,
      sounds: { ...played },
      slice: { lessons: this.slice.lessons, bestStreak: this.slice.bestStreak, stars: this.slice.stars, stickers: this.slice.stickers },
      time: this.time,
    };
  }

  private hooks() {
    const self = this;
    return {
      scene: self,
      state: () => self.snapshot(),
      /** Screen boxes (column px) of Arianna, the coach, the ball, the targets and the UI parts. */
      boxes() {
        self.camera.updateMatrixWorld(true);
        const targets: Record<string, Box> = {};
        if (self.targets.shown) for (const t of self.targets.list) targets[t.id] = self.boxOf(self.targets.outline(t.id));
        return {
          arianna: self.personBox(self.her), coach: self.personBox(self.coach), ball: self.ball.visible ? self.ballBox() : null,
          targets, ui: self.ui.boxes(), buttons: self.ui.buttons(), playRect: self.ctx.stage.playRect(), thumbZone: self.ctx.stage.thumbZone(),
        };
      },
      /** On-screen sizes (column px) from the posed meshes: the people's real boxes, the hoops, the cans. */
      sizes() {
        self.camera.updateMatrixWorld(true);
        const t = self.targets.shown ? Object.fromEntries(self.targets.list.map((x) => [x.id, self.boxOf(self.targets.outline(x.id))])) : {};
        return { coach: self.meshBox(self.coach), arianna: self.meshBox(self.her), left: t.left ?? null, right: t.right ?? null, cans: t.cans ?? null };
      },
      /** Every contact so far (hers and the coach's) with the boxes at that moment. */
      contacts: () => self.contactsLog.map((c) => ({ ...c })),
      /** A swipe without a finger: dir -1..1 (left..right), power 0..1. */
      swing(dir = 0, power = 0.5) {
        self.onSwipe({ aim: dir, lane: dir < -0.35 ? -1 : dir > 0.35 ? 1 : 0, power, tap: false });
        return self.snapshot().swinging;
      },
      skipStep: () => self.skipStep(),
      /** Run the game for `seconds` of game time (60 steps a second). */
      fastForward(seconds: number) {
        const lt = (window as unknown as { __lt?: { tick: (dt: number, draw?: boolean) => void } }).__lt;
        for (let t = 0; t < seconds - 1e-9; t += 1 / 60) {
          if (lt) lt.tick(1 / 60, false); else self.update(1 / 60);
        }
        return self.snapshot();
      },
      /** The measured racket points (own frame) and event times. */
      people: () => ({
        her: { contact: Object.fromEntries(Object.entries(self.her.contact).map(([k, v]) => [k, v.toArray()])), contactT: self.her.contactT, tossT: self.her.tossT, pack: self.her.pack },
        coach: { contact: Object.fromEntries(Object.entries(self.coach.contact).map(([k, v]) => [k, v.toArray()])), contactT: self.coach.contactT, releaseT: self.coach.releaseT, pack: self.coach.pack, model: self.coachModel },
      }),
      /** Where the swipe should start (column px): the middle of the thumb zone. */
      swipeFrom() {
        const z = self.ctx.stage.thumbZone();
        return { x: z.x + z.w / 2, y: z.y + z.h * 0.6 };
      },
    };
  }
}

const vec3 = (p: THREE.Vector3): V3 => v3(p.x, p.y, p.z);
