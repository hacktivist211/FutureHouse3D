/**
 * Friendly, factually accurate architectural tour dialogue + optional Web Speech API narration.
 * Clearly distinguishes PDF-verified floor dimensions/layouts from newly modeled stilt parking.
 */
export class DialogueManager {
  constructor() {
    this.ttsEnabled = false; // Optional toggleable family voice narration
    this.volume = 0.85;
    this.muted = false;
    this._currentUtterance = null;
  }

  getScript(stopKey) {
    return DIALOGUE_SCRIPTS[stopKey] || {
      title: 'Residence Overview',
      text: 'This area follows the verified architectural plan cleanly, balancing daylight, circulation, and comfortable family proportions.'
    };
  }

  estimateReadTimeSec(text) {
    const words = String(text || '').trim().split(/\s+/).length;
    return Math.max(4.4, Math.min(8.5, 2.2 + words * 0.24));
  }

  speak(text, onFinished = null) {
    this.stopSpeech();
    if (!this.ttsEnabled || this.muted || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return false;
    }
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 0.98;
      u.pitch = 1.0;
      u.volume = this.volume;
      const voices = window.speechSynthesis.getVoices?.() || [];
      const pref = voices.find((v) => /en-IN|en_IN|Ravi|Rishi|India|English/i.test(`${v.lang} ${v.name}`));
      if (pref) u.voice = pref;
      u.onend = () => {
        if (this._currentUtterance === u) {
          this._currentUtterance = null;
          onFinished?.();
        }
      };
      this._currentUtterance = u;
      window.speechSynthesis.speak(u);
      return true;
    } catch {
      return false;
    }
  }

  setTtsEnabled(enabled) {
    this.ttsEnabled = !!enabled;
    if (!this.ttsEnabled) this.stopSpeech();
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.muted) this.stopSpeech();
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, Number(val) || 0.85));
  }

  stopSpeech() {
    this._currentUtterance = null;
    try {
      window.speechSynthesis?.cancel?.();
    } catch {
      // Ignore if speech engine unavailable
    }
  }
}

export const DIALOGUE_SCRIPTS = {
  welcome_street: {
    title: 'Welcome to Mr. Seshaiah Residence',
    text: 'Namaste and welcome home! Here on our East street frontage, you see the 33-by-40-foot plot cleanly set up — our vehicular stilt gate opens East, while the residence main door welcomes us facing North.'
  },
  ground_north_foyer: {
    title: 'North-Facing Entrance & Foyer',
    text: 'As we step across the covered North porch and pass through the main teak entrance door, we arrive in a calm reception foyer designed for privacy, parcel drop-offs, and easy access to both the lift and garage.'
  },
  ground_parking_garage: {
    title: 'Ground Floor · Stilt Parking & EV Zone',
    text: 'Here is our newly modeled stilt parking level: clear bays for two cars, dedicated two-wheeler space, drainage trenching, structural grid columns, and a 7.4kW EV charger — all leaving generous turning space.'
  },
  ground_lift_lobby: {
    title: 'Ground Floor · Lift & Stairwell Core',
    text: 'Notice how the elevator opens North into our common vestibule alongside the main staircase rising to Floor 4 — keeping vertical circulation effortless across all six levels.'
  },
  floor1_1bhk: {
    title: '1st Floor · Independent 1BHK Residence',
    text: 'On each rental floor, this self-contained 1BHK apartment sits completely separated from the neighboring 2BHK. Its private main door opens off the North 3-foot-6 common corridor into a bright living hall, kitchen, and cozy bedroom.'
  },
  floor1_2bhk: {
    title: '1st Floor · Spacious 2BHK Rental Unit',
    text: 'Stepping back out into the corridor brings us to the 2BHK apartment door. Inside, natural light streams through the East window across the living space, modular kitchen, common hall, and two bedrooms.'
  },
  floor2_highlight: {
    title: '2nd Floor · Typical Rental Layout',
    text: 'The 2nd Floor repeats the efficient 1BHK plus 2BHK configuration from Page 1 of your architectural drawings — maximizing rental yield while keeping every tenant entrance private and well-ventilated.'
  },
  floor3_highlight: {
    title: '3rd Floor · Upper Rental Suite',
    text: 'At the 3rd Floor landing, notice again how both rental units receive dedicated cross-ventilation while the elevator still stops cleanly only on the North common corridor.'
  },
  floor4_foyer_approach: {
    title: '4th Floor · Private Family Duplex Lower',
    text: 'Welcome to the family duplex! On the 4th and 5th floors, the elevator switches orientation to open South directly inside the home with card-restricted privacy — or you can enter through this grand foyer door.'
  },
  floor4_dining_pooja: {
    title: '4th Floor · Double-Height Atrium, Kitchen & Pooja',
    text: 'This is the heart of daily family life: a peaceful East-side Pooja room beside the modular kitchen, opening onto the double-height dining atrium right beneath the sculpted internal duplex staircase.'
  },
  floor4_living_bedroom: {
    title: '4th Floor · Family Living & Guest Suite',
    text: 'Toward the West side, a generous living lounge hosts family gatherings next to a quiet guest bedroom and attached toilet — ideal for elders seeking step-free single-level comfort.'
  },
  floor5_lounge_lift: {
    title: '5th Floor · Upper Family Lounge & Lift',
    text: 'Upstairs on the 5th Floor, the internal U-staircase and private South-opening lift meet at a sunlit family lounge overlooking the dining atrium below.'
  },
  floor5_master_suite: {
    title: '5th Floor · Master Bedroom & Private Balcony',
    text: 'The Master Suite enjoys soothing timber floors, a walk-in wardrobe, and a deep West-South recessed balcony for cool Bengaluru evening breezes.'
  },
  floor5_theater: {
    title: '5th Floor · Acoustic Home Theater',
    text: 'Next door sits the recessed Home Theater room with tiered cinema armchairs and acoustic paneling — tucked privately behind the staircase wall for serene movie nights.'
  },
  floor5_sitout_farewell: {
    title: '5th Floor · Sit-Out Terrace & Farewell',
    text: 'Let us finish out on the breezy teak-pergola Sit-Out Terrace overlooking the East avenue! Feel free to switch back to Explore or jump to any room or time of day anytime.'
  }
};
