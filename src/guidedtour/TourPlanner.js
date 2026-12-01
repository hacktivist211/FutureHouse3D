/**
 * Builds curated guided architectural walkthrough itineraries adapted dynamically
 * to active floor selection:
 *   - Full 6-Level Tour (All Floors -> Gate -> Ground Parking -> 1F..3F -> 4F..5F Duplex)
 *   - 4F + 5F Family Duplex Tour (when only 4th & 5th selected)
 *   - Single-Floor Tour (when a single level G..5 is isolated)
 *   - Custom Multi-Floor Tour (visits selected levels cleanly with Lift/Stairs prompts!)
 */
export class TourPlanner {
  static buildItinerary(selectedFloorsSet, allFloors = true) {
    const selected = allFloors || !selectedFloorsSet || selectedFloorsSet.size === 0
      ? [0, 1, 2, 3, 4, 5]
      : [...selectedFloorsSet].sort((a, b) => a - b);

    const isSingle = selected.length === 1;
    const isDuplexPair = selected.length === 2 && selected[0] === 4 && selected[1] === 5;
    const steps = [];

    const addStop = (nodeId, scriptKey, anim = 'explain', lookAtFxFy = null, transportCheckNext = null) => {
      steps.push({ nodeId, scriptKey, anim, lookAtFxFy, transportCheckNext });
    };

    const addTransition = (fromFloor, toFloor, allowDuplexStair = false) => {
      steps.push({
        type: 'transport_prompt',
        fromFloor,
        toFloor,
        allowDuplexStair,
        stairLabel: allowDuplexStair ? 'Take Duplex Stairs' : 'Take Main Stairs',
        stairSub: allowDuplexStair
          ? 'Walk up the internal open-riser U-staircase'
          : `Climb dog-leg stairwell (${fromFloor === 0 ? 'G' : fromFloor + 'F'} → ${toFloor}F)`,
        liftLabel: 'Take Lift',
        liftSub: toFloor >= 4
          ? `Ride glass lift (opens South privately on ${toFloor}F)`
          : `Ride glass lift (opens North on ${toFloor}F)`
      });
    };

    if (isSingle) {
      const fl = selected[0];
      TourPlanner._appendFloorStops(steps, fl, { isFirstFloor: true, isLastFloor: true, fullDetail: true, addStop });
      return { modeLabel: fl === 0 ? 'Ground Floor Tour' : `${fl}F Focused Tour`, startNodeId: steps[0].nodeId, steps };
    }

    if (isDuplexPair) {
      TourPlanner._appendFloorStops(steps, 4, { isFirstFloor: true, isLastFloor: false, fullDetail: true, addStop });
      addTransition(4, 5, true);
      TourPlanner._appendFloorStops(steps, 5, { isFirstFloor: false, isLastFloor: true, fullDetail: true, addStop });
      return { modeLabel: '4F + 5F Family Duplex Tour', startNodeId: steps[0].nodeId, steps };
    }

    // Multi-floor or Complete G+5 Tour
    if (selected[0] === 0) {
      addStop('ext_arrival', 'welcome_street', 'greet', [20.0, 2.0]);
    }
    for (let i = 0; i < selected.length; i++) {
      const fl = selected[i];
      const nextFl = i + 1 < selected.length ? selected[i + 1] : null;
      const isLast = nextFl === null;
      TourPlanner._appendFloorStops(steps, fl, {
        isFirstFloor: i === 0 && fl !== 0,
        isLastFloor: isLast,
        fullDetail: fl === 0 || fl === 1 || fl >= 4,
        addStop
      });
      if (nextFl !== null && nextFl === fl + 1) {
        addTransition(fl, nextFl, fl === 4 && nextFl === 5);
      } else if (nextFl !== null && nextFl > fl) {
        // Selected non-adjacent floors -> Lift jumps directly cleanly!
        steps.push({
          type: 'transport_auto_lift',
          fromFloor: fl,
          toFloor: nextFl
        });
      }
    }

    return {
      modeLabel: selected.length === 6 ? 'Complete G + 5 Residence Tour' : `Multi-Floor Tour (${selected.map((n) => (n === 0 ? 'G' : `${n}F`)).join('+')})`,
      startNodeId: steps[0].nodeId,
      steps
    };
  }

  static _appendFloorStops(steps, fl, { isLastFloor, fullDetail, addStop }) {
    if (fl === 0) {
      addStop('g_foyer', 'ground_north_foyer', 'point', [28.6, 5.2]);
      addStop('g_garage_bays', 'ground_parking_garage', 'point', [6.4, 20.0]);
      addStop('f0_lift_wait', 'ground_lift_lobby', 'explain', [26.0, 15.3]);
      return;
    }

    if (fl === 1 || fullDetail) {
      if (fl >= 1 && fl <= 3) {
        const prefix = `f${fl}`;
        if (fl === 1) {
          addStop(`${prefix}_1bhk_living`, 'floor1_1bhk', 'point', [17.0, 30.0]);
          addStop(`${prefix}_2bhk_living`, 'floor1_2bhk', 'point', [19.0, 6.0]);
        } else if (fl === 2) {
          addStop(`${prefix}_2bhk_living`, 'floor2_highlight', 'explain', [18.0, 6.5]);
        } else if (fl === 3) {
          addStop(`${prefix}_1bhk_living`, 'floor3_highlight', 'explain', [17.0, 29.0]);
        }
        return;
      }
    }

    if (fl === 2) {
      addStop('f2_2bhk_living', 'floor2_highlight', 'explain', [18.0, 6.5]);
      return;
    }

    if (fl === 3) {
      addStop('f3_1bhk_living', 'floor3_highlight', 'explain', [17.0, 29.0]);
      return;
    }

    if (fl === 4) {
      addStop('f4_foyer', 'floor4_foyer_approach', 'greet', [23.1, 15.3]);
      addStop('f4_hall', 'floor4_dining_pooja', 'lookAround', [15.5, 16.5]);
      addStop('f4_living', 'floor4_living_bedroom', 'point', [16.5, 32.0]);
      return;
    }

    if (fl === 5) {
      addStop('f5_lounge', 'floor5_lounge_lift', 'lookAround', [18.5, 15.0]);
      addStop('f5_mbed', 'floor5_master_suite', 'point', [7.0, 30.5]);
      addStop('f5_home_theater', 'floor5_theater', 'point', [26.8, 35.0]);
      addStop('f5_sitout', isLastFloor ? 'floor5_sitout_farewell' : 'floor5_sitout_farewell', 'greet', [28.0, 1.5]);
    }
  }
}
