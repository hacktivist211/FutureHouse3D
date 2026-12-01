import * as THREE from 'three';

/**
 * Plays glTF-embedded AnimationClips (`idle`, `walk`, `climbStairs`, `point`,
 * `explain`, `greet`, `lookAround`, `liftRide`) cleanly via THREE.AnimationMixer.
 */
export class GuideAnimationController {
  constructor(character) {
    this.character = character;
    this.mixer = new THREE.AnimationMixer(character.root);
    this.actions = {};
    this.currentState = null;

    if (character.clips && character.clips.length > 0) {
      this.bindClips(character.clips);
    }
  }

  bindClips(clips = []) {
    this.mixer.stopAllAction();
    this.actions = {};

    const byName = new Map();
    for (const c of clips) {
      byName.set(c.name, c);
    }

    const bind = (actionName, clipName = actionName, loop = THREE.LoopRepeat, speed = 1.0) => {
      const clip = byName.get(clipName) || byName.get('idle') || clips[0];
      if (!clip) return;
      const action = this.mixer.clipAction(clip);
      action.setLoop(loop, Infinity);
      action.timeScale = speed;
      this.actions[actionName] = action;
    };

    bind('idle', 'idle', THREE.LoopRepeat, 1.0);
    bind('stop', 'idle', THREE.LoopRepeat, 1.0);
    bind('walk', 'walk', THREE.LoopRepeat, 1.0);
    bind('turn', 'walk', THREE.LoopRepeat, 0.72);
    bind('climbStairs', 'climbStairs', THREE.LoopRepeat, 1.0);
    bind('point', 'point', THREE.LoopRepeat, 1.0);
    bind('explain', 'explain', THREE.LoopRepeat, 1.0);
    bind('greet', 'greet', THREE.LoopRepeat, 1.0);
    bind('lookAround', 'lookAround', THREE.LoopRepeat, 1.0);
    bind('liftRide', 'liftRide', THREE.LoopRepeat, 1.0);

    if (this.actions.idle) {
      this.play('idle', 0.01);
    }
  }

  play(stateName, fadeSec = 0.26) {
    const nextName = this.actions[stateName] ? stateName : (this.actions.idle ? 'idle' : null);
    if (!nextName || this.currentState === nextName) return;

    const next = this.actions[nextName];
    const prev = this.currentState ? this.actions[this.currentState] : null;

    if (fadeSec <= 0.005) {
      this.mixer.stopAllAction();
      next.reset().setEffectiveWeight(1.0).play();
      this.mixer.update(0);
    } else {
      next.reset().setEffectiveWeight(1.0).play();
      if (prev && prev !== next) {
        next.crossFadeFrom(prev, fadeSec, true);
      }
    }
    this.currentState = nextName;
  }

  setPausedTime(stateNameOrTimeSec, maybeTimeSec) {
    const name = typeof stateNameOrTimeSec === 'string' ? stateNameOrTimeSec : this.currentState;
    const timeSec = typeof stateNameOrTimeSec === 'string' ? (maybeTimeSec ?? 0) : stateNameOrTimeSec;
    const act = this.actions[name] || this.actions.idle;
    if (!act) return;
    this.mixer.stopAllAction();
    act.reset().setEffectiveWeight(1.0).play();
    act.time = timeSec;
    this.currentState = name;
    this.mixer.update(0);
  }

  setWalkRate(speedMps, nominalSpeed = 1.15) {
    const act = this.actions[this.currentState];
    if (!act) return;
    if (this.currentState === 'walk' || this.currentState === 'climbStairs') {
      const ratio = THREE.MathUtils.clamp(speedMps / Math.max(0.4, nominalSpeed), 0.55, 1.45);
      act.timeScale = ratio;
    }
  }

  update(dt) {
    this.mixer.update(dt);
  }

  dispose() {
    this.mixer.stopAllAction();
  }
}
