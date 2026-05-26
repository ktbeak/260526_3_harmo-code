// window.audioEngine 전역 참조
const audioEngine = window.audioEngine;

class PerformanceRecorder {
    constructor() {
        this.isRecording = false;
        this.recordStartTime = 0;
        this.notes = []; // Current recording session notes: [{ midi: number, start: number, end: number }]
        
        // Temporarily tracks currently pressed notes during recording to measure their durations
        // midiNumber -> startTime (seconds)
        this.activeRecordingNotes = {};
        
        // Metronome state
        this.bpm = 120;
        this.isMetronomeActive = false;
        this.metronomeIntervalId = null;
        this.currentBeat = 0; // 0 to 3 for 4/4 beats
        this.metronomeCallback = null; // Callback for UI beat highlighting
        
        // Playback state
        this.isPlaying = false;
        this.playbackTimeouts = [];
        this.playbackStartTime = 0;
        this.playbackDuration = 0;
        this.playbackFinishedCallback = null;
    }

    /**
     * Start recording session
     * @param {number} bpm Current tempo
     */
    startRecording(bpm) {
        audioEngine.init();
        this.isRecording = true;
        this.bpm = bpm;
        this.notes = [];
        this.activeRecordingNotes = {};
        this.recordStartTime = audioEngine.ctx.currentTime;
        
        if (this.isMetronomeActive) {
            this.startMetronome();
        }
    }

    /**
     * Stop recording session
     * @returns {Array} recorded notes
     */
    stopRecording() {
        if (!this.isRecording) return [];
        this.isRecording = false;
        
        const now = audioEngine.ctx.currentTime;
        const totalDuration = now - this.recordStartTime;
        
        // Force-close any notes that are still being held down at the moment recording stops
        Object.keys(this.activeRecordingNotes).forEach(midiStr => {
            const midi = parseInt(midiStr);
            const start = this.activeRecordingNotes[midi];
            this.notes.push({
                midi: midi,
                start: start,
                end: totalDuration
            });
        });
        
        this.activeRecordingNotes = {};
        this.stopMetronome();
        
        // Sort notes chronologically by start time just in case
        this.notes.sort((a, b) => a.start - b.start);
        
        return this.notes;
    }

    /**
     * Track key press down during recording
     * @param {number} midiNote 
     */
    recordNoteStart(midiNote) {
        if (!this.isRecording) return;
        
        const elapsed = audioEngine.ctx.currentTime - this.recordStartTime;
        this.activeRecordingNotes[midiNote] = elapsed;
    }

    /**
     * Track key release up during recording
     * @param {number} midiNote 
     */
    recordNoteEnd(midiNote) {
        if (!this.isRecording || this.activeRecordingNotes[midiNote] === undefined) return;
        
        const start = this.activeRecordingNotes[midiNote];
        const elapsed = audioEngine.ctx.currentTime - this.recordStartTime;
        delete this.activeRecordingNotes[midiNote];
        
        // Filter out accidental extremely short micro-clicks (less than 30ms)
        if (elapsed - start > 0.03) {
            this.notes.push({
                midi: midiNote,
                start: start,
                end: elapsed
            });
        }
    }

    /**
     * Set Metronome callback
     */
    setMetronomeCallback(cb) {
        this.metronomeCallback = cb;
    }

    /**
     * Toggle Metronome State
     */
    toggleMetronome(bpm) {
        this.bpm = bpm;
        this.isMetronomeActive = !this.isMetronomeActive;
        
        if (this.isMetronomeActive) {
            this.startMetronome();
        } else {
            this.stopMetronome();
        }
        return this.isMetronomeActive;
    }

    /**
     * Start Metronome Beats
     */
    startMetronome() {
        this.stopMetronome(); // Clear first
        audioEngine.init();
        
        const beatInterval = 60 / this.bpm; // Time per beat in seconds
        this.currentBeat = 0;
        
        const triggerClick = () => {
            const isFirstBeat = (this.currentBeat === 0);
            
            // Audio click sound
            audioEngine.playMetronomeClick(isFirstBeat);
            
            // Trigger UI flashing if hook registered
            if (this.metronomeCallback) {
                this.metronomeCallback(this.currentBeat);
            }
            
            // Move to next beat (4/4 time signature)
            this.currentBeat = (this.currentBeat + 1) % 4;
        };

        // Play initial tick immediately
        triggerClick();
        
        // Start recurring interval
        this.metronomeIntervalId = setInterval(triggerClick, beatInterval * 1000);
    }

    /**
     * Stop Metronome Beats
     */
    stopMetronome() {
        if (this.metronomeIntervalId) {
            clearInterval(this.metronomeIntervalId);
            this.metronomeIntervalId = null;
        }
    }

    /**
     * Play recorded melody sequence
     * @param {Array} notesToPlay 
     * @param {Function} finishedCallback 
     * @param {Function} activeNoteCallback callback to light up keys while playing
     */
    playNotes(notesToPlay, finishedCallback = null, activeNoteCallback = null) {
        this.stopPlayback();
        if (!notesToPlay || notesToPlay.length === 0) {
            if (finishedCallback) finishedCallback();
            return;
        }
        
        this.isPlaying = true;
        this.playbackFinishedCallback = finishedCallback;
        
        // Find total duration to schedule finished callback
        const lastNote = notesToPlay.reduce((max, note) => note.end > max ? note.end : max, 0);
        this.playbackDuration = lastNote;
        
        notesToPlay.forEach(note => {
            // Schedule Note ON
            const startTimeout = setTimeout(() => {
                audioEngine.startNote(note.midi);
                if (activeNoteCallback) {
                    activeNoteCallback(note.midi, true);
                }
            }, note.start * 1000);
            
            // Schedule Note OFF
            const endTimeout = setTimeout(() => {
                audioEngine.stopNote(note.midi);
                if (activeNoteCallback) {
                    activeNoteCallback(note.midi, false);
                }
            }, note.end * 1000);
            
            this.playbackTimeouts.push(startTimeout, endTimeout);
        });

        // Schedule playback complete callback
        const finishTimeout = setTimeout(() => {
            this.stopPlayback();
        }, (this.playbackDuration + 0.5) * 1000); // 0.5s buffer for release tail
        
        this.playbackTimeouts.push(finishTimeout);
    }

    /**
     * Play notes combined with automatic chord accompaniment
     * @param {Array} notesToPlay 
     * @param {Array} chordsByMeasure [{ measure: 0, chords: ['C'], midi: [48, 52, 55], duration: 2.0 }]
     * @param {number} bpm
     * @param {Function} finishedCallback
     * @param {Function} activeNoteCallback
     */
    playNotesWithHarmony(notesToPlay, chordsByMeasure, bpm, finishedCallback = null, activeNoteCallback = null) {
        this.stopPlayback();
        
        // 1. Play melody notes
        this.playNotes(notesToPlay, finishedCallback, activeNoteCallback);
        
        // 2. Play backing chords in parallel
        if (!chordsByMeasure || chordsByMeasure.length === 0) return;
        
        const secondsPerMeasure = (60 / bpm) * 4; // 4/4 beats duration per measure
        
        chordsByMeasure.forEach(measureObj => {
            // Calculate absolute start time based on measure number
            const measureStartTime = measureObj.measure * secondsPerMeasure;
            
            // Play a harmonic backing sound at the beginning of each measure
            const chordTimeout = setTimeout(() => {
                if (measureObj.midi && measureObj.midi.length > 0) {
                    audioEngine.playChordBacking(measureObj.midi, secondsPerMeasure - 0.1);
                }
            }, measureStartTime * 1000);
            
            this.playbackTimeouts.push(chordTimeout);
        });
    }

    /**
     * Stop current playback and clear all schedules
     */
    stopPlayback() {
        this.isPlaying = false;
        this.playbackTimeouts.forEach(t => clearTimeout(t));
        this.playbackTimeouts = [];
        audioEngine.stopAllNotes();
        
        if (this.playbackFinishedCallback) {
            const cb = this.playbackFinishedCallback;
            this.playbackFinishedCallback = null;
            cb();
        }
    }

    // --- LOCAL STORAGE PERSISTENCE ENGINE ---
    
    /**
     * Save track details to browser localStorage
     */
    saveTrack(title, bpm, notes, estimatedKey, totalMeasures, chords) {
        const id = 'harmo_track_' + Date.now();
        const trackData = {
            id,
            title: title || '즉흥 멜로디 #' + new Date().toLocaleDateString(),
            bpm,
            notes,
            estimatedKey,
            totalMeasures,
            chords,
            date: new Date().toISOString(),
            duration: notes.length > 0 ? notes[notes.length - 1].end : 0
        };

        const existingTracks = this.getSavedTracks();
        existingTracks.unshift(trackData); // Add to beginning
        
        localStorage.setItem('harmo_tracks', JSON.stringify(existingTracks));
        return trackData;
    }

    /**
     * Get all saved tracks from localStorage
     */
    getSavedTracks() {
        const data = localStorage.getItem('harmo_tracks');
        if (!data) return [];
        try {
            return JSON.parse(data);
        } catch (e) {
            return [];
        }
    }

    /**
     * Delete track by ID
     */
    deleteTrack(id) {
        const existingTracks = this.getSavedTracks();
        const filtered = existingTracks.filter(t => t.id !== id);
        localStorage.setItem('harmo_tracks', JSON.stringify(filtered));
        return filtered;
    }
}

// window 전역 객체에 바인딩하여 file:// 프로토콜에서의 CORS 우회 지원
window.recorder = new PerformanceRecorder();

