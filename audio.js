// Harmo-Code Audio Synthesizer Engine (audio.js)

class AudioEngine {
    constructor() {
        this.ctx = null;
        this.masterVolume = null;
        this.analyser = null;
        
        // Active oscillator voices mapping: midiNumber -> { oscs: [OscillatorNode], gain: GainNode, startTime: number }
        this.activeVoices = {};
        
        // Instrument parameters (ADSR Envelope)
        this.synthType = 'triangle'; // Default: Warm Triangle
        this.adsr = {
            attack: 0.03,  // Seconds
            decay: 0.1,    // Seconds
            sustain: 0.6,  // Gain level (0.0 to 1.0)
            release: 0.5   // Seconds
        };
        
        // Audio visualizer data
        this.visualizerBufferLength = 0;
        this.visualizerDataArray = null;
        this.visualizerAnimationId = null;
    }

    /**
     * Initialize Audio Context and Nodes (Lazy initialization due to browser autoplay policies)
     */
    init() {
        if (this.ctx) return;

        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AudioContextClass();
        
        // Master Volume Gain Node
        this.masterVolume = this.ctx.createGain();
        this.masterVolume.gain.setValueAtTime(0.8, this.ctx.currentTime);
        
        // Analyser Node for Visualizer
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 256;
        this.visualizerBufferLength = this.analyser.frequencyBinCount;
        this.visualizerDataArray = new Uint8Array(this.visualizerBufferLength);
        
        // Connect nodes
        this.masterVolume.connect(this.analyser);
        this.analyser.connect(this.ctx.destination);
    }

    /**
     * Map MIDI Note number to Frequency (Hz)
     * @param {number} midiNote 
     */
    midiNoteToFrequency(midiNote) {
        return 440 * Math.pow(2, (midiNote - 69) / 12);
    }

    /**
     * Start playing a specific note
     * @param {number} midiNote 
     * @param {string} customType optional instrument wave override
     */
    startNote(midiNote, customType = null) {
        this.init();
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }

        // If the note is already playing, stop it first to prevent stuck frequencies
        if (this.activeVoices[midiNote]) {
            this.stopNote(midiNote);
        }

        const type = customType || this.synthType;
        const frequency = this.midiNoteToFrequency(midiNote);
        const now = this.ctx.currentTime;

        // Create main oscillator
        const osc = this.ctx.createOscillator();
        osc.type = type;
        osc.frequency.setValueAtTime(frequency, now);

        // For richer sound, add a subtle sub-octave or harmonic oscillator if triangle or sine
        const subOsc = this.ctx.createOscillator();
        subOsc.type = type;
        // Half frequency (1 octave below) for richness, slightly detuned
        subOsc.frequency.setValueAtTime(frequency / 2, now);
        subOsc.detune.setValueAtTime(-5, now);

        // Gain node for ADSR envelope control
        const voiceGain = this.ctx.createGain();
        voiceGain.gain.setValueAtTime(0, now);
        
        // --- ADSR Attack & Decay Phase ---
        const maxGain = type === 'sawtooth' || type === 'square' ? 0.15 : 0.3; // Limit harsh waves
        voiceGain.gain.linearRampToValueAtTime(maxGain, now + this.adsr.attack);
        voiceGain.gain.setTargetAtTime(maxGain * this.adsr.sustain, now + this.adsr.attack, this.adsr.decay);

        // Connect nodes
        osc.connect(voiceGain);
        subOsc.connect(voiceGain);
        voiceGain.connect(this.masterVolume);

        // Start oscillators
        osc.start(now);
        subOsc.start(now);

        // Save active voice references
        this.activeVoices[midiNote] = {
            oscillators: [osc, subOsc],
            gainNode: voiceGain,
            maxGain: maxGain,
            startTime: now
        };
    }

    /**
     * Stop playing a specific note with smooth ADSR Release phase
     * @param {number} midiNote 
     */
    stopNote(midiNote) {
        if (!this.activeVoices[midiNote]) return;

        const voice = this.activeVoices[midiNote];
        delete this.activeVoices[midiNote]; // Instantly remove from active mapping to allow retrigger

        const now = this.ctx.currentTime;
        const voiceGain = voice.gainNode;

        // Cancel scheduled parameters to apply immediate smooth release
        voiceGain.gain.cancelScheduledValues(now);
        
        // Grab the current volume to start fading out from there
        voiceGain.gain.setValueAtTime(voiceGain.gain.value, now);
        
        // --- ADSR Release Phase ---
        voiceGain.gain.exponentialRampToValueAtTime(0.0001, now + this.adsr.release);

        // Clean up and stop oscillators after release phase finishes
        voice.oscillators.forEach(osc => {
            try {
                osc.stop(now + this.adsr.release);
            } catch (e) {
                // Ignore errors if oscillator was already stopped
            }
        });
    }

    /**
     * Stop all active notes immediately (Panic button)
     */
    stopAllNotes() {
        Object.keys(this.activeVoices).forEach(note => {
            this.stopNote(parseInt(note));
        });
    }

    /**
     * Play a short chord backing sound (useful for auto chord accompaniment preview)
     * @param {Array<number>} midiNotes Array of midi notes making up the chord
     * @param {number} duration Duration in seconds
     */
    playChordBacking(midiNotes, duration = 1.0) {
        this.init();
        const now = this.ctx.currentTime;
        
        midiNotes.forEach(note => {
            const osc = this.ctx.createOscillator();
            const voiceGain = this.ctx.createGain();
            
            // Soft sine/triangle sound for warm backings
            osc.type = 'triangle'; 
            osc.frequency.setValueAtTime(this.midiNoteToFrequency(note), now);
            
            // Soft envelope
            voiceGain.gain.setValueAtTime(0, now);
            voiceGain.gain.linearRampToValueAtTime(0.08, now + 0.1); // slow soft attack
            voiceGain.gain.setValueAtTime(0.08, now + duration - 0.2);
            voiceGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
            
            osc.connect(voiceGain);
            voiceGain.connect(this.masterVolume);
            
            osc.start(now);
            osc.stop(now + duration);
        });
    }

    /**
     * Generate Metronome Sound (High click for 1st beat, low click for others)
     * @param {boolean} isFirstBeat 
     */
    playMetronomeClick(isFirstBeat = false) {
        this.init();
        const now = this.ctx.currentTime;
        
        const osc = this.ctx.createOscillator();
        const oscGain = this.ctx.createGain();
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(isFirstBeat ? 1000 : 600, now);
        
        oscGain.gain.setValueAtTime(0.12, now);
        oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05); // Tiny tick
        
        osc.connect(oscGain);
        oscGain.connect(this.masterVolume);
        
        osc.start(now);
        osc.stop(now + 0.06);
    }

    /**
     * Set synth instrument type
     * @param {string} type 'sine'|'triangle'|'sawtooth'|'square'
     */
    setSynthType(type) {
        this.synthType = type;
    }

    /**
     * Start rendering the canvas visualizer
     * @param {HTMLCanvasElement} canvas 
     */
    startVisualizer(canvas) {
        const canvasCtx = canvas.getContext('2d');
        const draw = () => {
            this.visualizerAnimationId = requestAnimationFrame(draw);
            
            if (!this.analyser) {
                // Audio not initialized yet, draw a flat baseline
                canvasCtx.fillStyle = '#0b0813';
                canvasCtx.fillRect(0, 0, canvas.width, canvas.height);
                canvasCtx.strokeStyle = 'rgba(139, 92, 246, 0.4)';
                canvasCtx.lineWidth = 2;
                canvasCtx.beginPath();
                canvasCtx.moveTo(0, canvas.height / 2);
                canvasCtx.lineTo(canvas.width, canvas.height / 2);
                canvasCtx.stroke();
                return;
            }
            
            this.analyser.getByteTimeDomainData(this.visualizerDataArray);
            
            canvasCtx.fillStyle = '#0b0813';
            canvasCtx.fillRect(0, 0, canvas.width, canvas.height);
            
            // Draw visualizer line with premium glowing neon style
            canvasCtx.lineWidth = 3;
            const gradient = canvasCtx.createLinearGradient(0, 0, canvas.width, 0);
            gradient.addColorStop(0, '#8b5cf6');
            gradient.addColorStop(0.5, '#06b6d4');
            gradient.addColorStop(1, '#8b5cf6');
            
            canvasCtx.strokeStyle = gradient;
            canvasCtx.shadowBlur = 8;
            canvasCtx.shadowColor = 'rgba(139, 92, 246, 0.6)';
            
            canvasCtx.beginPath();
            
            const sliceWidth = canvas.width * 1.0 / this.visualizerBufferLength;
            let x = 0;
            
            for (let i = 0; i < this.visualizerBufferLength; i++) {
                const v = this.visualizerDataArray[i] / 128.0; // range is [0, 2]
                const y = v * canvas.height / 2;
                
                if (i === 0) {
                    canvasCtx.moveTo(x, y);
                } else {
                    canvasCtx.lineTo(x, y);
                }
                
                x += sliceWidth;
            }
            
            canvasCtx.lineTo(canvas.width, canvas.height / 2);
            canvasCtx.stroke();
            canvasCtx.shadowBlur = 0; // reset
        };
        
        draw();
    }

    /**
     * Stop visualizer rendering
     */
    stopVisualizer() {
        if (this.visualizerAnimationId) {
            cancelAnimationFrame(this.visualizerAnimationId);
        }
    }
}

// window 전역 객체에 바인딩하여 file:// 프로토콜에서의 CORS 우회 지원
window.audioEngine = new AudioEngine();

